import { rollFor } from '../prng';
import type { ImageAxis, StaticGameDataset } from '../types/dataSchemas';
import type {
  CompanyState,
  GameState,
  RaceEffort,
  RaceEntry,
  RaceKind,
  RaceReport,
  VehicleModel,
} from '../types/gameState';
import { isInProduction } from './rd';
import { getRivalStrategy, type RivalStrategyId } from './rivalStrategy';

export interface RaceKindConfig {
  label: string;
  description: string;
  weights: { performance: number; reliability: number; efficiency: number };
  /** Share of an ordinary field that drops out */
  attrition: number;
  image: Partial<Record<ImageAxis, number>>;
}

export const RACE_KINDS: Record<RaceKind, RaceKindConfig> = {
  reliability: {
    label: 'Zuverlässigkeitsfahrt',
    description: 'Mehrere Tage über schlechte Straßen. Haltbarkeit zählt mehr als Tempo.',
    weights: { performance: 0.15, reliability: 0.6, efficiency: 0.25 },
    attrition: 0.25,
    image: { reliability: 3, innovation: 1 },
  },
  grand_prix: {
    label: 'Straßenrennen',
    description: 'Lange Strecke mit hohem Tempo. Nur wer durchhält, kann gewinnen.',
    weights: { performance: 0.65, reliability: 0.35, efficiency: 0 },
    attrition: 0.4,
    image: { sportiness: 3.5, prestige: 1.5 },
  },
  hill_climb: {
    label: 'Bergrennen',
    description: 'Kurz und steil. Fast nur die Leistung entscheidet.',
    weights: { performance: 0.9, reliability: 0.1, efficiency: 0 },
    attrition: 0.12,
    image: { sportiness: 2.5, innovation: 0.5 },
  },
};

export interface RaceEffortConfig {
  label: string;
  description: string;
  costFactor: number;
  scoreBonus: number;
}

export const RACE_EFFORTS: Record<RaceEffort, RaceEffortConfig> = {
  stock: {
    label: 'Serienwagen',
    description: 'Ein Auto aus der Produktion mit einem Fahrer aus dem Haus.',
    costFactor: 1,
    scoreBonus: 0,
  },
  tuned: {
    label: 'Vorbereitet',
    description: 'Überarbeiteter Motor, erfahrener Fahrer, Ersatzteile an der Strecke.',
    costFactor: 3,
    scoreBonus: 9,
  },
  works: {
    label: 'Werksteam',
    description: 'Eigene Rennmannschaft mit mehreren Autos und bekannten Fahrern.',
    costFactor: 8,
    scoreBonus: 18,
  },
};

export const RACE_EFFORT_ORDER: RaceEffort[] = ['stock', 'tuned', 'works'];

const COST_ANCHOR_YEAR = 1900;
const BASE_COST_USD = 700;
const COST_GROWTH_PER_YEAR = 1.055;
const MAX_RIVALS = 11;
const MIN_FIELD = 3;
const LUCK_POINTS = 26;
const FAME_QUARTERS = 4;
/** Outside the home region fewer people read about the race */
const IMAGE_ABROAD = 0.4;

type RaceCircuit = 'americas' | 'europe' | 'overseas';

const AMERICAN_REGIONS = new Set([
  'us_northeast',
  'us_midwest',
  'us_west_south',
  'canada',
  'latin_america',
]);
const OVERSEAS_REGIONS = new Set(['east_asia', 'south_se_asia', 'oceania_africa']);

const RACE_NAMES: Record<RaceCircuit, Record<RaceKind, string>> = {
  americas: {
    reliability: 'Fernfahrt der Großen Seen',
    grand_prix: 'Großer Preis der Ostküste',
    hill_climb: 'Bergrennen am Pine Peak',
  },
  europe: {
    reliability: 'Alpenrand-Fernfahrt',
    grand_prix: 'Großer Preis der Landstraße',
    hill_climb: 'Bergrennen am Königsjoch',
  },
  overseas: {
    reliability: 'Küsten-Fernfahrt',
    grand_prix: 'Großer Preis der Hafenstädte',
    hill_climb: 'Bergrennen am Teepass',
  },
};

