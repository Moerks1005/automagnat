import { EXTRA_FEATURES } from '../../data/extraFeatures';
import {
  SKILLS,
  STAFF_TIER_CONFIGS,
  type StaffDepartmentId,
  type StaffTier,
} from '../../data/skills';
import { FACTORY_TIERS, createAiCompanyFromManufacturer } from '../initGame';
import { randomChance } from '../prng';
import { isVehicleEquipmentTech } from './techApplication';
import type {
  BodyStyleDefinition,
  BuyerSegment,
  EraDefinition,
  ImageAxis,
  ManufacturerDefinition,
  StaticGameDataset,
} from '../types/dataSchemas';
import type { BrandNewsEntry } from '../types/report';
import type {
  CompanyState,
  ExtraFeatureConfig,
  FactoryState,
  GameState,
  PaintFinish,
  TuningFocus,
  VehicleModel,
} from '../types/gameState';
import {
  DEALER_TIER_ORDER,
  computeDealerTierChangeCost,
  computeRegionBranchCount,
  computeServiceLevelChangeCost,
  getCompanyRegionDealership,
  syncCompanyDealerPresence,
} from './distribution';
import { computeFairValuePriceUsd } from './market';
import {
  applyFaceliftToModel,
  createComponentFromPayload,
  createModelVariantFromPayload,
  createVehicleModelFromPayload,
} from './rd';
import {
  canUnlockSkill,
  getNormalizedStaffTiers,
  setCompanyStaffTier,
  unlockCompanySkill,
} from './skillsWorkforce';

const SEGMENT_PRICE_MULT: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

