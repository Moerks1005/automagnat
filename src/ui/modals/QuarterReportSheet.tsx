import React from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  ClipboardList,
  Newspaper,
  Package,
  ShieldAlert,
  Trophy,
  Truck,
} from 'lucide-react';
import { REGION_MAP, getEraForYear } from '../../data/index';
import type { ManagerRole } from '../../engine/types/dataSchemas';
import { resolveRegionName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { MediaReviewCard } from '../components/MediaReviewCard';
import {
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';

const MANAGER_ROLE_LABELS: Record<ManagerRole, string> = {
  sales: 'Vertrieb',
  production: 'Produktion',
  rd: 'F&E / Konstruktion',
  finance: 'Finanzen',
};

export const QuarterReportSheet: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const lastReport = useGameStore((s) => s.lastReport);
  const showQuarterReportSheet = useUiStore((s) => s.showQuarterReportSheet);
  const showAnnualTop10Modal = useUiStore((s) => s.showAnnualTop10Modal);
  const setShowQuarterReportSheet = useUiStore((s) => s.setShowQuarterReportSheet);
  const setShowAnnualTop10Modal = useUiStore((s) => s.setShowAnnualTop10Modal);
  const setShowAutoFotoModal = useUiStore((s) => s.setShowAutoFotoModal);
  const activePack = useNamePackStore((s) => s.activePack);

  if (!gameState || !lastReport) {
    return null;
  }

  // Zeige zuerst ausstehende Vorstands-Entscheidungen und den Jahres-Top-10-Bericht
  const shouldShow =
    showQuarterReportSheet &&
    !gameState.gameOver &&
    gameState.pendingBoardEvents.length === 0 &&
    !showAnnualTop10Modal;

  const { financialSummary: fs, date } = lastReport;
  const era = getEraForYear(date.year);

  const ledgerRows: Array<{
    label: string;
    amount: number;
    highlight?: boolean;
    signed?: boolean;
  }> = [
    { label: 'Fahrzeugumsatz', amount: fs.revenueUsd },
    { label: 'Herstellungskosten (COGS)', amount: -fs.cogsUsd },
    { label: 'Logistik & Importzölle', amount: -fs.logisticsAndTariffsUsd },
    { label: 'Werksfixkosten', amount: -fs.factoryFixedCostsUsd },
    { label: 'F&E-Ausgaben', amount: -fs.rdExpenseUsd },
    { label: 'Marketingbudget', amount: -fs.marketingExpenseUsd },
    { label: 'Abteilungsleiter-Gehälter', amount: -fs.managerSalariesUsd },
    { label: 'Fachkräfte-Löhne', amount: -(fs.staffWagesUsd ?? 0) },
    { label: 'Händlernetz-Betriebskosten', amount: -(fs.dealerNetworkCostsUsd ?? 0) },
    { label: 'Garantie & Gewährleistung', amount: -(fs.warrantyCostsUsd ?? 0) },
    { label: 'Lagerhaltung & Abschreibung', amount: -fs.inventoryHoldingUsd },
    { label: 'Strafen & Rückrufe', amount: -fs.penaltiesAndRecallsUsd },
    { label: 'Patent-Lizenzen (netto)', amount: fs.licenseNetUsd, signed: true },
    { label: 'Kreditzinsen', amount: -fs.interestExpenseUsd },
    { label: 'Unternehmenssteuern', amount: -fs.taxExpenseUsd },
  ];

  if (fs.eventCashDeltaUsd !== 0) {
    ledgerRows.push({
      label: 'Vorstands- & Sonderereignisse',
      amount: fs.eventCashDeltaUsd,
      signed: true,
    });
  }

  return (
    <BottomSheet
      open={shouldShow}
      onOpenChange={setShowQuarterReportSheet}
      title={`Quartalsbericht ${date.year} Q${date.quarter}`}
      subtitle={`${era.name} · Weltmarktanteil ${lastReport.globalMarketSharePct.toFixed(2)} %`}
      footer={
        <button
          type="button"
          onClick={() => setShowQuarterReportSheet(false)}
          className="era-btn era-btn-primary w-full min-h-[48px]"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Bericht schließen</span>
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Top-KPIs */}
        <div className="grid grid-cols-2 gap-2">
          <StatPill
            label="Umsatz"
            value={formatCurrency(fs.revenueUsd, { compact: true })}
            tone="accent"
          />
          <StatPill
            label="Nettoergebnis"
            value={formatCurrency(fs.netProfitUsd, { compact: true, signed: true })}
            tone={fs.netProfitUsd >= 0 ? 'good' : 'bad'}
            trend={fs.netProfitUsd > 0 ? 'up' : fs.netProfitUsd < 0 ? 'down' : 'neutral'}
          />
          <StatPill
            label="Kasse (Ende)"
            value={formatCurrency(fs.endingCashUsd, { compact: true })}
            tone={fs.endingCashUsd > 15000 ? 'default' : 'warn'}
          />
          <StatPill
            label="Prod. / Verkauf"
            value={`${formatNumber(lastReport.unitsProduced)} / ${formatNumber(lastReport.unitsSold)}`}
          />
        </div>

        {(lastReport.skillPointsEarned ?? 0) > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-2 text-xs font-ui text-[var(--status-green-text)]">
            <span className="font-semibold">Kompetenzpunkte erhalten</span>
            <span className="font-mono-num font-black">
              +{lastReport.skillPointsEarned} KP (Gesamt: {gameState.playerCompany.skillPoints ?? 0} KP)
            </span>
          </div>
        )}

        {/* Jahres-Top 10 Verknüpfung (Q4) */}
        {lastReport.annualTop10 && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-3">
            <div className="min-w-0">
              <div className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <Trophy className="h-4 w-4 text-[var(--accent-text)]" />
                <span>Jahres-Weltbestenliste {lastReport.annualTop10.year}</span>
              </div>
              <div className="font-ui mt-0.5 text-xs text-[var(--text-secondary)]">
                {lastReport.annualTop10.playerBestRank !== null
                  ? `Ihre beste Platzierung: Platz #${lastReport.annualTop10.playerBestRank}`
                  : 'Top 10 der meistverkauften Modelle weltweit'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowQuarterReportSheet(false);
                setShowAnnualTop10Modal(true, lastReport.annualTop10?.year);
              }}
              className="era-btn era-btn-primary shrink-0 px-3 text-xs"
            >
              Ansehen
            </button>
          </div>
        )}

        {/* Auto Foto Jahrespreise (Q4) */}
        {lastReport.annualMagazineAwards && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[#D97706] bg-[#FEF3C7] p-3 text-[#451A03]">
            <div className="min-w-0">
              <div className="font-display flex items-center gap-1.5 text-sm font-bold">
                <Award className="h-4 w-4 shrink-0" />
                <span>Auto Foto Jahrespreise {lastReport.annualMagazineAwards.year}</span>
              </div>
              <div className="font-ui mt-0.5 text-xs opacity-90">
                {lastReport.annualMagazineAwards.winners[0]
                  ? `Auto des Jahres: ${lastReport.annualMagazineAwards.winners[0].modelName}`
                  : 'Die Gewinner des Jahres stehen fest.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowQuarterReportSheet(false);
                setShowAutoFotoModal(true, 'awards');
              }}
              className="era-btn era-btn-primary shrink-0 px-3 text-xs"
            >
              Im Magazin
            </button>
          </div>
        )}

        {/* Auto Foto Vergleichstests */}
        {lastReport.magazineComparisonTests && lastReport.magazineComparisonTests.length > 0 && (
          <div className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3">
            <div className="min-w-0">
              <div className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                <Newspaper className="h-4 w-4 text-[var(--accent-text)]" />
                <span>Neue Vergleichstests in Auto Foto ({lastReport.magazineComparisonTests.length})</span>
              </div>
              <div className="font-ui mt-0.5 text-xs text-[var(--text-secondary)] truncate">
                {lastReport.magazineComparisonTests[0].winnerSummary}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowQuarterReportSheet(false);
                setShowAutoFotoModal(true, 'comparisons');
              }}
              className="era-btn era-btn-secondary shrink-0 px-3 text-xs"
            >
              Lesen
            </button>
          </div>
        )}

        {/* Fachpresse-Testberichte neu erschienener / überarbeiteter Modelle */}
        {lastReport.mediaReviews && lastReport.mediaReviews.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Newspaper className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Auto-Foto-Testberichte ({lastReport.mediaReviews.length})</span>
            </h4>
            <div className="space-y-3">
              {lastReport.mediaReviews.map((entry) => (
                <MediaReviewCard
                  key={entry.modelId}
                  review={entry.review}
                  modelName={`${entry.modelName}${entry.isFacelift ? ' (Facelift)' : ''}`}
                  compact
                />
              ))}
            </div>
          </section>
        )}

        {/* Rückrufe & Skandale */}
        {lastReport.recallAndScandalEvents.length > 0 && (
          <section
            style={{
              backgroundColor: 'var(--status-red-bg)',
              borderColor: 'var(--status-red-border)',
              color: 'var(--status-red-text)',
            }}
            className="rounded-[var(--radius-card)] border p-3"
          >
            <h4 className="font-display mb-1.5 flex items-center gap-1.5 text-sm font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>Rückrufe & Skandale</span>
            </h4>
            <ul className="font-ui flex flex-col gap-1 text-xs">
              {lastReport.recallAndScandalEvents.map((msg, idx) => (
                <li key={idx} className="leading-snug">
                  • {msg}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Regulierungs-Alarme */}
        {lastReport.regulatoryAlerts.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Ban className="h-4 w-4 text-[var(--status-red-text)]" />
              <span>Regulierungs- & Zulassungsalarme</span>
            </h4>
            <div className="flex flex-col gap-1.5">
              {lastReport.regulatoryAlerts.map((alert, idx) => (
                <div
                  key={`${alert.regionId}-${alert.modelId}-${idx}`}
                  className="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
                >
                  <span className="font-ui min-w-0 flex-1 text-[var(--text-primary)]">
                    {alert.message}
                  </span>
                  <TrafficBadge
                    size="sm"
                    status={alert.status === 'banned' ? 'red' : 'yellow'}
                    label={
                      alert.status === 'banned'
                        ? 'Verbot'
                        : alert.status === 'penalized'
                          ? 'Strafe'
                          : 'Warnung'
                    }
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Kompakte GuV */}
        <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <h4 className="font-display mb-2 text-sm font-bold text-[var(--text-primary)]">
            Gewinn- und Verlustrechnung (GuV)
          </h4>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {ledgerRows.map((row) => {
              if (row.amount === 0 && !row.signed && row.label !== 'Fahrzeugumsatz') {
                return null;
              }
              return (
                <div
                  key={row.label}
                  className="flex items-center justify-between gap-2 py-1.5"
                >
                  <span className="font-ui text-[var(--text-secondary)]">
                    {row.label}
                  </span>
                  <span
                    className={`font-mono-num font-semibold ${
                      row.amount > 0
                        ? 'text-[var(--status-green-text)]'
                        : row.amount < 0
                          ? 'text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {formatCurrency(row.amount, { signed: true })}
                  </span>
                </div>
              );
            })}
            <div className="flex items-center justify-between gap-2 pt-2 font-bold">
              <span className="font-ui text-sm text-[var(--text-primary)]">
                Nettoergebnis
              </span>
              <span
                className={`font-mono-num text-sm ${
                  fs.netProfitUsd >= 0
                    ? 'text-[var(--status-green-text)]'
                    : 'text-[var(--status-red-text)]'
                }`}
              >
                {formatCurrency(fs.netProfitUsd, { signed: true })}
              </span>
            </div>
          </div>
        </section>

        {/* Modell-Absatz */}
        {lastReport.modelSummaries.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Package className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Absatz nach Modellen</span>
            </h4>
            <div className="flex flex-col gap-2">
              {lastReport.modelSummaries.map((m) => {
                const topRegion = m.topRegionId
                  ? resolveRegionName(
                      m.topRegionId,
                      activePack,
                      REGION_MAP.get(m.topRegionId)?.defaultName ?? m.topRegionId
                    )
                  : '—';
                return (
                  <div
                    key={m.modelId}
                    className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[var(--text-primary)] truncate">
                        {m.modelName}
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          m.grossProfitUsd >= 0
                            ? 'text-[var(--status-green-text)]'
                            : 'text-[var(--status-red-text)]'
                        }`}
                      >
                        Deckungsbeitrag{' '}
                        {formatCurrency(m.grossProfitUsd, {
                          compact: true,
                          signed: true,
                        })}
                      </span>
                    </div>
                    <div className="font-ui mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                      <span>
                        Prod.: <strong className="font-mono-num text-[var(--text-primary)]">{m.unitsProduced}</strong>
                      </span>
                      <span>
                        Verkauf: <strong className="font-mono-num text-[var(--text-primary)]">{m.unitsSold}</strong>
                      </span>
                      <span>
                        Umsatz: <strong className="font-mono-num text-[var(--text-primary)]">{formatCurrency(m.revenueUsd, { compact: true })}</strong>
                      </span>
                      <span>Top-Markt: {topRegion}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Manager-Aktionslogs */}
        {lastReport.managerActionLogs.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <ClipboardList className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Abteilungsleiter-Berichte</span>
            </h4>
            <div className="flex flex-col gap-1.5">
              {lastReport.managerActionLogs.map((log, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
                >
                  <span className="font-ui shrink-0 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--accent-text)]">
                    {MANAGER_ROLE_LABELS[log.role] ?? log.role}
                  </span>
                  <span className="font-ui text-[var(--text-primary)]">
                    {log.message}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Patent- & Zulieferer-News */}
        {(lastReport.patentNews.length > 0 || lastReport.supplierNews.length > 0) && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Award className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Patente & Zulieferer</span>
            </h4>
            <ul className="font-ui flex flex-col gap-1.5 text-xs text-[var(--text-secondary)]">
              {lastReport.patentNews.map((item, idx) => (
                <li key={`pat-${idx}`} className="flex items-start gap-1.5">
                  <Award className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  <span>{item}</span>
                </li>
              ))}
              {lastReport.supplierNews.map((item, idx) => (
                <li key={`sup-${idx}`} className="flex items-start gap-1.5">
                  <Truck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-yellow-text)]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Branchen- & Werksmeldungen */}
        {lastReport.aiHighlights.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Newspaper className="h-4 w-4 text-[var(--accent-text)]" />
              <span>F&E-, Werks- & Marktchronik</span>
            </h4>
            <ul className="font-ui flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
              {lastReport.aiHighlights.slice(0, 14).map((msg, idx) => (
                <li key={idx} className="leading-snug">
                  • {msg}
                </li>
              ))}
            </ul>
          </section>
        )}

        {lastReport.regulatoryAlerts.length === 0 &&
          lastReport.recallAndScandalEvents.length === 0 &&
          lastReport.unitsSold === 0 && (
            <div
              style={{
                backgroundColor: 'var(--status-yellow-bg)',
                borderColor: 'var(--status-yellow-border)',
                color: 'var(--status-yellow-text)',
              }}
              className="flex items-start gap-2 rounded-[var(--radius-control)] border p-2.5 text-xs font-ui"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                In diesem Quartal wurden noch keine Fahrzeuge verkauft. Stellen Sie sicher, dass ein serienreifes Modell einem aktiven Werk zugewiesen und Produktionszielmenge gesetzt ist.
              </span>
            </div>
          )}
      </div>
    </BottomSheet>
  );
};
