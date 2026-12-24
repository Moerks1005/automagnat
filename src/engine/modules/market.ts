import { MARKETING_CAMPAIGN_TYPES } from '../../data/extraFeatures';
import {
  WARRANTY_POLICY_CONFIG,
  computeAdvertisingUtility,
  computeAwarenessDemandFactor,
  computeEffectiveDealerReach,
  computeRegionalDealerThroughputCap,
  getCompanyRegionDealership,
  syncCompanyDealerPresence,
} from './distribution';
import {
  computeBaseMarketUnits,
  computeFairValuePriceUsd,
  computeSegmentFitness,
  computeSegmentValueUsd,
  updateMarketPriceLevel,
} from './carValue';
import { computeCreditUtility, getCarFinance } from './carFinance';
import { computeRaceUtility } from './motorsport';
import type {
  BodyStyleDefinition,
  BuyerSegment,
  ImageAxis,
  StaticGameDataset,
} from '../types/dataSchemas';
import type {
  CompanyState,
  DifficultyPreset,
  GameState,
  RegionRuntimeState,
  VehicleModel,
} from '../types/gameState';
import { isInProduction } from './rd';
import type {
  ModelMarketDiagnostics,
  RegionSalesDiagnostics,
  SalesDriverKey,
} from '../types/report';

const BUYER_SEGMENTS: BuyerSegment[] = [
  'economy',
  'family',
  'executive',
  'luxury',
  'sport',
  'utility',
];

const SALES_DRIVER_KEYS: SalesDriverKey[] = [
  'price',
  'quality',
  'image',
  'body',
  'age',
  'press',
  'credit',
  'marketing',
];

const SEGMENT_PRICE_MULTIPLIER: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

interface SegmentProfile {
  imageWeights: Record<ImageAxis, number>;
  priceSensitivity: number;
  safetyWeight: number;
}

const SEGMENT_PROFILES: Record<BuyerSegment, SegmentProfile> = {
  economy: {
    imageWeights: { reliability: 0.6, innovation: 0.2, prestige: 0.1, sportiness: 0.1 },
    priceSensitivity: 1.35,
    safetyWeight: 0.14,
  },
  family: {
    imageWeights: { reliability: 0.55, prestige: 0.2, innovation: 0.15, sportiness: 0.1 },
    priceSensitivity: 1.05,
    safetyWeight: 0.32,
  },
  executive: {
    imageWeights: { prestige: 0.5, innovation: 0.25, reliability: 0.2, sportiness: 0.05 },
    priceSensitivity: 0.8,
    safetyWeight: 0.28,
  },
  luxury: {
    imageWeights: { prestige: 0.65, innovation: 0.15, reliability: 0.15, sportiness: 0.05 },
    priceSensitivity: 0.55,
    safetyWeight: 0.3,
  },
  sport: {
    imageWeights: { sportiness: 0.55, prestige: 0.25, innovation: 0.15, reliability: 0.05 },
    priceSensitivity: 0.85,
    safetyWeight: 0.12,
  },
  utility: {
    imageWeights: { reliability: 0.7, innovation: 0.15, prestige: 0.05, sportiness: 0.1 },
    priceSensitivity: 1.15,
    safetyWeight: 0.16,
  },
};

export interface ModelSaleStat {
  units: number;
  revenue: number;
  topRegionId: string | null;
}

export interface GlobalMarketSimulationResult {
  revenueByCompany: Record<string, number>;
  revenueByCompanyRegion: Record<string, Record<string, number>>;
  salesUnitsByCompany: Record<string, number>;
  modelSalesByCompany: Record<string, Record<string, ModelSaleStat>>;
  salesByCompanyRegion: Map<string, Record<string, number>>;
  inventoryHoldingByCompany: Record<string, number>;
  regulatoryPenaltiesByCompany: Record<string, number>;
  extraOptionCogsByCompany: Record<string, number>;
  /** Player only: buyer interest, bottleneck and utility drivers per model (keyed by model id) */
  playerDiagnostics: Record<string, ModelMarketDiagnostics>;
}

/** Buyers a product would have attracted, had stock and dealer capacity been unlimited */
export function computeUncappedInterestUnits(
  segments: Array<{ demandUnits: number; ownWeight: number; rivalWeight: number }>,
  outsideWeight: number,
  split: MarketSplit
): number {
  let total = 0;
  for (const seg of segments) {
    const denom = outsideWeight + seg.rivalWeight + seg.ownWeight;
    if (denom > 0) {
      total += seg.demandUnits * dampenShare(seg.ownWeight / denom, seg.demandUnits, split);
    }
  }
  return total;
}

