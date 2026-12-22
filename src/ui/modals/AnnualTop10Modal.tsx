import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Globe2, Trophy } from 'lucide-react';
import { BODY_STYLE_MAP } from '../../data/index';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { MediaReviewBadge } from '../components/MediaReviewCard';
import { StatPill, formatCurrency, formatNumber } from '../components/UiPrimitives';
import { VehicleSilhouette } from '../components/VehicleSilhouette';

const MEDAL_STYLES: Record<
  number,
  { bg: string; border: string; text: string }
> = {
  1: { bg: '#FEF3C7', border: '#D97706', text: '#92400E' },
  2: { bg: '#F1F5F9', border: '#64748B', text: '#334155' },
  3: { bg: '#FFEDD5', border: '#C2410C', text: '#9A3412' },
};

export const AnnualTop10Modal: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const showAnnualTop10Modal = useUiStore((s) => s.showAnnualTop10Modal);
  const annualTop10Year = useUiStore((s) => s.annualTop10Year);
  const setShowAnnualTop10Modal = useUiStore((s) => s.setShowAnnualTop10Modal);
  const setActiveTab = useUiStore((s) => s.setActiveTab);
  const setMarketsSubTab = useUiStore((s) => s.setMarketsSubTab);

  const history = gameState?.annualTop10History ?? [];
  const [manualYear, setManualYear] = useState<number | null>(null);

  const selectedReport = useMemo(() => {
    if (history.length === 0) return null;
    const targetYear = manualYear ?? annualTop10Year;
    if (targetYear !== null) {
      const found = history.find((h) => h.year === targetYear);
      if (found) return found;
    }
    return history[history.length - 1];
  }, [history, annualTop10Year, manualYear]);

  if (
    !gameState ||
    !showAnnualTop10Modal ||
    gameState.gameOver ||
    gameState.pendingBoardEvents.length > 0 ||
    !selectedReport
  ) {
    return null;
  }

  const handleOpenCatalog = () => {
    setShowAnnualTop10Modal(false);
    setMarketsSubTab('models');
    setActiveTab('markets');
  };

  return (
    <BottomSheet
      open={true}
      onOpenChange={(open) => {
        if (!open) {
          setManualYear(null);
          setShowAnnualTop10Modal(false);
        }
      }}
      title={`Weltbestenliste ${selectedReport.year}: Top 10 Modelle`}
      subtitle={`Meistverkaufte Automobile weltweit · Jahresgesamtmarkt ${formatNumber(
        selectedReport.totalGlobalYearUnits
      )} Fahrzeuge`}
      footer={
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleOpenCatalog}
            className="era-btn era-btn-secondary min-h-[46px] text-xs sm:text-sm"
          >
            <Globe2 className="h-4 w-4" />
            <span>Alle Modelle & Konkurrenz</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setManualYear(null);
              setShowAnnualTop10Modal(false);
            }}
            className="era-btn era-btn-primary min-h-[46px] text-xs sm:text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Weiter</span>
          </button>
        </div>
      }
    >
      <div className="space-y-3.5">
        {history.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {[...history]
              .reverse()
              .slice(0, 8)
              .map((rep) => {
                const active = rep.year === selectedReport.year;
                return (
                  <button
                    key={rep.year}
                    type="button"
                    onClick={() => setManualYear(rep.year)}
                    className={`min-h-[36px] rounded-[var(--radius-control)] border px-2.5 py-1 font-mono-num text-xs font-bold ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {rep.year}
                  </button>
                );
              })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <StatPill
            label="Ihre beste Platzierung"
            value={
              selectedReport.playerBestRank !== null
                ? `Platz #${selectedReport.playerBestRank}`
                : 'Nicht gelistet'
            }
            tone={
              selectedReport.playerBestRank !== null && selectedReport.playerBestRank <= 10
                ? 'good'
                : 'default'
            }
            icon={<Trophy className="h-3.5 w-3.5" />}
          />
          <StatPill
            label="Weltabsatz im Jahr"
            value={`${formatNumber(selectedReport.totalGlobalYearUnits)} Stück`}
            icon={<Award className="h-3.5 w-3.5" />}
          />
        </div>

        <div className="space-y-2">
          {selectedReport.entries.map((entry) => {
            const medal = MEDAL_STYLES[entry.rank];
            const bodyName = BODY_STYLE_MAP.get(entry.bodyStyleId)?.name ?? entry.bodyStyleId;
            const sharePct =
              selectedReport.totalGlobalYearUnits > 0
                ? ((entry.yearUnitsSold / selectedReport.totalGlobalYearUnits) * 100).toFixed(1).replace('.', ',')
                : '0,0';

            return (
              <div
                key={`${entry.companyId}:${entry.modelId}`}
                style={{
                  borderColor: entry.isPlayer ? 'var(--accent-primary)' : undefined,
                  backgroundColor: entry.isPlayer ? 'var(--accent-soft)' : 'var(--bg-surface)',
                }}
                className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2.5"
              >
                <div
                  style={
                    medal
                      ? {
                          backgroundColor: medal.bg,
                          borderColor: medal.border,
                          color: medal.text,
                        }
                      : undefined
                  }
                  className="font-mono-num flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm font-black text-[var(--text-primary)]"
                >
                  {entry.rank}
                </div>

                <div className="w-20 shrink-0">
                  <VehicleSilhouette
                    bodyStyleId={entry.bodyStyleId}
                    eraThemeId={entry.eraThemeId}
                    compact
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                        {entry.modelName}
                      </span>
                      {entry.isPlayer && (
                        <span className="font-ui shrink-0 rounded bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--text-on-accent)]">
                          Ihr Konzern
                        </span>
                      )}
                    </div>
                    <MediaReviewBadge grade={entry.mediaGrade} />
                  </div>

                  <div className="font-ui text-[11px] text-[var(--text-secondary)] truncate">
                    {entry.companyName} · {bodyName}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] font-mono-num">
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatNumber(entry.yearUnitsSold)} Autos ({sharePct} %)
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Ø {formatCurrency(entry.avgPriceUsd)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
};
