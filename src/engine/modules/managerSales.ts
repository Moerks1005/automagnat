import type { ImageAxis } from '../types/dataSchemas';
import type {
  DealerNetworkTier,
  RegionalDealerNetwork,
  VehicleModel,
} from '../types/gameState';
import { computeFairValuePriceUsd } from './carValue';
import {
  DEALER_TIER_CONFIG,
  computeDealerTierChangeCost,
  computeEffectiveDealerReach,
  computeRegionDealerQuarterlyCost,
  computeRegionalDealerThroughputCap,
  getCompanyRegionDealership,
  syncCompanyDealerPresence,
} from './distribution';
import {
  computeSupplyCostUsd,
  getCapacity,
  getWantedUnits,
  hasDuty,
  pay,
  type DutyContext,
} from './managerDuties';
import { DEMAND_MISJUDGEMENT, PRICE_MISJUDGEMENT, misjudge } from './managerSkill';
import { isInProduction } from './rd';

const MIN_EXPORT_MARGIN = 0.08;
/** Extra charge while far more people want a car than there are cars */
const SCARCITY_MARKUP = 1.08;
const AD_SHARE_OF_REVENUE = 0.03;
/** A new branch has to earn its opening costs back within this time */
const DEALER_PAYBACK_QUARTERS = 8;
/** Unknown brands reach only part of the buyers a well-known one would */
const NEW_MARKET_CAUTION = 0.4;
const AWARENESS_GOAL = 55;
const IMAGE_GOAL = 65;
const MIN_CASH_FOR_CAMPAIGN_USD = 45000;
const CAMPAIGN = {
  awareness: { quarters: 2, revenueShare: 0.01, minBudgetUsd: 1400, maxBudgetUsd: 4000 },
  image: { quarters: 4, revenueShare: 0.01, minBudgetUsd: 1400, maxBudgetUsd: 8000 },
};
const FOCUS_LABELS: Record<ImageAxis, string> = {
  prestige: 'Prestige',
  sportiness: 'Sportlichkeit',
  reliability: 'Zuverlässigkeit',
  innovation: 'Fortschritt',
};

function regionName(ctx: DutyContext, regionId: string): string {
  return ctx.dataset.regions.find((r) => r.id === regionId)?.defaultName ?? regionId;
}

function hasPlantIn(ctx: DutyContext, regionId: string): boolean {
  return ctx.company.factories.some((f) => f.regionId === regionId && f.status === 'active');
}

function estimateValueUsd(ctx: DutyContext, model: VehicleModel, regionId: string): number {
  const { company, state, dataset, skill } = ctx;
  const year = state.date.year;
  return (
    computeFairValuePriceUsd(company, model, regionId, state, dataset) *
    misjudge(skill, PRICE_MISJUDGEMENT, state.seed, `price:${model.id}`, year)
  );
}

function isWorthSelling(ctx: DutyContext, model: VehicleModel, regionId: string): boolean {
  const compliance = model.complianceByRegion[regionId];
  if (compliance?.status === 'banned') return false;
  const costUsd = computeSupplyCostUsd(ctx, model, regionId) + (compliance?.penaltyPerUnitUsd ?? 0);
  return estimateValueUsd(ctx, model, regionId) >= costUsd * (1 + MIN_EXPORT_MARGIN);
}

function manageMarkets(ctx: DutyContext, models: VehicleModel[]): void {
  const { company, dataset, manualOverrideKeys, logs } = ctx;
  for (const model of models) {
    const opened: string[] = [];
    const closed: string[] = [];
    for (const { id: regionId } of dataset.regions) {
      if (manualOverrideKeys.has(`region:${model.id}:${regionId}`)) continue;
      const isBanned = model.complianceByRegion[regionId]?.status === 'banned';
      const hasDealers = (company.dealerPresence[regionId] ?? 0) >= 0.05;
      const isWorthIt = isWorthSelling(ctx, model, regionId);
      const isOpen = model.regionalSalesEnabled[regionId] === true;
      const stock = company.regionalInventory[regionId]?.[model.id] ?? 0;

      if (!isOpen && hasDealers && isWorthIt) {
        model.regionalSalesEnabled[regionId] = true;
        // A price from an earlier attempt may be far off, the pricing duty takes over from here
        model.regionalPrices[regionId] ??= Math.round(
          computeSupplyCostUsd(ctx, model, regionId) * 1.25
        );
        opened.push(regionName(ctx, regionId));
      } else if (
        isOpen &&
        (isBanned || (!isWorthIt && stock === 0 && !hasPlantIn(ctx, regionId)))
      ) {
        model.regionalSalesEnabled[regionId] = false;
        closed.push(regionName(ctx, regionId));
      }
    }
    if (opened.length > 0) {
      logs.push({ role: 'sales', message: `„${model.name}“ wird neu verkauft in: ${opened.join(', ')}.` });
    }
    if (closed.length > 0) {
      logs.push({
        role: 'sales',
        message: `Verkauf von „${model.name}“ beendet, weil verboten oder ohne Gewinn: ${closed.join(', ')}.`,
      });
    }
  }
}

