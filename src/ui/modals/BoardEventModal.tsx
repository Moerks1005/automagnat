import React, { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Globe2,
  TrendingUp,
} from 'lucide-react';
import { REGION_MAP, getEraForYear } from '../../data/index';
import type { ImageAxis } from '../../engine/types/dataSchemas';
import { resolveRegionName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { BottomSheet } from '../components/BottomSheet';
import { formatCurrency } from '../components/UiPrimitives';

const IMAGE_AXIS_LABELS: Record<ImageAxis, string> = {
  prestige: 'Prestige',
  sportiness: 'Sportlichkeit',
  reliability: 'Zuverlässigkeit',
  innovation: 'Innovation',
};

function resolveBoardEventImage(eventId: string): string | null {
  switch (eventId) {
    case 'evt_ww1_outbreak_1914':
      return 'events/ww1_mobilization.webp';
    case 'evt_rubber_crisis_1910':
    case 'evt_steel_rationing_1916':
      return 'events/material_crisis.webp';
    case 'evt_postwar_reconversion_1919':
      return 'events/factory_strike.webp';
    case 'evt_consolidation_1926':
    case 'evt_streamline_boom_1933':
    case 'evt_assembly_shift_1913':
      return 'events/roaring_twenties.webp';
    case 'evt_great_depression_1929':
    case 'evt_panic_1907':
    case 'evt_inflation_1923':
      return 'events/crash_1929.webp';
    case 'evt_banking_crisis_1931':
    case 'evt_cond_low_cash':
      return 'events/bank_loan.webp';
    case 'evt_cond_recall_crisis':
      return 'events/recall_scandal.webp';
    default:
      return null;
  }
}

export const BoardEventModal: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const resolveBoardEventImmediate = useGameStore((s) => s.resolveBoardEventImmediate);
  const activePack = useNamePackStore((s) => s.activePack);
  const [resolvingChoiceId, setResolvingChoiceId] = useState<string | null>(null);

  if (!gameState || gameState.gameOver || gameState.pendingBoardEvents.length === 0) {
    return null;
  }

  const event = gameState.pendingBoardEvents[0];
  const eventImagePath = resolveBoardEventImage(event.id);
  const era = getEraForYear(gameState.date.year);
  const cashUsd = gameState.playerCompany.cashUsd;

  const affectedLabel =
    event.affectedRegionIds === 'global'
      ? 'Weltweit (alle 14 Märkte)'
      : event.affectedRegionIds
          .map((id) =>
            resolveRegionName(
              id,
              activePack,
              REGION_MAP.get(id)?.defaultName ?? id
            )
          )
          .join(', ');

  const macroChips: string[] = [];
  if (event.macroModifiers.demandMultiplier !== undefined) {
    const pct = Math.round((event.macroModifiers.demandMultiplier - 1) * 100);
    macroChips.push(`Nachfrage ${pct >= 0 ? `+${pct}` : pct} %`);
  }
  if (event.macroModifiers.steelPriceMultiplier !== undefined) {
    const pct = Math.round((event.macroModifiers.steelPriceMultiplier - 1) * 100);
    macroChips.push(`Stahl ${pct >= 0 ? `+${pct}` : pct} %`);
  }
  if (event.macroModifiers.rubberPriceMultiplier !== undefined) {
    const pct = Math.round((event.macroModifiers.rubberPriceMultiplier - 1) * 100);
    macroChips.push(`Kautschuk ${pct >= 0 ? `+${pct}` : pct} %`);
  }
  if (event.macroModifiers.fuelPriceMultiplier !== undefined) {
    const pct = Math.round((event.macroModifiers.fuelPriceMultiplier - 1) * 100);
    macroChips.push(`Treibstoff ${pct >= 0 ? `+${pct}` : pct} %`);
  }
  if (event.macroModifiers.interestRateDeltaPct !== undefined) {
    const delta = event.macroModifiers.interestRateDeltaPct;
    macroChips.push(`Leitzins ${delta >= 0 ? `+${delta}` : delta} %`);
  }

  const handleSelectChoice = async (choiceId: string) => {
    if (resolvingChoiceId) return;
    setResolvingChoiceId(choiceId);
    try {
      await resolveBoardEventImmediate(event.id, choiceId);
    } finally {
      setResolvingChoiceId(null);
    }
  };

  return (
    <BottomSheet
      open={true}
      onOpenChange={() => {
        // Pflicht-Entscheidung des Vorstands vor dem Weiterspielen
      }}
      dismissible={false}
      title={event.title}
      subtitle={`Vorstands-Entscheidung · ${gameState.date.year} Q${gameState.date.quarter} (${era.name}) · ${gameState.pendingBoardEvents.length} ausstehend`}
    >
      <div className="flex flex-col gap-3.5">
        {eventImagePath && (
          <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[#F5EFE4]">
            <img
              src={`${import.meta.env.BASE_URL}${eventImagePath}`}
              alt={event.title}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="mx-auto block h-auto max-h-56 w-full object-contain sm:max-h-64"
            />
          </div>
        )}

        {/* Lagebericht & Makro-Wirkung */}
        <div className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-xs">
            <span className="font-ui flex items-center gap-1.5 font-semibold text-[var(--text-secondary)]">
              <Globe2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span className="break-words">{affectedLabel}</span>
            </span>
            <span className="font-mono-num rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-bold text-[var(--text-primary)] border border-[var(--border-subtle)]">
              Kasse: {formatCurrency(cashUsd)}
            </span>
          </div>

          <p className="font-ui text-sm leading-relaxed text-[var(--text-primary)]">
            {event.description}
          </p>

          {(macroChips.length > 0 || event.durationQuarters > 0) && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {event.durationQuarters > 0 && (
                <span className="font-mono-num rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                  Dauer: {event.durationQuarters} Quartale
                </span>
              )}
              {macroChips.map((chip) => (
                <span
                  key={chip}
                  className="font-mono-num rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]"
                >
                  {chip}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Entscheidungsoptionen */}
        <div className="flex flex-col gap-2.5">
          <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Handlungsoptionen des Vorstands
          </div>

          {event.choices.map((choice) => {
            const isRisky = Boolean(choice.isRisky || choice.riskCheck);
            const cashDelta = choice.immediateCashDeltaUsd ?? 0;
            const willOverdraw = cashDelta < 0 && cashUsd + cashDelta < 0;
            const isResolving = resolvingChoiceId === choice.id;

            const effectBadges: string[] = [];
            if (cashDelta !== 0) {
              effectBadges.push(
                `Sofort: ${formatCurrency(cashDelta, { signed: true })}`
              );
            }
            if (choice.imageDeltas) {
              for (const [axis, delta] of Object.entries(choice.imageDeltas)) {
                if (!delta) continue;
                const label = IMAGE_AXIS_LABELS[axis as ImageAxis] ?? axis;
                effectBadges.push(`${label} ${delta > 0 ? `+${delta}` : delta}`);
              }
            }
            if (choice.playerModifiers) {
              const pm = choice.playerModifiers;
              if (pm.guaranteedRevenuePerQuarterUsd) {
                effectBadges.push(
                  `Garantierter Umsatz +${formatCurrency(pm.guaranteedRevenuePerQuarterUsd)} pro Quartal`
                );
              }
              if (pm.productionCostMultiplier !== undefined) {
                const pct = Math.round((pm.productionCostMultiplier - 1) * 100);
                effectBadges.push(
                  `Fertigungskosten ${pct >= 0 ? `+${pct}` : pct} %`
                );
              }
              if (pm.demandMultiplier !== undefined) {
                const pct = Math.round((pm.demandMultiplier - 1) * 100);
                effectBadges.push(`Nachfrage ${pct >= 0 ? `+${pct}` : pct} %`);
              }
              if (pm.rdSpeedMultiplier !== undefined) {
                const pct = Math.round((pm.rdSpeedMultiplier - 1) * 100);
                effectBadges.push(`Entwicklungstempo ${pct >= 0 ? `+${pct}` : pct} %`);
              }
              if (pm.restrictedExportRegions && pm.restrictedExportRegions.length > 0) {
                const regNames = pm.restrictedExportRegions
                  .map((id) =>
                    resolveRegionName(
                      id,
                      activePack,
                      REGION_MAP.get(id)?.defaultName ?? id
                    )
                  )
                  .join(', ');
                effectBadges.push(`Exportstopp: ${regNames}`);
              }
              effectBadges.push(`Laufzeit: ${pm.durationQuarters} Quartale`);
            }

            return (
              <div
                key={choice.id}
                style={{
                  borderColor: isRisky
                    ? 'var(--status-red-border)'
                    : 'var(--border-subtle)',
                  backgroundColor: isRisky
                    ? 'var(--bg-surface)'
                    : 'var(--bg-elevated)',
                }}
                className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border p-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h4 className="font-display text-base font-bold leading-snug text-[var(--text-primary)]">
                      {choice.label}
                    </h4>
                    <p className="font-ui mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {choice.description}
                    </p>
                  </div>
                  {isRisky && (
                    <span
                      style={{
                        backgroundColor: 'var(--status-red-bg)',
                        borderColor: 'var(--status-red-border)',
                        color: 'var(--status-red-text)',
                      }}
                      className="font-ui inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      <span>Riskant</span>
                    </span>
                  )}
                </div>

                {effectBadges.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {effectBadges.map((badge) => (
                      <span
                        key={badge}
                        className="font-mono-num inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                      >
                        <TrendingUp className="h-3 w-3 text-[var(--accent-text)]" />
                        <span>{badge}</span>
                      </span>
                    ))}
                  </div>
                )}

                {isRisky && choice.riskCheck && (
                  <div
                    style={{
                      backgroundColor: 'var(--status-red-bg)',
                      borderColor: 'var(--status-red-border)',
                      color: 'var(--status-red-text)',
                    }}
                    className="flex items-start gap-2 rounded-[var(--radius-control)] border p-2 text-xs font-ui"
                  >
                    <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold">Skandal- & Prüfungsrisiko: </span>
                      <span>
                        {(choice.riskCheck.quarterlyDetectionChance * 100).toFixed(1)} % Entdeckungschance je Quartal. Bei Aufdeckung drohen{' '}
                        <strong className="font-mono-num">
                          {formatCurrency(choice.riskCheck.scandalCashPenaltyUsd)}
                        </strong>{' '}
                        Strafe sowie{' '}
                        <strong className="font-mono-num">
                          {choice.riskCheck.scandalImagePenalty}
                        </strong>{' '}
                        Image-Verlust.
                      </span>
                    </div>
                  </div>
                )}

                {willOverdraw && (
                  <div
                    style={{
                      backgroundColor: 'var(--status-yellow-bg)',
                      borderColor: 'var(--status-yellow-border)',
                      color: 'var(--status-yellow-text)',
                    }}
                    className="rounded-[var(--radius-control)] border px-2.5 py-1.5 text-[11px] font-ui font-semibold"
                  >
                    Hinweis: Übersteigt den aktuellen Kassenbestand — Kasse fällt vorübergehend ins Minus.
                  </div>
                )}

                <button
                  type="button"
                  disabled={Boolean(resolvingChoiceId)}
                  onClick={() => void handleSelectChoice(choice.id)}
                  style={
                    isRisky
                      ? {
                          backgroundColor: 'var(--status-red-border)',
                          borderColor: 'var(--status-red-border)',
                          color: '#FFFFFF',
                        }
                      : undefined
                  }
                  className={`era-btn w-full min-h-[44px] text-sm ${
                    isRisky ? '' : 'era-btn-primary'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {isResolving ? 'Wird umgesetzt...' : 'Beschluss umsetzen'}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
};