const RIVAL_HABITS: Record<RivalStrategyId, { chance: number; effort: RaceEffort }> = {
  sport: { chance: 0.9, effort: 'works' },
  luxury: { chance: 0.55, effort: 'tuned' },
  range: { chance: 0.45, effort: 'tuned' },
  mass: { chance: 0.35, effort: 'stock' },
};

function getCircuit(regionId: string): RaceCircuit {
  if (AMERICAN_REGIONS.has(regionId)) return 'americas';
  return OVERSEAS_REGIONS.has(regionId) ? 'overseas' : 'europe';
}

export interface Race {
  id: string;
  name: string;
  kind: RaceKind;
}

function isWarBreak(circuit: RaceCircuit, year: number, quarter: number): boolean {
  if (circuit === 'americas') return year === 1917 || year === 1918;
  return (year === 1914 && quarter >= 3) || (year > 1914 && year < 1919);
}

/** The race open to a company in a quarter, or null outside the season and in wartime */
export function getRace(regionId: string, year: number, quarter: 1 | 2 | 3 | 4): Race | null {
  const circuit = getCircuit(regionId);
  if (quarter === 1 || isWarBreak(circuit, year, quarter)) return null;
  const kind: RaceKind =
    quarter === 2 ? 'reliability' : quarter === 3 ? 'grand_prix' : 'hill_climb';
  return { id: `${circuit}_${year}_${quarter}`, kind, name: RACE_NAMES[circuit][kind] };
}

export function computeRaceCostUsd(effort: RaceEffort, year: number): number {
  const base = BASE_COST_USD * Math.pow(COST_GROWTH_PER_YEAR, year - COST_ANCHOR_YEAR);
  return Math.round((base * RACE_EFFORTS[effort].costFactor) / 50) * 50;
}

/** How well a car suits a race, 0..100; preparation and luck come on top */
export function computeRaceFitness(model: VehicleModel, kind: RaceKind): number {
  const { weights } = RACE_KINDS[kind];
  return (
    model.attributes.performance * weights.performance +
    model.attributes.reliability * weights.reliability +
    model.attributes.efficiency * weights.efficiency
  );
}

export function computeDropoutChance(model: VehicleModel, kind: RaceKind, year: number): number {
  const progress = Math.max(0.55, 1 - (year - COST_ANCHOR_YEAR) * 0.013);
  const care = 1.7 - model.attributes.reliability / 65;
  return Math.max(0.03, Math.min(0.75, RACE_KINDS[kind].attrition * progress * Math.max(0.3, care)));
}

export function canRace(model: VehicleModel): boolean {
  return isInProduction(model);
}

interface Starter {
  company: CompanyState;
  model: VehicleModel;
  effort: RaceEffort;
}

function pickRivalStarters(
  state: GameState,
  race: Race,
  dataset: StaticGameDataset
): Starter[] {
  const quarter = state.date.totalQuartersElapsed;
  const circuit = getCircuit(state.playerCompany.homeRegionId);
  const starters: Array<Starter & { keenness: number }> = [];
  for (const company of state.aiCompanies) {
    if (company.insolvencyQuarters > 0 || getCircuit(company.homeRegionId) !== circuit) continue;
    const manufacturer = dataset.manufacturers.find((m) => m.id === company.id);
    const habit = RIVAL_HABITS[manufacturer ? getRivalStrategy(manufacturer.personality) : 'range'];
    const keenness = habit.chance - rollFor(state.seed, quarter, `race-entry-${company.id}`);
    if (keenness < 0) continue;
    const model = company.models
      .filter(canRace)
      .sort((a, b) => computeRaceFitness(b, race.kind) - computeRaceFitness(a, race.kind))[0];
    if (model) starters.push({ company, model, effort: habit.effort, keenness });
  }
  return starters.sort((a, b) => b.keenness - a.keenness).slice(0, MAX_RIVALS);
}

