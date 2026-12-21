import {
  getBodyStylePopularityAtDate,
  getCommodityPricesAtDate,
  getRegionMacroAtDate,
} from './interpolator';
import { createInitialMagazineState } from './modules/autoFotoMagazine';
import {
  buildInitialBrandAwareness,
  buildInitialRegionalDealerships,
  syncCompanyDealerPresence,
} from './modules/distribution';
import { evaluateModelMediaReview } from './modules/mediaReview';
import { evaluateAllCompaniesCompliance, syncActiveRegulations } from './modules/regulations';
import { createComponentFromPayload, createVehicleModelFromPayload } from './modules/rd';
import {
  buildStartingAiSkillsAndStaff,
  defaultPlayerStaffTiers,
} from './modules/skillsWorkforce';
import { nextRandom } from './prng';
import type {
  BodyStyleDefinition,
  CommodityId,
  EraDefinition,
  FactoryTierId,
  ManufacturerDefinition,
  RegionDefinition,
  StaticGameDataset,
} from './types/dataSchemas';
import type {
  CompanyState,
  DifficultyPreset,
  FactoryState,
  GameState,
  RegionRuntimeState,
} from './types/gameState';
import type { NewGameConfig } from './types/commands';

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

const PLAYER_STARTING_CASH: Record<DifficultyPreset, number> = {
  realistic: 120000,
  hardcore: 90000,
  pioneer: 150000,
};

function createEmptyInventoryByRegion(
  regions: RegionDefinition[],
): Record<string, Record<string, number>> {
  const inv: Record<string, Record<string, number>> = {};
  for (const region of regions) {
    inv[region.id] = {};
  }
  return inv;
}

function selectStarterBodyStyle(
  mfr: ManufacturerDefinition,
  bodyStyles: BodyStyleDefinition[],
  year: number,
): BodyStyleDefinition {
  const available = bodyStyles.filter(
    (b) => b.availableFromYear <= year && (b.obsoleteAfterYear === undefined || b.obsoleteAfterYear >= year),
  );
  const pool = available.length > 0 ? available : bodyStyles;

  const preferredOrder =
    mfr.personality.luxuryFocus >= 0.62
      ? ['touring', 'limousine', 'phaeton', 'sedan', 'roadster', 'runabout']
      : mfr.personality.massMarket >= 0.65
        ? ['runabout', 'phaeton', 'light_truck', 'sedan', 'touring']
        : ['phaeton', 'touring', 'roadster', 'runabout', 'sedan'];

  for (const preferredId of preferredOrder) {
    const match = pool.find((b) => b.id === preferredId);
    if (match) return match;
  }

  return pool[0];
}

