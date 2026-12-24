import { rollFor } from '../prng';
import type { FactoryTierId, StaticGameDataset } from '../types/dataSchemas';
import type {
  CompanyState,
  FactoryState,
  GameState,
  PlantWorkforce,
  WageDemandAnswer,
  WelfareLevel,
  WorkforcePolicy,
  WorkingHours,
} from '../types/gameState';

export const DEFAULT_WORKFORCE_POLICY: WorkforcePolicy = { wagePct: 100, hours: 'usual', welfare: 0 };
export const MIN_WAGE_PCT = 80;
export const MAX_WAGE_PCT = 200;

/** Workers needed to build one car per quarter */
const WORKERS_PER_CAR: Record<FactoryTierId, number> = {
  workshop: 1.1,
  batch_line: 0.6,
  assembly_line: 0.28,
  automated_line: 0.08,
};

const HOURS_CONFIG: Record<WorkingHours, { deltaHours: number; laborCost: number; mood: number }> = {
  long: { deltaHours: 6, laborCost: 0.94, mood: -9 },
  usual: { deltaHours: 0, laborCost: 1, mood: 0 },
  short: { deltaHours: -6, laborCost: 1.06, mood: 8 },
};

export const WELFARE_CONFIG: Record<
  WelfareLevel,
  { label: string; description: string; costPerWorkerUsd: number; mood: number }
> = {
  0: { label: 'Keine', description: 'Es gibt nur den Lohn.', costPerWorkerUsd: 0, mood: 0 },
  1: {
    label: 'Kantine',
    description: 'Warmes Essen und ein Werksarzt.',
    costPerWorkerUsd: 4,
    mood: 5,
  },
  2: {
    label: 'Wohnungen',
    description: 'Dazu Werkswohnungen und eine Krankenkasse.',
    costPerWorkerUsd: 11,
    mood: 11,
  },
};

/** Weekly hours of an ordinary factory worker */
const USUAL_HOURS_ANCHORS: Array<[year: number, value: number]> = [
  [1900, 60],
  [1914, 55],
  [1919, 48],
];

/** Strength of the unions over time, on top of the differences between regions */
const UNION_ANCHORS: Array<[year: number, value: number]> = [
  [1900, 0.55],
  [1910, 0.75],
  [1919, 1.3],
  [1924, 1],
  [1932, 0.6],
  [1935, 1.05],
];

const BASE_MOOD = 56;
const NEUTRAL_MOOD = 47;
const NEUTRAL_ROUTINE = 67;
const NEWCOMER_ROUTINE = 30;
const MOOD_SPEED = 0.3;
const ROUTINE_SPEED = 0.22;
const TRAINING_COST_USD = 14;
/** Below this size everybody knows the owner, and nobody calls in the union */
const MIN_WORKERS_FOR_DEMAND = 120;
const CONTENT_MOOD = 55;
const DISPUTE_PAUSE_QUARTERS = 6;
const WEEKS_PER_QUARTER = 13;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function interpolate(anchors: Array<[number, number]>, year: number): number {
  const next = anchors.findIndex(([y]) => y >= year);
  if (next === 0) return anchors[0][1];
  if (next === -1) return anchors[anchors.length - 1][1];
  const [fromYear, from] = anchors[next - 1];
  const [toYear, to] = anchors[next];
  return from + ((to - from) * (year - fromYear)) / (toYear - fromYear);
}

export function getWorkforcePolicy(company: CompanyState): WorkforcePolicy {
  return company.workforcePolicy ?? DEFAULT_WORKFORCE_POLICY;
}

export function getWeeklyHours(hours: WorkingHours, year: number): number {
  return Math.round(interpolate(USUAL_HOURS_ANCHORS, year)) + HOURS_CONFIG[hours].deltaHours;
}

export interface MoodFactor {
  label: string;
  points: number;
}