/** A good result is worth more the bigger the field */
function computeFame(rank: number | null, fieldSize: number): number {
  if (rank === null) return 0;
  const fieldFactor = Math.min(1, 0.4 + fieldSize / 14);
  if (rank === 1) return 0.14 * fieldFactor;
  if (rank <= 3) return 0.07 * fieldFactor;
  return 0;
}

/** Buyers remember a good race for a year */
export function computeRaceUtility(model: VehicleModel, currentQuarter: number): number {
  return model.raceFame && model.raceFame.expiresQuarter > currentQuarter
    ? model.raceFame.utility
    : 0;
}

function applyResult(
  starter: Starter,
  race: Race,
  rank: number | null,
  fieldSize: number,
  state: GameState
): void {
  const { company, model } = starter;
  const fame = computeFame(rank, fieldSize);
  const current = computeRaceUtility(model, state.date.totalQuartersElapsed);
  if (fame > 0 && fame >= current) {
    model.raceFame = {
      utility: Number(fame.toFixed(3)),
      expiresQuarter: state.date.totalQuartersElapsed + 1 + FAME_QUARTERS,
    };
  }

  const imageFactor = rank === 1 ? 0.8 : rank !== null && rank <= 3 ? 0.4 : 0;
  const circuit = getCircuit(company.homeRegionId);
  for (const [regionId, image] of Object.entries(company.regionalImages)) {
    if (getCircuit(regionId) !== circuit) continue;
    for (const [axis, points] of Object.entries(RACE_KINDS[race.kind].image)) {
      const key = axis as ImageAxis;
      const gain = points * imageFactor * (regionId === company.homeRegionId ? 1 : IMAGE_ABROAD);
      image[key] = Math.max(0, Math.min(100, Number((image[key] + gain).toFixed(1))));
    }
  }
  const awareness = company.regionalBrandAwareness;
  const home = company.homeRegionId;
  if (awareness?.[home] !== undefined) {
    const gain = rank === 1 ? 3 : rank !== null && rank <= 3 ? 1.5 : 0;
    awareness[home] = Math.min(100, Number((awareness[home] + gain).toFixed(1)));
  }
}

function describePlayerResult(modelName: string, rank: number | null, fieldSize: number): string {
  if (rank === null) return `${modelName} bleibt unterwegs mit einem Defekt liegen.`;
  if (rank === 1) return `${modelName} gewinnt vor ${fieldSize - 1} Gegnern.`;
  if (rank <= 3) return `${modelName} fährt auf Platz ${rank} von ${fieldSize}.`;
  return `${modelName} kommt auf Platz ${rank} von ${fieldSize} ins Ziel.`;
}