function getAllCompanies(state: GameState): CompanyState[] {
  return [state.playerCompany, ...state.aiCompanies];
}

function getRestrictedRegionSet(company: CompanyState, currentQ: number): Set<string> {
  const restricted = new Set<string>();
  for (const mod of company.activePlayerModifiers) {
    if (mod.expiresQuarter > currentQ && mod.restrictedExportRegions) {
      for (const rId of mod.restrictedExportRegions) {
        if (rId !== company.homeRegionId) {
          restricted.add(rId);
        }
      }
    }
  }
  return restricted;
}

function getCompanyDemandMultiplier(company: CompanyState, currentQ: number): number {
  let mult = 1.0;
  for (const mod of company.activePlayerModifiers) {
    if (mod.expiresQuarter > currentQ && mod.demandMultiplier !== undefined) {
      mult *= mod.demandMultiplier;
    }
  }
  const salesMgr = company.managers.sales;
  if (salesMgr) {
    // Small sales manager bonus (2% - 6%)
    if (salesMgr.archetypeId.includes('veteran')) mult *= 1.06;
    else if (salesMgr.archetypeId.includes('senior')) mult *= 1.04;
    else mult *= 1.02;
  }
  return mult;
}

function getSalesVelocityBonus(company: CompanyState, dataset: StaticGameDataset): number {
  const salesMgr = company.managers.sales;
  if (!salesMgr) return 0;
  const archetype = dataset.managers.find((m) => m.id === salesMgr.archetypeId);
  if (archetype && archetype.perkEffect.metric === 'sales_velocity') {
    return archetype.perkEffect.value;
  }
  return 0;
}

function getModelCampaignEffects(
  company: CompanyState,
  modelId: string,
  regionId: string
): { utilityBoost: number; dealerBoost: number } {
  const campaigns = company.marketingCampaigns ?? [];
  if (campaigns.length === 0) return { utilityBoost: 0, dealerBoost: 0 };

  let utilityBoost = 0;
  let dealerBoost = 0;
  for (const camp of campaigns) {
    if (camp.modelId !== modelId || camp.quartersRemaining <= 0) continue;
    if (camp.scope === 'region' && camp.targetRegionId !== regionId) continue;
    const meta = MARKETING_CAMPAIGN_TYPES[camp.type];
    if (!meta) continue;

    const budgetScale = Math.min(
      2.1,
      Math.sqrt(Math.max(0, camp.quarterlyBudgetUsd) / 1500) * 0.88
    );
    const scopeMult = camp.scope === 'region' ? 1.2 : 0.85;

    utilityBoost += 0.38 * meta.demandScoreBase * budgetScale * scopeMult;
    dealerBoost += 0.045 * meta.dealerBoostFactor * budgetScale * scopeMult;
  }

  return {
    utilityBoost: Math.min(1.15, utilityBoost),
    dealerBoost: Math.min(0.085, dealerBoost),
  };
}

type UtilityParts = Record<SalesDriverKey, number>;