export function createAiCompanyFromManufacturer(
  mfr: ManufacturerDefinition,
  dataset: StaticGameDataset,
  era: EraDefinition,
  commodityPrices: Record<CommodityId, number>,
  year: number,
  quarterIndex: number,
  difficulty: DifficultyPreset,
): CompanyState {
  const cashMultiplier =
    difficulty === 'hardcore' ? 1.15 : difficulty === 'pioneer' ? 0.85 : 1.0;
  const rdMultiplier =
    difficulty === 'hardcore' ? 1.25 : difficulty === 'pioneer' ? 0.85 : 1.0;

  const homeRegion =
    dataset.regions.find((r) => r.id === mfr.homeRegionId) ?? dataset.regions[0];
  const regions = dataset.regions;

  const isLuxury = mfr.personality.luxuryFocus >= 0.62;
  const isMass = mfr.personality.massMarket >= 0.68 && !isLuxury;

  const engineComp = createComponentFromPayload(
    `${mfr.id}_eng_${quarterIndex}`,
    {
      name: `${mfr.shortName} Typ-${isLuxury ? 'IV' : isMass ? 'I' : 'II'} Motor`,
      type: 'engine',
      engineSpec: {
        cylinders: isLuxury ? (year >= 1912 ? 4 : 2) : isMass ? 1 : 2,
        layout: 'inline',
        boreMm: isLuxury ? 92 : isMass ? 78 : 84,
        strokeMm: isLuxury ? 110 : isMass ? 90 : 100,
        displacementCc: isLuxury ? 2925 : isMass ? 860 : 1108,
        valvetrain: year >= 1915 && mfr.personality.innovation > 0.6 ? 'ohv' : 'sv',
        cooling: year >= 1902 && !(isMass && year < 1908) ? 'water' : 'air',
        ignition: year >= 1914 ? 'battery_coil' : 'magneto',
        hasElectricStarter: year >= 1914,
        powerFocus: isLuxury ? 62 : isMass ? 36 : 48,
        durabilityFocus: Math.round(45 + mfr.personality.innovation * 20),
        costFocus: isMass ? 68 : isLuxury ? 25 : 48,
      },
    },
    era,
    [],
    quarterIndex,
  );
  engineComp.status = 'ready';
  engineComp.rdProgress = engineComp.rdRequired;

  const transComp = createComponentFromPayload(
    `${mfr.id}_trans_${quarterIndex}`,
    {
      name: `${mfr.shortName} ${isLuxury ? '3-Gang' : '2-Gang'} Getriebe`,
      type: 'transmission',
      transmissionSpec: {
        gears: year >= 1903 ? 3 : 2,
        shiftType: isMass && year >= 1908 ? 'planetary' : 'sliding_mesh',
        ratioFocus: isLuxury ? 60 : 45,
        driveType: year >= 1904 ? 'shaft_rwd' : 'chain',
      },
    },
    era,
    [],
    quarterIndex,
  );
  transComp.status = 'ready';
  transComp.rdProgress = transComp.rdRequired;

  const chassisComp = createComponentFromPayload(
    `${mfr.id}_chas_${quarterIndex}`,
    {
      name: `${mfr.shortName} Standard-Chassis`,
      type: 'chassis',
      chassisSpec: {
        frameType: isLuxury || year >= 1908 ? 'steel_ladder' : 'wood_ladder',
        wheelbaseMm: isLuxury ? 2850 : isMass ? 2100 : 2400,
        suspensionType: 'leaf_solid',
        brakeType: year >= 1922 ? 'four_wheel_mechanical' : 'rear_mechanical',
        ruggednessFocus: isMass ? 58 : 50,
      },
    },
    era,
    [],
    quarterIndex,
  );
  chassisComp.status = 'ready';
  chassisComp.rdProgress = chassisComp.rdRequired;

  const isEstablishedAi = mfr.foundedYear <= year;
  const regionalImages: Record<string, CompanyState['globalImage']> = {};
  for (const region of regions) {
    if (region.id === mfr.homeRegionId) {
      regionalImages[region.id] = { ...mfr.startingImage };
    } else {
      const shipCost = homeRegion?.shippingCostPerUnit[region.id] ?? 150;
      const factor = shipCost <= 85 ? 0.72 : 0.55;
      regionalImages[region.id] = {
        prestige: Math.max(18, Math.round(mfr.startingImage.prestige * factor)),
        sportiness: Math.max(18, Math.round(mfr.startingImage.sportiness * factor)),
        reliability: Math.max(20, Math.round(mfr.startingImage.reliability * factor)),
        innovation: Math.max(18, Math.round(mfr.startingImage.innovation * factor)),
      };
    }
  }

  const regionalDealerships = buildInitialRegionalDealerships(
    mfr.homeRegionId,
    dataset,
    false,
    isEstablishedAi,
  );
  const regionalBrandAwareness = buildInitialBrandAwareness(
    mfr.homeRegionId,
    dataset,
    false,
    isEstablishedAi,
  );
  const dealerPresence: Record<string, number> = {};
  for (const region of regions) {
    dealerPresence[region.id] = 0;
  }

  const nearbyRegions = regions
    .filter(
      (r) =>
        r.id !== mfr.homeRegionId &&
        regionalDealerships[r.id]?.tier !== 'none',
    )
    .slice(0, 2);

  const enabledRegionIds = [mfr.homeRegionId, ...nearbyRegions.map((r) => r.id)];

  const aiSkillInit = buildStartingAiSkillsAndStaff(mfr, year);

  const company: CompanyState = {
    id: mfr.id,
    isPlayer: false,
    name: mfr.defaultName,
    homeRegionId: mfr.homeRegionId,
    cashUsd: Math.round(mfr.startingCashUsd * cashMultiplier),
    loans: [],
    factories: [],
    components: [engineComp, transComp, chassisComp],
    models: [],
    unlockedTechIds: [],
    activeTechProject: null,
    unlockedSkillIds: aiSkillInit.unlockedSkillIds,
    skillPoints: aiSkillInit.skillPoints,
    staffTiers: aiSkillInit.staffTiers,
    managers: {},
    globalImage: { ...mfr.startingImage },
    regionalImages,
    regionalInventory: createEmptyInventoryByRegion(regions),
    inventoryAgeQuarters: createEmptyInventoryByRegion(regions),
    dealerPresence,
    regionalDealerships,
    regionalBrandAwareness,
    regionalBrandCampaigns: [],
    warrantyPolicy: isLuxury ? 'extended_1y' : 'statutory',
    lastQuarterWarrantyCostUsd: 0,
    lastQuarterDealerNetworkCostUsd: 0,
    marketingBudgetUsd: 1200 + Math.round(mfr.personality.aggressiveness * 1800),
    marketingFocus: isLuxury ? 'prestige' : mfr.personality.innovation > 0.7 ? 'innovation' : 'reliability',
    marketingCampaigns: [],
    rdBudgetUsd: Math.round((2600 + mfr.personality.innovation * 2800) * rdMultiplier),
    activePlayerModifiers: [],
    activeGrayAreaRisks: [],
    insolvencyQuarters: 0,
    totalUnitsSold: 0,
    totalRevenueUsd: 0,
    lastQuarterProfitUsd: 0,
    creditRatingScore: 72,
    parentCompanyId: mfr.parentCompanyId,
  };

  const bodyStyle = selectStarterBodyStyle(mfr, dataset.bodyStyles, year);
  const interiorLevel =
    mfr.personality.luxuryFocus >= 0.8
      ? 'luxury'
      : isLuxury
        ? 'comfort'
        : isMass
          ? 'basic'
          : 'standard';

  const starterModel = createVehicleModelFromPayload(
    `${mfr.id}_model_${quarterIndex}`,
    {
      name: `${mfr.shortName} ${isLuxury ? 'Grand' : isMass ? 'Volks' : 'Tourer'} ${year}`,
      bodyStyleId: bodyStyle.id,
      engineId: engineComp.id,
      transmissionId: transComp.id,
      chassisId: chassisComp.id,
      interiorLevel,
      bodyMaterial: 'wood_steel',
      qaLevel: isLuxury ? 1.15 : 1.0,
      cutCornersActive: false,
      materialQuality: isLuxury ? 64 : isMass ? 44 : 52,
      workmanshipQuality: isLuxury ? 66 : isMass ? 46 : 54,
      tuningFocus: isLuxury
        ? 'comfort'
        : mfr.startingImage.sportiness >= 60
          ? 'sport'
          : bodyStyle.id === 'light_truck' || isMass
            ? 'utility'
            : 'balanced',
      paintFinish: isLuxury ? 'two_tone_lacquer' : isMass ? 'basic_black' : 'standard_color',
      visualVariantIndex: 1 + (quarterIndex % 10),
      extraFeatures: [],
      subsystemTechIds: [],
      supplierKitIds: [],
      initialPriceUsd: 900,
      enabledRegionIds,
    },
    company,
    era,
    dataset,
    commodityPrices,
    year,
  );

  // Calibrate realistic competitive launch price relative to unitCostUsd and segment reference
  const markup = 1.42 + mfr.personality.luxuryFocus * 0.55 - mfr.personality.massMarket * 0.16;
  const computedPrice = Math.max(starterModel.unitCostUsd + 150, Math.round(starterModel.unitCostUsd * markup));
  for (const region of regions) {
    starterModel.regionalPrices[region.id] = computedPrice;
  }
  starterModel.status = 'active';
  starterModel.rdProgress = starterModel.rdRequired;
  starterModel.launchedYear = year;
  starterModel.currentYearUnitsSold = 0;
  starterModel.lastYearUnitsSold = 0;
  company.models.push(starterModel);

  const exportAllocations: Record<string, number> = { [mfr.homeRegionId]: 75 };
  if (nearbyRegions.length === 1) {
    exportAllocations[nearbyRegions[0].id] = 25;
  } else if (nearbyRegions.length >= 2) {
    exportAllocations[nearbyRegions[0].id] = 15;
    exportAllocations[nearbyRegions[1].id] = 10;
  } else {
    exportAllocations[mfr.homeRegionId] = 100;
  }

  const starterFactory: FactoryState = {
    id: `fac_${mfr.id}_1`,
    regionId: mfr.homeRegionId,
    name: `${mfr.shortName} Stammwerk`,
    tier: 'workshop',
    capacityPerQuarter: FACTORY_TIERS.workshop.capacityPerQuarter,
    fixedCostPerQuarterUsd: FACTORY_TIERS.workshop.fixedCostPerQuarterUsd,
    status: 'active',
    quartersRemaining: 0,
    assignedModelId: starterModel.id,
    targetProductionUnits: Math.min(
      FACTORY_TIERS.workshop.capacityPerQuarter,
      40 + Math.round(mfr.personality.aggressiveness * 25),
    ),
    exportAllocations,
    lastQuarterProducedUnits: 0,
  };
  company.factories.push(starterFactory);
  syncCompanyDealerPresence(company, year, dataset);

  return company;
}