/** Runs the race of the quarter; prize money and skill points are left to the caller to book */
export function runRace(
  state: GameState,
  entry: RaceEntry | undefined,
  dataset: StaticGameDataset
): RaceReport | null {
  const { year, quarter, totalQuartersElapsed } = state.date;
  const player = state.playerCompany;
  const race = getRace(player.homeRegionId, year, quarter);
  if (!race) return null;

  const starters = pickRivalStarters(state, race, dataset);
  const ownModel = player.models.find((m) => m.id === entry?.modelId);
  if (entry && ownModel) starters.push({ company: player, model: ownModel, effort: entry.effort });
  if (starters.length < MIN_FIELD && !ownModel) return null;

  const results = starters.map((starter) => {
    const roll = (purpose: string) =>
      rollFor(state.seed, totalQuartersElapsed, `race-${purpose}-${starter.company.id}`);
    return {
      starter,
      finished: roll('defect') >= computeDropoutChance(starter.model, race.kind, year),
      score:
        computeRaceFitness(starter.model, race.kind) +
        RACE_EFFORTS[starter.effort].scoreBonus +
        roll('luck') * LUCK_POINTS,
    };
  });
  results.sort((a, b) => Number(b.finished) - Number(a.finished) || b.score - a.score);

  const classification = results.map(({ starter, finished }, index) => {
    const rank = finished ? index + 1 : null;
    applyResult(starter, race, rank, results.length, state);
    return {
      rank,
      companyId: starter.company.id,
      companyName: starter.company.isPlayer
        ? state.companyName
        : (starter.company.name ?? starter.company.id),
      modelName: starter.model.name,
      isPlayer: starter.company.isPlayer,
    };
  });

  const winner = classification.find((c) => c.rank === 1);
  const own = classification.find((c) => c.isPlayer);
  const ownRank = own?.rank ?? null;
  const prizeUsd =
    ownRank !== null && ownRank <= 3
      ? computeRaceCostUsd('stock', year) * (ownRank === 1 ? 2 : 1)
      : 0;
  return {
    id: race.id,
    name: race.name,
    kind: race.kind,
    year,
    quarter,
    headline: winner
      ? `${winner.modelName} von ${winner.companyName} siegt`
      : 'Kein Auto erreicht das Ziel',
    classification,
    player:
      own && entry
        ? {
            modelName: own.modelName,
            effort: entry.effort,
            rank: ownRank,
            summary: describePlayerResult(own.modelName, ownRank, classification.length),
            prizeUsd,
            skillPoints: ownRank === null ? 0 : ownRank === 1 ? 2 : 1,
          }
        : undefined,
  };
}

/** Rough chance of a podium for the entry sheet, from the cars that usually take part */
export function estimateRaceOutlook(
  state: GameState,
  model: VehicleModel,
  effort: RaceEffort,
  dataset: StaticGameDataset
): { podiumPct: number; dropoutPct: number } | null {
  const { year, quarter } = state.date;
  const race = getRace(state.playerCompany.homeRegionId, year, quarter);
  if (!race) return null;
  const circuit = getCircuit(state.playerCompany.homeRegionId);
  const dropout = computeDropoutChance(model, race.kind, year);
  const own = computeRaceFitness(model, race.kind) + RACE_EFFORTS[effort].scoreBonus;
  /** Chance of each rival to take part, finish and be faster */
  const threats = state.aiCompanies
    .filter((c) => c.insolvencyQuarters === 0 && getCircuit(c.homeRegionId) === circuit)
    .flatMap((c) => {
      const manufacturer = dataset.manufacturers.find((m) => m.id === c.id);
      const habit = RIVAL_HABITS[manufacturer ? getRivalStrategy(manufacturer.personality) : 'range'];
      const best = c.models
        .filter(canRace)
        .sort((a, b) => computeRaceFitness(b, race.kind) - computeRaceFitness(a, race.kind))[0];
      if (!best) return [];
      const lead =
        computeRaceFitness(best, race.kind) + RACE_EFFORTS[habit.effort].scoreBonus - own;
      return [
        {
          takesPart: habit.chance * (1 - computeDropoutChance(best, race.kind, year)),
          lead,
        },
      ];
    });
  const expectedStarters = threats.reduce((sum, t) => sum + t.takesPart, 0);
  const crowding = Math.min(1, MAX_RIVALS / Math.max(1, expectedStarters));

  const steps = 20;
  let podium = 0;
  for (let i = 0; i < steps; i += 1) {
    const ownLuck = ((i + 0.5) / steps) * LUCK_POINTS;
    // Distribution of the number of faster rivals, up to two
    let faster = [1, 0, 0];
    for (const { takesPart, lead } of threats) {
      const beats = Math.max(0, Math.min(1, 1 - (ownLuck - lead) / LUCK_POINTS));
      const p = takesPart * crowding * beats;
      faster = [
        faster[0] * (1 - p),
        faster[1] * (1 - p) + faster[0] * p,
        faster[2] * (1 - p) + faster[1] * p,
      ];
    }
    podium += (faster[0] + faster[1] + faster[2]) / steps;
  }
  return {
    podiumPct: Math.round(podium * (1 - dropout) * 100),
    dropoutPct: Math.round(dropout * 100),
  };
}