function computeModelSegmentUtilityParts(
  company: CompanyState,
  model: VehicleModel,
  regionId: string,
  segment: BuyerSegment,
  state: GameState,
  bodyStyleMap: Map<string, BodyStyleDefinition>,
  advertisingUtility: number
): UtilityParts {
  const regionState = state.regionStates[regionId];
  const macro = regionState.macro;
  const profile = SEGMENT_PROFILES[segment];

  const priceUsd = Math.max(100, model.regionalPrices[regionId] ?? model.unitCostUsd * 1.3);
  const compliance = model.complianceByRegion[regionId];
  const penaltyPerUnit = compliance?.status === 'penalized' ? compliance.penaltyPerUnitUsd : 0;
  const effectivePrice = priceUsd + penaltyPerUnit * 0.5;

  const refPrice = Math.max(380, macro.gdpPerCapitaUsd * SEGMENT_PRICE_MULTIPLIER[segment]);
  const priceRatio = effectivePrice / refPrice;

  let priceScore = 0;
  if (priceRatio <= 1.0) {
    priceScore = Math.min(1.25, (1.0 - priceRatio) * 1.85 * profile.priceSensitivity);
    if ((segment === 'luxury' || segment === 'executive') && priceRatio < 0.48) {
      // Luxury/executive buyers distrust bargain-basement pricing
      priceScore -= (0.48 - priceRatio) * 2.4;
    }
  } else {
    const over = priceRatio - 1.0;
    priceScore = -(4.4 * over + 3.8 * over * over) * profile.priceSensitivity;
  }

  // Is the car worth its price? Buyers judge by what comparable cars offer for the money
  const regImg = company.regionalImages[regionId] ?? company.globalImage;
  const segmentValue = computeSegmentValueUsd(company, model, regionId, segment, state);
  const overprice = Math.log(effectivePrice / segmentValue);
  const bargainSense = 0.6 + 0.4 * profile.priceSensitivity;
  if (overprice <= 0) {
    priceScore += Math.min(0.6, -overprice) * 1.6 * bargainSense;
  } else {
    priceScore -= (1.8 * overprice + 5 * overprice * overprice) * bargainSense;
    const excessive = Math.max(0, overprice - 0.15);
    priceScore -= 3 * excessive * bargainSense;
  }

  // Attribute utility (0..100 -> 0..1)
  let attrWeighted = computeSegmentFitness(model, segment) / 100;
  if (macro.fuelPriceIndex > 1.2) {
    attrWeighted += ((model.attributes.efficiency - 40) / 100) * (macro.fuelPriceIndex - 1.2) * 0.25;
  }
  if (macro.roadQuality < 0.45) {
    attrWeighted += ((model.attributes.reliability - 45) / 100) * (0.45 - macro.roadQuality) * 0.4;
  }
  const attrScore = attrWeighted * 3.95;

  // Brand image utility
  let imageWeighted = 0;
  const imgKeys = Object.keys(profile.imageWeights) as ImageAxis[];
  for (const key of imgKeys) {
    imageWeighted += (regImg[key] / 100) * profile.imageWeights[key];
  }
  const imageScore = imageWeighted * 1.8;

  // Safety star impact
  const stars = compliance?.effectiveSafetyStars ?? model.safetyStars;
  const safetyScore = (stars - 2.4) * profile.safetyWeight;

  // Body style segment fit & era popularity trend
  const body = bodyStyleMap.get(model.bodyStyleId);
  let bodyFitScore = 0;
  if (body) {
    if (body.targetSegments.includes(segment)) {
      bodyFitScore += 0.5;
      if (segment === 'utility' && body.id === 'light_truck') bodyFitScore += 0.55;
    } else {
      bodyFitScore -= 4.2;
    }
    if (segment === 'family' && body.id === 'runabout') {
      bodyFitScore -= 1.0;
    }
    const trendWeight = regionState.activeBodyStyleWeights[body.id] ?? 0.2;
    bodyFitScore += (trendWeight - 0.25) * 0.85;
  }

  // Segment-specific minimum quality/performance expectations
  let thresholdPenalty = 0;
  if (segment === 'luxury') {
    if (model.attributes.comfort < 45) thresholdPenalty -= (45 - model.attributes.comfort) * 0.1;
    if (model.attributes.style < 42) thresholdPenalty -= (42 - model.attributes.style) * 0.08;
  }
  if (segment === 'executive' && model.attributes.comfort < 36) {
    thresholdPenalty -= (36 - model.attributes.comfort) * 0.08;
  }
  if (segment === 'sport' && model.attributes.performance < 35) {
    thresholdPenalty -= (35 - model.attributes.performance) * 0.07;
  }

  // Strict model aging (Q9..Q20 decline, >Q20 nearly unsellable)
  let agePenalty = 0;
  if (model.ageQuarters <= 2) {
    agePenalty = 0.15;
  } else if (model.ageQuarters > 20) {
    agePenalty = -2.64 - 0.65 * (model.ageQuarters - 20);
  } else if (model.ageQuarters > 8) {
    agePenalty = -0.22 * (model.ageQuarters - 8);
  }

  // Stale inventory decay & media review & active model campaigns
  const invAge = company.inventoryAgeQuarters[regionId]?.[model.id] ?? 0;
  const stalePenalty = invAge > 4 ? -0.24 * (invAge - 4) : 0;
  // Some buyers wait once word of the improved version gets around
  const statusPenalty =
    model.status === 'discontinued' ? -0.85 : model.status === 'facelift' ? -0.2 : 0;
  const mediaScore = model.mediaReview ? (3.0 - model.mediaReview.overallGrade) * 0.28 : 0;
  const campaignEffects = getModelCampaignEffects(company, model.id, regionId);
  const warrantyCfg =
    WARRANTY_POLICY_CONFIG[company.warrantyPolicy ?? 'statutory'] ??
    WARRANTY_POLICY_CONFIG.statutory;
  const warrantySegScale =
    segment === 'economy' || segment === 'family' || segment === 'utility' ? 1.15 : 0.85;
  const warrantyScore = warrantyCfg.buyerUtilityBonus * warrantySegScale;

  return {
    price: priceScore,
    quality: attrScore + safetyScore + thresholdPenalty,
    image: imageScore,
    body: bodyFitScore,
    age: agePenalty + stalePenalty + statusPenalty,
    press: mediaScore + computeRaceUtility(model, state.date.totalQuartersElapsed),
    credit: computeCreditUtility(getCarFinance(company), regionId, segment, state.date.year),
    marketing: campaignEffects.utilityBoost + warrantyScore + advertisingUtility,
  };
}

