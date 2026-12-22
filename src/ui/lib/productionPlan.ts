import type { ModelSalesForecastPoint } from '../../engine/modules/forecast';
import type { CompanyState } from '../../engine/types/gameState';

export function countStock(company: CompanyState, modelId: string): number {
  return Object.values(company.regionalInventory).reduce(
    (sum, models) => sum + (models[modelId] ?? 0),
    0
  );
}

/** Enough cars for the optimistic end of the forecast, minus those already in stock */
export function suggestProductionUnits(
  point: Pick<ModelSalesForecastPoint, 'interestedUnits'>,
  stockUnits: number,
  capacity: number
): number {
  return Math.max(0, Math.min(capacity, point.interestedUnits.high - stockUnits));
}

/** Spreads an output over several plants in proportion to their size, without losing a unit */
export function splitUnitsByCapacity(units: number, capacities: number[]): number[] {
  let remainingUnits = units;
  let remainingCapacity = capacities.reduce((sum, c) => sum + c, 0);
  return capacities.map((capacity) => {
    const share =
      remainingCapacity > 0 ? Math.round((remainingUnits * capacity) / remainingCapacity) : 0;
    remainingUnits -= share;
    remainingCapacity -= capacity;
    return share;
  });
}
