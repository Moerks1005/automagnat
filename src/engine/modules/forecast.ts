import type { StaticGameDataset } from '../types/dataSchemas';
import type { PlayerCommand } from '../types/commands';
import type { CompanyState, GameState } from '../types/gameState';
import type { SalesBottleneck } from '../types/report';
import { stepQuarter } from '../turnPipeline';
import { getManagerSkill } from './managerSkill';

export interface ForecastRange {
  low: number;
  high: number;
}

export interface ModelSalesForecastPoint {
  /** Factor applied to the model's regional prices, 1 = the prices as planned */
  priceFactor: number;
  avgPriceUsd: number;
  interestedUnits: ForecastRange;
  soldUnits: ForecastRange;
  /** Revenue minus unit costs of the cars sold, before plant and overhead costs */
  contributionUsd: ForecastRange;
  /** Net result of the whole company, without unforeseeable events */
  companyProfitUsd: ForecastRange;
  bottleneck: SalesBottleneck;
}

export interface ModelSalesForecast {
  modelId: string;
  uncertaintyPct: number;
  points: ModelSalesForecastPoint[];
}

export interface ModelSalesForecastRequest {
  state: GameState;
  commands: PlayerCommand[];
  modelId: string;
  priceFactors: number[];
}

/** Half width of the forecast range: a sales manager knows the market better than guesswork */
export function computeForecastUncertainty(company: CompanyState, currentQuarter: number): number {
  const manager = company.managers.sales;
  if (!manager) return 0.25;
  return 0.22 - 0.0014 * getManagerSkill(company, manager, currentQuarter);
}

/** Stable per model and quarter, so the range neither flickers nor always centres on the truth */
function computeForecastBias(state: GameState, modelId: string): number {
  let hash = (state.seed ^ (state.date.totalQuartersElapsed * 2654435761)) >>> 0;
  for (let i = 0; i < modelId.length; i++) {
    hash = Math.imul(hash ^ modelId.charCodeAt(i), 16777619) >>> 0;
  }
  return (hash / 0xffffffff) * 2 - 1;
}

function toRange(value: number, bias: number, halfWidth: number): ForecastRange {
  const centre = value * (1 + bias * halfWidth * 0.5);
  return { low: Math.floor(centre * (1 - halfWidth)), high: Math.ceil(centre * (1 + halfWidth)) };
}

function forecastPoint(
  request: ModelSalesForecastRequest,
  priceFactor: number,
  halfWidth: number,
  dataset: StaticGameDataset
): ModelSalesForecastPoint | null {
  const { state, modelId } = request;
  const commands = [...request.commands];

  // Planned prices are the current ones plus every price order already queued
  const model = state.playerCompany.models.find((m) => m.id === modelId);
  if (!model) return null;
  const prices: Record<string, number> = { ...model.regionalPrices };
  const enabled: Record<string, boolean> = { ...model.regionalSalesEnabled };
  for (const cmd of commands) {
    if (cmd.type === 'setModelGlobalPrice' && cmd.payload.modelId === modelId) {
      for (const region of dataset.regions) prices[region.id] = cmd.payload.priceUsd;
    } else if (cmd.type === 'setModelPrice' && cmd.payload.modelId === modelId) {
      prices[cmd.payload.regionId] = cmd.payload.priceUsd;
    } else if (cmd.type === 'toggleModelRegion' && cmd.payload.modelId === modelId) {
      enabled[cmd.payload.regionId] = cmd.payload.enabled;
    }
  }
  if (priceFactor !== 1) {
    for (const [regionId, priceUsd] of Object.entries(prices)) {
      commands.push({
        type: 'setModelPrice',
        payload: { modelId, regionId, priceUsd: Math.round(priceUsd * priceFactor) },
      });
    }
  }

  const { report } = stepQuarter(state, commands, dataset, { isForecast: true });
  const summary = report.modelSummaries.find((m) => m.modelId === modelId);
  const regions = summary?.diagnostics?.regions ?? [];
  const sold = summary?.unitsSold ?? 0;
  const interested = summary?.diagnostics?.interestedUnits ?? 0;
  const sellableUnits = regions.reduce(
    (sum, r) => sum + Math.min(r.stockBefore, r.dealerCapacity),
    0
  );

  const bias = computeForecastBias(state, modelId);
  const interestedUnits = toRange(Math.max(interested, sold), bias, halfWidth);
  const soldUnits: ForecastRange = {
    low: Math.min(sold, sellableUnits, interestedUnits.low),
    high: Math.max(sold, Math.min(sellableUnits, interestedUnits.high)),
  };

  const enabledPrices = Object.entries(prices)
    .filter(([regionId]) => enabled[regionId])
    .map(([, priceUsd]) => priceUsd * priceFactor);
  const listAverage =
    enabledPrices.length > 0
      ? enabledPrices.reduce((sum, p) => sum + p, 0) / enabledPrices.length
      : 0;
  const unitMarginUsd = summary && sold > 0 ? summary.grossProfitUsd / sold : listAverage - model.unitCostUsd;
  const baseProfitUsd =
    report.financialSummary.netProfitUsd - report.financialSummary.eventCashDeltaUsd;
  const profitAt = (units: number) => Math.round(baseProfitUsd + (units - sold) * unitMarginUsd);
  const contributionAt = (units: number) => Math.round(units * unitMarginUsd);
  const ordered = (a: number, b: number): ForecastRange => ({
    low: Math.min(a, b),
    high: Math.max(a, b),
  });

  const lostTo = (kind: SalesBottleneck) =>
    regions
      .filter((r) => r.bottleneck === kind)
      .reduce((sum, r) => sum + Math.max(0, r.interestedUnits - r.soldUnits), 0);
  const missedStock = lostTo('stock');
  const missedDealers = lostTo('dealers');
  const missedLimit = Math.max(2, interested * 0.1);

  return {
    priceFactor,
    avgPriceUsd: Math.round(sold > 0 && summary ? summary.revenueUsd / sold : listAverage),
    interestedUnits,
    soldUnits,
    contributionUsd: ordered(contributionAt(soldUnits.low), contributionAt(soldUnits.high)),
    companyProfitUsd: ordered(profitAt(soldUnits.low), profitAt(soldUnits.high)),
    bottleneck:
      Math.max(missedStock, missedDealers) < missedLimit
        ? 'demand'
        : missedDealers > missedStock
          ? 'dealers'
          : 'stock',
  };
}

/** Plays the coming quarter through with the planned orders and blurs the outcome to a range */
export function forecastModelSales(
  request: ModelSalesForecastRequest,
  dataset: StaticGameDataset
): ModelSalesForecast {
  const halfWidth = computeForecastUncertainty(
    request.state.playerCompany,
    request.state.date.totalQuartersElapsed
  );
  return {
    modelId: request.modelId,
    uncertaintyPct: Math.round(halfWidth * 100),
    points: request.priceFactors
      .map((factor) => forecastPoint(request, factor, halfWidth, dataset))
      .filter((p): p is ModelSalesForecastPoint => p !== null),
  };
}
