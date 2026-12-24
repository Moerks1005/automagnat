import React from 'react';
import { Hammer, X } from 'lucide-react';
import {
  FACTORY_TIERS,
  SHIFT_CONFIG,
  computeFactoryCapacity,
  computeFactoryFixedCostUsd,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  type FactoryShifts,
} from '../../engine/factoryTiers';
import type { FactoryState } from '../../engine/types/gameState';
import { EraCard, formatCurrency, formatNumber } from './UiPrimitives';

const SHIFT_NAMES: Record<FactoryShifts, string> = {
  1: '1 Schicht',
  2: '2 Schichten',
  3: '3 Schichten',
};

export interface PlantGrowthCardProps {
  /** The plant as it stands today, without the orders of this quarter */
  plant: FactoryState;
  plannedShifts: FactoryShifts;
  isExpansionQueued: boolean;
  hasQueuedUpgrade: boolean;
  /** Part of the building costs the production manager saves, 0..1 */
  costDiscount: number;
  availableCashUsd: number;
  onSetShifts: (shifts: FactoryShifts) => void;
  onToggleExpansion: () => void;
}

/** More cars from the same plant: additional shifts or additional halls */
export const PlantGrowthCard: React.FC<PlantGrowthCardProps> = ({
  plant,
  plannedShifts,
  isExpansionQueued,
  hasQueuedUpgrade,
  costDiscount,
  availableCashUsd,
  onSetShifts,
  onToggleExpansion,
}) => {
  if (plant.status !== 'active') return null;

  const tier = FACTORY_TIERS[plant.tier];
  const currentShifts = plant.shifts ?? 1;
  const shiftChoices = ([1, 2, 3] as const).filter((s) => s <= tier.maxShifts);
  const shiftCostUsd = computeShiftChangeCostUsd(plant, plannedShifts);
  const extraPayPct = Math.round((SHIFT_CONFIG[plannedShifts].laborFactor - 1) * 100);

  const offer = getExpansionOffer(plant);
  const expansionCostUsd = offer ? Math.round(offer.costUsd * (1 - costDiscount)) : 0;
  const missingUsd = isExpansionQueued ? 0 : expansionCostUsd - availableCashUsd;

  return (
    <EraCard title="Mehr Autos aus diesem Werk" subtitle="Schichten und neue Hallen">
      <div className="space-y-4">
        <section>
          <h4 className="font-ui text-sm font-bold text-[var(--text-primary)]">Schichten</h4>
          {shiftChoices.length === 1 ? (
            <p className="font-ui mt-1 text-xs text-[var(--text-secondary)]">
              In einer Werkstatt lohnt sich nur eine Schicht. Ab der Gruppenfertigung können Sie
              auch abends bauen lassen.
            </p>
          ) : (
            <>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {shiftChoices.map((shifts) => {
                  const isPlanned = shifts === plannedShifts;
                  const isTooExpensive =
                    !isPlanned && computeShiftChangeCostUsd(plant, shifts) > availableCashUsd + shiftCostUsd;
                  return (
                    <button
                      key={shifts}
                      type="button"
                      aria-pressed={isPlanned}
                      disabled={isTooExpensive}
                      onClick={() => onSetShifts(shifts)}
                      className={`font-ui min-h-[52px] rounded-[var(--radius-control)] border px-1 text-xs font-semibold disabled:opacity-50 ${
                        isPlanned
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="block">{SHIFT_NAMES[shifts]}</span>
                      <span className="block font-normal">
                        bis {formatNumber(computeFactoryCapacity({ ...plant, shifts }))}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="font-ui mt-2 text-xs text-[var(--text-secondary)]">
                Fixkosten{' '}
                {formatCurrency(computeFactoryFixedCostUsd({ ...plant, shifts: plannedShifts }))} pro
                Quartal
                {extraPayPct > 0 ? `, ${extraPayPct} % mehr Lohn pro Auto` : ''}.
                {plannedShifts !== currentShifts &&
                  (shiftCostUsd > 0
                    ? ` Das Anlernen kostet einmalig ${formatCurrency(shiftCostUsd)}.`
                    : ' Weniger Schichten kosten nichts.')}
              </p>
            </>
          )}
        </section>

        <section className="border-t border-[var(--border-subtle)] pt-3">
          <h4 className="font-ui text-sm font-bold text-[var(--text-primary)]">Neue Hallen</h4>
          {plant.expansionQuartersRemaining ? (
            <p className="font-ui mt-1 text-xs text-[var(--text-secondary)]">
              Die Hallen sind im Bau und in {plant.expansionQuartersRemaining}{' '}
              {plant.expansionQuartersRemaining === 1 ? 'Quartal' : 'Quartalen'} fertig. Das Werk
              baut solange normal weiter.
            </p>
          ) : offer ? (
            <>
              <p className="font-ui mt-1 text-xs text-[var(--text-secondary)]">
                Verdoppelt das Werk auf {formatNumber(offer.capacityPerQuarter)} Autos pro Quartal.
                Die Fixkosten steigen auf {formatCurrency(offer.fixedCostPerQuarterUsd)}. Bauzeit{' '}
                {offer.quarters} Quartale, das Werk läuft weiter.
                {tier.baseLines !== null && ' Danach ist Platz für eine Linie mehr.'}
              </p>
              <button
                type="button"
                disabled={!isExpansionQueued && (missingUsd > 0 || hasQueuedUpgrade)}
                onClick={onToggleExpansion}
                className={`era-btn mt-2 w-full text-xs ${isExpansionQueued ? 'era-btn-secondary' : 'era-btn-primary'}`}
              >
                {isExpansionQueued ? <X className="h-4 w-4" /> : <Hammer className="h-4 w-4" />}
                <span>
                  {isExpansionQueued
                    ? 'Geplant, wieder streichen'
                    : `Hallen bauen (${formatCurrency(expansionCostUsd)})`}
                </span>
              </button>
              {missingUsd > 0 && (
                <p className="font-ui mt-1.5 text-[11px] font-semibold text-[var(--status-red-text)]">
                  Ihre Kasse reicht nicht: Es fehlen {formatCurrency(missingUsd)}.
                </p>
              )}
              {hasQueuedUpgrade && !isExpansionQueued && (
                <p className="font-ui mt-1.5 text-[11px] text-[var(--text-muted)]">
                  Das Werk wird bereits auf eine neue Fertigung umgerüstet.
                </p>
              )}
            </>
          ) : (
            <p className="font-ui mt-1 text-xs text-[var(--text-secondary)]">
              Größer geht es mit dieser Fertigung nicht. Rüsten Sie auf eine modernere um oder bauen
              Sie ein zweites Werk.
            </p>
          )}
        </section>
      </div>
    </EraCard>
  );
};
