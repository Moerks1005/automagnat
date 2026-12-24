import type { FactoryTierId } from './types/dataSchemas';
import type { FactoryState } from './types/gameState';

export interface FactoryTierConfig {
  id: FactoryTierId;
  name: string;
  capacityPerQuarter: number;
  fixedCostPerQuarterUsd: number;
  buildCostUsd: number;
  buildQuarters: number;
  retoolQuarters: number;
  laborMultiplier: number;
  availableFromYear: number;
  /** How often the plant can be doubled in size */
  maxExpansionLevel: number;
  maxShifts: 1 | 2 | 3;
  /** Lines of a plant of basic size, each expansion adds one; null = builds any car by hand */
  baseLines: number | null;
}

export const FACTORY_TIERS: Record<FactoryTierId, FactoryTierConfig> = {
  workshop: {
    id: 'workshop',
    name: 'Manufaktur-Werkstatt',
    capacityPerQuarter: 65,
    fixedCostPerQuarterUsd: 4800,
    buildCostUsd: 18000,
    buildQuarters: 2,
    retoolQuarters: 0,
    laborMultiplier: 1.15,
    availableFromYear: 1900,
    maxExpansionLevel: 2,
    maxShifts: 1,
    baseLines: null,
  },
  batch_line: {
    id: 'batch_line',
    name: 'Gruppenfertigung',
    capacityPerQuarter: 260,
    fixedCostPerQuarterUsd: 19000,
    buildCostUsd: 52000,
    buildQuarters: 3,
    retoolQuarters: 2,
    laborMultiplier: 0.92,
    availableFromYear: 1906,
    maxExpansionLevel: 3,
    maxShifts: 2,
    baseLines: 2,
  },
  assembly_line: {
    id: 'assembly_line',
    name: 'Fließbandwerk',
    capacityPerQuarter: 1200,
    fixedCostPerQuarterUsd: 58000,
    buildCostUsd: 145000,
    buildQuarters: 4,
    retoolQuarters: 3,
    laborMultiplier: 0.65,
    availableFromYear: 1913,
    maxExpansionLevel: 9,
    maxShifts: 3,
    baseLines: 3,
  },
  automated_line: {
    id: 'automated_line',
    name: 'Automatisierte Linie',
    capacityPerQuarter: 3500,
    fixedCostPerQuarterUsd: 135000,
    buildCostUsd: 380000,
    buildQuarters: 5,
    retoolQuarters: 3,
    laborMultiplier: 0.45,
    availableFromYear: 1975,
    maxExpansionLevel: 8,
    maxShifts: 3,
    baseLines: 4,
  },
};

/** Each expansion doubles the floor space, but costs and overheads grow more slowly */
const EXPANSION_COST_GROWTH = 1.75;
const EXPANSION_FIXED_COST_GROWTH = 1.72;
export const EXPANSION_QUARTERS = 2;

export type FactoryShifts = 1 | 2 | 3;

interface ShiftConfig {
  capacityFactor: number;
  fixedCostFactor: number;
  /** Extra pay for late and night work */
  laborFactor: number;
}

export const SHIFT_CONFIG: Record<FactoryShifts, ShiftConfig> = {
  1: { capacityFactor: 1, fixedCostFactor: 1, laborFactor: 1 },
  2: { capacityFactor: 1.8, fixedCostFactor: 1.35, laborFactor: 1.08 },
  3: { capacityFactor: 2.4, fixedCostFactor: 1.65, laborFactor: 1.2 },
};

/** Foremen, tools and parts stores for every line beyond the first, as a share of the fixed costs */
export const EXTRA_LINE_FIXED_COST_SHARE = 0.05;

type FactorySize = Pick<FactoryState, 'tier' | 'expansionLevel' | 'shifts' | 'lineCount'>;

export function computeFactoryCapacity(factory: FactorySize): number {
  return Math.round(
    FACTORY_TIERS[factory.tier].capacityPerQuarter *
      Math.pow(2, factory.expansionLevel ?? 0) *
      SHIFT_CONFIG[factory.shifts ?? 1].capacityFactor
  );
}

export function computeFactoryFixedCostUsd(factory: FactorySize): number {
  return Math.round(
    FACTORY_TIERS[factory.tier].fixedCostPerQuarterUsd *
      Math.pow(EXPANSION_FIXED_COST_GROWTH, factory.expansionLevel ?? 0) *
      SHIFT_CONFIG[factory.shifts ?? 1].fixedCostFactor *
      (1 + EXTRA_LINE_FIXED_COST_SHARE * ((factory.lineCount ?? 1) - 1))
  );
}

/** What it cost to build the plant in its present size */
export function computeFactoryValueUsd(factory: Pick<FactoryState, 'tier' | 'expansionLevel'>): number {
  return Math.round(
    FACTORY_TIERS[factory.tier].buildCostUsd *
      Math.pow(EXPANSION_COST_GROWTH, factory.expansionLevel ?? 0)
  );
}

/** Writes the figures that follow from tier, size and shifts back to the plant */
export function syncFactoryFigures(factory: FactoryState): void {
  factory.capacityPerQuarter = computeFactoryCapacity(factory);
  factory.fixedCostPerQuarterUsd = computeFactoryFixedCostUsd(factory);
}

export interface ExpansionOffer {
  costUsd: number;
  capacityPerQuarter: number;
  fixedCostPerQuarterUsd: number;
  quarters: number;
}

/** The next doubling of a plant, or null while it is busy or already as large as its type allows */
export function getExpansionOffer(factory: FactoryState): ExpansionOffer | null {
  const level = factory.expansionLevel ?? 0;
  if (factory.status !== 'active' || factory.expansionQuartersRemaining) return null;
  if (level >= FACTORY_TIERS[factory.tier].maxExpansionLevel) return null;
  const larger = { ...factory, expansionLevel: level + 1 };
  return {
    costUsd: computeFactoryValueUsd(larger) - computeFactoryValueUsd(factory),
    capacityPerQuarter: computeFactoryCapacity(larger),
    fixedCostPerQuarterUsd: computeFactoryFixedCostUsd(larger),
    quarters: EXPANSION_QUARTERS,
  };
}

/** Recruiting and training for an additional shift; sending one home costs nothing */
export function computeShiftChangeCostUsd(factory: FactoryState, shifts: FactoryShifts): number {
  const added = computeFactoryCapacity({ ...factory, shifts }) - factory.capacityPerQuarter;
  return Math.max(0, Math.round(added * 14));
}

export interface TierUpgradeOffer {
  costUsd: number;
  expansionLevel: number;
  capacityPerQuarter: number;
  fixedCostPerQuarterUsd: number;
}

/** A converted plant is never smaller than before, so large plants pay for more of the new lines */
export function getTierUpgradeOffer(factory: FactoryState, targetTier: FactoryTierId): TierUpgradeOffer {
  const target = FACTORY_TIERS[targetTier];
  const oldBase = computeFactoryCapacity({ ...factory, shifts: 1 });
  let expansionLevel = 0;
  while (
    expansionLevel < target.maxExpansionLevel &&
    target.capacityPerQuarter * Math.pow(2, expansionLevel) < oldBase
  ) {
    expansionLevel += 1;
  }
  const upgraded = {
    tier: targetTier,
    expansionLevel,
    shifts: 1 as const,
    lineCount: factory.lineCount,
  };
  return {
    costUsd: Math.round(computeFactoryValueUsd(upgraded) * 0.72),
    expansionLevel,
    capacityPerQuarter: computeFactoryCapacity(upgraded),
    fixedCostPerQuarterUsd: computeFactoryFixedCostUsd(upgraded),
  };
}
