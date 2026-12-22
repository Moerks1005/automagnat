import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Download,
  FileJson,
  Landmark,
  Palette,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  MANAGER_MAP,
  MANUFACTURER_MAP,
  STATIC_DATASET,
  getEraForYear,
} from '../../data/index';
import { getActiveMacroInterestDeltaPct } from '../../engine/modules/events';
import {
  computeAvailableCreditUsd,
  computeCreditLimitUsd,
  computeCreditSpreadPct,
} from '../../engine/modules/finance';
import type { PlayerCommand } from '../../engine/types/commands';
import type { ImageAxis, ManagerRole } from '../../engine/types/dataSchemas';
import type { ManagerState } from '../../engine/types/gameState';
import {
  resolveManufacturerColor,
  resolveManufacturerName,
  resolveManufacturerShortName,
} from '../../storage/namePackService';
import { saveService, type SaveSlotSummary } from '../../storage/saveService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore, type CorpSubTab } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { Term } from '../components/Term';
import { TimeSeriesChart } from '../components/TimeSeriesChart';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';
import { NamePackEditor } from '../modals/NamePackEditor';

export interface CorpTabProps {
  onStartNewGame?: () => void;
}

const MARKETING_AXES: Array<{ key: ImageAxis; label: string }> = [
  { key: 'prestige', label: 'Prestige' },
  { key: 'sportiness', label: 'Sportlichkeit' },
  { key: 'reliability', label: 'Zuverlässigkeit' },
  { key: 'innovation', label: 'Innovation' },
];

const ROLE_META: Array<{ role: ManagerRole; title: string; subtitle: string }> = [
  {
    role: 'sales',
    title: 'Vertriebsleiter',
    subtitle: 'Preise, Gewinn pro Auto und Rabatte auf alte Lagerware',
  },
  {
    role: 'production',
    title: 'Produktionsleiter',
    subtitle: 'Stückzahlen, Reserve im Lager und Verteilung auf die Regionen',
  },
  {
    role: 'rd',
    title: 'Technischer Direktor',
    subtitle: 'Reihenfolge der Entwicklung, Warnung vor neuen Gesetzen und Anpassung der Modelle',
  },
  {
    role: 'finance',
    title: 'Finanzvorstand',
    subtitle: 'Rücklagen, Rückzahlung von Krediten und günstigere Zinsen',
  },
];

const TIER_LABELS: Record<'junior' | 'senior' | 'veteran', string> = {
  junior: 'Einsteiger',
  senior: 'Erfahren',
  veteran: 'Spitzenkraft',
};

const DIFFICULTY_LABELS: Record<string, string> = {
  realistic: 'Realistisch',
  hardcore: 'Schwer',
  pioneer: 'Leicht',
};

const LOAN_TYPE_LABELS: Record<'bank_loan' | 'bond' | 'emergency_overdraft', string> = {
  bank_loan: 'Bankdarlehen',
  bond: 'Unternehmensanleihe',
  emergency_overdraft: 'NOTKREDIT',
};

const MIN_LOAN_USD = 5000;

