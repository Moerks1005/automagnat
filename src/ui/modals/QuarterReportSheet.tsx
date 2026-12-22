import React from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Flag,
  Newspaper,
  Package,
  ShieldAlert,
  Trophy,
  Truck,
} from 'lucide-react';
import type { ManagerRole } from '../../engine/types/dataSchemas';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { MediaReviewCard } from '../components/MediaReviewCard';
import { SalesReasonList } from '../components/SalesReasonList';
import { Term } from '../components/Term';
import {
  EraCard,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';

const MANAGER_ROLE_LABELS: Record<ManagerRole, string> = {
  sales: 'Verkauf',
  production: 'Produktion',
  rd: 'Entwicklung',
  finance: 'Finanzen',
};

export const QuarterReportSheet: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const lastReport = useGameStore((s) => s.lastReport);
  const showQuarterReportSheet = useUiStore((s) => s.showQuarterReportSheet);
  const showAnnualTop10Modal = useUiStore((s) => s.showAnnualTop10Modal);
  const autoOpenReport = useUiStore((s) => s.autoOpenReport);
  const setAutoOpenReport = useUiStore((s) => s.setAutoOpenReport);
  const setShowQuarterReportSheet = useUiStore((s) => s.setShowQuarterReportSheet);
  const setShowAnnualTop10Modal = useUiStore((s) => s.setShowAnnualTop10Modal);
  const setShowAutoFotoModal = useUiStore((s) => s.setShowAutoFotoModal);

  if (!gameState || !lastReport) {
    return null;
  }

  // Decisions of the board and an opened yearly ranking come first
  const shouldShow =
    showQuarterReportSheet &&
    !gameState.gameOver &&
    gameState.pendingBoardEvents.length === 0 &&
    !showAnnualTop10Modal;

  const { financialSummary: fs, date } = lastReport;
  const rejectedCommands = lastReport.rejectedCommands ?? [];
  const brandNews = lastReport.brandNews ?? [];
  const brandTexts = new Set(brandNews.map((n) => n.text));
  const chronicle = lastReport.aiHighlights.filter((msg) => !brandTexts.has(msg));
  // Cars built earlier and sold now, so "sold of available" never exceeds 100 %

  const ledgerRows: Array<{
    label: string;
    amount: number;
    highlight?: boolean;
    signed?: boolean;
  }> = [
    { label: 'Einnahmen aus Verkäufen', amount: fs.revenueUsd },
    { label: 'Herstellung der verkauften Autos', amount: -fs.cogsUsd },
    { label: 'Transport und Zölle', amount: -fs.logisticsAndTariffsUsd },
    { label: 'Fixkosten der Werke', amount: -fs.factoryFixedCostsUsd },
    { label: 'Entwicklung', amount: -fs.rdExpenseUsd },
    { label: 'Werbung', amount: -fs.marketingExpenseUsd },
    { label: 'Gehälter der Abteilungsleiter', amount: -fs.managerSalariesUsd },
    { label: 'Löhne der Fachkräfte', amount: -(fs.staffWagesUsd ?? 0) },
    { label: 'Händlernetz', amount: -(fs.dealerNetworkCostsUsd ?? 0) },
    { label: 'Garantiefälle', amount: -(fs.warrantyCostsUsd ?? 0) },
    { label: 'Lager und Wertverlust', amount: -fs.inventoryHoldingUsd },
    { label: 'Strafen und Rückrufe', amount: -fs.penaltiesAndRecallsUsd },
    { label: 'Patentgebühren', amount: fs.licenseNetUsd, signed: true },
    { label: 'Kreditzinsen', amount: -fs.interestExpenseUsd },
    { label: 'Steuern', amount: -fs.taxExpenseUsd },
  ];

  if (fs.eventCashDeltaUsd !== 0) {
    ledgerRows.push({
      label: 'Sonderereignisse',
      amount: fs.eventCashDeltaUsd,
      signed: true,
    });
  }

  return (
    <BottomSheet
      open={shouldShow}
      onOpenChange={setShowQuarterReportSheet}
      title={`${date.quarter}. Quartal ${date.year}`}
      subtitle={`${formatNumber(lastReport.globalMarketSharePct, { decimals: 1 })} % aller verkauften Autos weltweit sind Ihre`}
      footer={
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setShowQuarterReportSheet(false)}
            className="era-btn era-btn-primary w-full min-h-[48px]"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Weiter</span>
          </button>
          <label className="font-ui flex min-h-[36px] cursor-pointer items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={autoOpenReport}
              onChange={(e) => setAutoOpenReport(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-[var(--accent-primary)]"
            />
            Bericht nach jedem Quartal zeigen
          </label>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2">
          <StatPill
            label={<Term id="netResult" />}
            value={formatCurrency(fs.netProfitUsd, { compact: true, signed: true })}
            tone={fs.netProfitUsd >= 0 ? 'good' : 'bad'}
          />
          <StatPill
            label="Kasse"
            value={formatCurrency(fs.endingCashUsd, { compact: true })}
            tone={fs.endingCashUsd > 15000 ? 'default' : 'warn'}
          />
          <StatPill
            label="Verkauft"
            value={formatNumber(lastReport.unitsSold)}
          />
        </div>

        {rejectedCommands.length > 0 && (
          <section
            style={{
              backgroundColor: 'var(--status-yellow-bg)',
              borderColor: 'var(--status-yellow-border)',
              color: 'var(--status-yellow-text)',
            }}
            className="rounded-[var(--radius-card)] border p-3"
          >
            <h4 className="font-display flex items-center gap-1.5 text-sm font-bold">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Nicht ausgeführt</span>
            </h4>
            <ul className="font-ui mt-1 flex flex-col gap-1 text-xs leading-snug">
              {rejectedCommands.map((msg, idx) => (
                <li key={idx}>{msg}</li>
              ))}
            </ul>
          </section>
        )}

        {lastReport.modelSummaries.length > 0 && (
          <section>
            <h4 className="font-display mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Package className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Warum so viele verkauft wurden</span>
            </h4>
            <SalesReasonList report={lastReport} state={gameState} />
            <p className="font-ui mt-1.5 text-[11px] text-[var(--text-muted)]">
              Betrag rechts: <Term id="contribution" /> des Modells.{' '}
              <Term id="interested">Wer zählt als Interessent?</Term>
            </p>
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
              <span>Rückrufe und Skandale</span>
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
              <span>Gesetze und Zulassung</span>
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

        {brandNews.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3">
            <h4 className="font-display mb-1.5 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Flag className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
              <span>Neues von den Rivalen</span>
            </h4>
            <ul className="font-ui flex flex-col gap-1.5 text-xs leading-snug text-[var(--text-secondary)]">
              {brandNews.map((entry) => (
                <li key={`${entry.kind}-${entry.companyId}`}>{entry.text}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Fachpresse-Testberichte neu erschienener / überarbeiteter Modelle */}
        {lastReport.mediaReviews && lastReport.mediaReviews.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
              <Newspaper className="h-4 w-4 text-[var(--accent-text)]" />
              <span>Testberichte ({lastReport.mediaReviews.length})</span>
            </h4>
            <div className="space-y-3">
              {lastReport.mediaReviews.map((entry) => (
                <MediaReviewCard
                  key={entry.modelId}
                  review={entry.review}
                  modelName={`${entry.modelName}${entry.isFacelift ? ' (überarbeitet)' : ''}`}
                  compact
                />
              ))}
            </div>
          </section>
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

        <EraCard
          collapsible
          title="Alle Einnahmen und Ausgaben"
          subtitle={`${formatCurrency(fs.revenueUsd)} eingenommen, ${formatCurrency(fs.netProfitUsd, { signed: true })} übrig`}
        >
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {ledgerRows.map((row) => {
              if (row.amount === 0 && !row.signed && row.label !== 'Einnahmen aus Verkäufen') {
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
                Ergebnis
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
        </EraCard>

        {lastReport.managerActionLogs.length > 0 && (
          <EraCard
            collapsible
            title={`Abteilungsleiter (${lastReport.managerActionLogs.length})`}
            subtitle="Was Ihre Leitung von sich aus geändert hat"
          >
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
          </EraCard>
        )}

        {(lastReport.patentNews.length > 0 || lastReport.supplierNews.length > 0) && (
          <EraCard
            collapsible
            title={`Patente und Zulieferer (${lastReport.patentNews.length + lastReport.supplierNews.length})`}
          >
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
          </EraCard>
        )}

        {chronicle.length > 0 && (
          <EraCard collapsible title={`Chronik (${chronicle.length})`} subtitle="Forschung, Werke und Rivalen">
            <ul className="font-ui flex flex-col gap-1 text-xs text-[var(--text-secondary)]">
              {chronicle.map((msg, idx) => (
                <li key={idx} className="leading-snug">
                  • {msg}
                </li>
              ))}
            </ul>
          </EraCard>
        )}

      </div>
    </BottomSheet>
  );
};
