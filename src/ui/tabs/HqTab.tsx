import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  FileText,
  Flag,
  Flame,
  Gavel,
  Globe2,
  Info,
  Newspaper,
  Scale,
  ShieldCheck,
  Sparkles,
  Trash2,
  Trophy,
  Wrench,
} from 'lucide-react';
import {
  EVENT_MAP,
  MANAGER_MAP,
  MARKETING_CAMPAIGN_TYPES,
  REGION_MAP,
  REGULATION_MAP,
  SKILL_MAP,
  STAFF_DEPARTMENT_MAP,
  STAFF_TIER_CONFIGS,
  SUPPLIER_MAP,
  TECH_MAP,
} from '../../data/index';
import { FACTORY_TIERS } from '../../engine/initGame';
import { getPlannedUnits, isPlantOrderCommand } from '../../engine/productionLines';
import { CREDIT_TERMS } from '../../engine/modules/carFinance';
import {
  RACE_EFFORTS,
  RACE_KINDS,
  canRace,
  computeRaceCostUsd,
  getRace,
} from '../../engine/modules/motorsport';
import type { PlayerCommand } from '../../engine/types/commands';
import type { ImageAxis } from '../../engine/types/dataSchemas';
import type { GameState } from '../../engine/types/gameState';
import { resolveRegionName, resolveSupplierName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore } from '../../store/useUiStore';
import { Term } from '../components/Term';
import { EraCard, StatPill, TrafficBadge, formatCurrency, formatNumber } from '../components/UiPrimitives';
import { goToTarget } from '../lib/navigation';
import { findPlanned } from '../lib/planCommand';
import { countOpenSkills, getPlannedSkillIds, getPlannedTechIds } from '../lib/researchPlanView';
import { explainModelSales } from '../lib/salesReasons';

const MAX_VISIBLE_TASKS = 3;

interface SmartWarning {
  id: string;
  severity: 'red' | 'yellow' | 'info';
  title: string;
  detail: string;
  actionLabel: string;
  onAction: () => void;
}

const IMAGE_AXES_META: Array<{
  key: ImageAxis;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'prestige', label: 'Prestige', hint: 'Oberklasse & Markenruf', icon: Award },
  { key: 'sportiness', label: 'Sportlichkeit', hint: 'Leistung & Fahrdynamik', icon: Flame },
  { key: 'reliability', label: 'Zuverlässigkeit', hint: 'Haltbarkeit & Qualität', icon: ShieldCheck },
  { key: 'innovation', label: 'Innovation', hint: 'Technik & Patente', icon: Sparkles },
];

function describePlan(names: string[]): string {
  return names.length > 0 ? names.join(', ') : 'Plan leer, der Fortschritt bleibt erhalten';
}