export const CorpTab: React.FC<CorpTabProps> = ({ onStartNewGame }) => {
  const gameState = useGameStore((s) => s.gameState);
  const lastReport = useGameStore((s) => s.lastReport);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const historySnapshots = useGameStore((s) => s.historySnapshots);
  const currentSaveId = useGameStore((s) => s.currentSaveId);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const loadSave = useGameStore((s) => s.loadSave);

  const corpSubTab = useUiStore((s) => s.corpSubTab);
  const setCorpSubTab = useUiStore((s) => s.setCorpSubTab);

  const activePack = useNamePackStore((s) => s.activePack);
  const savedPacks = useNamePackStore((s) => s.savedPacks);
  const selectPack = useNamePackStore((s) => s.selectPack);

  // Finance subtab state
  const [rankingSort, setRankingSort] = useState<'units' | 'revenue' | 'share'>('units');

  // Loans subtab state
  const [loanType, setLoanType] = useState<'bank_loan' | 'bond'>('bank_loan');
  const [loanPrincipal, setLoanPrincipal] = useState<number>(50000);
  const [loanTerm, setLoanTerm] = useState<number>(16);
  const [repayDrafts, setRepayDrafts] = useState<Record<string, number>>({});

  // Settings subtab state
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [loadingSaves, setLoadingSaves] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    tone: 'good' | 'bad';
    text: string;
  } | null>(null);
  const [confirmDeleteSaveId, setConfirmDeleteSaveId] = useState<string | null>(null);
  const [showImportJson, setShowImportJson] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [namePackEditorOpen, setNamePackEditorOpen] = useState<boolean>(false);
  const [confirmNewGameOpen, setConfirmNewGameOpen] = useState<boolean>(false);
  const saveFileInputRef = useRef<HTMLInputElement | null>(null);

  const upsertCommand = (
    predicate: (cmd: PlayerCommand) => boolean,
    nextCmd: PlayerCommand | null
  ) => {
    const current = useGameStore.getState().pendingCommands;
    for (let i = current.length - 1; i >= 0; i--) {
      if (predicate(current[i])) {
        removePendingCommand(i);
      }
    }
    if (nextCmd) {
      queueCommand(nextCmd);
    }
  };

  const refreshSaves = useCallback(async () => {
    setLoadingSaves(true);
    try {
      const list = await saveService.listSaves();
      setSaves(list);
    } catch {
      // Ignore transient IndexedDB read errors
    } finally {
      setLoadingSaves(false);
    }
  }, []);

  useEffect(() => {
    if (corpSubTab === 'settings') {
      void refreshSaves();
    }
  }, [corpSubTab, refreshSaves]);

  // Fold pending budget command
  const effectiveBudgets = useMemo(() => {
    if (!gameState) {
      return {
        rdBudgetUsd: 0,
        marketingBudgetUsd: 0,
        marketingFocus: 'reliability' as ImageAxis,
        isPending: false,
      };
    }
    let rdBudgetUsd = gameState.playerCompany.rdBudgetUsd;
    let marketingBudgetUsd = gameState.playerCompany.marketingBudgetUsd;
    let marketingFocus = gameState.playerCompany.marketingFocus;
    let isPending = false;

    for (const cmd of pendingCommands) {
      if (cmd.type === 'setBudgets') {
        rdBudgetUsd = cmd.payload.rdBudgetUsd;
        marketingBudgetUsd = cmd.payload.marketingBudgetUsd;
        marketingFocus = cmd.payload.marketingFocus;
        isPending = true;
      }
    }
    return { rdBudgetUsd, marketingBudgetUsd, marketingFocus, isPending };
  }, [gameState, pendingCommands]);

  // Fold pending manager commands
  const effectiveManagers = useMemo(() => {
    if (!gameState) return {} as Partial<Record<ManagerRole, ManagerState>>;
    const copy: Partial<Record<ManagerRole, ManagerState>> = {};
    for (const [role, mgr] of Object.entries(gameState.playerCompany.managers)) {
      if (mgr) {
        copy[role as ManagerRole] = { ...mgr, rules: { ...mgr.rules } };
      }
    }

    for (const cmd of pendingCommands) {
      if (cmd.type === 'hireManager') {
        const arch = MANAGER_MAP.get(cmd.payload.archetypeId);
        if (arch) {
          copy[arch.role] = {
            role: arch.role,
            archetypeId: arch.id,
            hiredQuarter: gameState.date.totalQuartersElapsed,
            enabled: true,
            rules: { ...arch.defaultRules },
          };
        }
      } else if (cmd.type === 'fireManager') {
        delete copy[cmd.payload.role];
      } else if (cmd.type === 'updateManagerRules') {
        const existing = copy[cmd.payload.role];
        if (existing) {
          existing.enabled = cmd.payload.enabled;
          existing.rules = { ...existing.rules, ...cmd.payload.rules };
        }
      }
    }
    return copy;
  }, [gameState, pendingCommands]);

  // Chart data from historySnapshots
  const chartData = useMemo(() => {
    const sorted = [...historySnapshots].sort((a, b) => a.quarterIndex - b.quarterIndex);
    return {
      dates: sorted.map((s) => (s.quarterIndex === 0 ? 'Start' : `${s.year} Q${s.quarter}`)),
      cash: sorted.map((s) => s.cashUsd),
      debt: sorted.map((s) => s.debtUsd),
      revenue: sorted.map((s) => s.revenueUsd),
      profit: sorted.map((s) => s.netProfitUsd),
      share: sorted.map((s) => s.globalMarketSharePct),
      sold: sorted.map((s) => s.unitsSold),
      produced: sorted.map((s) => s.unitsProduced),
    };
  }, [historySnapshots]);

  const formatCompactCurrency = useCallback(
    (v: number) => formatCurrency(v, { compact: true }),
    []
  );
  const formatPct = useCallback((v: number) => `${v.toFixed(1)}%`, []);
  const formatUnits = useCallback((v: number) => formatNumber(v), []);

  if (!gameState) return null;

  const { playerCompany } = gameState;
  const currentEra = getEraForYear(gameState.date.year);
  const macroInterestDelta = getActiveMacroInterestDeltaPct(gameState);
  const effectiveBaseRatePct = Math.max(
    1.5,
    currentEra.baseInterestRatePct + macroInterestDelta
  );
  const creditSpreadPct = computeCreditSpreadPct(
    playerCompany.creditRatingScore,
    playerCompany
  );
  const totalDebtUsd = playerCompany.loans.reduce(
    (sum, l) => sum + Math.max(0, l.remainingUsd),
    0
  );

  // Loan calculator
  const bondPremium = loanType === 'bond' ? 0.45 : 0;
  const estAnnualRatePct = Number(
    (effectiveBaseRatePct + creditSpreadPct + bondPremium).toFixed(2)
  );
  const estQRate = estAnnualRatePct / 100 / 4;
  const estQuarterlyPayment = Math.ceil(
    (loanPrincipal * estQRate) / (1 - Math.pow(1 + estQRate, -loanTerm))
  );

  const pendingLoans = pendingCommands
    .map((cmd, index) => ({ cmd, index }))
    .filter(
      (entry): entry is { cmd: Extract<PlayerCommand, { type: 'takeLoan' }>; index: number } =>
        entry.cmd.type === 'takeLoan'
    );

  const pendingRepays = pendingCommands
    .map((cmd, index) => ({ cmd, index }))
    .filter(
      (entry): entry is { cmd: Extract<PlayerCommand, { type: 'repayLoan' }>; index: number } =>
        entry.cmd.type === 'repayLoan'
    );

  // Competitor global ranking
  const competitorRanking = (() => {
    let totalGlobalMarketUnits = 0;
    const companyMarketUnits: Record<string, number> = {};
    for (const regState of Object.values(gameState.regionStates)) {
      totalGlobalMarketUnits += regState.totalMarketSizeUnits;
      for (const [cId, share] of Object.entries(regState.companyMarketShares)) {
        companyMarketUnits[cId] =
          (companyMarketUnits[cId] ?? 0) + regState.totalMarketSizeUnits * share;
      }
    }

    const rows = [playerCompany, ...gameState.aiCompanies].map((comp) => {
      const mfr = MANUFACTURER_MAP.get(comp.id);
      const name = comp.isPlayer
        ? `${gameState.companyName} (Sie)`
        : resolveManufacturerName(
            comp.id,
            activePack,
            comp.name ?? mfr?.defaultName ?? comp.id
          );
      const shortName = comp.isPlayer
        ? 'SIE'
        : resolveManufacturerShortName(
            comp.id,
            activePack,
            mfr?.shortName ?? comp.id.slice(0, 4).toUpperCase()
          );
      const color = comp.isPlayer
        ? 'var(--accent-primary)'
        : resolveManufacturerColor(
            comp.id,
            activePack,
            mfr?.brandColor ?? '#334155'
          );
      const globalSharePct =
        totalGlobalMarketUnits > 0
          ? ((companyMarketUnits[comp.id] ?? 0) / totalGlobalMarketUnits) * 100
          : 0;
      return {
        id: comp.id,
        isPlayer: comp.isPlayer,
        name,
        shortName,
        color,
        units: comp.totalUnitsSold,
        revenue: comp.totalRevenueUsd,
        globalSharePct,
        insolvent: comp.insolvencyQuarters >= 3,
      };
    });

    rows.sort((a, b) => {
      if (rankingSort === 'revenue') return b.revenue - a.revenue;
      if (rankingSort === 'share') return b.globalSharePct - a.globalSharePct;
      return b.units - a.units;
    });

    return rows;
  })();

  const handleUpdateBudget = (
    patch: Partial<{
      rdBudgetUsd: number;
      marketingBudgetUsd: number;
      marketingFocus: ImageAxis;
    }>
  ) => {
    const next = {
      rdBudgetUsd: patch.rdBudgetUsd ?? effectiveBudgets.rdBudgetUsd,
      marketingBudgetUsd: patch.marketingBudgetUsd ?? effectiveBudgets.marketingBudgetUsd,
      marketingFocus: patch.marketingFocus ?? effectiveBudgets.marketingFocus,
    };
    if (
      next.rdBudgetUsd === playerCompany.rdBudgetUsd &&
      next.marketingBudgetUsd === playerCompany.marketingBudgetUsd &&
      next.marketingFocus === playerCompany.marketingFocus
    ) {
      upsertCommand((c) => c.type === 'setBudgets', null);
      return;
    }
    upsertCommand((c) => c.type === 'setBudgets', {
      type: 'setBudgets',
      payload: next,
    });
  };

  const handleUpdateManagerRules = (
    role: ManagerRole,
    enabled: boolean,
    rules: Record<string, boolean | number | string>
  ) => {
    upsertCommand(
      (c) => c.type === 'updateManagerRules' && c.payload.role === role,
      {
        type: 'updateManagerRules',
        payload: { role, enabled, rules },
      }
    );
  };

  const handleManualSave = async () => {
    setSaveFeedback(null);
    try {
      const saveId = currentSaveId ?? saveService.generateSaveId(gameState.companyName);
      await saveService.saveGame(saveId, gameState);
      await refreshSaves();
      setSaveFeedback({ tone: 'good', text: 'Aktueller Spielstand gesichert.' });
    } catch (err) {
      setSaveFeedback({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.',
      });
    }
  };

  const handleExportSave = async (saveId: string) => {
    setSaveFeedback(null);
    try {
      const json = await saveService.exportSaveBundle(saveId);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${saveId}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setSaveFeedback({ tone: 'good', text: 'Spielstand als Datei gespeichert.' });
    } catch (err) {
      setSaveFeedback({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Der Spielstand konnte nicht gespeichert werden.',
      });
    }
  };

  const handleDeleteSave = async (saveId: string) => {
    if (confirmDeleteSaveId !== saveId) {
      setConfirmDeleteSaveId(saveId);
      return;
    }
    try {
      await saveService.deleteSave(saveId);
      setConfirmDeleteSaveId(null);
      await refreshSaves();
      setSaveFeedback({ tone: 'good', text: 'Spielstand gelöscht.' });
    } catch (err) {
      setSaveFeedback({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Löschen fehlgeschlagen.',
      });
    }
  };

  const handleImportSaveText = async () => {
    setSaveFeedback(null);
    if (!importJsonText.trim()) {
      setSaveFeedback({ tone: 'bad', text: 'Bitte zuerst einen Spielstand einfügen.' });
      return;
    }
    try {
      const res = await saveService.importSaveBundle(importJsonText);
      await loadSave(res.saveId);
      await refreshSaves();
      setImportJsonText('');
      setShowImportJson(false);
      setSaveFeedback({
        tone: 'good',
        text: `Spielstand „${res.state.companyName}“ (${res.historyCount} Quartale) importiert & geladen.`,
      });
    } catch (err) {
      setSaveFeedback({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Spielstand-Import fehlgeschlagen.',
      });
    }
  };

  const handleImportSaveFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveFeedback(null);
    try {
      const text = await file.text();
      const res = await saveService.importSaveBundle(text);
      await loadSave(res.saveId);
      await refreshSaves();
      setShowImportJson(false);
      setSaveFeedback({
        tone: 'good',
        text: `Datei importiert & geladen: „${res.state.companyName}“.`,
      });
    } catch (err) {
      setSaveFeedback({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Datei-Import fehlgeschlagen.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleLoadSaveSlot = async (slot: SaveSlotSummary) => {
    setSaveFeedback(null);
    await loadSave(slot.id);
    const storeError = useGameStore.getState().error;
    if (!storeError) {
      setSaveFeedback({
        tone: 'good',
        text: `Spielstand „${slot.companyName}“ (${slot.year} Q${slot.quarter}) geladen.`,
      });
    }
  };

  const handleConfirmStartNewGame = () => {
    setConfirmNewGameOpen(false);
    if (onStartNewGame) {
      onStartNewGame();
      return;
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('automagnat:open-new-game'));
      return;
    }
    useGameStore.setState({
      gameState: null,
      lastReport: null,
      pendingCommands: [],
      historySnapshots: [],
      currentSaveId: null,
    });
  };

  const maxRdBudgetSlider = Math.max(
    25000,
    Math.min(100000, Math.round(Math.max(25000, playerCompany.cashUsd * 0.5)))
  );
  const maxMktBudgetSlider = Math.max(
    20000,
    Math.min(80000, Math.round(Math.max(20000, playerCompany.cashUsd * 0.4)))
  );

  // Loans already planned this quarter count against the credit line
  const plannedLoansUsd = pendingCommands.reduce(
    (sum, c) => sum + (c.type === 'takeLoan' ? c.payload.principalUsd : 0),
    0
  );
  const creditLimitUsd = computeCreditLimitUsd(playerCompany);
  const availableCreditUsd = Math.max(
    0,
    computeAvailableCreditUsd(playerCompany) - plannedLoansUsd
  );
  const cappedLoanUsd = Math.max(MIN_LOAN_USD, Math.min(loanPrincipal, availableCreditUsd));

  return (
    <div className="space-y-4">
      <SegmentedTabs<CorpSubTab>
        value={corpSubTab}
        onChange={setCorpSubTab}
        size="sm"
        options={[
          { value: 'finance', label: 'Finanzen' },
          {
            value: 'loans',
            label: 'Kredite',
            badge: playerCompany.loans.length > 0 ? playerCompany.loans.length : undefined,
          },
          {
            value: 'managers',
            label: 'Leitung',
            badge: Object.keys(effectiveManagers).length || undefined,
          },
          { value: 'settings', label: 'Spiel' },
        ]}
      />

      {/* ==================== SUBTAB 1: FINANZEN & KONZERN ==================== */}
      {corpSubTab === 'finance' && (
        <div className="space-y-4">
          {/* Quick KPIs */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatPill
              label="Kasse"
              value={formatCurrency(playerCompany.cashUsd, { compact: true })}
              tone={playerCompany.cashUsd < 15000 ? 'warn' : 'good'}
            />
            <StatPill
              label="Schulden"
              value={formatCurrency(totalDebtUsd, { compact: true })}
              tone={totalDebtUsd > 0 ? 'warn' : 'default'}
            />
            <StatPill
              label="Letzter Gewinn"
              value={formatCurrency(playerCompany.lastQuarterProfitUsd, {
                compact: true,
                signed: true,
              })}
              tone={playerCompany.lastQuarterProfitUsd >= 0 ? 'good' : 'bad'}
            />
            <StatPill
              label="Gesamtumsatz"
              value={formatCurrency(playerCompany.totalRevenueUsd, { compact: true })}
              tone="accent"
            />
          </div>

          {/* Current P&L (GuV) */}
          <EraCard
            collapsible
            title="Einnahmen und Ausgaben"
            subtitle={
              lastReport
                ? `${lastReport.date.quarter}. Quartal ${lastReport.date.year}`
                : 'Gibt es nach dem ersten abgeschlossenen Quartal'
            }
          >
            {!lastReport ? (
              <p className="font-ui text-xs text-[var(--text-muted)]">
                Sobald Sie ein Quartal beenden, stehen hier alle Einnahmen und Ausgaben.
              </p>
            ) : (
              (() => {
                const fs = lastReport.financialSummary;
                const rows: Array<{
                  label: string;
                  value: number;
                  signed?: boolean;
                  bold?: boolean;
                }> = [
                  { label: 'Umsatzerlöse', value: fs.revenueUsd },
                  { label: 'Herstellung der verkauften Autos', value: -fs.cogsUsd },
                  { label: 'Fracht & Importzölle', value: -fs.logisticsAndTariffsUsd },
                  { label: 'Werks-Fixkosten', value: -fs.factoryFixedCostsUsd },
                  { label: 'Entwicklungsbudget', value: -fs.rdExpenseUsd },
                  { label: 'Marketing-Budget', value: -fs.marketingExpenseUsd },
                  { label: 'Manager-Gehälter', value: -fs.managerSalariesUsd },
                  { label: 'Fachkräfte-Löhne', value: -(fs.staffWagesUsd ?? 0) },
                  { label: 'Händlernetz-Betriebskosten', value: -(fs.dealerNetworkCostsUsd ?? 0) },
                  { label: 'Garantie & Gewährleistung', value: -(fs.warrantyCostsUsd ?? 0) },
                  { label: 'Lager- & Abschreibungskosten', value: -fs.inventoryHoldingUsd },
                  { label: 'Strafen & Rückrufe', value: -fs.penaltiesAndRecallsUsd },
                  { label: 'Patent-Lizenzen (Netto)', value: fs.licenseNetUsd, signed: true },
                  { label: 'Zinsaufwand', value: -fs.interestExpenseUsd },
                  { label: 'Unternehmenssteuern', value: -fs.taxExpenseUsd },
                  { label: 'Vorstands-/Sondereffekte', value: fs.eventCashDeltaUsd, signed: true },
                ];

                return (
                  <div className="space-y-1.5 text-xs">
                    {rows.map((r) => (
                      <div
                        key={r.label}
                        className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1 last:border-b-0"
                      >
                        <span className="font-ui text-[var(--text-secondary)]">{r.label}</span>
                        <span
                          className="font-mono-num font-semibold"
                          style={{
                            color:
                              r.value > 0
                                ? 'var(--status-green-text)'
                                : r.value < 0
                                  ? 'var(--status-red-text)'
                                  : 'var(--text-muted)',
                          }}
                        >
                          {formatCurrency(r.value, { signed: true })}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-subtle)] px-2.5 py-2 font-bold">
                      <span className="font-ui text-[var(--text-primary)]">
                        Quartalsergebnis (Netto)
                      </span>
                      <span
                        className="font-mono-num text-sm"
                        style={{
                          color:
                            fs.netProfitUsd >= 0
                              ? 'var(--status-green-text)'
                              : 'var(--status-red-text)',
                        }}
                      >
                        {formatCurrency(fs.netProfitUsd, { signed: true })}
                      </span>
                    </div>
                  </div>
                );
              })()
            )}
          </EraCard>

          {/* R&D & Marketing Budget Controls */}
          <EraCard
            title="Entwicklung und Werbung"
            subtitle="Wie viel Geld pro Quartal wohin fließt"
            headerRight={
              effectiveBudgets.isPending ? (
                <TrafficBadge status="yellow" label="Vorgemerkt" size="sm" />
              ) : undefined
            }
          >
            <div className="space-y-4">
              <SliderField
                label="Geld für Entwicklung"
                value={effectiveBudgets.rdBudgetUsd}
                min={0}
                max={maxRdBudgetSlider}
                step={250}
                formatValue={(v) => `${formatCurrency(v)} pro Quartal`}
                onChange={(val) => handleUpdateBudget({ rdBudgetUsd: val })}
              />

              <SliderField
                label="Geld für Werbung"
                value={effectiveBudgets.marketingBudgetUsd}
                min={0}
                max={maxMktBudgetSlider}
                step={250}
                formatValue={(v) => `${formatCurrency(v)} pro Quartal`}
                onChange={(val) => handleUpdateBudget({ marketingBudgetUsd: val })}
              />

              <div>
                <div className="font-ui mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  Wofür soll die Werbung stehen?
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {MARKETING_AXES.map(({ key, label }) => {
                    const active = effectiveBudgets.marketingFocus === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleUpdateBudget({ marketingFocus: key })}
                        className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 font-ui text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                  <img
                    src={`${import.meta.env.BASE_URL}marketing/${
                      effectiveBudgets.marketingFocus === 'prestige'
                        ? 'poster_prestige.webp'
                        : effectiveBudgets.marketingFocus === 'innovation' ||
                            effectiveBudgets.marketingFocus === 'sportiness'
                          ? 'poster_innovation.webp'
                          : 'poster_reliability.webp'
                    }`}
                    alt={`Marketing-Kampagne ${effectiveBudgets.marketingFocus}`}
                    loading="lazy"
                    onError={(e) => {
                      const img = e.currentTarget;
                      const fallback = `${import.meta.env.BASE_URL}marketing/poster_value.webp`;
                      if (img.src !== fallback && !img.src.endsWith('/marketing/poster_value.webp')) {
                        img.src = fallback;
                      } else {
                        img.style.display = 'none';
                      }
                    }}
                    className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
                  />
                </div>
              </div>
            </div>
          </EraCard>

          {/* 4 uPlot TimeSeriesCharts */}
          <EraCard
            collapsible
            title="Verlauf seit 1900"
            subtitle="Kasse, Gewinn, Marktanteil und Absatz als Kurven"
          >
            <div className="space-y-4">
              <div>
                <div className="font-ui mb-1 text-xs font-bold text-[var(--text-primary)]">
                  Kasse und Schulden
                </div>
                <TimeSeriesChart
                  dates={chartData.dates}
                  height={165}
                  formatValue={formatCompactCurrency}
                  series={[
                    { label: 'Kasse', values: chartData.cash, color: 'var(--chart-series-1)' },
                    {
                      label: 'Schulden',
                      values: chartData.debt,
                      color: 'var(--chart-series-4)',
                      dash: [4, 3],
                    },
                  ]}
                />
              </div>

              <div>
                <div className="font-ui mb-1 text-xs font-bold text-[var(--text-primary)]">
                  Umsatz und Gewinn
                </div>
                <TimeSeriesChart
                  dates={chartData.dates}
                  height={165}
                  formatValue={formatCompactCurrency}
                  series={[
                    { label: 'Umsatz', values: chartData.revenue, color: 'var(--chart-series-3)' },
                    { label: 'Gewinn', values: chartData.profit, color: 'var(--chart-series-2)' },
                  ]}
                />
              </div>

              <div>
                <div className="font-ui mb-1 text-xs font-bold text-[var(--text-primary)]">
                  Anteil an allen verkauften Autos in Prozent
                </div>
                <TimeSeriesChart
                  dates={chartData.dates}
                  height={150}
                  formatValue={formatPct}
                  series={[
                    {
                      label: 'Marktanteil',
                      values: chartData.share,
                      color: 'var(--chart-series-1)',
                      fill: 'var(--chart-primary-fill)',
                    },
                  ]}
                />
              </div>

              <div>
                <div className="font-ui mb-1 text-xs font-bold text-[var(--text-primary)]">
                  Verkauft und gebaut pro Quartal
                </div>
                <TimeSeriesChart
                  dates={chartData.dates}
                  height={165}
                  formatValue={formatUnits}
                  series={[
                    { label: 'Verkauft', values: chartData.sold, color: 'var(--chart-series-3)' },
                    {
                      label: 'Gebaut',
                      values: chartData.produced,
                      color: 'var(--chart-series-2)',
                      dash: [4, 3],
                    },
                  ]}
                />
              </div>
            </div>
          </EraCard>

          {/* Historical Competitor Ranking (NamePack resolved) */}
          <EraCard
            collapsible
            title="Rangliste der Hersteller"
            subtitle={`${gameState.aiCompanies.filter((c) => c.insolvencyQuarters < 3).length} Rivalen am Markt`}
          >
            <div className="mb-3 grid grid-cols-3 gap-1.5">
              {[
                { key: 'units' as const, label: 'Absatz' },
                { key: 'revenue' as const, label: 'Umsatz' },
                { key: 'share' as const, label: 'Marktanteil' },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setRankingSort(opt.key)}
                  className={`min-h-[44px] rounded-[var(--radius-control)] border font-ui text-xs font-semibold ${
                    rankingSort === opt.key
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {competitorRanking.map((row, idx) => (
                <div
                  key={row.id}
                  className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 ${
                    row.isPlayer
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num w-5 text-xs font-bold text-[var(--text-muted)]">
                      {idx + 1}.
                    </span>
                    <span
                      style={{ backgroundColor: row.color }}
                      className="inline-flex h-7 min-w-[42px] shrink-0 items-center justify-center rounded px-1.5 font-mono-num text-[10px] font-bold text-white"
                    >
                      {row.shortName}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                          {row.name}
                        </span>
                        {row.insolvent && (
                          <TrafficBadge status="red" label="Insolvent" size="sm" />
                        )}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {formatNumber(row.units)} Autos · {formatCurrency(row.revenue, { compact: true })}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono-num text-xs font-bold text-[var(--text-primary)]">
                    {row.globalSharePct.toFixed(1).replace('.', ',')} %
                  </div>
                </div>
              ))}
            </div>
          </EraCard>
        </div>
      )}

      {/* ==================== SUBTAB 2: KREDITE & ANLEIHEN ==================== */}
      {corpSubTab === 'loans' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatPill
              label="Bonitäts-Score"
              value={`${playerCompany.creditRatingScore.toFixed(0)} / 100`}
              tone={
                playerCompany.creditRatingScore >= 70
                  ? 'good'
                  : playerCompany.creditRatingScore >= 45
                    ? 'warn'
                    : 'bad'
              }
            />
            <StatPill
              label="Leitzins"
              value={`${effectiveBaseRatePct.toFixed(2)} %`}
              tone={macroInterestDelta > 0 ? 'warn' : 'default'}
            />
            <StatPill
              label={<Term id="creditRating">Ihr Aufschlag</Term>}
              value={`+${creditSpreadPct.toFixed(2)} %`}
              tone="accent"
            />
            <StatPill
              label="Schuldenstand"
              value={formatCurrency(totalDebtUsd, { compact: true })}
              tone={totalDebtUsd > 0 ? 'warn' : 'good'}
            />
          </div>

          {playerCompany.insolvencyQuarters > 0 && (
            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] p-3 font-ui text-xs text-[var(--status-red-text)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Insolvenzwarnung ({playerCompany.insolvencyQuarters}/3 Quartale):</strong>{' '}
                Zahlen Sie den Notkredit zurück und machen Sie wieder Gewinn. Nach 3 Quartalen ist
                die Firma sonst bankrott.
              </span>
            </div>
          )}

          {/* Existing Loans */}
          <EraCard
            title="Laufende Kredite"
          >
            <div className="mb-3 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
              <img
                src={`${import.meta.env.BASE_URL}events/bank_loan.webp`}
                alt="Bankfinanzierung & Kredite"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="mx-auto block h-auto max-h-48 w-full object-contain sm:max-h-56"
              />
            </div>
            {playerCompany.loans.length === 0 ? (
              <p className="font-ui text-xs text-[var(--text-muted)]">
                Ihr Unternehmen ist aktuell schuldenfrei.
              </p>
            ) : (
              <div className="space-y-3">
                {playerCompany.loans.map((loan) => {
                  const maxRepay = Math.min(
                    loan.remainingUsd,
                    Math.max(0, playerCompany.cashUsd)
                  );
                  const draftRepay = Math.min(
                    maxRepay,
                    repayDrafts[loan.id] ?? Math.min(maxRepay, Math.round(loan.remainingUsd * 0.5))
                  );
                  const queuedRepay = pendingRepays.find(
                    (p) => p.cmd.payload.loanId === loan.id
                  );

                  return (
                    <div
                      key={loan.id}
                      className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <TrafficBadge
                          status={loan.type === 'emergency_overdraft' ? 'red' : 'yellow'}
                          label={LOAN_TYPE_LABELS[loan.type]}
                          size="sm"
                        />
                        <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                          Rest: {formatCurrency(loan.remainingUsd)} / {formatCurrency(loan.principalUsd)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
                        <span>
                          Zins:{' '}
                          <strong className="font-mono-num">
                            {loan.annualRatePct.toFixed(2)}%
                          </strong>
                        </span>
                        <span>
                          Laufzeit:{' '}
                          <strong className="font-mono-num">{loan.quartersRemaining} Q</strong>
                        </span>
                        <span>
                          Rate:{' '}
                          <strong className="font-mono-num">
                            {formatCurrency(loan.quarterlyPaymentUsd)} pro Quartal
                          </strong>
                        </span>
                      </div>

                      {queuedRepay ? (
                        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-2 text-xs font-ui text-[var(--status-green-text)]">
                          <span>
                            Sondertilgung vorgemerkt:{' '}
                            <strong className="font-mono-num">
                              {formatCurrency(queuedRepay.cmd.payload.amountUsd)}
                            </strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => removePendingCommand(queuedRepay.index)}
                            className="era-btn era-btn-secondary px-2.5 py-1 text-xs"
                          >
                            <X className="h-3.5 w-3.5" />
                            <span>Stornieren</span>
                          </button>
                        </div>
                      ) : maxRepay > 0 ? (
                        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2">
                          <SliderField
                            label="Sondertilgung"
                            value={draftRepay}
                            min={0}
                            max={maxRepay}
                            step={Math.max(100, Math.round(maxRepay / 20))}
                            formatValue={(v) => formatCurrency(v)}
                            onChange={(val) =>
                              setRepayDrafts((prev) => ({ ...prev, [loan.id]: val }))
                            }
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {[0.25, 0.5, 1].map((ratio) => (
                              <button
                                key={ratio}
                                type="button"
                                onClick={() =>
                                  setRepayDrafts((prev) => ({
                                    ...prev,
                                    [loan.id]: Math.round(maxRepay * ratio),
                                  }))
                                }
                                className="min-h-[44px] flex-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono-num text-xs font-semibold text-[var(--text-primary)]"
                              >
                                {ratio === 1 ? 'Voll' : `${ratio * 100}%`}
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={draftRepay <= 0}
                              onClick={() =>
                                upsertCommand(
                                  (c) =>
                                    c.type === 'repayLoan' && c.payload.loanId === loan.id,
                                  {
                                    type: 'repayLoan',
                                    payload: { loanId: loan.id, amountUsd: draftRepay },
                                  }
                                )
                              }
                              className="era-btn era-btn-primary text-xs"
                            >
                              Tilgung vormerken
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="font-ui text-[11px] text-[var(--text-muted)]">
                          Keine Barreserve für Sondertilgung verfügbar.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </EraCard>

          {/* Pending New Loans */}
          {pendingLoans.length > 0 && (
            <div className="space-y-2">
              {pendingLoans.map(({ cmd, index }) => (
                <div
                  key={`pending-loan-${index}`}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 text-xs font-ui text-[var(--status-yellow-text)]"
                >
                  <span>
                    Vorgemerkte Aufnahme ({LOAN_TYPE_LABELS[cmd.payload.loanType]}):{' '}
                    <strong className="font-mono-num">
                      {formatCurrency(cmd.payload.principalUsd)}
                    </strong>{' '}
                    über {cmd.payload.termQuarters} Q
                  </span>
                  <button
                    type="button"
                    onClick={() => removePendingCommand(index)}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--status-yellow-border)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    aria-label="Kreditaufnahme stornieren"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Take New Loan / Bond */}
          <EraCard
            title="Neukredit oder Anleihe aufnehmen"
            subtitle={
              availableCreditUsd >= MIN_LOAN_USD
                ? `Die Bank leiht Ihnen noch bis zu ${formatCurrency(availableCreditUsd)}`
                : 'Die Bank leiht Ihnen derzeit nichts mehr'
            }
          >
            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { type: 'bank_loan' as const, label: 'Bankdarlehen' },
                    { type: 'bond' as const, label: 'Anleihe, 0,45 % teurer' },
                  ]
                ).map((opt) => (
                  <button
                    key={opt.type}
                    type="button"
                    onClick={() => setLoanType(opt.type)}
                    className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-2 font-ui text-xs font-semibold ${
                      loanType === opt.type
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <SliderField
                label="Kreditsumme"
                value={cappedLoanUsd}
                min={MIN_LOAN_USD}
                max={Math.max(MIN_LOAN_USD, availableCreditUsd)}
                step={5000}
                formatValue={(v) => formatCurrency(v)}
                leftLabel={formatCurrency(MIN_LOAN_USD)}
                rightLabel={formatCurrency(Math.max(MIN_LOAN_USD, availableCreditUsd))}
                disabled={availableCreditUsd < MIN_LOAN_USD}
                onChange={setLoanPrincipal}
              />

              <div>
                <div className="font-ui mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  Laufzeit in Quartalen
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[8, 12, 16, 24, 32].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setLoanTerm(q)}
                      className={`min-h-[44px] rounded-[var(--radius-control)] border font-mono-num text-xs font-semibold ${
                        loanTerm === q
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-ui space-y-1">
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Zins pro Jahr:</span>
                  <strong className="font-mono-num text-[var(--text-primary)]">
                    {estAnnualRatePct.toFixed(2)} %
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Rate pro Quartal, etwa:</span>
                  <strong className="font-mono-num text-[var(--accent-text)]">
                    {formatCurrency(estQuarterlyPayment)}
                  </strong>
                </div>
              </div>

              <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                Ihr <Term id="creditLine" /> beträgt {formatCurrency(creditLimitUsd)}, davon sind{' '}
                {formatCurrency(Math.max(0, creditLimitUsd - availableCreditUsd))} genutzt oder
                eingeplant.
              </p>

              <button
                type="button"
                disabled={availableCreditUsd < MIN_LOAN_USD}
                onClick={() =>
                  queueCommand({
                    type: 'takeLoan',
                    payload: {
                      loanType,
                      principalUsd: cappedLoanUsd,
                      termQuarters: loanTerm,
                    },
                  })
                }
                className="era-btn era-btn-primary w-full text-sm"
              >
                <Landmark className="h-4 w-4" />
                <span>
                  {loanType === 'bond' ? 'Anleihe begeben' : 'Darlehen aufnehmen'} (
                  {formatCurrency(cappedLoanUsd)})
                </span>
              </button>
            </div>
          </EraCard>
        </div>
      )}

      {/* ==================== SUBTAB 3: ABTEILUNGSLEITER ==================== */}
      {corpSubTab === 'managers' && (
        <div className="space-y-4">
          {/* Recent Manager Action Logs */}
          <EraCard
            collapsible
            title="Was Ihre Leitung zuletzt getan hat"
            subtitle={
              lastReport
                ? `${lastReport.managerActionLogs.length} ${lastReport.managerActionLogs.length === 1 ? 'Eintrag' : 'Einträge'} aus dem letzten Quartal`
                : 'Einträge gibt es ab dem nächsten Quartal'
            }
          >
            {!lastReport || lastReport.managerActionLogs.length === 0 ? (
              <p className="font-ui text-xs text-[var(--text-muted)]">
                Im letzten Quartal hat Ihre Leitung nichts von sich aus geändert.
              </p>
            ) : (
              <div className="space-y-1.5">
                {lastReport.managerActionLogs.slice(0, 12).map((log, idx) => (
                  <div
                    key={`${log.role}-${idx}`}
                    className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs font-ui"
                  >
                    <span className="shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[var(--accent-text)]">
                      {log.role === 'sales'
                        ? 'Vertrieb'
                        : log.role === 'production'
                          ? 'Prod.'
                          : log.role === 'rd'
                            ? 'Entwicklung'
                            : 'Finanz'}
                    </span>
                    <span className="text-[var(--text-primary)]">{log.message}</span>
                  </div>
                ))}
              </div>
            )}
          </EraCard>

          {/* All 4 Manager Roles */}
          {ROLE_META.map(({ role, title, subtitle }) => {
            const mgr = effectiveManagers[role];
            const currentArch = mgr ? MANAGER_MAP.get(mgr.archetypeId) : undefined;
            const roleCandidates = STATIC_DATASET.managers.filter((m) => m.role === role);

            return (
              <EraCard
                key={role}
                collapsible
                defaultOpen={Boolean(mgr)}
                title={title}
                subtitle={subtitle}
                headerRight={
                  mgr && currentArch ? (
                    <TrafficBadge
                      status={mgr.enabled ? 'green' : 'yellow'}
                      label={
                        mgr.enabled
                          ? `${TIER_LABELS[currentArch.tier]} · Aktiv`
                          : `${TIER_LABELS[currentArch.tier]} · Pausiert`
                      }
                      size="sm"
                    />
                  ) : (
                    <TrafficBadge status="yellow" label="Unbesetzt" size="sm" />
                  )
                }
              >
                <div className="space-y-3">
                  {mgr && currentArch ? (
                    <div className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-3 space-y-3">
                      <div className="flex items-start gap-3">
                        <img
                          src={`${import.meta.env.BASE_URL}managers/role_${role}.webp`}
                          alt={title}
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="h-16 w-16 shrink-0 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4] object-contain sm:h-20 sm:w-20"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-ui text-sm font-bold text-[var(--text-primary)]">
                            {currentArch.title}
                          </div>
                          <div className="font-ui text-xs text-[var(--text-secondary)]">
                            {currentArch.perkDescription}
                          </div>
                          <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                            Gehalt: {formatCurrency(currentArch.quarterlySalaryUsd)} / Quartal
                          </div>
                        </div>
                      </div>

                      {/* Active Toggle + Fire */}
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateManagerRules(role, !mgr.enabled, mgr.rules)
                          }
                          className="era-btn flex-1 justify-between text-xs"
                          style={
                            mgr.enabled
                              ? {
                                  backgroundColor: 'var(--status-green-bg)',
                                  borderColor: 'var(--status-green-border)',
                                  color: 'var(--status-green-text)',
                                  borderWidth: '1px',
                                }
                              : {
                                  backgroundColor: 'var(--bg-subtle)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                  borderWidth: '1px',
                                }
                          }
                        >
                          <span>{mgr.enabled ? 'Entscheidet selbst mit' : 'Entscheidet nichts selbst'}</span>
                          <span className="font-mono-num font-bold">
                            {mgr.enabled ? 'An' : 'Aus'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            upsertCommand(
                              (c) => c.type === 'hireManager' && MANAGER_MAP.get(c.payload.archetypeId)?.role === role,
                              null
                            );
                            upsertCommand(
                              (c) => c.type === 'fireManager' && c.payload.role === role,
                              { type: 'fireManager', payload: { role } }
                            );
                          }}
                          className="era-btn era-btn-secondary text-xs"
                        >
                          <UserX className="h-4 w-4" />
                          <span>Entlassen</span>
                        </button>
                      </div>

                      {/* Role-Specific Rule Configuration */}
                      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                        <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Regeln (Ihre eigenen Entscheidungen gehen vor)
                        </div>

                        {role === 'sales' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  autoPriceEnabled: !Boolean(mgr.rules.autoPriceEnabled),
                                })
                              }
                              className="era-btn era-btn-secondary w-full justify-between text-xs"
                            >
                              <span>Automatische Preisanpassung</span>
                              <span className="font-mono-num font-bold">
                                {Boolean(mgr.rules.autoPriceEnabled) ? 'EIN' : 'AUS'}
                              </span>
                            </button>

                            <SliderField
                              label="Zielmarge"
                              value={Number(mgr.rules.minTargetMarginPct ?? 14)}
                              min={5}
                              max={40}
                              step={1}
                              unit=" %"
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  minTargetMarginPct: val,
                                })
                              }
                            />

                            <SliderField
                              label="Räumungsrabatt-Schwelle (Lageralter)"
                              value={Number(mgr.rules.clearanceDiscountThresholdQuarters ?? 2)}
                              min={1}
                              max={6}
                              step={1}
                              unit=" Q"
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  clearanceDiscountThresholdQuarters: val,
                                })
                              }
                            />
                          </>
                        )}

                        {role === 'production' && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  autoAdjustVolume: !(mgr.rules.autoAdjustVolume !== false),
                                })
                              }
                              className="era-btn era-btn-secondary w-full justify-between text-xs"
                            >
                              <span>Stückzahl automatisch anpassen</span>
                              <span className="font-mono-num font-bold">
                                {mgr.rules.autoAdjustVolume !== false ? 'EIN' : 'AUS'}
                              </span>
                            </button>

                            <SliderField
                              label="Produktionspuffer"
                              value={Number(mgr.rules.safetyBufferPct ?? 15)}
                              min={0}
                              max={50}
                              step={5}
                              unit=" %"
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  safetyBufferPct: val,
                                })
                              }
                            />

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  autoOptimizeExportRouting: !(
                                    mgr.rules.autoOptimizeExportRouting !== false
                                  ),
                                })
                              }
                              className="era-btn era-btn-secondary w-full justify-between text-xs"
                            >
                              <span>Export-Routing optimieren</span>
                              <span className="font-mono-num font-bold">
                                {mgr.rules.autoOptimizeExportRouting !== false ? 'EIN' : 'AUS'}
                              </span>
                            </button>
                          </>
                        )}

                        {role === 'rd' && (
                          <>
                            <div>
                              <div className="font-ui mb-1.5 text-xs font-semibold text-[var(--text-primary)]">
                                Schwerpunkt der Entwicklung
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {(
                                  [
                                    { key: 'balanced', label: 'Ausgewogen' },
                                    { key: 'patents', label: 'Patente' },
                                    { key: 'quality', label: 'Qualität' },
                                  ] as const
                                ).map((opt) => {
                                  const active =
                                    String(mgr.rules.rdFocus ?? 'balanced') === opt.key;
                                  return (
                                    <button
                                      key={opt.key}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateManagerRules(role, mgr.enabled, {
                                          ...mgr.rules,
                                          rdFocus: opt.key,
                                        })
                                      }
                                      className={`min-h-[44px] rounded-[var(--radius-control)] border px-2 font-ui text-xs font-semibold ${
                                        active
                                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                      }`}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <SliderField
                              label="Vorwarnzeit neue Gesetze"
                              value={Number(mgr.rules.warnUpcomingRegulationsQuarters ?? 5)}
                              min={2}
                              max={10}
                              step={1}
                              unit=" Q"
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  warnUpcomingRegulationsQuarters: val,
                                })
                              }
                            />

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  autoDraftComplianceFacelift: !Boolean(
                                    mgr.rules.autoDraftComplianceFacelift
                                  ),
                                })
                              }
                              className="era-btn era-btn-secondary w-full justify-between text-xs"
                            >
                              <span>Modelle automatisch an neue Gesetze anpassen</span>
                              <span className="font-mono-num font-bold">
                                {Boolean(mgr.rules.autoDraftComplianceFacelift) ? 'EIN' : 'AUS'}
                              </span>
                            </button>
                          </>
                        )}

                        {role === 'finance' && (
                          <>
                            <SliderField
                              label="Eiserne Geldreserve"
                              value={Number(mgr.rules.minCashReserveUsd ?? 20000)}
                              min={5000}
                              max={150000}
                              step={5000}
                              formatValue={(v) => formatCurrency(v)}
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  minCashReserveUsd: val,
                                })
                              }
                            />

                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  autoRepayHighInterestLoans: !(
                                    mgr.rules.autoRepayHighInterestLoans !== false
                                  ),
                                })
                              }
                              className="era-btn era-btn-secondary w-full justify-between text-xs"
                            >
                              <span>Teure Kredite bei Überschuss tilgen</span>
                              <span className="font-mono-num font-bold">
                                {mgr.rules.autoRepayHighInterestLoans !== false ? 'EIN' : 'AUS'}
                              </span>
                            </button>

                            <SliderField
                              label="Runway-Warnschwelle"
                              value={Number(mgr.rules.warnLowRunwayQuarters ?? 3)}
                              min={1}
                              max={8}
                              step={1}
                              unit=" Q"
                              onChange={(val) =>
                                handleUpdateManagerRules(role, mgr.enabled, {
                                  ...mgr.rules,
                                  warnLowRunwayQuarters: val,
                                })
                              }
                            />
                          </>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5">
                      <img
                        src={`${import.meta.env.BASE_URL}managers/role_${role}.webp`}
                        alt={title}
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="h-14 w-14 shrink-0 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4] object-contain sm:h-16 sm:w-16"
                      />
                      <div className="font-ui text-xs text-[var(--text-secondary)]">
                        Posten aktuell unbesetzt. Wähle unten einen passenden Kandidaten, um diesen Bereich zu automatisieren.
                      </div>
                    </div>
                  )}

                  {/* Hire / Promote Candidates */}
                  <div className="space-y-2">
                    <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                      {mgr ? 'Beförderung / Umbesetzung' : 'Kandidaten einstellen'}
                    </div>
                    {roleCandidates.map((cand) => {
                      const isCurrent = mgr?.archetypeId === cand.id;
                      const unlocked = cand.availableFromYear <= gameState.date.year;

                      return (
                        <div
                          key={cand.id}
                          className={`flex flex-col gap-2 rounded-[var(--radius-control)] border p-2.5 sm:flex-row sm:items-center sm:justify-between ${
                            isCurrent
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                                {cand.title}
                              </span>
                              <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--text-secondary)]">
                                {TIER_LABELS[cand.tier]}
                              </span>
                              {!unlocked && (
                                <span className="rounded bg-[var(--status-yellow-bg)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--status-yellow-text)]">
                                  ab {cand.availableFromYear}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 font-ui text-[11px] text-[var(--text-secondary)]">
                              {cand.perkDescription}
                            </p>
                            <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                              {formatCurrency(cand.quarterlySalaryUsd)} / Quartal
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isCurrent || !unlocked}
                            onClick={() => {
                              upsertCommand(
                                (c) => c.type === 'fireManager' && c.payload.role === role,
                                null
                              );
                              upsertCommand(
                                (c) =>
                                  c.type === 'hireManager' &&
                                  MANAGER_MAP.get(c.payload.archetypeId)?.role === role,
                                { type: 'hireManager', payload: { archetypeId: cand.id } }
                              );
                            }}
                            className="era-btn era-btn-primary shrink-0 text-xs"
                          >
                            <UserCheck className="h-4 w-4" />
                            <span>
                              {isCurrent ? 'Aktiv' : mgr ? 'Befördern' : 'Einstellen'}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </EraCard>
            );
          })}
        </div>
      )}

      {/* ==================== SUBTAB 4: SYSTEM & NAMEN ==================== */}
      {corpSubTab === 'settings' && (
        <div className="space-y-4">
          {saveFeedback && (
            <div
              role="status"
              style={{
                backgroundColor:
                  saveFeedback.tone === 'good'
                    ? 'var(--status-green-bg)'
                    : 'var(--status-red-bg)',
                borderColor:
                  saveFeedback.tone === 'good'
                    ? 'var(--status-green-border)'
                    : 'var(--status-red-border)',
                color:
                  saveFeedback.tone === 'good'
                    ? 'var(--status-green-text)'
                    : 'var(--status-red-text)',
              }}
              className="rounded-[var(--radius-control)] border px-3 py-2 font-ui text-xs font-semibold"
            >
              {saveFeedback.text}
            </div>
          )}

          {/* Active Era & Theme Info */}
          <EraCard
            title="Aktives Epochen-Theme & Spielinfo"
            subtitle="Visuelles Design passt sich automatisch an das historische Jahrzehnt an"
          >
            <div className="grid grid-cols-2 gap-2">
              <StatPill label="Epoche" value={currentEra.name} tone="accent" />
              <StatPill
                label="Theme-ID"
                value={`era-${currentEra.themeId}`}
                icon={<Palette className="h-3 w-3" />}
              />
              <StatPill
                label="Zeitraum"
                value={`${currentEra.startYear}–${currentEra.endYear}`}
              />
              <StatPill
                label="Schwierigkeit"
                value={DIFFICULTY_LABELS[gameState.difficulty] ?? gameState.difficulty}
              />
            </div>
          </EraCard>

          {/* Name-Pack Selector & Editor Trigger */}
          <EraCard
            title="Namen der Marken und Zulieferer"
            subtitle="Benennen Sie Rivalen, Zulieferer und Regionen nach Wunsch um"
          >
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="active-namepack-select"
                  className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Aktives Namenspaket
                </label>
                <select
                  id="active-namepack-select"
                  value={activePack.packId}
                  onChange={(e) => void selectPack(e.target.value)}
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 py-2 font-ui text-sm text-[var(--text-primary)]"
                >
                  {savedPacks.map((pack) => (
                    <option key={pack.packId} value={pack.packId}>
                      {pack.packName} (v{pack.version} · {pack.author})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setNamePackEditorOpen(true)}
                className="era-btn era-btn-primary w-full text-sm"
              >
                <Building2 className="h-4 w-4" />
                <span>Namen bearbeiten</span>
              </button>
            </div>
          </EraCard>

          {/* New Game */}
          <EraCard
            title="Neues Spiel"
            subtitle="Ihre Spielstände bleiben erhalten"
          >
            <button
              type="button"
              onClick={() => setConfirmNewGameOpen(true)}
              className="era-btn era-btn-secondary w-full text-sm"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Neues Spiel starten</span>
            </button>
          </EraCard>

          {/* Save Slots & JSON Export / Import */}
          <EraCard
            title="Spielstände"
            subtitle="Automatisch auf diesem Gerät gesichert. Zur Sicherheit als Datei speichern."
            headerRight={
              <button
                type="button"
                onClick={() => void handleManualSave()}
                className="era-btn era-btn-secondary px-3 py-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Jetzt sichern</span>
              </button>
            }
          >
            <div className="space-y-3">
              {/* JSON Import Panel Toggle */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportJson((p) => !p)}
                  className="era-btn era-btn-secondary flex-1 text-xs"
                >
                  <Upload className="h-4 w-4" />
                  <span>Aus Datei laden</span>
                </button>
                <button
                  type="button"
                  onClick={() => void refreshSaves()}
                  className="era-btn era-btn-secondary text-xs"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>Aktualisieren</span>
                </button>
              </div>

              {showImportJson && (
                <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                      Gesicherter Spielstand
                    </span>
                    <button
                      type="button"
                      onClick={() => saveFileInputRef.current?.click()}
                      className="era-btn era-btn-secondary px-3 py-1.5 text-xs"
                    >
                      <FileJson className="h-4 w-4" />
                      <span>Datei wählen</span>
                    </button>
                    <input
                      ref={saveFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      onChange={(e) => void handleImportSaveFile(e)}
                      className="hidden"
                    />
                  </div>
                  <textarea
                    rows={4}
                    value={importJsonText}
                    onChange={(e) => setImportJsonText(e.target.value)}
                    placeholder='{"format":"automagnat-save-bundle","version":1,...}'
                    className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono-num text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleImportSaveText()}
                    className="era-btn era-btn-primary w-full text-xs"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Spielstand laden</span>
                  </button>
                </div>
              )}

              {/* Saves List */}
              {loadingSaves ? (
                <p className="font-ui text-xs text-[var(--text-muted)]">
                  Lade Spielstände...
                </p>
              ) : saves.length === 0 ? (
                <p className="font-ui text-xs text-[var(--text-muted)]">
                  Keine gespeicherten Spielstände vorhanden.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {saves.map((slot) => {
                    const isCurrent = slot.id === currentSaveId;
                    const updatedLabel = new Intl.DateTimeFormat('de-DE', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(slot.updatedAt));

                    return (
                      <div
                        key={slot.id}
                        className={`rounded-[var(--radius-control)] border p-3 space-y-2 ${
                          isCurrent
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-ui text-sm font-bold text-[var(--text-primary)] truncate">
                                {slot.companyName}
                              </span>
                              {isCurrent && (
                                <TrafficBadge status="green" label="Aktiv" size="sm" />
                              )}
                            </div>
                            <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                              {slot.year} Q{slot.quarter}
                              {slot.cashUsd !== undefined
                                ? ` · ${formatCurrency(slot.cashUsd, { compact: true })}`
                                : ''}
                              {slot.difficulty ? ` · ${slot.difficulty}` : ''}
                            </div>
                            <div className="font-ui text-[10px] text-[var(--text-muted)]">
                              Gespeichert: {updatedLabel}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleLoadSaveSlot(slot)}
                            className="era-btn era-btn-primary flex-1 text-xs"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>Laden</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleExportSave(slot.id)}
                            className="era-btn era-btn-secondary text-xs"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>Export</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSave(slot.id)}
                            className="era-btn era-btn-secondary text-xs"
                            style={
                              confirmDeleteSaveId === slot.id
                                ? {
                                    backgroundColor: 'var(--status-red-bg)',
                                    borderColor: 'var(--status-red-border)',
                                    color: 'var(--status-red-text)',
                                  }
                                : undefined
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>
                              {confirmDeleteSaveId === slot.id ? 'Wirklich?' : 'Löschen'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </EraCard>
        </div>
      )}

      {/* Name Pack Editor Bottom Sheet */}
      <NamePackEditor
        open={namePackEditorOpen}
        onOpenChange={setNamePackEditorOpen}
      />

      {/* Confirm Start New Game Sheet */}
      <BottomSheet
        open={confirmNewGameOpen}
        onOpenChange={setConfirmNewGameOpen}
        title="Neues Spiel starten?"
        subtitle="Sie wechseln zum Gründungs-Assistenten"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setConfirmNewGameOpen(false)}
              className="era-btn era-btn-secondary flex-1 text-sm"
            >
              Abbrechen
            </button>
            <button
              type="button"
              onClick={handleConfirmStartNewGame}
              className="era-btn era-btn-primary flex-1 text-sm"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Zum Assistenten</span>
            </button>
          </div>
        }
      >
        <p className="font-ui text-sm text-[var(--text-secondary)]">
          Ihr aktueller Spielstand bleibt auf diesem Gerät gespeichert und kann jederzeit unter{' '}
          <strong>Konzern → System</strong> wieder geladen werden. Möchten Sie jetzt eine neue
          Automobil-Dynastie gründen?
        </p>
      </BottomSheet>
    </div>
  );
};