/** What the mood in a plant is made of; the sum is where it is heading */
export function computeMoodFactors(
  factory: Pick<FactoryState, 'tier' | 'shifts'>,
  policy: WorkforcePolicy,
  isCrisis: boolean
): MoodFactor[] {
  const extraPct = policy.wagePct - 100;
  const shifts = factory.shifts ?? 1;
  const factors: MoodFactor[] = [
    { label: 'Grundstimmung', points: BASE_MOOD },
    {
      label: extraPct >= 0 ? 'Lohn über dem Üblichen' : 'Lohn unter dem Üblichen',
      points: extraPct >= 0 ? 28 * (1 - Math.exp(-extraPct / 22)) : extraPct * 1.1,
    },
    {
      label: policy.hours === 'long' ? 'Lange Arbeitswoche' : 'Kurze Arbeitswoche',
      points: HOURS_CONFIG[policy.hours].mood,
    },
    { label: 'Sozialleistungen', points: WELFARE_CONFIG[policy.welfare].mood },
    {
      label: factory.tier === 'batch_line' ? 'Serienarbeit' : 'Eintönige Arbeit am Band',
      points: factory.tier === 'workshop' ? 0 : factory.tier === 'batch_line' ? -3 : -12,
    },
    { label: 'Schichtarbeit', points: shifts === 3 ? -9 : shifts === 2 ? -4 : 0 },
    { label: 'Krise: Arbeit ist knapp', points: isCrisis ? 6 : 0 },
  ];
  return factors
    .map((f) => ({ ...f, points: Math.round(f.points) }))
    .filter((f) => f.points !== 0);
}

export function sumMood(factors: MoodFactor[]): number {
  return clamp(
    factors.reduce((sum, f) => sum + f.points, 0),
    5,
    95
  );
}

/** Share of the crew that quits in a quarter */
export function computeTurnoverRate(mood: number): number {
  return Math.min(0.9, 0.03 + 0.9 * Math.exp(-(mood - 10) / 16));
}

/** 1 = an average crew; a settled, content one wastes less time and material */
export function computeProductivity(crew: Pick<PlantWorkforce, 'mood' | 'routine'>): number {
  return clamp(
    1 + (crew.routine - NEUTRAL_ROUTINE) * 0.004 + (crew.mood - NEUTRAL_MOOD) * 0.0045,
    0.72,
    1.18
  );
}

export interface CrewCostFactors {
  labor: number;
  /** Spoilt parts */
  material: number;
}

export function computeCrewCostFactors(
  crew: Pick<PlantWorkforce, 'mood' | 'routine'>,
  policy: WorkforcePolicy
): CrewCostFactors {
  const productivity = computeProductivity(crew);
  return {
    labor: ((policy.wagePct / 100) * HOURS_CONFIG[policy.hours].laborCost) / productivity,
    material: 1 - (productivity - 1) * 0.35,
  };
}

/** Mood and routine once the present policy has been in force for a long time */
export function computeSettledCrew(
  factory: Pick<FactoryState, 'tier' | 'shifts'>,
  policy: WorkforcePolicy,
  isCrisis: boolean
): Pick<PlantWorkforce, 'mood' | 'routine'> {
  const mood = sumMood(computeMoodFactors(factory, policy, isCrisis));
  const newcomers = computeTurnoverRate(mood);
  const keep = 1 - ROUTINE_SPEED;
  const routine =
    (keep * newcomers * NEWCOMER_ROUTINE + ROUTINE_SPEED * 100) / (1 - keep * (1 - newcomers));
  return { mood, routine };
}

function createCrew(workers: number, routine: number): PlantWorkforce {
  return {
    workers,
    mood: BASE_MOOD,
    routine,
    lastHired: 0,
    lastLeft: 0,
    lastLaidOff: 0,
    lastWagesUsd: 0,
    lastStrikeWeeks: 0,
  };
}

export function createNewcomerCrew(): PlantWorkforce {
  return createCrew(0, NEWCOMER_ROUTINE + 15);
}

export function isCrisisInRegion(state: GameState, regionId: string): boolean {
  return (state.regionStates[regionId]?.effectiveDemandMultiplier ?? 1) < 0.8;
}

/**
 * Moves the crew of a running plant on by one quarter and returns what recruiting, training and
 * welfare cost. Cars planned decide how many workers are needed.
 */