function managePrices(ctx: DutyContext, models: VehicleModel[]): void {
  const { company, dataset, manager, manualOverrideKeys, logs } = ctx;
  const autoPriceEnabled = hasDuty(ctx, 'autoPriceEnabled');
  const minTargetMarginPct = Number(manager.rules.minTargetMarginPct ?? 14);
  const clearanceThreshold = Number(manager.rules.clearanceDiscountThresholdQuarters ?? 2);

  for (const model of models) {
    if (manualOverrideKeys.has(`price:${model.id}:*`)) continue;
    const adjusted: string[] = [];
    const cleared: string[] = [];

    for (const { id: regionId } of dataset.regions) {
      if (!model.regionalSalesEnabled[regionId]) continue;
      if (manualOverrideKeys.has(`price:${model.id}:${regionId}`)) continue;

      const currentPrice = model.regionalPrices[regionId] ?? Math.round(model.unitCostUsd * 1.25);
      const stock = company.regionalInventory[regionId]?.[model.id] ?? 0;
      const stockAge = company.inventoryAgeQuarters[regionId]?.[model.id] ?? 0;

      if (stock > 0 && stockAge >= clearanceThreshold) {
        const discounted = Math.max(
          Math.round(model.unitCostUsd * 1.02),
          Math.round(currentPrice * 0.93)
        );
        if (discounted < currentPrice) {
          model.regionalPrices[regionId] = discounted;
          cleared.push(`${regionName(ctx, regionId)} $${currentPrice} → $${discounted}`);
        }
      } else if (autoPriceEnabled) {
        const penalty = model.complianceByRegion[regionId]?.penaltyPerUnitUsd ?? 0;
        const minPrice = Math.round(
          model.unitCostUsd * (1 + minTargetMarginPct / 100) + penalty * 0.5
        );
        const demand = model.lastQuarterDemand?.[regionId];
        const isScarce =
          stock === 0 && demand !== undefined && demand.interestedUnits > demand.soldUnits * 1.5;
        const targetPrice = Math.max(
          minPrice,
          Math.round(estimateValueUsd(ctx, model, regionId) * (isScarce ? SCARCITY_MARKUP : 1))
        );
        if (Math.abs(targetPrice - currentPrice) >= 20) {
          model.regionalPrices[regionId] = targetPrice;
          adjusted.push(`${regionName(ctx, regionId)} $${currentPrice} → $${targetPrice}`);
        }
      }
    }
    if (adjusted.length > 0) {
      logs.push({ role: 'sales', message: `Preis für „${model.name}“ angepasst: ${adjusted.join(', ')}.` });
    }
    if (cleared.length > 0) {
      logs.push({
        role: 'sales',
        message: `Rabatt auf alte Lagerautos von „${model.name}“: ${cleared.join(', ')}.`,
      });
    }
  }
}

interface RegionOutlook {
  interestedUnits: number;
  soldUnits: number;
  marginUsd: number;
}

/** What all models together achieved in a region, and the average profit per car there */
function summarizeRegion(ctx: DutyContext, models: VehicleModel[], regionId: string): RegionOutlook {
  let interestedUnits = 0;
  let soldUnits = 0;
  let weightedMargin = 0;
  let weights = 0;
  for (const model of models) {
    const demand = model.lastQuarterDemand?.[regionId];
    const weight = demand?.interestedUnits ?? 0;
    const priceUsd = estimateValueUsd(ctx, model, regionId);
    interestedUnits += weight;
    soldUnits += demand?.soldUnits ?? 0;
    weightedMargin += (weight + 0.01) * (priceUsd - computeSupplyCostUsd(ctx, model, regionId));
    weights += weight + 0.01;
  }
  return { interestedUnits, soldUnits, marginUsd: weights > 0 ? weightedMargin / weights : 0 };
}

