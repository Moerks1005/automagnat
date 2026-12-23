import type { ManufacturerDefinition } from '../types/dataSchemas';

export type RivalStrategyId = 'mass' | 'luxury' | 'range' | 'sport';

export interface RivalStrategy {
  label: string;
  description: string;
  /** Price relative to what buyers consider the car to be worth */
  priceToWorth: number;
  /** Price limits relative to the unit cost */
  minMarkup: number;
  maxMarkup: number;
  maxModels: number;
  /** Cars per quarter beyond which the company does not want to grow, by calendar year */
  capacityLimit: (year: number) => number;
  usesAssemblyLines: boolean;
}

export const STRATEGIES: Record<RivalStrategyId, RivalStrategy> = {
  mass: {
    label: 'Masse',
    description: 'Viele günstige Autos, große Werke, niedrige Preise.',
    priceToWorth: 0.95,
    minMarkup: 1.26,
    maxMarkup: 1.62,
    maxModels: 2,
    capacityLimit: () => Infinity,
    usesAssemblyLines: true,
  },
  luxury: {
    label: 'Luxus',
    description: 'Wenige teure Autos in hoher Qualität, kleine Werke.',
    priceToWorth: 1.06,
    minMarkup: 1.4,
    maxMarkup: 2.5,
    maxModels: 2,
    capacityLimit: (year) => (year < 1912 ? 260 : year < 1922 ? 1000 : 4200),
    usesAssemblyLines: false,
  },
  range: {
    label: 'Modellvielfalt',
    description: 'Für jeden Geldbeutel ein Auto, ständig neue Modelle.',
    priceToWorth: 1,
    minMarkup: 1.3,
    maxMarkup: 1.85,
    maxModels: 3,
    capacityLimit: () => Infinity,
    usesAssemblyLines: true,
  },
  sport: {
    label: 'Technik & Sport',
    description: 'Neue Technik zuerst, sportliche Autos, mittlere Stückzahlen.',
    priceToWorth: 1.02,
    minMarkup: 1.35,
    maxMarkup: 2.1,
    maxModels: 2,
    capacityLimit: (year) => (year < 1912 ? 400 : year < 1922 ? 2500 : 20000),
    usesAssemblyLines: true,
  },
};

/** Strategy of a rival brand, or null for brands the game does not know a character for */
export function describeRivalStrategy(manufacturer: ManufacturerDefinition | undefined): RivalStrategy | null {
  return manufacturer ? STRATEGIES[getRivalStrategy(manufacturer.personality)] : null;
}

export function getRivalStrategy(personality: ManufacturerDefinition['personality']): RivalStrategyId {
  if (personality.luxuryFocus >= 0.7) return 'luxury';
  if (personality.massMarket >= 0.7) return 'mass';
  if (personality.innovation >= 0.75) return 'sport';
  return 'range';
}
