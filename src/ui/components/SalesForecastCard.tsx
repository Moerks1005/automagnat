import React from 'react';
import { TrendingUp } from 'lucide-react';
import type {
  ForecastRange,
  ModelSalesForecastPoint,
} from '../../engine/modules/forecast';
import type { PlayerCommand } from '../../engine/types/commands';
import type { GameState } from '../../engine/types/gameState';
import { useModelForecast } from '../hooks/useModelForecast';
import { Term } from './Term';
import { formatCurrency, formatNumber } from './UiPrimitives';

const PRICE_FACTORS = [0.9, 1, 1.1];

function roundLikeAnEstimate(value: number): number {
  const abs = Math.abs(value);
  const step = abs >= 100_000 ? 5000 : abs >= 10_000 ? 500 : abs >= 1000 ? 100 : 10;
  return Math.round(value / step) * step;
}

function formatUnitsRange(range: ForecastRange): string {
  return range.low === range.high
    ? formatNumber(range.low)
    : `${formatNumber(range.low)} bis ${formatNumber(range.high)}`;
}

function formatMoneyRange(range: ForecastRange): string {
  const low = roundLikeAnEstimate(range.low);
  const high = roundLikeAnEstimate(range.high);
  return low === high
    ? `etwa ${formatCurrency(low)}`
    : `${formatCurrency(low)} bis ${formatCurrency(high)}`;
}

function describeLimit(point: ModelSalesForecastPoint): string | null {
  if (point.bottleneck === 'dealers') {
    return 'Mehr schaffen Ihre Händler nicht. Ein höherer Preis kostet deshalb kaum Verkäufe.';
  }
  if (point.bottleneck === 'stock' && point.soldUnits.high === 0) {
    return `Es gibt noch keine Autos zu verkaufen, bei diesem Preis kämen aber ${formatUnitsRange(point.interestedUnits)} Interessenten. Weisen Sie das Modell unter Produktion einem Werk zu.`;
  }
  if (point.bottleneck === 'stock') {
    return 'Mehr Autos sind nicht da. Ein höherer Preis kostet deshalb kaum Verkäufe.';
  }
  return null;
}

export interface SalesForecastCardProps {
  gameState: GameState;
  /** All orders for the quarter, including the price being tried out */
  commands: PlayerCommand[];
  modelId: string;
  onPickPriceFactor?: (factor: number) => void;
}

export const SalesForecastCard: React.FC<SalesForecastCardProps> = ({
  gameState,
  commands,
  modelId,
  onPickPriceFactor,
}) => {
  const { forecast, failed, isStale } = useModelForecast(
    gameState,
    commands,
    modelId,
    PRICE_FACTORS
  );

  const planned = forecast?.points.find((p) => p.priceFactor === 1);
  const limit = planned ? describeLimit(planned) : null;

  return (
    <section
      aria-live="polite"
      className="era-card-accent p-3.5"
      style={{ opacity: isStale && planned ? 0.6 : 1 }}
    >
      <h4 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
        <TrendingUp className="h-4 w-4 text-[var(--accent-text)]" />
        <Term id="forecast">Vorschau auf dieses Quartal</Term>
      </h4>

      {failed && !planned ? (
        <p className="font-ui mt-1.5 text-xs text-[var(--text-secondary)]">
          Die Vorschau ist gerade nicht möglich. Der Preis lässt sich trotzdem setzen.
        </p>
      ) : !planned ? (
        <p className="font-ui mt-1.5 text-xs text-[var(--text-secondary)]">Wird geschätzt …</p>
      ) : (
        <>
          <p className="font-ui mt-1.5 text-sm leading-snug text-[var(--text-primary)]">
            Bei {formatCurrency(planned.avgPriceUsd)}:{' '}
            <strong>{formatUnitsRange(planned.soldUnits)} Verkäufe</strong>,{' '}
            <Term id="contribution" /> {formatMoneyRange(planned.contributionUsd)}.
          </p>
          <p className="font-ui mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
            <Term id="netResult">Ergebnis der ganzen Firma</Term>:{' '}
            {formatMoneyRange(planned.companyProfitUsd)}.{limit ? ` ${limit}` : ''}
          </p>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {forecast?.points.map((point) => {
              const isPlanned = point.priceFactor === 1;
              const label = isPlanned
                ? 'Geplant'
                : `Preis ${point.priceFactor > 1 ? '+' : '−'}${Math.round(Math.abs(point.priceFactor - 1) * 100)} %`;
              const mid = (point.contributionUsd.low + point.contributionUsd.high) / 2;
              return (
                <button
                  key={point.priceFactor}
                  type="button"
                  disabled={isPlanned || !onPickPriceFactor}
                  onClick={() => onPickPriceFactor?.(point.priceFactor)}
                  className={`font-ui min-h-[44px] rounded-[var(--radius-control)] border px-1.5 py-1.5 text-center text-[11px] leading-tight text-[var(--text-secondary)] ${
                    isPlanned
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <span className="block font-semibold text-[var(--text-primary)]">{label}</span>
                  <span className="block">
                    {point.soldUnits.low === point.soldUnits.high
                      ? point.soldUnits.low
                      : `${point.soldUnits.low}–${point.soldUnits.high}`}{' '}
                    Stück
                  </span>
                  <span className="font-mono-num block font-bold text-[var(--text-primary)]">
                    {formatCurrency(roundLikeAnEstimate(mid), { compact: true })}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="font-ui mt-1.5 text-[11px] leading-snug text-[var(--text-muted)]">
            Unterste Zeile: geschätzter Rohgewinn. Genauigkeit ±{forecast?.uncertaintyPct} %
            {gameState.playerCompany.managers.sales
              ? ' dank Verkaufsleitung.'
              : '. Eine Verkaufsleitung schätzt genauer.'}
          </p>
        </>
      )}
    </section>
  );
};
