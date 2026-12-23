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
  Users,
} from 'lucide-react';
import type { ManagerRole } from '../../engine/types/dataSchemas';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { MediaReviewCard } from '../components/MediaReviewCard';
import { LossExplanation, QuarterLedger } from '../components/QuarterLedger';
import { RaceReportCard } from '../components/RaceReportCard';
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
  const finishedResearch = lastReport.finishedResearch ?? [];
  const workforceNews = lastReport.workforceNews ?? [];
  const hadStrike = gameState.playerCompany.factories.some(
    (f) => (f.workforce?.lastStrikeWeeks ?? 0) > 0
  );
  const brandNews = lastReport.brandNews ?? [];
  const brandTexts = new Set(brandNews.map((n) => n.text));
  const chronicle = lastReport.aiHighlights.filter((msg) => !brandTexts.has(msg));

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

        <LossExplanation report={lastReport} />

        {workforceNews.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] p-3 text-[var(--status-yellow-text)]">
            {hadStrike && (
              <img
                src={`${import.meta.env.BASE_URL}events/factory_strike.webp`}
                alt="Streikende Arbeiter vor dem Werkstor"
                loading="lazy"
                className="mb-2 block h-auto w-full rounded-[var(--radius-control)]"
              />
            )}
            <h4 className="font-display flex items-center gap-1.5 text-sm font-bold">
              <Users className="h-4 w-4 shrink-0" />
              <span>Belegschaft</span>
            </h4>
            <ul className="font-ui mt-1 flex flex-col gap-1 text-[13px] leading-snug">
              {workforceNews.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </section>
        )}

        {finishedResearch.length > 0 && (
          <section className="rounded-[var(--radius-card)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-2.5 text-[var(--status-green-text)]">
            <h3 className="font-ui flex items-center gap-2 text-[13px] font-bold">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Fertig geworden
            </h3>
            <ul className="font-ui mt-1 list-disc pl-6 text-[13px] leading-snug">
              {finishedResearch.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </section>
        )}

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

        {lastReport.raceReport?.player && <RaceReportCard report={lastReport.raceReport} />}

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
          <QuarterLedger report={lastReport} />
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
