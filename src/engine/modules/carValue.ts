import type { AttributeKey, BuyerSegment, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, VehicleModel } from '../types/gameState';

/** What each group of buyers looks for in a car; the weights of a group add up to 1 */
export const SEGMENT_ATTRIBUTE_WEIGHTS: Record<BuyerSegment, Record<AttributeKey, number>> = {
  economy: {
    efficiency: 0.34,
    reliability: 0.28,
    comfort: 0.12,
    safety: 0.12,
    performance: 0.08,
    style: 0.06,
  },
  family: {
    reliability: 0.28,
    comfort: 0.24,
    safety: 0.24,
    efficiency: 0.14,
    style: 0.06,
    performance: 0.04,
  },
  executive: {
    comfort: 0.28,
    style: 0.22,
    performance: 0.18,
    safety: 0.16,
    reliability: 0.12,
    efficiency: 0.04,
  },
  luxury: {
    comfort: 0.34,
    style: 0.26,
    safety: 0.16,
    performance: 0.14,
    reliability: 0.1,
    efficiency: 0,
  },
  sport: {
    performance: 0.42,
    style: 0.28,
    safety: 0.1,
    reliability: 0.1,
    comfort: 0.06,
    efficiency: 0.04,
  },
  utility: {
    reliability: 0.36,
    efficiency: 0.24,
    performance: 0.18,
    safety: 0.12,
    comfort: 0.08,
    style: 0.02,
  },
};

/** How much a group spends on a car of the same standing, compared with an average buyer */
const SEGMENT_SPENDING: Record<BuyerSegment, number> = {
  economy: 0.75,
  family: 0.95,
  executive: 1.3,
  luxury: 1.6,
  sport: 1.4,
  utility: 0.9,
};

/** Usual price of a decent car at normal raw material prices */
const USUAL_PRICE_ANCHORS: Array<[year: number, priceUsd: number]> = [
  [1900, 690],
  [1905, 710],
  [1910, 750],
  [1915, 760],
  [1925, 740],
  [1935, 860],
];

/** Fitness for a group (0..100) that corresponds to a decent car */
const DECENT_FITNESS = 60;
const FITNESS_VALUE_GROWTH = 2.3;
const PRESTIGE_PREMIUM = 0.3;

/** Before mass production only a small part of the possible price cuts was within reach */
const MIN_PRICE_LEVEL_ANCHORS: Array<[year: number, level: number]> = [
  [1908, 0.94],
  [1925, 0.7],
];
const MAX_PRICE_LEVEL = 1.2;
const PRICE_LEVEL_INERTIA = 0.9;

/** Share of the motorised public that buys a new car per quarter; the first cars wore out quickly */
const BUYER_RATE_ANCHORS: Array<[year: number, rate: number]> = [
  [1905, 0.042],
  [1912, 0.028],
];

function interpolate(anchors: Array<[number, number]>, year: number): number {
  const next = anchors.findIndex(([y]) => y >= year);
  if (next === 0) return anchors[0][1];
  if (next === -1) return anchors[anchors.length - 1][1];
  const [fromYear, from] = anchors[next - 1];
  const [toYear, to] = anchors[next];
  return from + ((to - from) * (year - fromYear)) / (toYear - fromYear);
}

/** Cars wanted per quarter in a region before the business cycle and prices are considered */
export function computeBaseMarketUnits(
  macro: { populationM: number; motorizationRate: number },
  year: number
): number {
  return macro.populationM * 1000 * macro.motorizationRate * interpolate(BUYER_RATE_ANCHORS, year);
}

function computeUsualPriceUsd(state: Pick<GameState, 'date' | 'commodityPrices' | 'marketPriceLevel'>): number {
  const { steel = 100, rubber = 100, wood_textile: wood = 100 } = state.commodityPrices;
  const materials = (0.7 * steel + 0.12 * rubber + 0.18 * wood) / 100;
  const year = state.date.year + (state.date.quarter - 1) / 4;
  return (
    interpolate(USUAL_PRICE_ANCHORS, year) * (0.3 + 0.7 * materials) * (state.marketPriceLevel ?? 1)
  );
}

type RatedCar = Pick<VehicleModel, 'attributes' | 'bodyStyleId'>;

/** How well a car suits a group of buyers, 0..100 */
export function computeSegmentFitness(model: Pick<VehicleModel, 'attributes'>, segment: BuyerSegment): number {
  const weights = SEGMENT_ATTRIBUTE_WEIGHTS[segment];
  return (Object.keys(weights) as AttributeKey[]).reduce(
    (sum, key) => sum + model.attributes[key] * weights[key],
    0
  );
}

/**
 * What a group of buyers considers a car to be worth. It depends on the car, the brand and on what
 * comparable cars cost in the market, but never on what the maker spent on building it.
 */
export function computeSegmentValueUsd(
  company: CompanyState,
  model: RatedCar,
  regionId: string,
  segment: BuyerSegment,
  state: Pick<GameState, 'date' | 'commodityPrices' | 'marketPriceLevel'>
): number {
  const { prestige } = company.regionalImages[regionId] ?? company.globalImage;
  const fitness = computeSegmentFitness(model, segment);
  return (
    computeUsualPriceUsd(state) *
    SEGMENT_SPENDING[segment] *
    Math.exp((FITNESS_VALUE_GROWTH * (fitness - DECENT_FITNESS)) / 100) *
    (1 + PRESTIGE_PREMIUM * ((prestige - 40) / 100))
  );
}

/** Price the buyers a car is made for consider appropriate, averaged by how many of them there are */
export function computeFairValuePriceUsd(
  company: CompanyState,
  model: RatedCar,
  regionId: string,
  state: Pick<GameState, 'date' | 'commodityPrices' | 'marketPriceLevel'>,
  dataset: StaticGameDataset
): number {
  const segments = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId)?.targetSegments ?? [
    'family',
  ];
  const demand = dataset.regions.find((r) => r.id === regionId)?.segmentDemandWeights;
  let valueSum = 0;
  let weightSum = 0;
  for (const segment of segments) {
    const weight = Math.max(0.01, demand?.[segment] ?? 1);
    valueSum += weight * computeSegmentValueUsd(company, model, regionId, segment, state);
    weightSum += weight;
  }
  return Math.max(200, valueSum / Math.max(0.01, weightSum));
}

/**
 * Competition moves the price level: if cars were mostly sold below what buyers considered
 * appropriate, those lower prices become the new normal. Without pressure it slowly recovers.
 */
export function updateMarketPriceLevel(state: GameState, paidToValueRatio: number | null): void {
  const current = state.marketPriceLevel ?? 1;
  const observed = paidToValueRatio === null ? 1 : current * paidToValueRatio;
  const recovering = current + (1 - current) * 0.02;
  const next = recovering * PRICE_LEVEL_INERTIA + observed * (1 - PRICE_LEVEL_INERTIA);
  state.marketPriceLevel = Number(
    Math.max(interpolate(MIN_PRICE_LEVEL_ANCHORS, state.date.year), Math.min(MAX_PRICE_LEVEL, next)).toFixed(4)
  );
}