function manageDealers(ctx: DutyContext, models: VehicleModel[]): void {
  const { company, state, dataset, manualOverrideKeys, skill } = ctx;
  const { year, totalQuartersElapsed } = state.date;
  const selling = models.filter((m) => m.cumulativeUnitsSold > 0);
  if (selling.length === 0) return;

  const wageOf = (regionId: string) => state.regionStates[regionId]?.macro.wageIndex ?? 1;
  const reachOf = (net: RegionalDealerNetwork, regionId: string) =>
    computeEffectiveDealerReach(net, year, hasPlantIn(ctx, regionId));
  const capOf = (net: RegionalDealerNetwork, regionId: string) =>
    computeRegionalDealerThroughputCap(net, year, hasPlantIn(ctx, regionId));

  // Best performance in the markets served so far, as a yardstick for new ones
  let bestShare = 0;
  for (const region of dataset.regions) {
    const reach = reachOf(getCompanyRegionDealership(company, region.id, dataset), region.id);
    const market = state.regionStates[region.id]?.totalMarketSizeUnits ?? 0;
    if (reach <= 0 || market <= 0) continue;
    const { interestedUnits } = summarizeRegion(ctx, selling, region.id);
    bestShare = Math.max(bestShare, interestedUnits / (market * reach));
  }

  const wantedUnits = selling.reduce((sum, m) => sum + (getWantedUnits(m) ?? 0), 0);
  const capacity = getCapacity(company);
  const suppliableUnits = Math.max(0, capacity * 1.25 - wantedUnits);

  let best: { regionId: string; tier: DealerNetworkTier; costUsd: number; score: number } | null = null;
  for (const { id: regionId } of dataset.regions) {
    if (manualOverrideKeys.has(`dealer:${regionId}`)) continue;
    const net = getCompanyRegionDealership(company, regionId, dataset);
    if (!selling.some((m) => isWorthSelling(ctx, m, regionId))) {
      const isAbandoned =
        net.tier !== 'none' &&
        regionId !== company.homeRegionId &&
        !hasPlantIn(ctx, regionId) &&
        models.every((m) => (company.regionalInventory[regionId]?.[m.id] ?? 0) === 0);
      if (!isAbandoned) continue;
      changeDealerTier(ctx, regionId, 'none', 'aufgelöst, weil sich dort kein Auto mit Gewinn verkaufen lässt');
      return;
    }
    const outlook = summarizeRegion(ctx, selling, regionId);
    const currentCost = computeRegionDealerQuarterlyCost(net, wageOf(regionId));

    if (
      company.lastQuarterProfitUsd < 0 &&
      regionId !== company.homeRegionId &&
      net.tier !== 'none' &&
      outlook.soldUnits > 0 &&
      outlook.soldUnits * outlook.marginUsd < currentCost
    ) {
      const smaller: DealerNetworkTier =
        net.tier === 'small_towns' ? 'major_cities' : net.tier === 'major_cities' ? 'capitals' : 'none';
      changeDealerTier(ctx, regionId, smaller, 'verkleinert, weil sich die Händler dort nicht lohnen');
      return;
    }

    const isNewMarket = net.tier === 'none';
    const larger: DealerNetworkTier | null =
      net.tier === 'none' || net.tier === 'factory_direct'
        ? 'capitals'
        : net.tier === 'capitals'
          ? 'major_cities'
          : net.tier === 'major_cities'
            ? 'small_towns'
            : null;
    if (!larger) continue;

    const { setupCostUsd, newBranchCount } = computeDealerTierChangeCost(
      net,
      larger,
      regionId,
      dataset,
      wageOf(regionId)
    );
    const next: RegionalDealerNetwork = {
      tier: larger,
      branchCount: newBranchCount,
      serviceLevel: net.serviceLevel,
    };
    const market = state.regionStates[regionId]?.totalMarketSizeUnits ?? 0;
    const interestedLater = isNewMarket
      ? bestShare * market * reachOf(next, regionId) * NEW_MARKET_CAUTION
      : outlook.interestedUnits * (reachOf(next, regionId) / Math.max(0.05, reachOf(net, regionId)));
    const soldNow = Math.min(outlook.interestedUnits, capOf(net, regionId));
    const gainedUnits =
      Math.min(suppliableUnits, Math.min(interestedLater, capOf(next, regionId)) - soldNow) *
      misjudge(skill, DEMAND_MISJUDGEMENT, state.seed, `dealer:${regionId}`, totalQuartersElapsed);
    const gainUsd =
      gainedUnits * outlook.marginUsd -
      (computeRegionDealerQuarterlyCost(next, wageOf(regionId)) - currentCost);
    if (gainUsd * DEALER_PAYBACK_QUARTERS <= setupCostUsd || gainUsd <= 0) continue;
    const score = gainUsd / Math.max(500, setupCostUsd);
    if (!best || score > best.score) best = { regionId, tier: larger, costUsd: setupCostUsd, score };
  }
  if (best) changeDealerTier(ctx, best.regionId, best.tier, 'ausgebaut');
}