function resolveEraFromDataset(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

function buildAiModelTrimOptions(
  personality: ManufacturerDefinition['personality'],
  bodyStyleId: string,
  year: number
): {
  materialQuality: number;
  workmanshipQuality: number;
  tuningFocus: TuningFocus;
  paintFinish: PaintFinish;
  extraFeatures: ExtraFeatureConfig[];
} {
  const isLuxury = personality.luxuryFocus >= 0.68;
  const isMass = personality.massMarket >= 0.72;

  const materialQuality = isLuxury ? 64 : isMass ? 44 : 52;
  const workmanshipQuality = isLuxury ? 66 : isMass ? 46 : 54;
  const tuningFocus: TuningFocus = isLuxury
    ? 'comfort'
    : bodyStyleId === 'roadster' || bodyStyleId === 'coupe' || personality.innovation >= 0.75
      ? 'sport'
      : bodyStyleId === 'light_truck' || isMass
        ? 'utility'
        : 'balanced';
  const paintFinish: PaintFinish =
    personality.luxuryFocus >= 0.82
      ? 'coachbuilt_gloss'
      : isLuxury
        ? 'two_tone_lacquer'
        : isMass && year < 1924
          ? 'basic_black'
          : 'standard_color';

  const eligible = EXTRA_FEATURES.filter(
    (f) => f.availableFromYear <= year && (f.id !== 'heavy_duty_cargo' || bodyStyleId === 'light_truck')
  );
  const extraFeatures: ExtraFeatureConfig[] = eligible
    .slice(0, isLuxury ? 2 : 1)
    .map((f) => ({
      featureId: f.id,
      mode: isLuxury ? 'standard' : 'optional',
    }));

  return {
    materialQuality,
    workmanshipQuality,
    tuningFocus,
    paintFinish,
    extraFeatures,
  };
}

function getPersonality(
  ai: CompanyState,
  dataset: StaticGameDataset
): ManufacturerDefinition['personality'] {
  const mfr = dataset.manufacturers.find((m) => m.id === ai.id);
  if (mfr) return mfr.personality;
  return {
    massMarket: 0.55,
    luxuryFocus: 0.55,
    innovation: 0.72,
    aggressiveness: 0.6,
    riskAppetite: 0.22,
  };
}

function collectRequiredTagsFromUpcomingRegs(
  state: GameState,
  dataset: StaticGameDataset,
  ai: CompanyState
): Set<string> {
  const needed = new Set<string>();
  const activeRegions = new Set<string>([ai.homeRegionId]);
  for (const model of ai.models) {
    for (const [rId, enabled] of Object.entries(model.regionalSalesEnabled)) {
      if (enabled) activeRegions.add(rId);
    }
  }

  for (const regState of state.activeRegulations) {
    if (regState.status === 'announced' && regState.quartersUntilEffective > 6) continue;
    const regDef = dataset.regulations.find((r) => r.id === regState.regulationId);
    if (!regDef) continue;
    if (!regDef.regionIds.some((rId) => activeRegions.has(rId))) continue;
    for (const tag of regDef.requirement.requiredComplianceTags ?? []) {
      needed.add(tag);
    }
  }
  return needed;
}

function selectAiBodyStyle(
  personality: ManufacturerDefinition['personality'],
  dataset: StaticGameDataset,
  year: number,
  preferUtility = false
): BodyStyleDefinition {
  const available = dataset.bodyStyles.filter(
    (b) =>
      b.availableFromYear <= year &&
      (b.obsoleteAfterYear === undefined || b.obsoleteAfterYear >= year)
  );
  const pool = available.length > 0 ? available : dataset.bodyStyles;

  if (preferUtility) {
    const truck = pool.find((b) => b.id === 'light_truck');
    if (truck) return truck;
  }

  const order =
    personality.luxuryFocus >= 0.7
      ? ['limousine', 'sedan', 'touring', 'coupe', 'phaeton']
      : personality.massMarket >= 0.65
        ? ['sedan', 'phaeton', 'coupe', 'runabout', 'light_truck']
        : ['sedan', 'coupe', 'roadster', 'touring', 'phaeton'];

  for (const id of order) {
    const found = pool.find((b) => b.id === id);
    if (found) return found;
  }
  return pool[0];
}

function pickBestReadyComponent(
  ai: CompanyState,
  type: 'engine' | 'transmission' | 'chassis'
) {
  const ready = ai.components.filter((c) => c.type === type && c.status === 'ready');
  if (ready.length === 0) return undefined;
  ready.sort((a, b) => b.designedQuarter - a.designedQuarter);
  return ready[0];
}

function findComplianceSupplierKits(
  ai: CompanyState,
  neededTags: Set<string>,
  dataset: StaticGameDataset,
  year: number
): string[] {
  const kits: string[] = [];
  for (const tag of neededTags) {
    const coveredByTech = ai.unlockedTechIds.some((tId) => {
      const t = dataset.technologies.find((tech) => tech.id === tId);
      return t?.complianceTags.includes(tag);
    });
    if (coveredByTech) continue;

    for (const sup of dataset.suppliers) {
      if (sup.foundedYear > year) continue;
      const match = sup.catalogOfferings.find(
        (o) =>
          o.componentType === 'subsystem_kit' &&
          o.availableFromYear <= year &&
          (o.availableUntilYear === undefined || o.availableUntilYear >= year) &&
          o.grantedComplianceTags.includes(tag)
      );
      if (match && !kits.includes(match.offeringId)) {
        kits.push(match.offeringId);
        break;
      }
    }
  }
  return kits;
}

function computeCompetitiveRegionalPrice(
  ai: CompanyState,
  model: VehicleModel,
  regionId: string,
  personality: ManufacturerDefinition['personality'],
  state: GameState,
  dataset: StaticGameDataset
): number {
  const regionState = state.regionStates[regionId];
  const gdp = regionState?.macro.gdpPerCapitaUsd ?? 3000;
  const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
  const segs = body?.targetSegments ?? ['family'];
  const avgMult =
    segs.reduce((s, seg) => s + (SEGMENT_PRICE_MULT[seg] ?? 0.35), 0) / Math.max(1, segs.length);
  const refPrice = Math.max(450, gdp * avgMult);

  const hasAssembly = ai.factories.some((f) => f.tier === 'assembly_line' && f.status === 'active');
  const hasBatch = ai.factories.some((f) => f.tier === 'batch_line' && f.status === 'active');

  // Small workshops require higher unit margin to cover fixed overhead; assembly lines win on volume & lower prices
  const minTierMarkup = hasAssembly ? 1.22 : hasBatch ? 1.32 : 1.44;
  const markup = Math.max(
    minTierMarkup,
    1.36 + personality.luxuryFocus * 0.34 - (hasAssembly ? personality.massMarket * 0.14 : 0)
  );
  const penalty = model.complianceByRegion[regionId]?.penaltyPerUnitUsd ?? 0;
  const costFloor = Math.round(model.unitCostUsd * (hasAssembly ? 1.15 : 1.28) + penalty * 0.5);

  const marketTarget = Math.round(
    refPrice * (hasAssembly ? 0.72 + personality.luxuryFocus * 0.25 : 0.86 + personality.luxuryFocus * 0.14)
  );
  const target = Math.max(Math.round(model.unitCostUsd * markup + penalty * 0.4), marketTarget);

  // Rivals used to ask three to four times their unit cost, which the market never accepts
  const acceptedByBuyers = Math.round(computeFairValuePriceUsd(ai, model, regionId) * 1.2);
  return Math.max(costFloor, Math.min(Math.round(refPrice * 1.03), target, acceptedByBuyers));
}

/**
 * Quarter (counted from 1900 Q1) in which a brand enters the market.
 * Brands keep their historical year, but the exact quarter varies per game seed so that
 * no two games unfold identically. Brands founded in the start year are there from the beginning.
 */
export function computeFoundingQuarterIndex(mfr: ManufacturerDefinition, seed: number): number {
  const base = (mfr.foundedYear - 1900) * 4 + ((mfr.foundedQuarter ?? 1) - 1);
  if (mfr.foundedYear <= 1900) return base;
  let hash = seed | 0;
  for (let i = 0; i < mfr.id.length; i += 1) {
    hash = (Math.imul(hash, 31) + mfr.id.charCodeAt(i)) | 0;
  }
  return base + ((hash >>> 0) % 3);
}

export interface AiSpawnResult {
  logs: string[];
  brandNews: BrandNewsEntry[];
}

const MAX_FOUNDINGS_PER_QUARTER = 3;

export function spawnNewAiManufacturers(
  state: GameState,
  dataset: StaticGameDataset
): AiSpawnResult {
  const logs: string[] = [];
  const brandNews: BrandNewsEntry[] = [];
  const era = resolveEraFromDataset(dataset, state.date.year);
  const currentQ = state.date.totalQuartersElapsed;

  const calendarQuarterIndex = (state.date.year - 1900) * 4 + (state.date.quarter - 1);

  // 1. Found new brands along the historical timeline. Older saves know fewer brands: they catch
  // up a few per quarter instead of all at once.
  let foundedThisQuarter = 0;
  for (const mfr of dataset.manufacturers) {
    if (computeFoundingQuarterIndex(mfr, state.seed) > calendarQuarterIndex) continue;
    if (state.aiCompanies.some((c) => c.id === mfr.id)) continue;
    if (state.triggeredEventIds.includes(`merged_${mfr.id}`)) continue;
    if (foundedThisQuarter >= MAX_FOUNDINGS_PER_QUARTER) break;
    foundedThisQuarter += 1;

    const newAi = createAiCompanyFromManufacturer(
      mfr,
      dataset,
      era,
      state.commodityPrices,
      state.date.year,
      currentQ,
      state.difficulty
    );
    state.aiCompanies.push(newAi);

    const regionName =
      dataset.regions.find((r) => r.id === mfr.homeRegionId)?.defaultName ?? mfr.homeRegionId;
    const text = `Neue Automarke: ${mfr.defaultName} (${regionName}).${mfr.foundingStory ? ` ${mfr.foundingStory}` : ''}`;
    logs.push(text);
    brandNews.push({
      kind: 'founded',
      companyId: mfr.id,
      companyName: mfr.defaultName,
      regionId: mfr.homeRegionId,
      text,
    });
  }

  // 2. Execute historical mergers (mergerRule in manufacturers.json)
  for (const mfr of dataset.manufacturers) {
    const rule = mfr.mergerRule;
    if (!rule) continue;
    if (state.triggeredEventIds.includes(`merged_${mfr.id}`)) continue;

    const dateReached =
      state.date.year > rule.year ||
      (state.date.year === rule.year && state.date.quarter >= rule.quarter);
    if (!dateReached) continue;

    const sourceIdx = state.aiCompanies.findIndex((c) => c.id === mfr.id);
    const target = state.aiCompanies.find((c) => c.id === rule.mergeWithId);
    if (sourceIdx === -1 || !target) continue;

    const source = state.aiCompanies[sourceIdx];
    const sourceLabel = source.name ?? mfr.defaultName;
    const targetLabel = target.name ?? rule.mergeWithId;

    target.name = rule.resultingName;
    target.cashUsd = Math.max(145000, target.cashUsd + Math.max(0, source.cashUsd));
    target.insolvencyQuarters = 0;
    target.loans = [...target.loans, ...source.loans].filter(
      (l) => l.type !== 'emergency_overdraft'
    );
    target.factories.push(...source.factories);
    for (const fac of target.factories) {
      if (fac.status !== 'building') fac.status = 'active';
    }

    for (const comp of source.components) {
      if (!target.components.some((c) => c.id === comp.id)) {
        target.components.push(comp);
      }
    }
    for (const model of source.models) {
      if (!target.models.some((m) => m.id === model.id)) {
        target.models.push(model);
      }
    }
    if (target.models.length > 0 && target.models.every((m) => m.status === 'discontinued')) {
      const latestModel = target.models[target.models.length - 1];
      latestModel.status = 'active';
      latestModel.ageQuarters = 0;
    }
    target.unlockedTechIds = Array.from(
      new Set([...target.unlockedTechIds, ...source.unlockedTechIds])
    );

    for (const [rId, invMap] of Object.entries(source.regionalInventory)) {
      if (!target.regionalInventory[rId]) target.regionalInventory[rId] = {};
      for (const [mId, qty] of Object.entries(invMap)) {
        target.regionalInventory[rId][mId] = (target.regionalInventory[rId][mId] ?? 0) + qty;
      }
    }
    for (const [rId, pres] of Object.entries(source.dealerPresence)) {
      target.dealerPresence[rId] = Math.max(target.dealerPresence[rId] ?? 0, pres);
    }
    if (!target.regionalDealerships) target.regionalDealerships = {};
    for (const region of dataset.regions) {
      const tNet = getCompanyRegionDealership(target, region.id, dataset);
      const sNet = getCompanyRegionDealership(source, region.id, dataset);
      const bestTier =
        DEALER_TIER_ORDER.indexOf(sNet.tier) > DEALER_TIER_ORDER.indexOf(tNet.tier)
          ? sNet.tier
          : tNet.tier;
      const bestService = Math.max(tNet.serviceLevel, sNet.serviceLevel) as 0 | 1 | 2;
      target.regionalDealerships[region.id] = {
        tier: bestTier,
        branchCount: computeRegionBranchCount(region.id, bestTier, dataset),
        serviceLevel: bestTier === 'none' || bestTier === 'factory_direct' ? 0 : bestService,
      };
    }
    if (!target.regionalBrandAwareness) target.regionalBrandAwareness = {};
    for (const region of dataset.regions) {
      const tAw = target.regionalBrandAwareness[region.id] ?? 0;
      const sAw = source.regionalBrandAwareness?.[region.id] ?? 0;
      target.regionalBrandAwareness[region.id] = Math.min(100, Math.round(Math.max(tAw, sAw) + 5));
    }
    syncCompanyDealerPresence(target, state.date.year, dataset);

    const axes: ImageAxis[] = ['prestige', 'sportiness', 'reliability', 'innovation'];
    for (const axis of axes) {
      target.globalImage[axis] = Math.min(
        100,
        Math.round(Math.max(target.globalImage[axis], source.globalImage[axis]) + 3)
      );
      for (const rId of Object.keys(target.regionalImages)) {
        const sVal = source.regionalImages[rId]?.[axis] ?? source.globalImage[axis];
        target.regionalImages[rId][axis] = Math.min(
          100,
          Math.round(Math.max(target.regionalImages[rId][axis], sVal) + 3)
        );
      }
    }

    target.totalUnitsSold += source.totalUnitsSold;
    target.totalRevenueUsd += source.totalRevenueUsd;
    target.rdBudgetUsd = Math.max(2500, Math.round(target.rdBudgetUsd + source.rdBudgetUsd * 0.6));
    target.marketingBudgetUsd = Math.max(1500, Math.round(target.marketingBudgetUsd + source.marketingBudgetUsd * 0.6));

    for (const patent of state.patents) {
      if (patent.ownerCompanyId === source.id) {
        patent.ownerCompanyId = target.id;
      }
      if (patent.licenseeCompanyIds.includes(source.id)) {
        patent.licenseeCompanyIds = Array.from(
          new Set(
            patent.licenseeCompanyIds.map((id) => (id === source.id ? target.id : id))
          )
        );
      }
    }

    state.aiCompanies.splice(sourceIdx, 1);
    state.triggeredEventIds.push(`merged_${mfr.id}`);

    const text =
      targetLabel === rule.resultingName
        ? `Fusion: ${sourceLabel} geht in der „${rule.resultingName}“ auf.`
        : `Fusion: ${sourceLabel} und ${targetLabel} schließen sich zur „${rule.resultingName}“ zusammen.`;
    logs.push(text);
    brandNews.push({
      kind: 'merged',
      companyId: target.id,
      companyName: rule.resultingName,
      regionId: target.homeRegionId,
      text,
    });
  }

  return { logs, brandNews };
}

function manageAiDealershipsAndWarranty(
  ai: CompanyState,
  personality: ManufacturerDefinition['personality'],
  state: GameState,
  dataset: StaticGameDataset,
  isGlobalCrisis: boolean
): void {
  const year = state.date.year;
  if (!ai.regionalDealerships) ai.regionalDealerships = {};

  // 1. Warranty Policy choice based on cash & brand focus
  if (isGlobalCrisis || ai.cashUsd < 50000) {
    ai.warrantyPolicy = 'statutory';
  } else if (personality.luxuryFocus >= 0.72 && ai.cashUsd > 140000) {
    ai.warrantyPolicy = 'extended_2y';
  } else if ((personality.luxuryFocus >= 0.55 || personality.innovation >= 0.72) && ai.cashUsd > 85000) {
    ai.warrantyPolicy = 'extended_1y';
  } else {
    ai.warrantyPolicy = 'statutory';
  }

  const hasAssembly = ai.factories.some((f) => f.tier === 'assembly_line' && f.status === 'active');
  const hasBatch = ai.factories.some((f) => f.tier === 'batch_line' && f.status === 'active');
  const homeNet = getCompanyRegionDealership(ai, ai.homeRegionId, dataset);
  const homeWage = state.regionStates[ai.homeRegionId]?.macro.wageIndex ?? 1.0;

  // 2. Home region dealership progression
  if (!isGlobalCrisis) {
    let desiredHomeTier = homeNet.tier;
    if ((homeNet.tier === 'none' || homeNet.tier === 'factory_direct') && ai.cashUsd > 42000) {
      desiredHomeTier = 'capitals';
    } else if (
      homeNet.tier === 'capitals' &&
      (hasBatch || hasAssembly || year >= 1909) &&
      ai.cashUsd > 78000
    ) {
      desiredHomeTier = 'major_cities';
    } else if (
      homeNet.tier === 'major_cities' &&
      hasAssembly &&
      year >= 1915 &&
      ai.cashUsd > 190000
    ) {
      desiredHomeTier = 'small_towns';
    }

    if (desiredHomeTier !== homeNet.tier) {
      const { setupCostUsd, newBranchCount } = computeDealerTierChangeCost(
        homeNet,
        desiredHomeTier,
        ai.homeRegionId,
        dataset,
        homeWage
      );
      if (ai.cashUsd - setupCostUsd >= 35000) {
        ai.cashUsd -= setupCostUsd;
        ai.regionalDealerships[ai.homeRegionId] = {
          tier: desiredHomeTier,
          branchCount: newBranchCount,
          serviceLevel: homeNet.serviceLevel,
        };
      }
    }

    // Service workshop upgrade in home region for quality-oriented AI
    const updatedHome = getCompanyRegionDealership(ai, ai.homeRegionId, dataset);
    if (
      updatedHome.tier !== 'none' &&
      updatedHome.tier !== 'factory_direct' &&
      updatedHome.serviceLevel < 1 &&
      ai.cashUsd > 95000
    ) {
      const srvCost = computeServiceLevelChangeCost(updatedHome, 1, homeWage);
      if (ai.cashUsd - srvCost >= 65000) {
        ai.cashUsd -= srvCost;
        ai.regionalDealerships[ai.homeRegionId] = { ...updatedHome, serviceLevel: 1 };
      }
    }

    // 3. Export region expansion (1 region per quarter max when wealthy)
    if (ai.cashUsd > 110000 && (hasBatch || hasAssembly || personality.aggressiveness >= 0.65)) {
      const homeDef = dataset.regions.find((r) => r.id === ai.homeRegionId);
      const candidates = dataset.regions
        .filter((r) => r.id !== ai.homeRegionId)
        .map((r) => {
          const net = getCompanyRegionDealership(ai, r.id, dataset);
          const ship = homeDef?.shippingCostPerUnit[r.id] ?? 180;
          const mktSize = state.regionStates[r.id]?.totalMarketSizeUnits ?? 0;
          return { region: r, net, score: mktSize / Math.max(25, ship) };
        })
        .sort((a, b) => b.score - a.score);

      for (const cand of candidates.slice(0, 4)) {
        const wage = state.regionStates[cand.region.id]?.macro.wageIndex ?? 1.0;
        let nextTier = cand.net.tier;
        if (cand.net.tier === 'none' && ai.cashUsd > 110000) {
          nextTier = 'capitals';
        } else if (cand.net.tier === 'capitals' && hasAssembly && ai.cashUsd > 240000) {
          nextTier = 'major_cities';
        }
        if (nextTier !== cand.net.tier) {
          const { setupCostUsd, newBranchCount } = computeDealerTierChangeCost(
            cand.net,
            nextTier,
            cand.region.id,
            dataset,
            wage
          );
          if (ai.cashUsd - setupCostUsd >= 75000) {
            ai.cashUsd -= setupCostUsd;
            ai.regionalDealerships[cand.region.id] = {
              tier: nextTier,
              branchCount: newBranchCount,
              serviceLevel: cand.net.serviceLevel,
            };
          }
          break;
        }
      }
    }
  }

  syncCompanyDealerPresence(ai, year, dataset);
}

export function runAiQuarterDecisions(
  state: GameState,
  dataset: StaticGameDataset
): string[] {
  const logs: string[] = [];
  const year = state.date.year;
  const currentQ = state.date.totalQuartersElapsed;
  const era = resolveEraFromDataset(dataset, year);
  const diffRdBoost =
    state.difficulty === 'hardcore' ? 1.2 : state.difficulty === 'pioneer' ? 0.85 : 1.0;

  // Determine average macro demand multiplier
  const regStates = Object.values(state.regionStates);
  const avgMacroDemand =
    regStates.length > 0
      ? regStates.reduce((s, r) => s + r.effectiveDemandMultiplier, 0) / regStates.length
      : 1.0;
  const isGlobalCrisis = avgMacroDemand < 0.72;

  for (const ai of state.aiCompanies) {
    const aiLabel = ai.name ?? ai.id;
    const aiShortName = 
      dataset.manufacturers.find((m) => m.id === ai.id)?.shortName ?? aiLabel.split(' ')[0];
    const personality = getPersonality(ai, dataset);

    // Handle insolvent AI
    if (ai.insolvencyQuarters >= 3) {
      ai.rdBudgetUsd = 0;
      ai.marketingBudgetUsd = 0;
      for (const f of ai.factories) {
        f.targetProductionUnits = 0;
        f.assignedModelId = null;
      }
      for (const m of ai.models) {
        if (m.status !== 'discontinued') m.status = 'discontinued';
      }
      if (!state.triggeredEventIds.includes(`ai_bankrupt_${ai.id}`)) {
        state.triggeredEventIds.push(`ai_bankrupt_${ai.id}`);
        logs.push(`Marktaustritt: ${aiLabel} stellt wegen anhaltender Zahlungsunfähigkeit den Betrieb ein.`);
      }
      continue;
    }

    manageAiDealershipsAndWarranty(ai, personality, state, dataset, isGlobalCrisis);

    // 1. Dynamic R&D / Marketing budget response to cash & macro crises
    const hasLargePlant = ai.factories.some((f) => f.tier === 'assembly_line' || f.tier === 'batch_line');
    const baseRd = Math.round((1500 + personality.innovation * 1500) * diffRdBoost * (hasLargePlant ? 1.45 : 1.0));
    const baseMkt = Math.round((750 + personality.aggressiveness * 1000) * (hasLargePlant ? 1.45 : 1.0));
    if (ai.cashUsd < 55000 || isGlobalCrisis) {
      ai.rdBudgetUsd = Math.max(450, Math.round(baseRd * 0.35));
      ai.marketingBudgetUsd = Math.max(250, Math.round(baseMkt * 0.35));
    } else if (ai.cashUsd > 160000) {
      ai.rdBudgetUsd = Math.round(baseRd * (1.3 + Math.min(1.0, ai.cashUsd / 450000)));
      ai.marketingBudgetUsd = Math.round(baseMkt * 1.4);
    } else {
      ai.rdBudgetUsd = baseRd;
      ai.marketingBudgetUsd = baseMkt;
    }

    const neededRegTags = collectRequiredTagsFromUpcomingRegs(state, dataset, ai);

    // 1b. AI Skill-Tree & Staff Progression (keeps rivals era-competitive)
    if (!isGlobalCrisis && ai.cashUsd > 55000) {
      const unlockableSkills = SKILLS.filter((sk) => {
        if (!canUnlockSkill(ai, sk.id, year).ok) return false;
        return ai.cashUsd >= sk.cashCostUsd + 42000;
      });
      if (unlockableSkills.length > 0) {
        unlockableSkills.sort((a, b) => {
          const scoreSkill = (sk: (typeof SKILLS)[number]) => {
            let s = 0;
            if (personality.luxuryFocus >= 0.65 && (sk.branch === 'chassis_design' || sk.branch === 'powertrain')) s += 20;
            if (personality.massMarket >= 0.65 && sk.branch === 'manufacturing') s += 20;
            if (personality.innovation >= 0.72 && sk.branch === 'organization') s += 18;
            return s - sk.kpCost * 0.2;
          };
          return scoreSkill(b) - scoreSkill(a);
        });
        const pick = unlockableSkills[0];
        unlockCompanySkill(ai, pick.id, year);
      }

      const staffTiers = getNormalizedStaffTiers(ai);
      const deptOrder: StaffDepartmentId[] =
        personality.luxuryFocus >= 0.65
          ? ['body_design', 'powertrain_eng', 'testing_qa', 'production_craft']
          : personality.massMarket >= 0.65
            ? ['production_craft', 'powertrain_eng', 'testing_qa', 'body_design']
            : ['powertrain_eng', 'production_craft', 'body_design', 'testing_qa'];

      const maxAffordableTier: StaffTier =
        ai.cashUsd > 420000 ? 4 : ai.cashUsd > 190000 ? 3 : 2;
      for (const dept of deptOrder) {
        const cur = staffTiers[dept];
        if (cur >= maxAffordableTier) continue;
        const nextTier = (cur + 1) as StaffTier;
        const cfg = STAFF_TIER_CONFIGS[nextTier];
        const reqMet =
          !cfg.requiredSkillId || (ai.unlockedSkillIds ?? []).includes(cfg.requiredSkillId);
        if (reqMet && ai.cashUsd >= cfg.hiringFeeUsd + 50000) {
          setCompanyStaffTier(ai, dept, nextTier);
          break;
        }
      }
    }

    // 2. Patent Licensing from Player / other AIs when economically superior
    const aiCapacityTotal = ai.factories.reduce((s, f) => s + f.capacityPerQuarter, 0);
    let activeForeignLicenses = state.patents.filter(
      (p) => p.expiresQuarter > currentQ && p.licenseeCompanyIds.includes(ai.id)
    ).length;
    for (const patent of state.patents) {
      if (patent.expiresQuarter <= currentQ) continue;
      if (patent.ownerCompanyId === ai.id) continue;
      if (patent.licenseeCompanyIds.includes(ai.id)) continue;
      if (ai.unlockedTechIds.includes(patent.techId)) continue;

      const ownerCompany =
        patent.ownerCompanyId === state.playerCompany.id
          ? state.playerCompany
          : state.aiCompanies.find((c) => c.id === patent.ownerCompanyId);

      const allowed =
        patent.policy === 'open_license' ||
        (patent.policy === 'regional_exclusive' && ownerCompany?.homeRegionId !== ai.homeRegionId);
      if (!allowed) continue;

      const techDef = dataset.technologies.find((t) => t.id === patent.techId);
      if (!techDef) continue;

      const helpsCompliance = techDef.complianceTags.some((t) => neededRegTags.has(t));
      if (!helpsCompliance && activeForeignLicenses >= 3) continue;

      const attrSum = Object.values(techDef.attributeEffects).reduce((s, v) => s + (v ?? 0), 0);
      const isHighVolume = aiCapacityTotal >= 400;
      const maxAcceptableRoyalty = isHighVolume
        ? helpsCompliance
          ? 24
          : 15
        : helpsCompliance
          ? 38
          : Math.min(36, Math.max(16, Math.round(attrSum * 1.65)));

      if (
        (helpsCompliance || attrSum >= 10 || techDef.unitCostDeltaUsd < 0) &&
        patent.royaltyPerUnitUsd <= maxAcceptableRoyalty &&
        ai.cashUsd >= 35000
      ) {
        patent.licenseeCompanyIds.push(ai.id);
        ai.unlockedTechIds.push(techDef.id);
        activeForeignLicenses += 1;
        logs.push(
          `${aiLabel} lizenziert Patent „${techDef.name}“ ($${patent.royaltyPerUnitUsd} pro Auto).`
        );
      }
    }

    // Set AI patent policies cleanly
    for (const patent of state.patents) {
      if (patent.ownerCompanyId === ai.id && patent.grantedQuarter === currentQ) {
        patent.policy =
          personality.innovation > 0.84 && personality.luxuryFocus > 0.7
            ? 'exclusive'
            : 'open_license';
      }
    }

    // 3. Tech Research selection
    if (!ai.activeTechProject) {
      const unlockedSet = new Set(ai.unlockedTechIds);
      const exclusiveByOthers = new Set(
        state.patents
          .filter(
            (p) =>
              p.ownerCompanyId !== ai.id &&
              p.expiresQuarter > currentQ &&
              p.policy === 'exclusive'
          )
          .map((p) => p.techId)
      );

      const availableTechs = dataset.technologies.filter(
        (t) =>
          t.historicalYear <= year &&
          !unlockedSet.has(t.id) &&
          !exclusiveByOthers.has(t.id) &&
          era.unlockedSubsystems.includes(t.subsystemSlot) &&
          t.prerequisites.every((p) => unlockedSet.has(p))
      );

      if (availableTechs.length > 0) {
        availableTechs.sort((a, b) => {
          let sa = 0;
          let sb = 0;
          if (a.complianceTags.some((t) => neededRegTags.has(t))) sa += 140;
          if (b.complianceTags.some((t) => neededRegTags.has(t))) sb += 140;
          if (a.id === 'tech_assembly_line_methods' && personality.massMarket >= 0.65) sa += 80;
          if (b.id === 'tech_assembly_line_methods' && personality.massMarket >= 0.65) sb += 80;
          if (a.patentable) sa += personality.innovation * 35;
          if (b.patentable) sb += personality.innovation * 35;
          sa -= a.rdPointsCost * 0.02;
          sb -= b.rdPointsCost * 0.02;
          return sb - sa;
        });

        const chosen = availableTechs[0];
        ai.activeTechProject = {
          techId: chosen.id,
          progressPoints: 0,
          requiredPoints: chosen.rdPointsCost,
        };
      }
    }

    // 4. Modern component development (engine, transmission, chassis)
    const inRdComps = ai.components.filter((c) => c.status === 'in_rd');
    if (inRdComps.length === 0 && ai.cashUsd > 35000) {
      const latestEng = pickBestReadyComponent(ai, 'engine');
      const latestTrans = pickBestReadyComponent(ai, 'transmission');
      const latestChas = pickBestReadyComponent(ai, 'chassis');

      const engAge = latestEng ? currentQ - latestEng.designedQuarter : 99;
      const transAge = latestTrans ? currentQ - latestTrans.designedQuarter : 99;
      const chasAge = latestChas ? currentQ - latestChas.designedQuarter : 99;

      const unlocked = ai.unlockedTechIds;
      const isLuxury = personality.luxuryFocus >= 0.65;
      const isMass = personality.massMarket >= 0.68 && !isLuxury;

      if (engAge >= 20 || (year >= 1914 && !latestEng?.engineSpec?.hasElectricStarter && unlocked.includes('tech_electric_starter'))) {
        const cyl: 1 | 2 | 4 | 6 | 8 =
          year >= 1926 && isLuxury ? 8 : year >= 1918 && isLuxury ? 6 : year >= 1909 ? 4 : isMass ? 2 : 4;
        const boreMm = isMass || year >= 1912 ? 78 : isLuxury ? 90 : 82;
        const strokeMm = year >= 1912 ? 105 : 96;
        const valvetrain =
          unlocked.includes('tech_supercharger') && isLuxury
            ? 'ohc'
            : unlocked.includes('tech_ohv_valvetrain') || year >= 1920
              ? 'ohv'
              : 'sv';

        const comp = createComponentFromPayload(
          `${ai.id}_eng_${currentQ}`,
          {
            name: `${aiShortName} ${cyl}-Zyl. (${year})`,
            type: 'engine',
            engineSpec: {
              cylinders: cyl,
              layout: cyl >= 8 && isLuxury ? 'v' : 'inline',
              boreMm,
              strokeMm,
              displacementCc: Math.round((Math.PI / 4) * Math.pow(boreMm / 10, 2) * (strokeMm / 10) * cyl),
              valvetrain,
              cooling: unlocked.includes('tech_water_cooling') ? 'water' : 'air',
              ignition: year >= 1916 ? 'battery_coil' : 'magneto',
              hasElectricStarter: unlocked.includes('tech_electric_starter') || year >= 1916,
              hasHighCompression: unlocked.includes('tech_high_compression_head'),
              hasSupercharger: unlocked.includes('tech_supercharger') && (isLuxury || personality.innovation >= 0.7),
              powerFocus: isLuxury ? 65 : isMass ? 40 : 52,
              durabilityFocus: 60,
              costFocus: isMass ? 70 : 35,
            },
          },
          era,
          unlocked,
          currentQ
        );
        ai.components.push(comp);
      } else if (
        chasAge >= 22 ||
        (year >= 1922 &&
          !latestChas?.complianceTags.includes('four_wheel_brakes') &&
          unlocked.includes('tech_four_wheel_brakes'))
      ) {
        const comp = createComponentFromPayload(
          `${ai.id}_chas_${currentQ}`,
          {
            name: `${aiShortName} Fahrgestell ${year}`,
            type: 'chassis',
            chassisSpec: {
              frameType:
                unlocked.includes('tech_unibody_construction') && year >= 1933
                  ? 'unibody'
                  : 'steel_ladder',
              wheelbaseMm: isLuxury ? 3100 : isMass ? 2500 : 2750,
              trackWidthMm: isLuxury ? 1475 : isMass ? 1325 : 1400,
              suspensionType:
                unlocked.includes('tech_independent_suspension') || year >= 1933
                  ? 'coil_independent'
                  : 'leaf_solid',
              suspensionStiffness: isLuxury ? 38 : isMass ? 52 : 55,
              brakeType:
                unlocked.includes('tech_hydraulic_brakes') || year >= 1928
                  ? 'four_wheel_hydraulic'
                  : unlocked.includes('tech_four_wheel_brakes') || year >= 1922
                    ? 'four_wheel_mechanical'
                    : 'rear_mechanical',
              ruggednessFocus: isMass ? 62 : 55,
            },
          },
          era,
          unlocked,
          currentQ
        );
        ai.components.push(comp);
      } else if (
        transAge >= 24 ||
        (year >= 1928 &&
          latestTrans?.transmissionSpec?.shiftType !== 'synchromesh' &&
          unlocked.includes('tech_synchromesh_gearbox'))
      ) {
        const comp = createComponentFromPayload(
          `${ai.id}_trans_${currentQ}`,
          {
            name: `${aiShortName} Getriebe ${year}`,
            type: 'transmission',
            transmissionSpec: {
              gears: year >= 1924 || isLuxury ? 4 : 3,
              shiftType:
                unlocked.includes('tech_synchromesh_gearbox') || year >= 1929
                  ? 'synchromesh'
                  : 'sliding_mesh',
              ratioFocus: isLuxury ? 62 : 50,
              torqueRatingNm: isLuxury ? 290 : isMass ? 155 : 210,
              driveType: 'shaft_rwd',
            },
          },
          era,
          unlocked,
          currentQ
        );
        ai.components.push(comp);
      }
    }

    // 5. Historical factory expansion & Assembly Line transition
    const totalRecentSales = ai.models.reduce((s, m) => s + m.lastQuarterUnitsSold, 0);
    if (
      !isGlobalCrisis &&
      ai.lastQuarterProfitUsd > -5000 &&
      ai.factories.every((f) => f.status === 'active')
    ) {
      const hasAssembly = ai.factories.some((f) => f.tier === 'assembly_line');
      const hasBatch = ai.factories.some((f) => f.tier === 'batch_line');

      if (
        year >= FACTORY_TIERS.assembly_line.availableFromYear &&
        !hasAssembly &&
        totalRecentSales >= 140 &&
        personality.massMarket >= 0.55 &&
        personality.luxuryFocus < 0.78 &&
        ai.cashUsd >= FACTORY_TIERS.assembly_line.buildCostUsd + 110000
      ) {
        const targetFactory = ai.factories[0];
        if (targetFactory && ai.factories.length === 1 && ai.cashUsd >= 300000) {
          // Build dedicated assembly line while keeping existing workshop running
          const buildCost = FACTORY_TIERS.assembly_line.buildCostUsd;
          ai.cashUsd -= buildCost;
          const newFactory: FactoryState = {
            id: `fac_${ai.id}_${currentQ}`,
            regionId: ai.homeRegionId,
            name: `${aiShortName} Fließbandwerk`,
            tier: 'assembly_line',
            capacityPerQuarter: FACTORY_TIERS.assembly_line.capacityPerQuarter,
            fixedCostPerQuarterUsd: FACTORY_TIERS.assembly_line.fixedCostPerQuarterUsd,
            status: 'building',
            quartersRemaining: FACTORY_TIERS.assembly_line.buildQuarters,
            assignedModelId: targetFactory.assignedModelId,
            targetProductionUnits: 450,
            exportAllocations: { ...targetFactory.exportAllocations },
            lastQuarterProducedUnits: 0,
          };
          ai.factories.push(newFactory);
          logs.push(`${aiLabel} errichtet ein hochmodernes Fließbandwerk (${year})!`);
        } else if (targetFactory) {
          const upgradeCost = Math.round(FACTORY_TIERS.assembly_line.buildCostUsd * 0.72);
          ai.cashUsd -= upgradeCost;
          targetFactory.status = 'retooling';
          targetFactory.pendingTier = 'assembly_line';
          targetFactory.quartersRemaining = FACTORY_TIERS.assembly_line.retoolQuarters;
          logs.push(`${aiLabel} rüstet Stammwerk auf Fließbandfertigung um (${year})!`);
        }
      } else if (
        year >= FACTORY_TIERS.batch_line.availableFromYear &&
        !hasBatch &&
        !hasAssembly &&
        totalRecentSales >= 45 &&
        ai.cashUsd >= FACTORY_TIERS.batch_line.buildCostUsd + 85000
      ) {
        const targetFactory = ai.factories[0];
        if (targetFactory && targetFactory.tier === 'workshop') {
          const upgradeCost = Math.round(FACTORY_TIERS.batch_line.buildCostUsd * 0.72);
          ai.cashUsd -= upgradeCost;
          targetFactory.status = 'retooling';
          targetFactory.pendingTier = 'batch_line';
          targetFactory.quartersRemaining = FACTORY_TIERS.batch_line.retoolQuarters;
        }
      }
    }

    // 6. Launch new models or facelift aging / non-compliant models
    const hasModelInRd = ai.models.some((m) => m.status === 'in_rd' || m.status === 'facelift');
    const activeModels = ai.models.filter((m) => m.status === 'active');

    if (!hasModelInRd) {
      const eng = pickBestReadyComponent(ai, 'engine');
      const trans = pickBestReadyComponent(ai, 'transmission');
      const chas = pickBestReadyComponent(ai, 'chassis');

      if (eng && trans && chas) {
        const needsNewPortfolioSlot =
          activeModels.length === 0 ||
          (activeModels.length < 2 &&
            ai.factories.length >= 2 &&
            ai.cashUsd >= 110000);

        const compliantKitIds = findComplianceSupplierKits(ai, neededRegTags, dataset, year);
        const subsystemTechIds = ai.unlockedTechIds.filter((tId) =>
          isVehicleEquipmentTech(tId)
        );
        const bodyMaterial =
          ai.unlockedTechIds.includes('tech_all_steel_body') || year >= 1922
            ? 'all_steel'
            : 'wood_steel';

        if (needsNewPortfolioSlot) {
          const preferUtility = activeModels.length === 1 && personality.massMarket >= 0.6;
          const bodyStyle = selectAiBodyStyle(personality, dataset, year, preferUtility);
          const trimOpts = buildAiModelTrimOptions(
            personality,
            bodyStyle.id,
            year
          );
          const enabledRegions = dataset.regions
            .filter(
              (r) =>
                r.id === ai.homeRegionId ||
                (ai.dealerPresence[r.id] ?? 0) >= 0.08
            )
            .map((r) => r.id);

          const model = createVehicleModelFromPayload(
            `${ai.id}_m_${currentQ}`,
            {
              name: `${aiShortName} ${bodyStyle.id === 'light_truck' ? 'Transporter' : 'Serie'} ${year}`,
              bodyStyleId: bodyStyle.id,
              engineId: eng.id,
              transmissionId: trans.id,
              chassisId: chas.id,
              interiorLevel:
                personality.luxuryFocus >= 0.7
                  ? 'luxury'
                  : personality.massMarket >= 0.72
                    ? 'basic'
                    : 'standard',
              bodyMaterial,
              qaLevel: personality.riskAppetite > 0.35 ? 0.92 : 1.05,
              cutCornersActive: false,
              ...trimOpts,
              subsystemTechIds,
              supplierKitIds: compliantKitIds,
              initialPriceUsd: 950,
              enabledRegionIds: enabledRegions,
            },
            ai,
            era,
            dataset,
            state.commodityPrices
          );
          for (const region of dataset.regions) {
            model.regionalPrices[region.id] = computeCompetitiveRegionalPrice(
              ai,
              model,
              region.id,
              personality,
              state,
              dataset
            );
          }
          ai.models.push(model);
        } else {
          // Check if an active model needs a facelift (banned, aging >= 10, or missing new tech/compliance)
          const modelToRefresh = activeModels.find((m) => {
            const bannedSomewhere = Object.entries(m.complianceByRegion).some(
              ([rId, c]) => m.regionalSalesEnabled[rId] && c.status === 'banned'
            );
            return bannedSomewhere || m.ageQuarters >= 10;
          });

          if (modelToRefresh) {
            const bodyDef = dataset.bodyStyles.find((b) => b.id === modelToRefresh.bodyStyleId);
            const isBodyObsolete =
              bodyDef?.obsoleteAfterYear !== undefined && year > bodyDef.obsoleteAfterYear;

            if (isBodyObsolete) {
              // Retire obsolete body style and design successor
              modelToRefresh.status = 'discontinued';
              const bodyStyle = selectAiBodyStyle(personality, dataset, year);
              const trimOpts = buildAiModelTrimOptions(
                personality,
                bodyStyle.id,
                year
              );
              const enabledRegions = Object.entries(modelToRefresh.regionalSalesEnabled)
                .filter(([, on]) => on)
                .map(([rId]) => rId);
              const successor = createVehicleModelFromPayload(
                `${ai.id}_m_${currentQ}`,
                {
                  name: `${aiShortName} ${bodyStyle.name.split(' ')[0]} ${year}`,
                  bodyStyleId: bodyStyle.id,
                  engineId: eng.id,
                  transmissionId: trans.id,
                  chassisId: chas.id,
                  interiorLevel: modelToRefresh.interiorLevel,
                  bodyMaterial,
                  qaLevel: personality.luxuryFocus >= 0.7 ? 1.15 : 1.0,
                  cutCornersActive: false,
                  ...trimOpts,
                  subsystemTechIds,
                  supplierKitIds: compliantKitIds,
                  initialPriceUsd: 950,
                  enabledRegionIds: enabledRegions.length > 0 ? enabledRegions : [ai.homeRegionId],
                },
                ai,
                era,
                dataset,
                state.commodityPrices
              );
              for (const region of dataset.regions) {
                successor.regionalPrices[region.id] = computeCompetitiveRegionalPrice(
                  ai,
                  successor,
                  region.id,
                  personality,
                  state,
                  dataset
                );
              }
              ai.models.push(successor);
            } else {
              const trimOpts = buildAiModelTrimOptions(
                personality,
                modelToRefresh.bodyStyleId,
                year
              );
              const facelifted = applyFaceliftToModel(
                modelToRefresh,
                {
                  modelId: modelToRefresh.id,
                  engineId: eng.id,
                  transmissionId: trans.id,
                  chassisId: chas.id,
                  bodyMaterial,
                  ...trimOpts,
                  subsystemTechIds,
                  supplierKitIds: compliantKitIds,
                },
                ai,
                era,
                dataset,
                state.commodityPrices
              );
              const idx = ai.models.findIndex((m) => m.id === modelToRefresh.id);
              if (idx !== -1) ai.models[idx] = facelifted;
            }
          } else if (
            ai.unlockedTechIds.includes('tech_modular_variants') &&
            year >= 1909 &&
            ai.cashUsd >= 135000 &&
            activeModels.length < 3
          ) {
            const baseModel = activeModels.find(
              (m) =>
                !m.parentModelId &&
                m.ageQuarters >= 2 &&
                m.ageQuarters <= 14 &&
                !ai.models.some((v) => v.parentModelId === m.id)
            );
            if (baseModel) {
              const varRoll = randomChance(state.prngState, 0.22);
              state.prngState = varRoll.nextState;
              if (varRoll.hit) {
                const readyEngines = ai.components.filter(
                  (c) => c.type === 'engine' && c.status === 'ready'
                );
                const altEngine =
                  readyEngines.find((c) => c.id !== baseModel.engineId) ?? eng;
                const isSporty =
                  ai.globalImage.sportiness >= 58 ||
                  baseModel.bodyStyleId === 'roadster' ||
                  baseModel.bodyStyleId === 'coupe';
                const variantLabel =
                  altEngine.id !== baseModel.engineId
                    ? 'Spezial'
                    : isSporty
                      ? 'Sport'
                      : 'Luxus';
                const trimOpts = buildAiModelTrimOptions(
                  personality,
                  baseModel.bodyStyleId,
                  year
                );
                const enabledRegions = Object.entries(baseModel.regionalSalesEnabled)
                  .filter(([, on]) => on)
                  .map(([rId]) => rId);
                const variant = createModelVariantFromPayload(
                  `${ai.id}_mv_${currentQ}`,
                  {
                    parentModelId: baseModel.id,
                    variantLabel,
                    name: `${baseModel.name} ${variantLabel}`,
                    engineId: altEngine.id,
                    transmissionId: trans.id,
                    interiorLevel:
                      personality.luxuryFocus >= 0.55 || variantLabel === 'Luxus'
                        ? 'luxury'
                        : baseModel.interiorLevel,
                    bodyMaterial,
                    qaLevel: baseModel.qaLevel,
                    cutCornersActive: false,
                    materialQuality: Math.min(82, trimOpts.materialQuality + 8),
                    workmanshipQuality: Math.min(82, trimOpts.workmanshipQuality + 6),
                    tuningFocus: isSporty ? 'sport' : 'comfort',
                    paintFinish:
                      trimOpts.paintFinish === 'basic_black'
                        ? 'two_tone_lacquer'
                        : trimOpts.paintFinish,
                    extraFeatures: trimOpts.extraFeatures,
                    subsystemTechIds,
                    supplierKitIds: compliantKitIds,
                    initialPriceUsd: Math.round((baseModel.unitCostUsd + 180) * 1.45),
                    enabledRegionIds:
                      enabledRegions.length > 0 ? enabledRegions : [ai.homeRegionId],
                  },
                  baseModel,
                  ai,
                  era,
                  dataset,
                  state.commodityPrices,
                  year
                );
                for (const region of dataset.regions) {
                  variant.regionalPrices[region.id] = computeCompetitiveRegionalPrice(
                    ai,
                    variant,
                    region.id,
                    personality,
                    state,
                    dataset
                  );
                }
                ai.models.push(variant);
              }
            }
          }
        }
      }
    }

    // 7. Assign models to factories, adjust prices, export expansion & production targets
    const latestActiveModel = [...ai.models]
      .filter((m) => m.status === 'active')
      .sort((a, b) => a.ageQuarters - b.ageQuarters)[0];

    // Gradual export expansion when profitable or home market is small
    const homeMktUnits = state.regionStates[ai.homeRegionId]?.totalMarketSizeUnits ?? 100;
    if (latestActiveModel && (ai.cashUsd > 55000 || homeMktUnits < 150) && personality.aggressiveness >= 0.38) {
      const expandRoll = randomChance(state.prngState, homeMktUnits < 150 ? 0.5 : 0.28);
      state.prngState = expandRoll.nextState;
      if (expandRoll.hit) {
        const homeRegion = dataset.regions.find((r) => r.id === ai.homeRegionId);
        const nextRegion = dataset.regions
          .filter(
            (r) =>
              !latestActiveModel.regionalSalesEnabled[r.id] &&
              latestActiveModel.complianceByRegion[r.id]?.status !== 'banned' &&
              (state.regionStates[r.id]?.totalMarketSizeUnits ?? 0) >= 30
          )
          .sort(
            (a, b) =>
              (homeRegion?.shippingCostPerUnit[a.id] ?? 200) -
              (homeRegion?.shippingCostPerUnit[b.id] ?? 200)
          )[0];
        if (nextRegion) {
          latestActiveModel.regionalSalesEnabled[nextRegion.id] = true;
        }
      }
    }

    for (const model of ai.models) {
      if (model.status !== 'active') continue;
      for (const region of dataset.regions) {
        if (!model.regionalSalesEnabled[region.id]) continue;
        const targetPrice = computeCompetitiveRegionalPrice(
          ai,
          model,
          region.id,
          personality,
          state,
          dataset
        );
        const invAge = ai.inventoryAgeQuarters[region.id]?.[model.id] ?? 0;
        const currentPrice = model.regionalPrices[region.id] ?? targetPrice;
        if (invAge >= 3) {
          model.regionalPrices[region.id] = Math.max(
            Math.round(model.unitCostUsd * 1.12),
            Math.round(currentPrice * 0.94)
          );
        } else {
          model.regionalPrices[region.id] = Math.round(currentPrice * 0.45 + targetPrice * 0.55);
        }
      }
    }

    for (const factory of ai.factories) {
      if (factory.status !== 'active') continue;
      const assigned = ai.models.find((m) => m.id === factory.assignedModelId);
      if ((!assigned || assigned.status === 'discontinued') && latestActiveModel) {
        factory.assignedModelId = latestActiveModel.id;
      }

      const activeModel = ai.models.find((m) => m.id === factory.assignedModelId);
      if (!activeModel || activeModel.status !== 'active') {
        factory.targetProductionUnits = 0;
        continue;
      }

      let currentStock = 0;
      for (const invMap of Object.values(ai.regionalInventory)) {
        currentStock += invMap[activeModel.id] ?? 0;
      }

      if (activeModel.lastQuarterUnitsSold === 0 && currentStock === 0) {
        factory.targetProductionUnits = Math.min(
          factory.capacityPerQuarter,
          Math.max(15, Math.round(factory.capacityPerQuarter * 0.5))
        );
      } else {
        const buffer = isGlobalCrisis ? 1.05 : 1.18;
        const desired = Math.round(activeModel.lastQuarterUnitsSold * buffer) - currentStock;
        const minRun = isGlobalCrisis ? 0 : Math.min(10, Math.round(factory.capacityPerQuarter * 0.15));
        factory.targetProductionUnits = Math.max(
          minRun,
          Math.min(factory.capacityPerQuarter, desired)
        );
      }

      // Smart AI export allocations across enabled, non-banned regions
      const allocs: Record<string, number> = {};
      let weightSum = 0;
      const factoryRegion = dataset.regions.find((r) => r.id === factory.regionId);
      for (const region of dataset.regions) {
        if (!activeModel.regionalSalesEnabled[region.id]) continue;
        if (activeModel.complianceByRegion[region.id]?.status === 'banned') continue;
        const pres = ai.dealerPresence[region.id] ?? 0;
        if (pres < 0.04 && region.id !== factory.regionId) continue;

        const mkt = Math.max(20, state.regionStates[region.id]?.totalMarketSizeUnits ?? 50);
        const ship = factoryRegion?.shippingCostPerUnit[region.id] ?? 120;
        const w = (mkt * Math.max(0.08, pres)) / (1 + ship / 110);
        allocs[region.id] = w;
        weightSum += w;
      }
      if (weightSum > 0) {
        const normalized: Record<string, number> = {};
        for (const [rId, w] of Object.entries(allocs)) {
          const pct = Math.round((w / weightSum) * 100);
          if (pct > 0) normalized[rId] = pct;
        }
        if (Object.keys(normalized).length > 0) {
          factory.exportAllocations = normalized;
        }
      }
    }
  }

  return logs;
}