function sumUtilityParts(parts: UtilityParts): number {
  return (
    parts.price +
    parts.quality +
    parts.image +
    parts.body +
    parts.age +
    parts.press +
    parts.credit +
    parts.marketing
  );
}

function computeModelSegmentUtility(
  company: CompanyState,
  model: VehicleModel,
  regionId: string,
  segment: BuyerSegment,
  state: GameState,
  bodyStyleMap: Map<string, BodyStyleDefinition>,
  advertisingUtility: number
): number {
  return sumUtilityParts(
    computeModelSegmentUtilityParts(
      company,
      model,
      regionId,
      segment,
      state,
      bodyStyleMap,
      advertisingUtility
    )
  );
}

/** Share of a buyer group up to which one model wins early buyers without extra resistance */
const PIONEER_EASY_SHARE = 0.05;
/** The same per buyer group in cars, so the tiny markets of the first years stay open to newcomers */
const PIONEER_EASY_UNITS = 26;
/** Exponent for everything above that share until 1905: 1 = no resistance */
const PIONEER_EXPONENT = 0.5;
const SPLIT_MARKET_UNTIL_YEAR = 1905;
const MASS_MARKET_FROM_YEAR = 1920;

export interface MarketSplit {
  easyShare: number;
  easyUnits: number;
  exponent: number;
}

/**
 * Early car buyers were split between hundreds of small makers, so a single model found it ever
 * harder to win more of a region. The effect fades with mass motorisation and is gone by 1920.
 */
export function computeMarketSplit(year: number, difficulty: DifficultyPreset): MarketSplit {
  const fade = Math.max(
    0,
    Math.min(1, (MASS_MARKET_FROM_YEAR - year) / (MASS_MARKET_FROM_YEAR - SPLIT_MARKET_UNTIL_YEAR))
  );
  const difficultyScale = difficulty === 'hardcore' ? 0.75 : difficulty === 'pioneer' ? 1.5 : 1;
  return {
    easyShare: PIONEER_EASY_SHARE * difficultyScale,
    easyUnits: PIONEER_EASY_UNITS * difficultyScale,
    exponent: 1 - (1 - PIONEER_EXPONENT) * fade,
  };
}

/** Leaves small shares untouched and dampens large ones, while a better offer always wins more */
export function dampenShare(share: number, groupDemandUnits: number, split: MarketSplit): number {
  const easyShare = Math.max(split.easyShare, split.easyUnits / Math.max(1, groupDemandUnits));
  if (share <= easyShare) return share;
  return easyShare * Math.pow(share / easyShare, split.exponent);
}

function toRawWeight(utility: number, reach: number, velocityMult: number): number {
  return Math.max(0.015, reach) * velocityMult * Math.exp(Math.max(-12, Math.min(12, utility)));
}

/** Share of the yearly income that the typical car costs before mass motorisation */
const USUAL_INCOME_SHARE = 0.22;

/** Cars that more people can afford draw in buyers who would not have bought one at all */
function updateAffordability(
  regionState: RegionRuntimeState,
  revenueUsd: number,
  unitsSold: number
): void {
  const previous = regionState.affordabilityFactor ?? 1;
  if (unitsSold <= 0) return;
  const incomeShare = revenueUsd / unitsSold / regionState.macro.gdpPerCapitaUsd;
  const target = Math.max(0.85, Math.min(1.6, Math.pow(USUAL_INCOME_SHARE / incomeShare, 0.7)));
  regionState.affordabilityFactor = Number((previous * 0.85 + target * 0.15).toFixed(4));
}