export function createInitialGameState(
  config: NewGameConfig,
  dataset: StaticGameDataset,
): GameState {
  const startYear = 1900;
  const startQuarter: 1 | 2 | 3 | 4 = 1;

  const pioneerEra =
    dataset.eras.find((e) => e.id === 'era_pioneer_1900') ??
    dataset.eras.find((e) => startYear >= e.startYear && startYear <= e.endYear) ??
    dataset.eras[0];

  const homeRegion =
    dataset.regions.find((r) => r.id === config.homeRegionId) ?? dataset.regions[0];
  const resolvedHomeRegionId = homeRegion.id;

  const commodityPrices = getCommodityPricesAtDate(
    dataset.commodities,
    startYear,
    startQuarter,
  );
  const activeBodyStyleWeights = getBodyStylePopularityAtDate(
    dataset.bodyStyles,
    startYear,
    startQuarter,
  );

  const regionStates: Record<string, RegionRuntimeState> = {};
  for (const region of dataset.regions) {
    const macro = getRegionMacroAtDate(region, startYear, startQuarter);
    regionStates[region.id] = {
      regionId: region.id,
      macro,
      effectiveDemandMultiplier: 1.0,
      activeBodyStyleWeights: { ...activeBodyStyleWeights },
      totalMarketSizeUnits: Math.max(
        10,
        Math.round(macro.populationM * 1000 * macro.motorizationRate * 0.028),
      ),
      companyMarketShares: {},
    };
  }

  const homeStartingImage = {
    prestige: 32,
    sportiness: 28,
    reliability: 36,
    innovation: 32,
  };
  const unknownForeignImage = {
    prestige: 18,
    sportiness: 18,
    reliability: 22,
    innovation: 18,
  };
  const regionalImages: Record<string, CompanyState['globalImage']> = {};
  for (const region of dataset.regions) {
    regionalImages[region.id] =
      region.id === resolvedHomeRegionId ? { ...homeStartingImage } : { ...unknownForeignImage };
  }

  const playerFactory: FactoryState = {
    id: 'fac_player_1',
    regionId: resolvedHomeRegionId,
    name: `${homeRegion.defaultName} Manufaktur I`,
    tier: 'workshop',
    capacityPerQuarter: FACTORY_TIERS.workshop.capacityPerQuarter,
    fixedCostPerQuarterUsd: FACTORY_TIERS.workshop.fixedCostPerQuarterUsd,
    status: 'active',
    quartersRemaining: 0,
    assignedModelId: null,
    targetProductionUnits: 0,
    exportAllocations: { [resolvedHomeRegionId]: 100 },
    lastQuarterProducedUnits: 0,
  };

  const playerDealerships = buildInitialRegionalDealerships(
    resolvedHomeRegionId,
    dataset,
    true,
    false,
  );
  const playerAwareness = buildInitialBrandAwareness(
    resolvedHomeRegionId,
    dataset,
    true,
    false,
  );
  const playerDealerPresence: Record<string, number> = {};
  for (const r of dataset.regions) {
    playerDealerPresence[r.id] = 0;
  }

  const playerCompany: CompanyState = {
    id: 'player',
    isPlayer: true,
    name: config.companyName.trim() || 'Automobilwerke',
    homeRegionId: resolvedHomeRegionId,
    cashUsd: PLAYER_STARTING_CASH[config.difficulty] ?? 85000,
    loans: [],
    factories: [playerFactory],
    components: [],
    models: [],
    unlockedTechIds: [],
    activeTechProject: null,
    unlockedSkillIds: [],
    skillPoints: 25,
    staffTiers: defaultPlayerStaffTiers(),
    managers: {},
    globalImage: { ...homeStartingImage },
    regionalImages,
    regionalInventory: createEmptyInventoryByRegion(dataset.regions),
    inventoryAgeQuarters: createEmptyInventoryByRegion(dataset.regions),
    dealerPresence: playerDealerPresence,
    regionalDealerships: playerDealerships,
    regionalBrandAwareness: playerAwareness,
    regionalBrandCampaigns: [],
    warrantyPolicy: 'statutory',
    lastQuarterWarrantyCostUsd: 0,
    lastQuarterDealerNetworkCostUsd: 0,
    marketingBudgetUsd: 1500,
    marketingFocus: 'reliability',
    marketingCampaigns: [],
    rdBudgetUsd: 3500,
    activePlayerModifiers: [],
    activeGrayAreaRisks: [],
    insolvencyQuarters: 0,
    totalUnitsSold: 0,
    totalRevenueUsd: 0,
    lastQuarterProfitUsd: 0,
    creditRatingScore:
      config.difficulty === 'hardcore' ? 65 : config.difficulty === 'pioneer' ? 78 : 72,
  };
  syncCompanyDealerPresence(playerCompany, startYear, dataset);

  const aiCompanies: CompanyState[] = dataset.manufacturers
    .filter((mfr) => mfr.foundedYear <= startYear)
    .map((mfr) =>
      createAiCompanyFromManufacturer(
        mfr,
        dataset,
        pioneerEra,
        commodityPrices,
        startYear,
        0,
        config.difficulty,
      ),
    );

  const initialPrng = nextRandom(config.seed | 0).nextState;

  const state: GameState = {
    schemaVersion: 1,
    difficulty: config.difficulty,
    seed: config.seed,
    prngState: initialPrng,
    companyName: playerCompany.name ?? 'Automobilwerke',
    date: {
      year: startYear,
      quarter: startQuarter,
      totalQuartersElapsed: 0,
      currentEraId: pioneerEra?.id ?? 'era_pioneer_1900',
    },
    playerCompany,
    aiCompanies,
    patents: [],
    activeRegulations: [],
    activeEvents: [],
    triggeredEventIds: [],
    pendingBoardEvents: [],
    regionStates,
    commodityPrices,
    annualTop10History: [],
  };

  syncActiveRegulations(state, dataset);
  evaluateAllCompaniesCompliance(state, dataset);

  for (const ai of state.aiCompanies) {
    const homeMacro = state.regionStates[ai.homeRegionId]?.macro;
    for (const model of ai.models) {
      model.mediaReview = evaluateModelMediaReview(model, ai, {
        year: startYear,
        quarter: startQuarter,
        era: pioneerEra,
        homeMacro,
        dataset,
      });
    }
  }

  createInitialMagazineState(state, dataset);

  return state;
}