function describePendingCommand(
  cmd: PlayerCommand,
  state: GameState,
  regionNameFn: (id: string) => string,
  supplierNameFn: (id: string, fallback: string) => string
): { title: string; detail: string } {
  const findModelName = (id: string | null) =>
    id ? state.playerCompany.models.find((m) => m.id === id)?.name ?? id : 'Keins';
  const findFactoryName = (id: string) =>
    state.playerCompany.factories.find((f) => f.id === id)?.name ?? id;

  switch (cmd.type) {
    case 'startComponentRd':
      return {
        title: `Bauteil entwickeln: ${cmd.payload.name}`,
        detail:
          cmd.payload.type === 'engine'
            ? 'Neuer Motor'
            : cmd.payload.type === 'transmission'
              ? 'Neues Getriebe'
              : 'Neues Fahrgestell',
      };
    case 'buySupplierComponent': {
      const sup = SUPPLIER_MAP.get(cmd.payload.supplierId);
      const offering = sup?.catalogOfferings.find(
        (o) => o.offeringId === cmd.payload.offeringId
      );
      const supName = supplierNameFn(
        cmd.payload.supplierId,
        sup?.defaultName ?? cmd.payload.supplierId
      );
      return {
        title: `Zulieferer-Kauf: ${cmd.payload.customName || offering?.name || cmd.payload.offeringId}`,
        detail: `${supName}${offering ? ` · ${formatCurrency(offering.unitPriceUsd)} pro Stück.` : ''}`,
      };
    }
    case 'startModelDesign':
      return {
        title: `Neues Modell: ${cmd.payload.name}`,
        detail: `Startpreis ${formatCurrency(cmd.payload.initialPriceUsd)} · ${cmd.payload.enabledRegionIds.length} Märkte`,
      };
    case 'startFacelift':
      return {
        title: `Überarbeitung: ${findModelName(cmd.payload.modelId)}`,
        detail: 'Das bisherige Auto wird solange weiter gebaut',
      };
    case 'createModelVariant':
      return {
        title: `Modellvariante: ${cmd.payload.name || cmd.payload.variantLabel}`,
        detail: `Basis: ${findModelName(cmd.payload.parentModelId)}`,
      };
    case 'discontinueModel':
      return {
        title: `Modell einstellen: ${findModelName(cmd.payload.modelId)}`,
        detail: 'Produktion & Vertrieb werden beendet',
      };
    case 'setModelPrice':
      return {
        title: `Preisänderung: ${findModelName(cmd.payload.modelId)}`,
        detail: `${regionNameFn(cmd.payload.regionId)}: ${formatCurrency(cmd.payload.priceUsd)}`,
      };
    case 'setModelGlobalPrice':
      return {
        title: `Preis ändern: ${findModelName(cmd.payload.modelId)}`,
        detail: `${formatCurrency(cmd.payload.priceUsd)} in allen Regionen`,
      };
    case 'toggleModelRegion':
      return {
        title: `Marktfreigabe: ${findModelName(cmd.payload.modelId)}`,
        detail: `${regionNameFn(cmd.payload.regionId)}: ${cmd.payload.enabled ? 'Aktiviert' : 'Deaktiviert'}`,
      };
    case 'setModelQaAndShortcut':
      return {
        title: `Qualitätsprüfung: ${findModelName(cmd.payload.modelId)}`,
        detail: `Prüfung ${Math.round(cmd.payload.qaLevel * 100)} %${cmd.payload.cutCornersActive ? ' · Spar-Risiko aktiv' : ''}`,
      };
    case 'toggleGrayAreaBypass': {
      const regName =
        REGULATION_MAP.get(cmd.payload.regulationId)?.name ?? cmd.payload.regulationId;
      return {
        title: `Grauzonen-Umgehung: ${findModelName(cmd.payload.modelId)}`,
        detail: `${regionNameFn(cmd.payload.regionId)} (${regName}): ${cmd.payload.enabled ? 'Aktivieren' : 'Deaktivieren'}`,
      };
    }
    case 'startModelCampaign': {
      const campLabel = MARKETING_CAMPAIGN_TYPES[cmd.payload.type]?.label ?? cmd.payload.type;
      return {
        title: `Kampagne: ${findModelName(cmd.payload.modelId)}`,
        detail: `${campLabel} · ${formatCurrency(cmd.payload.quarterlyBudgetUsd)}  pro Quartal (${cmd.payload.durationQuarters} Q)`,
      };
    }
    case 'cancelModelCampaign':
      return {
        title: 'Kampagne beenden',
        detail: 'Wird zum Quartalsende gestoppt',
      };
    case 'startTechResearch': {
      const tech = TECH_MAP.get(cmd.payload.techId);
      return {
        title: `Forschung starten: ${tech?.name ?? cmd.payload.techId}`,
        detail: 'Steht ganz vorn im Forschungsplan',
      };
    }
    case 'setTechQueue':
      return {
        title: 'Forschungsplan geändert',
        detail: describePlan(cmd.payload.techIds.map((id) => TECH_MAP.get(id)?.name ?? id)),
      };
    case 'unlockSkill':
      return {
        title: 'Lernplan ergänzt',
        detail: SKILL_MAP.get(cmd.payload.skillId)?.name ?? cmd.payload.skillId,
      };
    case 'setSkillQueue':
      return {
        title: 'Lernplan geändert',
        detail: describePlan(cmd.payload.skillIds.map((id) => SKILL_MAP.get(id)?.name ?? id)),
      };
    case 'setDepartmentStaffTier': {
      const dept = STAFF_DEPARTMENT_MAP.get(cmd.payload.departmentId);
      const cfg = STAFF_TIER_CONFIGS[cmd.payload.tier];
      return {
        title: `Personal anpassen: ${dept?.shortLabel ?? cmd.payload.departmentId}`,
        detail: `Stufe ${cmd.payload.tier} (${cfg?.label ?? ''})`,
      };
    }
    case 'setPatentPolicy': {
      const tech = TECH_MAP.get(cmd.payload.techId);
      const policyLabel =
        cmd.payload.policy === 'open_license'
          ? 'Offene Lizenz'
          : cmd.payload.policy === 'regional_exclusive'
            ? 'Regional exklusiv'
            : 'Exklusiv';
      return {
        title: `Patent-Richtlinie: ${tech?.name ?? cmd.payload.techId}`,
        detail: `${policyLabel} · Gebühr ${formatCurrency(cmd.payload.royaltyPerUnitUsd)} pro Auto`,
      };
    }
    case 'licensePatent': {
      const tech = TECH_MAP.get(cmd.payload.techId);
      return {
        title: `Patent lizenzieren: ${tech?.name ?? cmd.payload.techId}`,
        detail: 'Fremdlizenz erwerben',
      };
    }
    case 'buildFactory': {
      const tierCfg = FACTORY_TIERS[cmd.payload.tier];
      return {
        title: `Neubau Werk: ${cmd.payload.name}`,
        detail: `${regionNameFn(cmd.payload.regionId)} · ${tierCfg?.name ?? cmd.payload.tier} (${formatCurrency(tierCfg?.buildCostUsd ?? 0)})`,
      };
    }
    case 'upgradeFactory': {
      const tierCfg = FACTORY_TIERS[cmd.payload.targetTier];
      return {
        title: `Umrüstung: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `Neue Fertigung: ${tierCfg?.name ?? cmd.payload.targetTier}`,
      };
    }
    case 'expandFactory':
      return {
        title: `Neue Hallen: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: 'Verdoppelt das Werk, die Produktion läuft weiter',
      };
    case 'setFactoryShifts':
      return {
        title: `Schichten: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `Künftig ${cmd.payload.shifts} ${cmd.payload.shifts === 1 ? 'Schicht' : 'Schichten'}`,
      };
    case 'setFactoryOrders': {
      const { factoryId, orders } = cmd.payload;
      return {
        title: `Werksbelegung: ${findFactoryName(factoryId)}`,
        detail:
          orders.length > 0
            ? orders.map((o) => `${formatNumber(o.units)} × ${findModelName(o.modelId)}`).join(', ')
            : 'Leerlauf',
      };
    }
    case 'assignFactoryModel':
      return {
        title: `Werksbelegung: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `Modell: ${findModelName(cmd.payload.modelId)}`,
      };
    case 'setFactoryProduction':
      return {
        title: `Produktionsziel: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `${formatNumber(cmd.payload.targetUnits)} Autos pro Quartal`,
      };
    case 'setFactoryVariantSplit':
      return {
        title: `Varianten-Mix: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `${Object.keys(cmd.payload.splits).length} Varianten aufgeteilt`,
      };
    case 'setExportAllocations':
      return {
        title: `Export-Quote: ${findFactoryName(cmd.payload.factoryId)}`,
        detail: `${Object.keys(cmd.payload.allocations).length} Zielregionen verteilt`,
      };
    case 'takeLoan':
      return {
        title:
          cmd.payload.loanType === 'bond'
            ? 'Unternehmensanleihe begeben'
            : 'Bankkredit aufnehmen',
        detail: `${formatCurrency(cmd.payload.principalUsd)} auf ${cmd.payload.termQuarters} Quartale`,
      };
    case 'repayLoan':
      return {
        title: 'Kredit sondertilgen',
        detail: `Betrag: ${formatCurrency(cmd.payload.amountUsd)}`,
      };
    case 'setBudgets':
      return {
        title: 'Quartalsbudgets anpassen',
        detail: `Entwicklung ${formatCurrency(cmd.payload.rdBudgetUsd)} · Marketing ${formatCurrency(cmd.payload.marketingBudgetUsd)}`,
      };
    case 'hireManager': {
      const mgr = MANAGER_MAP.get(cmd.payload.archetypeId);
      return {
        title: `Leitung einstellen: ${mgr?.title ?? cmd.payload.archetypeId}`,
        detail: mgr ? `Gehalt ${formatCurrency(mgr.quarterlySalaryUsd)} pro Quartal` : 'Abteilungsleiter',
      };
    }
    case 'fireManager':
      return {
        title: `Abteilungsleiter entlassen`,
        detail: `Ressort: ${cmd.payload.role}`,
      };
    case 'updateManagerRules':
      return {
        title: `Leitungsregeln aktualisieren`,
        detail: `Ressort: ${cmd.payload.role} (${cmd.payload.enabled ? 'aktiv' : 'pausiert'})`,
      };
    case 'resolveBoardEvent':
      return {
        title: `Vorstandsbeschluss`,
        detail: cmd.payload.eventId,
      };
    case 'setRegionalDealerTier':
      return {
        title: `Händlernetz: ${regionNameFn(cmd.payload.regionId)}`,
        detail: `Stufe → ${cmd.payload.tier === 'none' ? 'Kein Vertrieb' : cmd.payload.tier === 'factory_direct' ? 'Werksverkauf' : cmd.payload.tier === 'capitals' ? 'Hauptstädte' : cmd.payload.tier === 'major_cities' ? 'Großstädte' : 'Kleinstädte'}`,
      };
    case 'setRegionalServiceLevel':
      return {
        title: `Werkstattnetz: ${regionNameFn(cmd.payload.regionId)}`,
        detail:
          cmd.payload.serviceLevel === 2
            ? 'Meister-Servicezentren'
            : cmd.payload.serviceLevel === 1
              ? 'Vertragswerkstätten'
              : 'Nur Verkauf (Basis)',
      };
    case 'setWarrantyPolicy':
      return {
        title: 'Garantie-Richtlinie anpassen',
        detail:
          cmd.payload.policy === 'statutory'
            ? 'Nur gesetzliche Gewährleistung'
            : cmd.payload.policy === 'extended_1y'
              ? '+1 Jahr Herstellergarantie'
              : cmd.payload.policy === 'extended_2y'
                ? '+2 Jahre Vollgarantie'
                : '+3 Jahre Premium-Garantie',
      };
    case 'startRegionalBrandCampaign':
      return {
        title: `Regional-Kampagne: ${regionNameFn(cmd.payload.regionId)}`,
        detail: `Fokus ${cmd.payload.focus} · ${formatCurrency(cmd.payload.quarterlyBudgetUsd)}  pro Quartal (${cmd.payload.durationQuarters} Q)`,
      };
    case 'setWorkforcePolicy':
      return {
        title: 'Belegschaft: neue Bedingungen',
        detail: `Lohn ${cmd.payload.wagePct} % des Üblichen, ${
          cmd.payload.hours === 'long' ? 'lange' : cmd.payload.hours === 'short' ? 'kurze' : 'übliche'
        } Arbeitswoche`,
      };
    case 'answerWageDemand':
      return {
        title: 'Antwort auf die Lohnforderung',
        detail:
          cmd.payload.answer === 'accept'
            ? 'Zustimmen'
            : cmd.payload.answer === 'compromise'
              ? 'Die Hälfte anbieten'
              : 'Ablehnen',
      };
    case 'setCarFinance':
      return {
        title: 'Ratenkauf ändern',
        detail:
          cmd.payload.mode === 'none'
            ? 'Nur Barzahlung'
            : cmd.payload.mode === 'bank'
              ? 'Über eine Partnerbank'
              : `Eigene Finanzgesellschaft, Bedingungen: ${CREDIT_TERMS[cmd.payload.terms].label}`,
      };
    case 'enterRace':
      return {
        title: `Rennen: ${findModelName(cmd.payload.modelId)}`,
        detail: `${RACE_EFFORTS[cmd.payload.effort].label} für ${formatCurrency(computeRaceCostUsd(cmd.payload.effort, state.date.year))}`,
      };
    case 'cancelRegionalBrandCampaign':
      return {
        title: 'Regional-Kampagne stoppen',
        detail: cmd.payload.campaignId,
      };
  }
}

export interface HqTabProps {
  onOpenGameOver?: () => void;
}

export const HqTab: React.FC<HqTabProps> = ({ onOpenGameOver }) => {
  const gameState = useGameStore((s) => s.gameState);
  const lastReport = useGameStore((s) => s.lastReport);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const clearPendingCommands = useGameStore((s) => s.clearPendingCommands);

  const activePack = useNamePackStore((s) => s.activePack);

  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setRdSubTab = useUiStore((s) => s.setRdSubTab);
  const setCorpSubTab = useUiStore((s) => s.setCorpSubTab);
  const setMarketsSubTab = useUiStore((s) => s.setMarketsSubTab);
  const setShowQuarterReportSheet = useUiStore((s) => s.setShowQuarterReportSheet);
  const setShowAnnualTop10Modal = useUiStore((s) => s.setShowAnnualTop10Modal);
  const setShowAutoFotoModal = useUiStore((s) => s.setShowAutoFotoModal);
  const setShowRaceSheet = useUiStore((s) => s.setShowRaceSheet);

  const [showAllTasks, setShowAllTasks] = useState(false);

  if (!gameState) return null;

  const { playerCompany, date, activeEvents, activeRegulations } = gameState;
  const resolveReg = (id: string) =>
    resolveRegionName(id, activePack, REGION_MAP.get(id)?.defaultName ?? id);
  const resolveSup = (id: string, fallback: string) =>
    resolveSupplierName(id, activePack, fallback);

  const totalDebtUsd = playerCompany.loans.reduce(
    (sum, loan) => sum + Math.max(0, loan.remainingUsd),
    0
  );
  const hasOverdraft = playerCompany.loans.some(
    (l) => l.type === 'emergency_overdraft' && l.remainingUsd > 0
  );

  const activeModels = playerCompany.models.filter((m) => m.status === 'active');
  const inRdModels = playerCompany.models.filter(
    (m) => m.status === 'in_rd' || m.status === 'facelift'
  );
  const activeFactories = playerCompany.factories.filter((f) => f.status === 'active');

  // Smart-Warnungen berechnen
  const warnings: SmartWarning[] = [];

  if (playerCompany.insolvencyQuarters > 0 || hasOverdraft) {
    warnings.push({
      id: 'warn-insolvency',
      severity: 'red',
      title:
        playerCompany.insolvencyQuarters > 0
          ? `Insolvenz-Countdown (${playerCompany.insolvencyQuarters}/3 Quartale)`
          : 'Teurer Notkredit aktiv',
      detail:
        'Sie brauchen schnell Geld: Preise und Stückzahl prüfen oder Ausgaben senken.',
      actionLabel: 'Kredite & Finanzen',
      onAction: () => {
        setCorpSubTab('loans');
        setActiveTab('corp');
      },
    });
  } else if (date.totalQuartersElapsed > 0 && playerCompany.lastQuarterProfitUsd < 0) {
    warnings.push({
      id: 'warn-neg-cashflow',
      severity: 'yellow',
      title: `Verlust im letzten Quartal (${formatCurrency(playerCompany.lastQuarterProfitUsd, { signed: true })})`,
      detail: 'Prüfen Sie Preis, Stückzahl und Ausgaben.',
      actionLabel: 'Finanzlage',
      onAction: () => {
        setCorpSubTab('finance');
        setActiveTab('corp');
      },
    });
  }

  const { wageDemand } = playerCompany;
  if (wageDemand && !findPlanned(pendingCommands, 'answerWageDemand')) {
    const plantName =
      playerCompany.factories.find((f) => f.id === wageDemand.factoryId)?.name ?? 'Ihr Werk';
    warnings.push({
      id: 'warn-wage-demand',
      severity: 'red',
      title: `${plantName}: Arbeiter fordern ${wageDemand.raisePct} % mehr Lohn`,
      detail: 'Antworten Sie noch in diesem Quartal, sonst droht ein Streik.',
      actionLabel: 'Antworten',
      onAction: () => goToTarget({ kind: 'production' }),
    });
  }

  const queuedModelDesign = pendingCommands.some((c) => c.type === 'startModelDesign');
  if (activeModels.length === 0) {
    if (inRdModels.length > 0 || queuedModelDesign) {
      warnings.push({
        id: 'warn-model-in-rd',
        severity: 'info',
        title: 'Erstes Fahrzeugmodell noch in Entwicklung',
        detail:
          'Solange kein Modell serienreif ist, fallen Werkskosten ohne Fahrzeugumsatz an.',
        actionLabel: 'Konstruktion',
        onAction: () => {
          setRdSubTab('models');
          setActiveTab('rd');
        },
      });
    } else {
      warnings.push({
        id: 'warn-no-model',
        severity: 'red',
        title: 'Kein aktives Fahrzeugmodell im Angebot',
        detail:
          'Sie brauchen Motor, Getriebe und Fahrgestell. Daraus wird Ihr erstes Modell.',
        actionLabel: 'Jetzt konstruieren',
        onAction: () => {
          setRdSubTab(
            playerCompany.components.length < 3 ? 'components' : 'models'
          );
          setActiveTab('rd');
        },
      });
    }
  }

  const idleFactories = activeFactories.filter((fac) => {
    const queuedAssign = pendingCommands.some(
      (c) =>
        isPlantOrderCommand(c) &&
        c.payload.factoryId === fac.id
    );
    if (queuedAssign) return false;
    return getPlannedUnits(fac) <= 0;
  });

  if (idleFactories.length > 0 && activeModels.length > 0) {
    warnings.push({
      id: 'warn-idle-factory',
      severity: 'yellow',
      title: `Werk im Leerlauf: ${idleFactories.map((f) => f.name).join(', ')}`,
      detail: `Sie zahlen ${formatCurrency(idleFactories.reduce((s, f) => s + f.fixedCostPerQuarterUsd, 0))} pro Quartal Fixkosten ohne Produktion.`,
      actionLabel: 'Produktion starten',
      onAction: () => setActiveTab('production'),
    });
  }

  // Regulierungs-Sperren & Strafen
  const bannedEntries: string[] = [];
  const penalizedEntries: string[] = [];
  for (const model of playerCompany.models) {
    if (model.status === 'discontinued') continue;
    for (const [regId, comp] of Object.entries(model.complianceByRegion)) {
      const relevant =
        Boolean(model.regionalSalesEnabled[regId]) ||
        regId === playerCompany.homeRegionId;
      if (!relevant) continue;
      if (comp.status === 'banned') {
        bannedEntries.push(`${model.name} in ${resolveReg(regId)}`);
      } else if (comp.status === 'penalized') {
        penalizedEntries.push(
          `${model.name} in ${resolveReg(regId)} (+${formatCurrency(comp.penaltyPerUnitUsd)} pro Auto)`
        );
      }
    }
  }

  if (bannedEntries.length > 0) {
    warnings.push({
      id: 'warn-reg-ban',
      severity: 'red',
      title: `Verkaufsverbot in ${bannedEntries.length} ${bannedEntries.length === 1 ? 'Fall' : 'Fällen'}`,
      detail: bannedEntries.slice(0, 3).join(' · '),
      actionLabel: 'Zulassung prüfen',
      onAction: () => goToTarget({ kind: 'markets' }),
    });
  } else if (penalizedEntries.length > 0) {
    warnings.push({
      id: 'warn-reg-penalty',
      severity: 'yellow',
      title: `Abgabe wegen neuer Gesetze (${penalizedEntries.length})`,
      detail: penalizedEntries.slice(0, 2).join(' · '),
      actionLabel: 'Details prüfen',
      onAction: () => setActiveTab('markets'),
    });
  }

  if (
    playerCompany.models.some((m) => m.status === 'active' && m.cutCornersActive) ||
    playerCompany.activeGrayAreaRisks.length > 0
  ) {
    warnings.push({
      id: 'warn-gray-risk',
      severity: 'yellow',
      title: 'Erhöhtes Rückruf- oder Skandalrisiko aktiv',
      detail:
        'Material-Sparmaßnahmen oder Grauzonen-Umgehungen können zu teuren Skandalen führen.',
      actionLabel: 'Modelle prüfen',
      onAction: () => {
        setRdSubTab('models');
        setActiveTab('rd');
      },
    });
  }

  // What held back sales last quarter is usually the most rewarding thing to change
  if (lastReport) {
    for (const summary of lastReport.modelSummaries) {
      const reason = explainModelSales(summary, gameState, resolveReg);
      if (!reason?.isProblem) continue;
      const alreadyListed = reason.action.target.kind === 'production' && idleFactories.length > 0;
      if (alreadyListed) continue;
      warnings.push({
        id: `sales-${summary.modelId}`,
        severity: 'yellow',
        title: `${summary.modelName}: ${reason.headline}`,
        detail: reason.reason,
        actionLabel: reason.action.label,
        onAction: () => goToTarget(reason.action.target),
      });
    }
  }

  const hasPlannedResearch = pendingCommands.some(
    (c) => c.type === 'startComponentRd'
  );
  const isDeveloping =
    getPlannedTechIds(gameState, pendingCommands).length > 0 ||
    inRdModels.length > 0 ||
    playerCompany.components.some((c) => c.status === 'in_rd') ||
    queuedModelDesign ||
    hasPlannedResearch;
  if (activeModels.length > 0 && !isDeveloping) {
    warnings.push({
      id: 'hint-research',
      severity: 'info',
      title: 'Ihre Entwickler haben nichts zu tun',
      detail: 'Neue Technik oder ein zweites Modell sichert die nächsten Jahre.',
      actionLabel: 'Technik erforschen',
      onAction: () => goToTarget({ kind: 'research' }),
    });
  }
  const plannedSkillIds = getPlannedSkillIds(gameState, pendingCommands);
  if (plannedSkillIds.length === 0 && countOpenSkills(gameState, plannedSkillIds) > 0) {
    warnings.push({
      id: 'hint-skills',
      severity: 'info',
      title: 'Ihre Firma lernt gerade nichts dazu',
      detail: `${playerCompany.skillPoints ?? 0} Kompetenzpunkte liegen ungenutzt. Legen Sie fest, was Ihre Leute als Nächstes lernen.`,
      actionLabel: 'Kompetenzen',
      onAction: () => goToTarget({ kind: 'skills' }),
    });
  }

  const race = getRace(playerCompany.homeRegionId, date.year, date.quarter);
  const raceEntry = findPlanned(pendingCommands, 'enterRace')?.payload;
  const canEnterRace = race !== null && !gameState.gameOver && playerCompany.models.some(canRace);

  const severityRank: Record<SmartWarning['severity'], number> = { red: 0, yellow: 1, info: 2 };
  // "You lost money" is only worth a slot when nothing more concrete explains it
  const hasConcreteCause = warnings.some(
    (w) => w.id !== 'warn-neg-cashflow' && (w.severity !== 'info' || w.id === 'warn-model-in-rd')
  );
  const tasks = warnings
    .filter((w) => w.id !== 'warn-neg-cashflow' || !hasConcreteCause)
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);
  const visibleTasks = showAllTasks ? tasks : tasks.slice(0, MAX_VISIBLE_TASKS);

  const announcedRegs = activeRegulations.filter((r) => r.status === 'announced');
  const effectiveRegs = activeRegulations.filter((r) => r.status === 'active');
  const hasTop10History = (gameState.annualTop10History?.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-3.5">
      <EraCard variant="accent">
        <div className="flex flex-col gap-2.5">
          <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
            <img
              src={`${import.meta.env.BASE_URL}hq/${
                date.year >= 1929
                  ? 'hq_1930s.webp'
                  : date.year >= 1914
                    ? 'hq_1920s.webp'
                    : 'hq_1900s.webp'
              }`}
              alt={`Firmenzentrale ${gameState.companyName}`}
              loading="lazy"
              onError={(e) => {
                const img = e.currentTarget;
                const fallback = `${import.meta.env.BASE_URL}hq/hq_1900s.webp`;
                if (img.src !== fallback && !img.src.endsWith('/hq/hq_1900s.webp')) {
                  img.src = fallback;
                } else {
                  img.style.display = 'none';
                }
              }}
              className="block h-auto w-full"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <StatPill
              label="Kasse"
              value={formatCurrency(playerCompany.cashUsd, { compact: true })}
              tone={playerCompany.cashUsd >= 20000 ? 'default' : 'warn'}
            />
            <StatPill
              label={<Term id="netResult">Zuletzt</Term>}
              value={
                date.totalQuartersElapsed === 0
                  ? 'Start'
                  : formatCurrency(playerCompany.lastQuarterProfitUsd, {
                      compact: true,
                      signed: true,
                    })
              }
              tone={
                date.totalQuartersElapsed === 0
                  ? 'default'
                  : playerCompany.lastQuarterProfitUsd >= 0
                    ? 'good'
                    : 'bad'
              }
            />
            <StatPill label="Verkauft" value={lastReport ? formatNumber(lastReport.unitsSold) : '–'} />
          </div>
          {gameState.gameOver && onOpenGameOver ? (
            <button
              type="button"
              onClick={onOpenGameOver}
              className="era-btn era-btn-primary w-full min-h-[52px] text-base shadow-sm"
            >
              <Award className="h-5 w-5 shrink-0" />
              <span>
                {gameState.gameOver.status === 'victory_1935'
                  ? 'Abschlussbilanz 1935 öffnen'
                  : 'Insolvenzbericht öffnen'}
              </span>
            </button>
          ) : (
            lastReport && (
              <button
                type="button"
                onClick={() => setShowQuarterReportSheet(true)}
                className="era-btn era-btn-secondary w-full text-xs"
              >
                <FileText className="h-4 w-4" />
                <span>Letzten Quartalsbericht öffnen</span>
              </button>
            )
          )}
        </div>
      </EraCard>

      {/* Smart-Warnungen */}
      {tasks.length === 0 && (
        <EraCard title="Das steht an">
          <p className="font-ui text-sm text-[var(--text-secondary)]">
            Alles läuft. Sie können das Quartal beenden oder etwas Neues anfangen.
          </p>
        </EraCard>
      )}
      {tasks.length > 0 && (
        <EraCard title="Das steht an" subtitle="Das Wichtigste zuerst">
          <div className="flex flex-col gap-2">
            {visibleTasks.map((w) => {
              const palette =
                w.severity === 'red'
                  ? {
                      bg: 'var(--status-red-bg)',
                      border: 'var(--status-red-border)',
                      text: 'var(--status-red-text)',
                      Icon: AlertOctagon,
                    }
                  : w.severity === 'yellow'
                    ? {
                        bg: 'var(--status-yellow-bg)',
                        border: 'var(--status-yellow-border)',
                        text: 'var(--status-yellow-text)',
                        Icon: AlertTriangle,
                      }
                    : {
                        bg: 'var(--bg-elevated)',
                        border: 'var(--border-subtle)',
                        text: 'var(--text-primary)',
                        Icon: Info,
                      };
              const IconComp = palette.Icon;

              return (
                <div
                  key={w.id}
                  style={{
                    backgroundColor: palette.bg,
                    borderColor: palette.border,
                    color: palette.text,
                  }}
                  className="flex flex-col gap-2 rounded-[var(--radius-control)] border p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    <IconComp className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-ui text-[13px] font-bold leading-snug">
                        {w.title}
                      </div>
                      <div className="font-ui mt-0.5 text-xs opacity-90 leading-snug">
                        {w.detail}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={w.onAction}
                    className="era-btn era-btn-secondary shrink-0 px-2.5 text-xs"
                  >
                    <span>{w.actionLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {tasks.length > MAX_VISIBLE_TASKS && (
              <button
                type="button"
                onClick={() => setShowAllTasks((v) => !v)}
                className="font-ui min-h-[44px] cursor-pointer text-xs font-semibold text-[var(--accent-text)] underline"
              >
                {showAllTasks
                  ? 'Nur das Wichtigste zeigen'
                  : `${tasks.length - MAX_VISIBLE_TASKS} weitere Hinweise zeigen`}
              </button>
            )}
          </div>
        </EraCard>
      )}

      {race && canEnterRace && (
        <button
          type="button"
          onClick={() => setShowRaceSheet(true)}
          className="era-card font-ui flex min-h-[52px] w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left"
        >
          <Flag className="h-5 w-5 shrink-0 text-[var(--accent-text)]" />
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] font-bold leading-tight text-[var(--text-primary)]">
              {race.name}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-[var(--text-secondary)]">
              {raceEntry
                ? `Gemeldet: ${RACE_EFFORTS[raceEntry.effort].label}`
                : `${RACE_KINDS[race.kind].label} in diesem Quartal, ab ${formatCurrency(computeRaceCostUsd('stock', date.year))}`}
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-[var(--accent-text)] underline">
            {raceEntry ? 'Ändern' : 'Teilnehmen'}
          </span>
        </button>
      )}

      {date.totalQuartersElapsed < 8 && activeModels.length === 0 && (
        <EraCard
          title="So kommen Sie zum ersten Auto"
          headerRight={<Wrench className="h-4 w-4 text-[var(--accent-text)]" />}
        >
          <ol className="font-ui flex list-decimal flex-col gap-2 pl-4 text-[13px] leading-snug text-[var(--text-secondary)]">
            <li>
              <strong>Bauteile:</strong> Entwickeln Sie unter Konstruktion einen Motor und ein
              Getriebe. Das Fahrgestell können Sie dort auch fertig einkaufen. Motoren und Getriebe
              bietet 1900 noch kein Zulieferer an.
            </li>
            <li>
              <strong>Modell:</strong> Sind die Teile fertig, setzen Sie daraus Ihr erstes Auto
              zusammen und legen den Preis fest.
            </li>
            <li>
              <strong>Werk:</strong> Weisen Sie das fertige Modell unter Produktion Ihrem Werk zu.
            </li>
            <li>
              <strong>Händler:</strong> Bauen Sie unter Märkte Ihr Händlernetz aus, damit genug
              Kunden Ihr Auto sehen.
            </li>
          </ol>
        </EraCard>
      )}

      {/* Vorgemerkte Befehle (mit Löschen-Button) */}
      {pendingCommands.length > 0 && (
      <EraCard
        collapsible
        title={`Geplante Entscheidungen (${pendingCommands.length})`}
        subtitle="Gelten, sobald Sie das Quartal beenden"
        headerRight={
            <button
              type="button"
              onClick={clearPendingCommands}
              className="era-btn era-btn-secondary px-2.5 text-xs"
            >
              <Trash2 className="h-3.5 w-3.5 text-[var(--status-red-text)]" />
              <span>Alle verwerfen</span>
            </button>
        }
      >
          <div className="flex flex-col gap-1.5">
            {pendingCommands.map((cmd, idx) => {
              const info = describePendingCommand(
                cmd,
                gameState,
                resolveReg,
                resolveSup
              );
              return (
                <div
                  key={`${cmd.type}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                      {info.title}
                    </div>
                    <div className="font-ui text-[11px] text-[var(--text-muted)] truncate">
                      {info.detail}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Befehl "${info.title}" löschen`}
                    onClick={() => removePendingCommand(idx)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--status-red-text)] active:scale-95 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
      </EraCard>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setMarketsSubTab('models');
            setActiveTab('markets');
          }}
          className="era-btn era-btn-secondary px-2.5 text-xs"
        >
          <Globe2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
          <span>Rivalen</span>
        </button>
        {hasTop10History ? (
          <button
            type="button"
            onClick={() => setShowAnnualTop10Modal(true)}
            className="era-btn era-btn-secondary px-2.5 text-xs"
          >
            <Trophy className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>Bestenliste</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowAutoFotoModal(true, 'tests')}
            className="era-btn era-btn-secondary px-2.5 text-xs"
          >
            <Newspaper className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>Auto Foto</span>
          </button>
        )}
      </div>

      {/* Kompakte Finanz-Kacheln */}
      <EraCard
        collapsible
        title="Kennzahlen"
        subtitle={`${formatCurrency(totalDebtUsd, { compact: true })} Schulden, ${playerCompany.factories.length} ${playerCompany.factories.length === 1 ? 'Werk' : 'Werke'}, ${activeModels.length} ${activeModels.length === 1 ? 'Modell' : 'Modelle'}`}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <StatPill
            label={<Term id="creditRating">Schulden / Bonität</Term>}
            value={`${formatCurrency(totalDebtUsd, { compact: true })} · ${Math.round(playerCompany.creditRatingScore)}`}
            tone={totalDebtUsd > 0 ? 'warn' : 'default'}
          />
          <StatPill
            label="Insgesamt verkauft"
            value={`${formatNumber(playerCompany.totalUnitsSold)}`}
          />
          <StatPill
            label="Entwicklung / Werbung"
            value={`${formatCurrency(playerCompany.rdBudgetUsd, { compact: true })} / ${formatCurrency(playerCompany.marketingBudgetUsd, { compact: true })}`}
          />
          <StatPill
            label="Modelle / Werke"
            value={`${activeModels.length} aktiv · ${activeFactories.length}/${playerCompany.factories.length}`}
            tone={activeModels.length > 0 ? 'accent' : 'warn'}
          />
        </div>
      </EraCard>

            <EraCard
        collapsible
        title="Markenbild"
        subtitle={`Ihre Werbung betont: ${
          IMAGE_AXES_META.find((a) => a.key === playerCompany.marketingFocus)?.label ??
          playerCompany.marketingFocus
        }`}
      >
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {IMAGE_AXES_META.map((axis) => {
            const Icon = axis.icon;
            const score = Math.round(playerCompany.globalImage[axis.key]);
            const isFocus = playerCompany.marketingFocus === axis.key;

            return (
              <div
                key={axis.key}
                className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                    <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                      {axis.label}
                    </span>
                    {isFocus && (
                      <span
                        style={{
                          backgroundColor: 'var(--accent-primary)',
                          color: 'var(--text-on-accent)',
                        }}
                        className="font-ui rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase"
                      >
                        Fokus
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                    {score}/100
                  </span>
                </div>

                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    style={{
                      width: `${Math.max(2, Math.min(100, score))}%`,
                      backgroundColor: isFocus
                        ? 'var(--accent-secondary)'
                        : 'var(--accent-primary)',
                    }}
                    className="h-full rounded-full transition-all duration-200"
                  />
                </div>
                <div className="font-ui mt-1 text-[10px] text-[var(--text-muted)]">
                  {axis.hint}
                </div>
              </div>
            );
          })}
        </div>
      </EraCard>

      {/* Aktive Welt-Events & Vorankündigungen neuer Gesetze */}
      <EraCard
        collapsible
        title="Weltlage und Gesetze"
        subtitle={`${activeEvents.length} ${activeEvents.length === 1 ? 'Ereignis' : 'Ereignisse'}, ${announcedRegs.length} angekündigte und ${effectiveRegs.length} geltende Gesetze`}
      >
        <div className="flex flex-col gap-3">
          {/* Aktive Events */}
          {activeEvents.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="font-ui text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Aktive Welt- & Branchenereignisse
              </div>
              {activeEvents.map((evt) => {
                const def = EVENT_MAP.get(evt.eventId);
                const remainingQ = Math.max(
                  1,
                  evt.expiresQuarter - date.totalQuartersElapsed
                );
                const scope =
                  evt.affectedRegionIds === 'global'
                    ? 'Weltweit'
                    : evt.affectedRegionIds.map(resolveReg).join(', ');
                return (
                  <div
                    key={evt.eventId}
                    className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display font-bold text-[var(--text-primary)]">
                        {def?.title ?? evt.eventId}
                      </span>
                      <span className="font-mono-num shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                        noch {remainingQ} Q
                      </span>
                    </div>
                    <div className="font-ui mt-0.5 text-[11px] text-[var(--text-muted)]">
                      Regionen: {scope}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Aktive Firmen-Modifikatoren durch Vorstandsbeschlüsse */}
          {playerCompany.activePlayerModifiers.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="font-ui text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Laufende Vorstandsbeschlüsse
              </div>
              {playerCompany.activePlayerModifiers.map((mod) => {
                const evtDef = EVENT_MAP.get(mod.sourceEventId);
                const choiceDef = evtDef?.choices.find((c) => c.id === mod.choiceId);
                const rem = Math.max(1, mod.expiresQuarter - date.totalQuartersElapsed);
                return (
                  <div
                    key={mod.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-ui font-semibold text-[var(--text-primary)] truncate">
                        {choiceDef?.label ?? mod.choiceId}
                      </div>
                      <div className="font-ui text-[11px] text-[var(--text-muted)] truncate">
                        {evtDef?.title ?? mod.sourceEventId}
                      </div>
                    </div>
                    <span className="font-mono-num shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-secondary)]">
                      {rem} Q
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Vorankündigungen neuer Gesetze */}
          {announcedRegs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="font-ui flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--status-yellow-text)]">
                <Gavel className="h-3.5 w-3.5" />
                <span>Vorankündigungen neuer Gesetze ({announcedRegs.length})</span>
              </div>
              {announcedRegs.map((regState) => {
                const reg = REGULATION_MAP.get(regState.regulationId);
                if (!reg) return null;
                return (
                  <div
                    key={reg.id}
                    style={{
                      backgroundColor: 'var(--status-yellow-bg)',
                      borderColor: 'var(--status-yellow-border)',
                      color: 'var(--status-yellow-text)',
                    }}
                    className="rounded-[var(--radius-control)] border p-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display font-bold">{reg.name}</span>
                      <span className="font-mono-num shrink-0 rounded border border-current px-1.5 py-0.5 text-[10px] font-bold">
                        in {regState.quartersUntilEffective} Q ({reg.effectiveYear} Q{reg.effectiveQuarter})
                      </span>
                    </div>
                    <p className="font-ui mt-1 text-[11px] opacity-90">{reg.description}</p>
                    <div className="font-ui mt-1 text-[10px] font-semibold">
                      Regionen: {reg.regionIds.map(resolveReg).join(', ')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Bereits wirksame Gesetze */}
          {effectiveRegs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="font-ui flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <Scale className="h-3.5 w-3.5" />
                <span>Geltende Regulierungen ({effectiveRegs.length})</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {effectiveRegs.map((regState) => {
                  const reg = REGULATION_MAP.get(regState.regulationId);
                  if (!reg) return null;
                  return (
                    <div
                      key={reg.id}
                      className="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-ui font-bold text-[var(--text-primary)]">
                          {reg.name}
                        </div>
                        <div className="font-ui text-[11px] text-[var(--text-muted)]">
                          {reg.regionIds.map(resolveReg).join(', ')}
                        </div>
                      </div>
                      <TrafficBadge
                        size="sm"
                        status={reg.enforcementType === 'mandate' ? 'red' : 'yellow'}
                        label={
                          reg.enforcementType === 'mandate'
                            ? 'Pflicht'
                            : reg.enforcementType === 'penalty'
                              ? 'Steuer'
                              : 'Wertung'
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeEvents.length === 0 &&
            announcedRegs.length === 0 &&
            effectiveRegs.length === 0 && (
              <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs font-ui text-[var(--text-secondary)]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-green-text)]" />
                <span>
                  Derzeit keine aktiven Krisenereignisse oder bevorstehenden Gesetzesänderungen.
                </span>
              </div>
            )}
        </div>
      </EraCard>

    </div>
  );
};