export function runGlobalMarketSimulation(
  state: GameState,
  dataset: StaticGameDataset
): GlobalMarketSimulationResult {
  const companies = getAllCompanies(state);
  const bodyStyleMap = new Map<string, BodyStyleDefinition>(
    dataset.bodyStyles.map((b) => [b.id, b])
  );
  const regionIds = dataset.regions.map((r) => r.id);

  const revenueByCompany: Record<string, number> = {};
  const revenueByCompanyRegion: Record<string, Record<string, number>> = {};
  const salesUnitsByCompany: Record<string, number> = {};
  const modelSalesByCompany: Record<string, Record<string, ModelSaleStat>> = {};
  const salesByCompanyRegion = new Map<string, Record<string, number>>();
  const inventoryHoldingByCompany: Record<string, number> = {};
  const regulatoryPenaltiesByCompany: Record<string, number> = {};
  const extraOptionCogsByCompany: Record<string, number> = {};
  const playerDiagnostics: Record<string, ModelMarketDiagnostics> = {};

  // Track per-model per-region sales for topRegionId & model summaries
  const modelRegionSales = new Map<string, Map<string, { units: number; revenue: number }>>();

  for (const company of companies) {
    // Keep dealerPresence strictly synced with explicit dealership network
    syncCompanyDealerPresence(company, state.date.year, dataset);

    revenueByCompany[company.id] = 0;
    salesUnitsByCompany[company.id] = 0;
    modelSalesByCompany[company.id] = {};
    salesByCompanyRegion.set(company.id, {});
    inventoryHoldingByCompany[company.id] = 0;
    regulatoryPenaltiesByCompany[company.id] = 0;
    extraOptionCogsByCompany[company.id] = 0;

    for (const model of company.models) {
      model.lastQuarterUnitsSold = 0;
      model.lastQuarterRevenueUsd = 0;
      model.lastQuarterProfitUsd = 0;
      if (state.date.quarter === 1) {
        model.currentYearUnitsSold = 0;
      }
      modelSalesByCompany[company.id][model.id] = {
        units: 0,
        revenue: 0,
        topRegionId: null,
      };
      modelRegionSales.set(`${company.id}:${model.id}`, new Map());
    }
  }

  const baseOutsideU =
    state.difficulty === 'hardcore' ? 2.6 : state.difficulty === 'pioneer' ? 1.9 : 2.2;

  const marketSplit = computeMarketSplit(
    state.date.year + (state.date.quarter - 1) / 4,
    state.difficulty
  );

  const advertisingByCompany = new Map(
    companies.map((c) => [c.id, computeAdvertisingUtility(c, state, dataset)])
  );
  let paidUsd = 0;
  let valueUsd = 0;

  // Simulate each of the 14 regions
  for (const regionDef of dataset.regions) {
    const regionId = regionDef.id;
    const regionState = state.regionStates[regionId];
    if (!regionState) continue;

    const macro = regionState.macro;
    const totalMarketSizeUnits = Math.max(
      0,
      Math.round(
        computeBaseMarketUnits(macro, state.date.year + (state.date.quarter - 1) / 4) *
          regionState.effectiveDemandMultiplier *
          (regionState.affordabilityFactor ?? 1)
      )
    );
    regionState.totalMarketSizeUnits = totalMarketSizeUnits;
    regionState.companyMarketShares = {};

    if (totalMarketSizeUnits <= 0) continue;

    const crisisPenaltyU = regionState.effectiveDemandMultiplier < 0.85 ? 0.35 : 0;
    const outsideWeight = Math.exp(baseOutsideU + crisisPenaltyU);

    // Gather eligible selling models in this region
    interface Candidate {
      company: CompanyState;
      model: VehicleModel;
      priceUsd: number;
      penaltyPerUnit: number;
      effectiveReach: number;
      velocityMult: number;
    }
    interface PlayerOffer {
      model: VehicleModel;
      effectiveReach: number;
      velocityMult: number;
      stock: number;
      throughputCap: number;
    }

    const candidates: Candidate[] = [];
    const playerOffers: PlayerOffer[] = [];
    const remainingDealerCapByCompany = new Map<string, number>();

    for (const company of companies) {
      const restricted = getRestrictedRegionSet(company, state.date.totalQuartersElapsed);
      if (restricted.has(regionId)) continue;

      const dealerNet = getCompanyRegionDealership(company, regionId, dataset);
      const hasFactory = company.factories.some(
        (f) => f.regionId === regionId && f.status === 'active'
      );
      const dealerReach = computeEffectiveDealerReach(dealerNet, state.date.year, hasFactory);
      if (dealerReach <= 0.005) continue;

      const throughputCap = computeRegionalDealerThroughputCap(
        dealerNet,
        state.date.year,
        hasFactory
      );
      if (throughputCap <= 0) continue;
      remainingDealerCapByCompany.set(company.id, throughputCap);

      const awareness =
        company.regionalBrandAwareness?.[regionId] ??
        (regionId === company.homeRegionId ? 15 : 2);
      const awarenessFactor = computeAwarenessDemandFactor(awareness);
      const effectiveReach = dealerReach * awarenessFactor;

      const velocityMult =
        (1 + getSalesVelocityBonus(company, dataset)) *
        getCompanyDemandMultiplier(company, state.date.totalQuartersElapsed);

      for (const model of company.models) {
        if (model.status === 'in_rd') continue;
        if (model.regionalSalesEnabled[regionId] === false) continue;
        const compliance = model.complianceByRegion[regionId];
        if (compliance?.status === 'banned') continue;

        const stock = Math.floor(company.regionalInventory[regionId]?.[model.id] ?? 0);
        if (stock <= 0) {
          // Out-of-stock player cars still attract buyers: remember them for the sales analysis
          if (company.isPlayer && isInProduction(model)) {
            playerOffers.push({ model, effectiveReach, velocityMult, stock: 0, throughputCap });
          }
          continue;
        }
        if (company.isPlayer) {
          playerOffers.push({ model, effectiveReach, velocityMult, stock, throughputCap });
        }

        const priceUsd = Math.max(100, model.regionalPrices[regionId] ?? model.unitCostUsd * 1.3);
        const penaltyPerUnit = compliance?.status === 'penalized' ? compliance.penaltyPerUnitUsd : 0;

        candidates.push({
          company,
          model,
          priceUsd,
          penaltyPerUnit,
          effectiveReach,
          velocityMult,
        });
      }
    }

    // Track remaining stock in this region during segment allocation
    const remainingStock = new Map<string, number>();
    for (const c of candidates) {
      remainingStock.set(
        `${c.company.id}:${c.model.id}`,
        Math.floor(c.company.regionalInventory[regionId]?.[c.model.id] ?? 0)
      );
    }

    let totalRegionSold = 0;
    let regionRevenueUsd = 0;
    const companySoldInRegion: Record<string, number> = {};

    // Normalize segment demand weights
    const weightSum = BUYER_SEGMENTS.reduce(
      (s, seg) => s + Math.max(0, regionDef.segmentDemandWeights[seg] ?? 0),
      0
    );

    const interestSegments = new Map<
      string,
      Array<{ demandUnits: number; ownWeight: number; rivalWeight: number }>
    >();
    const driverTotals = new Map<string, UtilityParts & { weight: number }>();

    for (const segment of BUYER_SEGMENTS) {
      const segRatio =
        weightSum > 0 ? (regionDef.segmentDemandWeights[segment] ?? 0) / weightSum : 1 / 6;
      const segmentDemandUnits = totalMarketSizeUnits * segRatio;
      if (segmentDemandUnits < 0.5 || (candidates.length === 0 && playerOffers.length === 0)) {
        continue;
      }

      // Compute raw logit weights per candidate
      const scored = candidates.map((cand) => {
        const u = computeModelSegmentUtility(
          cand.company,
          cand.model,
          regionId,
          segment,
          state,
          bodyStyleMap,
          advertisingByCompany.get(cand.company.id) ?? 0
        );
        return { cand, rawWeight: toRawWeight(u, cand.effectiveReach, cand.velocityMult) };
      });

      // Sales analysis for the player: interest without stock/dealer limits + utility drivers
      if (playerOffers.length > 0) {
        const totalWeight = scored.reduce((sum, entry) => sum + entry.rawWeight, 0);
        for (const offer of playerOffers) {
          const parts = computeModelSegmentUtilityParts(
            state.playerCompany,
            offer.model,
            regionId,
            segment,
            state,
            bodyStyleMap,
            advertisingByCompany.get(state.playerCompany.id) ?? 0
          );
          const ownWeight = toRawWeight(
            sumUtilityParts(parts),
            offer.effectiveReach,
            offer.velocityMult
          );
          const list = interestSegments.get(offer.model.id) ?? [];
          list.push({
            demandUnits: segmentDemandUnits,
            ownWeight,
            rivalWeight: Math.max(0, totalWeight - (offer.stock > 0 ? ownWeight : 0)),
          });
          interestSegments.set(offer.model.id, list);

          // Weight drivers by how much each buyer group actually matters for this car
          const share = segmentDemandUnits * (ownWeight / (outsideWeight + totalWeight + ownWeight));
          const acc =
            driverTotals.get(offer.model.id) ??
            { price: 0, quality: 0, image: 0, body: 0, age: 0, press: 0, credit: 0, marketing: 0, weight: 0 };
          for (const key of SALES_DRIVER_KEYS) acc[key] += parts[key] * share;
          acc.weight += share;
          driverTotals.set(offer.model.id, acc);
        }
      }

      if (candidates.length === 0) continue;

      // Two-pass allocation so stockouts partially spill over while preserving outside option
      let remainingSegDemand = segmentDemandUnits;
      for (let pass = 0; pass < 2; pass++) {
        if (remainingSegDemand < 0.5) break;
        const activeScored = scored.filter(
          (s) =>
            (remainingStock.get(`${s.cand.company.id}:${s.cand.model.id}`) ?? 0) > 0 &&
            (remainingDealerCapByCompany.get(s.cand.company.id) ?? 0) > 0
        );
        if (activeScored.length === 0) break;

        const denom =
          outsideWeight + activeScored.reduce((sum, s) => sum + s.rawWeight, 0);
        let soldInPass = 0;
        let cappedShortfall = 0;

        for (const { cand, rawWeight } of activeScored) {
          const key = `${cand.company.id}:${cand.model.id}`;
          const stockAvail = remainingStock.get(key) ?? 0;
          const capAvail = remainingDealerCapByCompany.get(cand.company.id) ?? 0;
          const avail = Math.min(stockAvail, capAvail);
          if (avail <= 0) continue;

          const desired =
            remainingSegDemand * dampenShare(rawWeight / denom, segmentDemandUnits, marketSplit);
          const sold = Math.min(avail, Math.floor(desired + (desired >= 0.65 && pass === 0 ? 0.35 : 0)));
          if (sold > 0) {
            remainingStock.set(key, stockAvail - sold);
            remainingDealerCapByCompany.set(cand.company.id, capAvail - sold);
            soldInPass += sold;
            totalRegionSold += sold;
            regionRevenueUsd += sold * cand.priceUsd;
            paidUsd += sold * cand.priceUsd;
            valueUsd +=
              sold *
              computeFairValuePriceUsd(cand.company, cand.model, regionId, state, dataset);
            companySoldInRegion[cand.company.id] =
              (companySoldInRegion[cand.company.id] ?? 0) + sold;

            const optRevPerUnit = cand.model.optionalExtraRevenuePerUnitUsd ?? 0;
            const optCostPerUnit = cand.model.optionalExtraCostPerUnitUsd ?? 0;
            const rev = Math.round(sold * (cand.priceUsd + optRevPerUnit));
            const optCogs = Math.round(sold * optCostPerUnit);
            const penalty = Math.round(sold * cand.penaltyPerUnit);

            revenueByCompany[cand.company.id] += rev;
            const regionRevenue = (revenueByCompanyRegion[cand.company.id] ??= {});
            regionRevenue[regionId] = (regionRevenue[regionId] ?? 0) + rev;
            salesUnitsByCompany[cand.company.id] += sold;
            regulatoryPenaltiesByCompany[cand.company.id] += penalty;
            extraOptionCogsByCompany[cand.company.id] += optCogs;

            cand.model.lastQuarterUnitsSold += sold;
            cand.model.lastQuarterRevenueUsd += rev;
            cand.model.cumulativeUnitsSold += sold;
            cand.model.currentYearUnitsSold = (cand.model.currentYearUnitsSold ?? 0) + sold;
            cand.model.fleetOnRoad += sold;

            const mStat = modelSalesByCompany[cand.company.id][cand.model.id];
            mStat.units += sold;
            mStat.revenue += rev;

            const regMap = modelRegionSales.get(key)!;
            const prevReg = regMap.get(regionId) ?? { units: 0, revenue: 0 };
            regMap.set(regionId, {
              units: prevReg.units + sold,
              revenue: prevReg.revenue + rev,
            });
          }
          if (desired > avail) {
            cappedShortfall += desired - avail;
          }
        }

        if (pass === 0 && cappedShortfall > 1) {
          remainingSegDemand = cappedShortfall * 0.45;
        } else {
          break;
        }
        void soldInPass;
      }
    }

    const playerSoldHere = companySoldInRegion[state.playerCompany.id] ?? 0;
    for (const offer of playerOffers) {
      const modelId = offer.model.id;
      const interested = Math.round(
        computeUncappedInterestUnits(
          interestSegments.get(modelId) ?? [],
          outsideWeight,
          marketSplit
        )
      );
      const left = remainingStock.get(`${state.playerCompany.id}:${modelId}`) ?? 0;
      const sold = Math.max(0, offer.stock - left);
      const missed = Math.max(0, interested - sold);
      let bottleneck: RegionSalesDiagnostics['bottleneck'] = 'demand';
      if (missed >= 1 && missed > interested * 0.08) {
        if (left <= 0) bottleneck = 'stock';
        else if (playerSoldHere >= offer.throughputCap) bottleneck = 'dealers';
      }
      const totals = driverTotals.get(modelId);
      const drivers = {} as UtilityParts;
      for (const key of SALES_DRIVER_KEYS) {
        drivers[key] =
          totals && totals.weight > 0 ? Number((totals[key] / totals.weight).toFixed(2)) : 0;
      }
      const entry = (playerDiagnostics[modelId] ??= {
        interestedUnits: 0,
        soldUnits: 0,
        regions: [],
      });
      entry.interestedUnits += interested;
      entry.soldUnits += sold;
      entry.regions.push({
        regionId,
        interestedUnits: interested,
        soldUnits: sold,
        stockBefore: offer.stock,
        dealerCapacity: offer.throughputCap,
        marketSizeUnits: totalMarketSizeUnits,
        bottleneck,
        drivers,
      });
    }

    // Apply sold stock back into regionalInventory and record market shares
    for (const cand of candidates) {
      const key = `${cand.company.id}:${cand.model.id}`;
      const left = remainingStock.get(key) ?? 0;
      if (!cand.company.regionalInventory[regionId]) {
        cand.company.regionalInventory[regionId] = {};
      }
      cand.company.regionalInventory[regionId][cand.model.id] = left;
    }

    updateAffordability(regionState, regionRevenueUsd, totalRegionSold);

    // Store company shares & regional unit totals
    const shareDenominator = Math.max(1, totalMarketSizeUnits, totalRegionSold);
    for (const company of companies) {
      const sold = companySoldInRegion[company.id] ?? 0;
      if (sold > 0) {
        regionState.companyMarketShares[company.id] = Number(
          (sold / shareDenominator).toFixed(4)
        );
        const compRegMap = salesByCompanyRegion.get(company.id);
        if (compRegMap) {
          compRegMap[regionId] = (compRegMap[regionId] ?? 0) + sold;
        }
      }
    }
  }

  updateMarketPriceLevel(state, valueUsd > 0 ? paidUsd / valueUsd : null);

  // Post-sales: inventory holding costs (4.5%/Q), value decay (>4Q), scrapping (>8Q),
  // fleet attrition, topRegionId resolution
  for (const company of companies) {
    company.totalUnitsSold += salesUnitsByCompany[company.id];
    company.totalRevenueUsd += revenueByCompany[company.id];

    for (const model of company.models) {
      // Natural road fleet attrition (~2.5% per quarter)
      if (model.fleetOnRoad > 0) {
        model.fleetOnRoad = Math.max(0, Math.floor(model.fleetOnRoad * 0.975));
      }

      // Compute topRegionId
      const regMap = modelRegionSales.get(`${company.id}:${model.id}`);
      if (regMap && regMap.size > 0) {
        let bestRegion: string | null = null;
        let bestUnits = -1;
        for (const [rId, stat] of regMap.entries()) {
          if (stat.units > bestUnits) {
            bestUnits = stat.units;
            bestRegion = rId;
          }
        }
        modelSalesByCompany[company.id][model.id].topRegionId = bestRegion;
      }

      // Approximate model gross profit (revenue minus unit COGS and optional extra COGS)
      if (model.lastQuarterUnitsSold > 0) {
        const optCost = model.optionalExtraCostPerUnitUsd ?? 0;
        model.lastQuarterProfitUsd = Math.round(
          model.lastQuarterRevenueUsd - model.lastQuarterUnitsSold * (model.unitCostUsd + optCost)
        );
      }
    }

    // Inventory holding costs & aging/scrapping
    for (const regionId of regionIds) {
      const inv = company.regionalInventory[regionId];
      if (!inv) continue;
      if (!company.inventoryAgeQuarters[regionId]) {
        company.inventoryAgeQuarters[regionId] = {};
      }

      for (const [modelId, qty] of Object.entries(inv)) {
        if (qty <= 0) {
          inv[modelId] = 0;
          company.inventoryAgeQuarters[regionId][modelId] = 0;
          continue;
        }

        const model = company.models.find((m) => m.id === modelId);
        const unitCost = model?.unitCostUsd ?? 500;
        const prevAge = company.inventoryAgeQuarters[regionId][modelId] ?? 0;
        const nextAge = prevAge + 1;

        // 4.5% quarterly holding cost; >4 quarters adds 4.5% value depreciation write-down
        const holdingCost = qty * unitCost * 0.045;
        const depreciationCost = nextAge > 4 ? qty * unitCost * 0.045 : 0;
        inventoryHoldingByCompany[company.id] += Math.round(holdingCost + depreciationCost);

        if (nextAge > 8) {
          // Scrap obsolete inventory (> 8 quarters in warehouse)
          inv[modelId] = 0;
          company.inventoryAgeQuarters[regionId][modelId] = 0;
        } else {
          company.inventoryAgeQuarters[regionId][modelId] = nextAge;
        }
      }
    }
  }

  return {
    revenueByCompany,
    revenueByCompanyRegion,
    salesUnitsByCompany,
    modelSalesByCompany,
    salesByCompanyRegion,
    inventoryHoldingByCompany,
    regulatoryPenaltiesByCompany,
    extraOptionCogsByCompany,
    playerDiagnostics,
  };
}
