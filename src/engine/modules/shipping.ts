import type { StaticGameDataset } from '../types/dataSchemas';
import type { GameState, VehicleModel } from '../types/gameState';

const DEFAULT_TARIFF_PCT = 15;

/** Regions of one country trade without customs duties */
function getCustomsArea(regionId: string): string {
  return regionId.startsWith('us_') ? 'us' : regionId;
}

export function getImportTariffPct(
  fromRegionId: string,
  toRegionId: string,
  state: Pick<GameState, 'regionStates'>
): number {
  if (getCustomsArea(fromRegionId) === getCustomsArea(toRegionId)) return 0;
  return state.regionStates[toRegionId]?.macro.importTariffPct ?? DEFAULT_TARIFF_PCT;
}

export function getShippingCostUsd(
  fromRegionId: string,
  toRegionId: string,
  dataset: Pick<StaticGameDataset, 'regions'>
): number {
  return (
    dataset.regions.find((r) => r.id === fromRegionId)?.shippingCostPerUnit[toRegionId] ??
    (toRegionId === fromRegionId ? 10 : 95)
  );
}

/** Freight and customs duty for bringing one car from the plant to a sales region */
export function computeDeliveryCostUsd(
  unitCostUsd: number,
  fromRegionId: string,
  toRegionId: string,
  state: Pick<GameState, 'regionStates'>,
  dataset: Pick<StaticGameDataset, 'regions'>
): number {
  return (
    getShippingCostUsd(fromRegionId, toRegionId, dataset) +
    unitCostUsd * (getImportTariffPct(fromRegionId, toRegionId, state) / 100)
  );
}

/** Below this share of the profit at the plant's location, sending cars abroad ties up money */
export const MIN_EXPORT_PROFIT_RATIO = 0.45;

/** Profit per car in a region compared with selling it where it is built (1 = just as good) */
export function computeExportProfitRatio(
  model: Pick<VehicleModel, 'unitCostUsd' | 'regionalPrices'>,
  plantRegionId: string,
  regionId: string,
  state: Pick<GameState, 'regionStates'>,
  dataset: Pick<StaticGameDataset, 'regions'>
): number {
  if (regionId === plantRegionId) return 1;
  const marginUsd = (id: string) => (model.regionalPrices[id] ?? 0) - model.unitCostUsd;
  const deliveryUsd = computeDeliveryCostUsd(
    model.unitCostUsd,
    plantRegionId,
    regionId,
    state,
    dataset
  );
  return (marginUsd(regionId) - deliveryUsd) / Math.max(1, marginUsd(plantRegionId));
}
