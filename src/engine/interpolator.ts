import type {
  BodyStyleDefinition,
  CommodityDefinition,
  CommodityId,
  RegionDefinition,
  RegionMacroAnchor,
} from './types/dataSchemas';

const ALL_COMMODITY_IDS: readonly CommodityId[] = [
  'steel',
  'rubber',
  'oil_fuel',
  'wood_textile',
  'aluminum',
  'semiconductors',
  'lithium',
];

function toDecimalYear(year: number, quarter: 1 | 2 | 3 | 4): number {
  return year + (quarter - 1) / 4;
}

function isSortedByYear<T extends { year: number }>(anchors: T[]): boolean {
  for (let i = 1; i < anchors.length; i += 1) {
    if (anchors[i].year < anchors[i - 1].year) {
      return false;
    }
  }
  return true;
}

export function interpolateAnchors<T extends { year: number }>(
  anchors: T[],
  year: number,
  quarter: 1 | 2 | 3 | 4,
): T {
  if (anchors.length === 0) {
    throw new Error('Cannot interpolate empty anchors array');
  }

  const sorted = isSortedByYear(anchors) ? anchors : [...anchors].sort((a, b) => a.year - b.year);
  const targetDate = toDecimalYear(year, quarter);

  if (sorted.length === 1 || targetDate <= sorted[0].year) {
    return { ...sorted[0] };
  }

  const last = sorted[sorted.length - 1];
  if (targetDate >= last.year) {
    return { ...last };
  }

  let lower = sorted[0];
  let upper = last;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    if (targetDate >= sorted[i].year && targetDate <= sorted[i + 1].year) {
      lower = sorted[i];
      upper = sorted[i + 1];
      break;
    }
  }

  const span = upper.year - lower.year;
  if (span <= 0) {
    return { ...upper };
  }

  const t = (targetDate - lower.year) / span;
  const result = { ...lower } as Record<string, unknown>;
  const lowerRecord = lower as Record<string, unknown>;
  const upperRecord = upper as Record<string, unknown>;

  for (const key of Object.keys(lowerRecord)) {
    const a = lowerRecord[key];
    const b = upperRecord[key];
    if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b)) {
      result[key] = a + (b - a) * t;
    } else if (t >= 0.5 && b !== undefined) {
      result[key] = b;
    }
  }

  return result as T;
}

export function getRegionMacroAtDate(
  region: RegionDefinition,
  year: number,
  quarter: 1 | 2 | 3 | 4,
): RegionMacroAnchor {
  return interpolateAnchors(region.anchors, year, quarter);
}

export function getCommodityPricesAtDate(
  commodities: CommodityDefinition[],
  year: number,
  quarter: 1 | 2 | 3 | 4,
): Record<CommodityId, number> {
  const result = {} as Record<CommodityId, number>;
  for (const id of ALL_COMMODITY_IDS) {
    result[id] = 100;
  }

  for (const commodity of commodities) {
    if (commodity.anchors.length > 0) {
      const interpolated = interpolateAnchors(commodity.anchors, year, quarter);
      result[commodity.id] = Math.max(10, Number(interpolated.priceIndex.toFixed(2)));
    }
  }

  return result;
}

export function getBodyStylePopularityAtDate(
  bodyStyles: BodyStyleDefinition[],
  year: number,
  quarter: 1 | 2 | 3 | 4,
): Record<string, number> {
  const weights: Record<string, number> = {};
  const decimalYear = toDecimalYear(year, quarter);

  for (const style of bodyStyles) {
    if (decimalYear < style.availableFromYear) {
      weights[style.id] = 0;
      continue;
    }
    if (style.obsoleteAfterYear !== undefined && decimalYear > style.obsoleteAfterYear) {
      weights[style.id] = 0;
      continue;
    }
    if (style.popularityAnchors.length === 0) {
      weights[style.id] = 0;
      continue;
    }
    const interpolated = interpolateAnchors(style.popularityAnchors, year, quarter);
    weights[style.id] = Math.max(0, Number(interpolated.weight.toFixed(4)));
  }

  return weights;
}
