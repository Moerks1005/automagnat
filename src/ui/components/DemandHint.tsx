import React from 'react';
import type { PlayerCommand } from '../../engine/types/commands';
import type { GameState } from '../../engine/types/gameState';
import { useModelForecast } from '../hooks/useModelForecast';
import { countStock, suggestProductionUnits } from '../lib/productionPlan';
import { formatNumber } from './UiPrimitives';

const PLANNED_PRICE_ONLY = [1];

export interface DemandHintProps {
  gameState: GameState;
  commands: PlayerCommand[];
  modelId: string;
  capacity: number;
  targetUnits: number;
  /** Cars of this model that other plants will build */
  elsewhereUnits?: number;
  onApply: (units: number) => void;
}

/** Compares the planned output with the buyers expected this quarter */
export const DemandHint: React.FC<DemandHintProps> = ({
  gameState,
  commands,
  modelId,
  capacity,
  targetUnits,
  elsewhereUnits = 0,
  onApply,
}) => {
  const { forecast } = useModelForecast(gameState, commands, modelId, PLANNED_PRICE_ONLY);
  const point = forecast?.points[0];
  if (!point) return null;

  const stock = countStock(gameState.playerCompany, modelId);
  const suggested = suggestProductionUnits(point, stock + elsewhereUnits, capacity);
  const { low, high } = point.interestedUnits;
  const tooMany = targetUnits > suggested + Math.max(3, suggested * 0.2);
  const tooFew = targetUnits < suggested - Math.max(3, suggested * 0.2);

  return (
    <div
      aria-live="polite"
      className={`rounded-[var(--radius-control)] border px-3 py-2 font-ui text-xs leading-snug ${
        tooMany
          ? 'border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] text-[var(--status-yellow-text)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
      }`}
    >
      <p>
        Erwartet werden {formatNumber(low)} bis {formatNumber(high)} Interessenten.
        {stock > 0 ? ` Auf Lager stehen schon ${formatNumber(stock)} Autos.` : ''}
        {elsewhereUnits > 0
          ? ` Andere Werke bauen davon schon ${formatNumber(elsewhereUnits)}.`
          : ''}
        {tooMany ? ' Sie bauen mehr, als sich voraussichtlich verkaufen lässt.' : ''}
      </p>
      {(tooMany || tooFew) && (
        <button
          type="button"
          onClick={() => onApply(suggested)}
          className="era-btn era-btn-secondary mt-2 min-h-[44px] w-full text-xs"
        >
          {suggested === 0
            ? 'Vorerst nichts bauen'
            : `Auf ${formatNumber(suggested)} pro Quartal setzen`}
        </button>
      )}
    </div>
  );
};