export function advanceCrew(
  factory: FactoryState,
  policy: WorkforcePolicy,
  plannedUnits: number,
  state: GameState
): number {
  const needed = Math.ceil(plannedUnits * WORKERS_PER_CAR[factory.tier]);
  // Plants from the start of the game or from older saves already have an experienced crew
  const crew = (factory.workforce ??= createCrew(needed, NEUTRAL_ROUTINE));

  const target = sumMood(
    computeMoodFactors(factory, policy, isCrisisInRegion(state, factory.regionId))
  );
  const quitting = Math.round(crew.workers * computeTurnoverRate(crew.mood));
  const staying = crew.workers - quitting;
  // Small fluctuations are bridged. After a real drop in output half of the surplus has to go,
  // the others wait at home without pay until there is work again
  const laidOff = needed < staying * 0.75 ? Math.round((staying - needed) / 2) : 0;
  const hired = Math.max(0, needed - staying);
  const workers = staying - laidOff + hired;

  const newcomerShare = workers > 0 ? hired / workers : 0;
  const diluted = crew.routine * (1 - newcomerShare) + NEWCOMER_ROUTINE * newcomerShare;
  const layoffShock = crew.workers > 0 ? Math.min(12, (20 * laidOff) / crew.workers) : 0;

  crew.mood = Number(
    clamp(crew.mood + (target - crew.mood) * MOOD_SPEED - layoffShock, 0, 100).toFixed(1)
  );
  crew.routine = Number(clamp(diluted + (100 - diluted) * ROUTINE_SPEED, 0, 100).toFixed(1));
  crew.workers = workers;
  crew.lastHired = hired;
  crew.lastLeft = quitting;
  crew.lastLaidOff = laidOff;
  crew.lastWagesUsd = 0;

  const wageIndex = Math.max(0.5, state.regionStates[factory.regionId]?.macro.wageIndex ?? 1);
  return Math.round(
    (hired * TRAINING_COST_USD + workers * WELFARE_CONFIG[policy.welfare].costPerWorkerUsd) *
      wageIndex
  );
}

/** A lower wage is noticed at once, a higher one only wins people over with time */
export function changeWorkforcePolicy(company: CompanyState, next: WorkforcePolicy): void {
  const before = getWorkforcePolicy(company);
  const policy: WorkforcePolicy = {
    wagePct: clamp(Math.round(next.wagePct), MIN_WAGE_PCT, MAX_WAGE_PCT),
    hours: next.hours,
    welfare: next.welfare,
  };
  const cutPct = Math.max(0, before.wagePct - policy.wagePct);
  if (cutPct > 0) {
    for (const { workforce } of company.factories) {
      if (workforce) workforce.mood = Math.max(0, workforce.mood - cutPct * 0.6);
    }
  }
  // Raising the wage unasked answers an open demand, fully or in part
  if (company.wageDemand && policy.wagePct > before.wagePct) {
    const raisePct = company.wageDemand.raisePct - (policy.wagePct - before.wagePct);
    company.wageDemand = raisePct > 0 ? { ...company.wageDemand, raisePct } : undefined;
  }
  company.workforcePolicy = policy;
}

function getUnionStrength(state: GameState, regionId: string, dataset: StaticGameDataset): number {
  const regional = dataset.regions.find((r) => r.id === regionId)?.laborUnionStrength ?? 0.5;
  return regional * interpolate(UNION_ANCHORS, state.date.year);
}

/** Chance that the workers walk out after this answer, 0..1 */
export function computeStrikeChance(
  state: GameState,
  answer: WageDemandAnswer,
  dataset: StaticGameDataset
): number {
  const { wageDemand, factories } = state.playerCompany;
  const factory = factories.find((f) => f.id === wageDemand?.factoryId);
  if (!factory?.workforce || answer === 'accept') return 0;
  const refused = clamp(
    0.2 +
      (CONTENT_MOOD - factory.workforce.mood) / 60 +
      getUnionStrength(state, factory.regionId, dataset) * 0.4 -
      (isCrisisInRegion(state, factory.regionId) ? 0.2 : 0),
    0.1,
    0.85
  );
  return answer === 'compromise' ? refused * 0.3 : refused;
}

/** Wage after the given answer, in percent of the usual one */
export function computeWageAfter(company: CompanyState, answer: WageDemandAnswer): number {
  const raisePct = company.wageDemand?.raisePct ?? 0;
  const share = answer === 'accept' ? 1 : answer === 'compromise' ? 0.5 : 0;
  return Math.min(MAX_WAGE_PCT, getWorkforcePolicy(company).wagePct + Math.round(raisePct * share));
}

/**
 * Settles the open wage demand before production starts. Without an answer the workers take it as
 * a refusal. The sales forecast leaves strikes out, or it would give away the outcome.
 */
