import {
  FACTORY_TIERS,
  computeFactoryValueUsd,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  getTierUpgradeOffer,
  syncFactoryFigures,
  type FactoryShifts,
} from '../factoryTiers';
import type { FactoryTierId, ManufacturerDefinition, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, FactoryState, GameState } from '../types/gameState';
import { computeAvailableCreditUsd, computeCreditSpreadPct } from './finance';
import { isInProduction } from './rd';
import type { RivalStrategy } from './rivalStrategy';

interface PlantContext {
  strategy: RivalStrategy;
  state: GameState;
  isGlobalCrisis: boolean;
  aiLabel: string;
  aiShortName: string;
  logs: string[];
}

/** Working capital a rival keeps back, however tempting an investment is */
const CASH_RESERVE_USD = 30000;
const LOAN_TERM_QUARTERS = 20;

/** Pays an investment from cash and, if necessary, up to 60 % on credit */
function payInvestment(ai: CompanyState, costUsd: number, state: GameState, tag: string): boolean {
  const spendable = Math.max(0, ai.cashUsd - CASH_RESERVE_USD - ai.cashUsd * 0.1);
  const loanUsd = Math.max(0, costUsd - spendable);
  if (loanUsd > 0) {
    if (loanUsd > costUsd * 0.6 || ai.loans.length >= 2) return false;
    if (loanUsd > computeAvailableCreditUsd(ai)) return false;
    const annualRatePct = 4.5 + computeCreditSpreadPct(ai.creditRatingScore, ai);
    const rate = annualRatePct / 400;
    ai.loans.push({
      id: `loan_${ai.id}_${state.date.totalQuartersElapsed}_${tag}`,
      type: 'bank_loan',
      principalUsd: Math.round(loanUsd),
      remainingUsd: Math.round(loanUsd),
      annualRatePct,
      quartersRemaining: LOAN_TERM_QUARTERS,
      quarterlyPaymentUsd: Math.ceil(
        (loanUsd * rate) / (1 - Math.pow(1 + rate, -LOAN_TERM_QUARTERS))
      ),
    });
    ai.cashUsd += Math.round(loanUsd);
  }
  ai.cashUsd -= costUsd;
  return true;
}

function setShifts(factory: FactoryState, shifts: FactoryShifts): void {
  factory.shifts = shifts;
  syncFactoryFigures(factory);
}

function chooseTargetTier(year: number, strategy: RivalStrategy, soldUnits: number): FactoryTierId {
  if (
    strategy.usesAssemblyLines &&
    year >= FACTORY_TIERS.assembly_line.availableFromYear &&
    soldUnits >= 200
  ) {
    return 'assembly_line';
  }
  return year >= FACTORY_TIERS.batch_line.availableFromYear && soldUnits >= 45
    ? 'batch_line'
    : 'workshop';
}

const TIER_RANK: Record<FactoryTierId, number> = {
  workshop: 0,
  batch_line: 1,
  assembly_line: 2,
  automated_line: 3,
};

function isMoreImportant(a: FactoryState, b: FactoryState): boolean {
  if (a.capacityPerQuarter !== b.capacityPerQuarter) {
    return a.capacityPerQuarter > b.capacityPerQuarter;
  }
  return TIER_RANK[a.tier] > TIER_RANK[b.tier];
}

/** Starts a further plant for a car in the range that no plant builds yet */
function buildPlantForUnbuiltModel(ai: CompanyState, main: FactoryState, ctx: PlantContext): boolean {
  const unbuilt = ai.models.find(
    (m) => isInProduction(m) && !ai.factories.some((f) => f.assignedModelId === m.id)
  );
  const inUse = new Set(ai.factories.map((f) => f.assignedModelId)).size;
  if (!unbuilt || inUse < ai.factories.length || ai.lastQuarterProfitUsd <= 0) return false;
  const plant: FactoryState = {
    ...main,
    id: `fac_${ai.id}_${ctx.state.date.totalQuartersElapsed}_b`,
    name: `${ctx.aiShortName} Werk ${ai.factories.length + 1}`,
    expansionLevel: Math.max(0, (main.expansionLevel ?? 0) - 2),
    shifts: 1,
    status: 'building',
    quartersRemaining: FACTORY_TIERS[main.tier].buildQuarters,
    assignedModelId: unbuilt.id,
    targetProductionUnits: 0,
    exportAllocations: { ...main.exportAllocations },
    lastQuarterProducedUnits: 0,
  };
  syncFactoryFigures(plant);
  if (!payInvestment(ai, computeFactoryValueUsd(plant), ctx.state, 'range')) return false;
  ai.factories.push(plant);
  return true;
}

