import type { FactoryTierId } from './types/dataSchemas';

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
}

export const FACTORY_TIERS: Record<FactoryTierId, FactoryTierConfig> = {
  workshop: {
    id: 'workshop',
    name: 'Manufaktur-Werkstatt',
    capacityPerQuarter: 65,
    fixedCostPerQuarterUsd: 5500,
    buildCostUsd: 18000,
    buildQuarters: 2,
    retoolQuarters: 1,
    laborMultiplier: 1.15,
    availableFromYear: 1900,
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
  },
};