function changeDealerTier(
  ctx: DutyContext,
  regionId: string,
  tier: DealerNetworkTier,
  what: string
): void {
  const { company, state, dataset, logs } = ctx;
  const net = getCompanyRegionDealership(company, regionId, dataset);
  const wageIndex = state.regionStates[regionId]?.macro.wageIndex ?? 1;
  const { setupCostUsd, newBranchCount } = computeDealerTierChangeCost(
    net,
    tier,
    regionId,
    dataset,
    wageIndex
  );
  const name = regionName(ctx, regionId);
  if (!pay(ctx, `Händlernetz ${name} (Verkaufsleitung)`, setupCostUsd)) return;
  company.regionalDealerships = {
    ...company.regionalDealerships,
    [regionId]: {
      tier,
      branchCount: newBranchCount,
      serviceLevel: tier === 'none' ? 0 : net.serviceLevel,
    },
  };
  syncCompanyDealerPresence(company, state.date.year, dataset);
  logs.push({
    role: 'sales',
    message: `Händlernetz in ${name} ${what}: ${DEALER_TIER_CONFIG[tier].shortLabel} ($${setupCostUsd.toLocaleString('de-DE')}).`,
  });
}

function manageAdvertising(ctx: DutyContext, models: VehicleModel[]): void {
  const { company, manualOverrideKeys, logs } = ctx;
  const revenueUsd = models.reduce((sum, m) => sum + m.lastQuarterRevenueUsd, 0);
  if (revenueUsd <= 0) return;

  if (!manualOverrideKeys.has('marketing_budget')) {
    const isShort = company.cashUsd < 25000;
    const targetUsd = isShort
      ? 400
      : Math.round(Math.max(1000, Math.min(revenueUsd * AD_SHARE_OF_REVENUE, company.cashUsd * 0.05)) / 100) * 100;
    const current = company.marketingBudgetUsd;
    if (Math.abs(targetUsd - current) > current * 0.15) {
      company.marketingBudgetUsd = targetUsd;
      logs.push({
        role: 'sales',
        message: `Werbebudget geändert: $${current.toLocaleString('de-DE')} → $${targetUsd.toLocaleString('de-DE')} pro Quartal.`,
      });
    }
  }

  startCampaign(ctx, models, revenueUsd);
}

/** First the brand has to be known, then it is worth polishing the image the player wants */
function startCampaign(ctx: DutyContext, models: VehicleModel[], revenueUsd: number): void {
  const { company, state, dataset, logs } = ctx;
  if (company.cashUsd < MIN_CASH_FOR_CAMPAIGN_USD) return;
  const running = (company.regionalBrandCampaigns ?? []).filter((c) => c.quartersRemaining > 0);
  const marketSize = (regionId: string) =>
    state.regionStates[regionId]?.totalMarketSizeUnits ?? 0;
  const served = dataset.regions
    .map((r) => r.id)
    .filter(
      (id) =>
        getCompanyRegionDealership(company, id, dataset).tier !== 'none' &&
        models.some((m) => m.regionalSalesEnabled[id]) &&
        running.every((c) => c.regionId !== id)
    )
    .sort((a, b) => marketSize(b) - marketSize(a));

  const axis = company.marketingFocus;
  const unknown = served.find((id) => (company.regionalBrandAwareness?.[id] ?? 0) < AWARENESS_GOAL);
  const target =
    unknown ?? served.find((id) => (company.regionalImages[id]?.[axis] ?? 0) < IMAGE_GOAL);
  if (!target) return;
  const plan = unknown ? CAMPAIGN.awareness : CAMPAIGN.image;
  const quarterlyBudgetUsd = Math.round(
    Math.max(plan.minBudgetUsd, Math.min(plan.maxBudgetUsd, revenueUsd * plan.revenueShare))
  );
  const committedUsd = running.reduce((sum, c) => sum + c.quarterlyBudgetUsd, 0);
  // One campaign at a time while the company is small, several once sales carry them
  if (running.length > 0 && committedUsd + quarterlyBudgetUsd > revenueUsd * AD_SHARE_OF_REVENUE) {
    return;
  }
  company.regionalBrandCampaigns = [
    ...running,
    {
      id: `regcamp_mgr_${state.date.totalQuartersElapsed}`,
      regionId: target,
      focus: unknown ? 'awareness' : axis,
      quarterlyBudgetUsd,
      quartersTotal: plan.quarters,
      quartersRemaining: plan.quarters,
      startedQuarter: state.date.totalQuartersElapsed,
    },
  ];
  logs.push({
    role: 'sales',
    message: `Kampagne für mehr ${unknown ? 'Bekanntheit' : FOCUS_LABELS[axis]} in ${regionName(ctx, target)} gestartet ($${quarterlyBudgetUsd.toLocaleString('de-DE')} pro Quartal).`,
  });
}

export function runSalesDuties(ctx: DutyContext): void {
  const models = ctx.company.models.filter(isInProduction);
  if (hasDuty(ctx, 'autoDealers')) manageDealers(ctx, models);
  if (hasDuty(ctx, 'autoMarkets')) manageMarkets(ctx, models);
  managePrices(ctx, models);
  if (hasDuty(ctx, 'autoAdvertising')) manageAdvertising(ctx, models);
}