/** A small plant can sell out and still lose money, because overheads are spread over too few cars */
function wouldHallsPayOff(ai: CompanyState, main: FactoryState): boolean {
  const offer = getExpansionOffer(main);
  const sold = ai.models.reduce((sum, m) => sum + m.lastQuarterUnitsSold, 0);
  if (!offer || sold <= 0) return false;
  const marginUsd =
    ai.models.reduce(
      (sum, m) => sum + m.lastQuarterRevenueUsd - m.lastQuarterUnitsSold * m.unitCostUsd,
      0
    ) / sold;
  const addedUnits = (offer.capacityPerQuarter - main.capacityPerQuarter) * 0.8;
  const addedFixedCostUsd = offer.fixedCostPerQuarterUsd - main.fixedCostPerQuarterUsd;
  return addedUnits * marginUsd > addedFixedCostUsd * 1.3;
}

/** Adds shifts, halls or modern lines while cars sell out, and sends shifts home when they do not */
export function manageRivalPlants(ai: CompanyState, ctx: PlantContext): void {
  const { strategy, state, isGlobalCrisis, aiLabel, aiShortName, logs } = ctx;
  const { year, totalQuartersElapsed } = state.date;
  const working = ai.factories.filter((f) => f.status === 'active');
  if (working.length === 0) return;
  const main = working.reduce((a, b) => (isMoreImportant(b, a) ? b : a));
  const shifts = main.shifts ?? 1;
  const sold = ai.models.reduce((sum, m) => sum + m.lastQuarterUnitsSold, 0);
  const capacity = ai.factories.reduce((sum, f) => sum + f.capacityPerQuarter, 0);

  if (sold < capacity * 0.5 && shifts > 1) {
    setShifts(main, (shifts - 1) as FactoryShifts);
    return;
  }
  const isBusy = ai.factories.some((f) => f.status !== 'active' || f.expansionQuartersRemaining);
  if (isBusy || isGlobalCrisis) return;
  if (buildPlantForUnbuiltModel(ai, main, ctx)) return;
  if (sold < capacity * 0.78 || capacity >= strategy.capacityLimit(year)) return;
  if (ai.lastQuarterProfitUsd <= 0 && !wouldHallsPayOff(ai, main)) return;

  const targetTier = chooseTargetTier(year, strategy, sold);
  if (TIER_RANK[targetTier] > TIER_RANK[main.tier]) {
    // The new plant goes up beside the old one, which keeps earning money until then
    const { costUsd, expansionLevel } = getTierUpgradeOffer(main, targetTier);
    const plant: FactoryState = {
      id: `fac_${ai.id}_${totalQuartersElapsed}`,
      regionId: main.regionId,
      name: `${aiShortName} ${targetTier === 'assembly_line' ? 'Fließbandwerk' : 'Serienwerk'}`,
      tier: targetTier,
      expansionLevel,
      shifts: 1,
      capacityPerQuarter: 0,
      fixedCostPerQuarterUsd: 0,
      status: 'building',
      quartersRemaining: FACTORY_TIERS[targetTier].buildQuarters,
      assignedModelId: main.assignedModelId,
      targetProductionUnits: 0,
      exportAllocations: { ...main.exportAllocations },
      lastQuarterProducedUnits: 0,
    };
    syncFactoryFigures(plant);
    if (payInvestment(ai, Math.max(costUsd, computeFactoryValueUsd(plant)), state, 'plant')) {
      ai.factories.push(plant);
      if (targetTier === 'assembly_line') {
        logs.push(`${aiLabel} errichtet ein hochmodernes Fließbandwerk (${year})!`);
      }
    }
    return;
  }

  if (shifts < FACTORY_TIERS[main.tier].maxShifts) {
    const next = (shifts + 1) as FactoryShifts;
    const costUsd = computeShiftChangeCostUsd(main, next);
    if (ai.cashUsd - costUsd >= CASH_RESERVE_USD) {
      ai.cashUsd -= costUsd;
      setShifts(main, next);
    }
    // Growing companies plan the next halls right away
    if (next < FACTORY_TIERS[main.tier].maxShifts) return;
  }

  const offer = getExpansionOffer(main);
  if (offer && payInvestment(ai, offer.costUsd, state, 'halls')) {
    main.expansionQuartersRemaining = offer.quarters;
    if (offer.capacityPerQuarter >= 4000) {
      logs.push(
        `${aiLabel} verdoppelt sein größtes Werk auf ${offer.capacityPerQuarter.toLocaleString('de-DE')} Autos pro Quartal.`
      );
    }
  }
}