export function settleWageDemand(
  state: GameState,
  answer: WageDemandAnswer | undefined,
  dataset: StaticGameDataset,
  canStrike: boolean
): string[] {
  const company = state.playerCompany;
  for (const { workforce } of company.factories) {
    if (workforce) workforce.lastStrikeWeeks = 0;
  }
  const demand = company.wageDemand;
  if (!demand) return [];
  const factory = company.factories.find((f) => f.id === demand.factoryId);
  const crew = factory?.workforce;
  if (!factory || !crew) {
    company.wageDemand = undefined;
    return [];
  }

  const given = answer ?? 'refuse';
  const quarter = state.date.totalQuartersElapsed;
  const strikes =
    canStrike &&
    rollFor(state.seed, quarter, 'strike') < computeStrikeChance(state, given, dataset);
  const wageAfter = computeWageAfter(company, given);
  company.workforcePolicy = { ...getWorkforcePolicy(company), wagePct: wageAfter };
  company.wageDemand = undefined;
  company.lastWageDisputeQuarter = quarter;

  if (!strikes) {
    if (given === 'refuse') {
      crew.mood = Math.max(0, crew.mood - 5);
      return [`${factory.name}: Die Lohnforderung ist abgelehnt. Die Leute arbeiten weiter, aber verärgert.`];
    }
    crew.mood = Math.min(100, crew.mood + (given === 'accept' ? 6 : 2));
    return [`${factory.name}: Einigung mit den Arbeitern. Der Lohn liegt jetzt bei ${wageAfter} % des Üblichen.`];
  }

  const union = getUnionStrength(state, factory.regionId, dataset);
  const weeks = Math.round(4 + rollFor(state.seed, quarter, 'strike-weeks') * 4 + union * 3);
  crew.lastStrikeWeeks = Math.min(WEEKS_PER_QUARTER - 2, weeks);
  const workersWin = rollFor(state.seed, quarter, 'strike-outcome') < 0.3 + union * 0.4;
  const lost = `Streik in ${factory.name}: ${crew.lastStrikeWeeks} Wochen stand das Werk still.`;
  if (!workersWin) {
    crew.mood = Math.max(0, crew.mood - 8);
    return [`${lost} Die Arbeiter geben ohne weitere Zugeständnisse auf, die Stimmung ist schlecht.`];
  }
  const settledWage = Math.min(
    MAX_WAGE_PCT,
    Math.max(wageAfter, wageAfter + Math.round(demand.raisePct * (given === 'refuse' ? 0.7 : 0.4)))
  );
  company.workforcePolicy = { ...getWorkforcePolicy(company), wagePct: settledWage };
  return [`${lost} Am Ende setzen die Arbeiter ${settledWage} % des üblichen Lohns durch.`];
}

/** Share of the planned output that is left after a strike */
export function computeStrikeOutputShare(factory: FactoryState): number {
  return 1 - (factory.workforce?.lastStrikeWeeks ?? 0) / WEEKS_PER_QUARTER;
}

/** At the end of a quarter the least content large crew may ask for more money */
export function raiseWageDemand(state: GameState, dataset: StaticGameDataset): string[] {
  const company = state.playerCompany;
  const quarter = state.date.totalQuartersElapsed;
  if (company.wageDemand) return [];
  if (quarter - (company.lastWageDisputeQuarter ?? -DISPUTE_PAUSE_QUARTERS) < DISPUTE_PAUSE_QUARTERS) {
    return [];
  }
  const factory = company.factories
    .filter((f) => f.status === 'active' && (f.workforce?.workers ?? 0) >= MIN_WORKERS_FOR_DEMAND)
    .sort((a, b) => (a.workforce?.mood ?? 0) - (b.workforce?.mood ?? 0))[0];
  if (!factory?.workforce) return [];
  const discontent = (CONTENT_MOOD - factory.workforce.mood) / 35;
  const chance =
    clamp(discontent, 0, 1) * getUnionStrength(state, factory.regionId, dataset) * 0.55;
  if (rollFor(state.seed, quarter, 'wage-demand') >= chance) return [];

  const raisePct = Math.round(4 + (CONTENT_MOOD - factory.workforce.mood) * 0.25);
  company.wageDemand = { factoryId: factory.id, raisePct };
  return [
    `Die Arbeiter in ${factory.name} fordern ${raisePct} % mehr Lohn. Antworten Sie, bevor Sie das nächste Quartal beenden, sonst droht ein Streik.`,
  ];
}

/** Careful crews leave fewer faults behind; 1 = an average crew */
export function computeWarrantyFactor(company: CompanyState): number {
  let workers = 0;
  let weighted = 0;
  for (const { workforce } of company.factories) {
    if (!workforce) continue;
    workers += workforce.workers;
    weighted += workforce.workers * computeProductivity(workforce);
  }
  return workers > 0 ? clamp(1 - (weighted / workers - 1) * 1.2, 0.8, 1.35) : 1;
}