function isOnlyPlantOfItsModel(ai: CompanyState, factory: FactoryState): boolean {
  return (
    ai.models.some((m) => m.id === factory.assignedModelId && isInProduction(m)) &&
    !ai.factories.some((f) => f !== factory && f.assignedModelId === factory.assignedModelId)
  );
}

/** Old workshops cost money and hardly add anything once a much larger plant is running */
export function closeOutdatedPlants(ai: CompanyState): void {
  const largest = Math.max(
    0,
    ...ai.factories.filter((f) => f.status === 'active').map((f) => f.capacityPerQuarter)
  );
  ai.factories = ai.factories.filter(
    (f) =>
      f.status !== 'active' ||
      f.capacityPerQuarter * 4 >= largest ||
      (f.capacityPerQuarter * 20 >= largest && isOnlyPlantOfItsModel(ai, f))
  );
}

interface PriceWarContext {
  personality: ManufacturerDefinition['personality'];
  state: GameState;
  dataset: StaticGameDataset;
  isGlobalCrisis: boolean;
  aiLabel: string;
  logs: string[];
}

const PRICE_WAR_QUARTERS = 4;
const PRICE_WAR_PAUSE_QUARTERS = 6;
/** A tiny workshop is no threat, even if it leads a tiny market */
const NOTICEABLE_PLAYER_UNITS = 120;

/** Rivals defend their home market if the player takes a large part of it */
export function startPriceWarIfThreatened(ai: CompanyState, ctx: PriceWarContext): void {
  const { personality, state, dataset, isGlobalCrisis, aiLabel, logs } = ctx;
  const now = state.date.totalQuartersElapsed;
  if (ai.priceWar && ai.priceWar.expiresQuarter + PRICE_WAR_PAUSE_QUARTERS > now) return;
  if (isGlobalCrisis || personality.aggressiveness < 0.45 || ai.cashUsd < 60000) return;

  const region = state.regionStates[ai.homeRegionId];
  const shares = region?.companyMarketShares ?? {};
  const playerUnits = (shares[state.playerCompany.id] ?? 0) * (region?.totalMarketSizeUnits ?? 0);
  if (playerUnits < NOTICEABLE_PLAYER_UNITS) return;
  const soldShare = Object.values(shares).reduce((sum, share) => sum + share, 0);
  if (soldShare <= 0) return;
  const playerShare = (shares[state.playerCompany.id] ?? 0) / soldShare;
  const ownShare = (shares[ai.id] ?? 0) / soldShare;
  if (playerShare < 0.3 - personality.aggressiveness * 0.12 || playerShare < ownShare) return;

  ai.priceWar = {
    regionId: ai.homeRegionId,
    priceFactor: Number((0.95 - personality.aggressiveness * 0.09).toFixed(3)),
    startedQuarter: now,
    expiresQuarter: now + PRICE_WAR_QUARTERS,
  };
  logs.push(describePriceWar(aiLabel, ai.homeRegionId, dataset));
}

export function describePriceWar(
  companyName: string,
  regionId: string,
  dataset: StaticGameDataset
): string {
  const regionName = dataset.regions.find((r) => r.id === regionId)?.defaultName ?? regionId;
  return `Preiskampf: ${companyName} senkt in der Region ${regionName} für ein Jahr die Preise, um Ihnen Käufer abzunehmen.`;
}
