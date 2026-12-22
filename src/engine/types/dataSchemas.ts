export type SubsystemSlot =
  | 'engine'
  | 'transmission'
  | 'chassis'
  | 'body'
  | 'safety'
  | 'emissions'
  | 'electronics'
  | 'ev_battery';

export type FactoryTierId =
  | 'workshop'
  | 'batch_line'
  | 'assembly_line'
  | 'automated_line';

export type BuyerSegment =
  | 'economy'
  | 'family'
  | 'executive'
  | 'luxury'
  | 'sport'
  | 'utility';

export type EraThemeId =
  | '1900s'
  | '1920s'
  | '1930s'
  | '1950s'
  | '1970s'
  | '1980s'
  | '2000s'
  | '2020s';

export type AttributeKey =
  | 'performance'
  | 'comfort'
  | 'reliability'
  | 'safety'
  | 'efficiency'
  | 'style';

export type ImageAxis =
  | 'prestige'
  | 'sportiness'
  | 'reliability'
  | 'innovation';

export type ManagerRole = 'sales' | 'production' | 'rd' | 'finance';

export type CommodityId =
  | 'steel'
  | 'rubber'
  | 'oil_fuel'
  | 'wood_textile'
  | 'aluminum'
  | 'semiconductors'
  | 'lithium';

export interface EraDefinition {
  id: string;
  name: string;
  themeId: EraThemeId;
  startYear: number;
  endYear: number;
  unlockedSubsystems: SubsystemSlot[];
  unlockedFactoryTiers: FactoryTierId[];
  patentDurationQuarters: number;
  baseInterestRatePct: number;
  attributeNormalizationCaps: Record<AttributeKey, number>;
}

export interface RegionMacroAnchor {
  year: number;
  populationM: number;
  gdpPerCapitaUsd: number;
  motorizationRate: number;
  roadQuality: number;
  fuelPriceIndex: number;
  wageIndex: number;
  importTariffPct: number;
}

export interface RegionDefinition {
  id: string;
  defaultName: string;
  mapSvgPathId: string;
  currencyLabel: string;
  leftHandTraffic: boolean;
  anchors: RegionMacroAnchor[];
  segmentDemandWeights: Record<BuyerSegment, number>;
  shippingCostPerUnit: Record<string, number>;
  laborUnionStrength?: number;
}

export interface CommodityDefinition {
  id: CommodityId;
  name: string;
  unitLabel: string;
  availableFromYear: number;
  anchors: Array<{ year: number; priceIndex: number }>;
}

export interface BodyStyleSvgGeometry {
  roofHeightRatio: number;
  cabinLengthRatio: number;
  trunkLengthRatio: number;
  hasOpenCabin: boolean;
  hasRunningBoards: boolean;
  wheelStyle: 'spoke' | 'artillery' | 'disc' | 'alloy';
  fenderCurvature: number;
}

export interface BodyStyleDefinition {
  id: string;
  name: string;
  availableFromYear: number;
  obsoleteAfterYear?: number;
  costMultiplier: number;
  weightKgBase: number;
  dragCdBase: number;
  targetSegments: BuyerSegment[];
  popularityAnchors: Array<{ year: number; weight: number }>;
  svgGeometry: BodyStyleSvgGeometry;
}

export interface TechnologyDefinition {
  id: string;
  name: string;
  description: string;
  category: SubsystemSlot;
  subsystemSlot: SubsystemSlot;
  historicalYear: number;
  prerequisites: string[];
  rdPointsCost: number;
  patentable: boolean;
  supplierAvailableYear?: number;
  unitCostDeltaUsd: number;
  attributeEffects: Partial<Record<AttributeKey, number>>;
  complianceTags: string[];
}

export interface RegulationDefinition {
  id: string;
  name: string;
  description: string;
  regionIds: string[];
  announceYear: number;
  announceQuarter: 1 | 2 | 3 | 4;
  effectiveYear: number;
  effectiveQuarter: 1 | 2 | 3 | 4;
  enforcementType: 'mandate' | 'penalty' | 'rating_factor';
  requirement: {
    requiredComplianceTags?: string[];
    maxDisplacementTaxFormula?: {
      type: 'rac_hp' | 'fleet_co2';
      threshold: number;
      penaltyPerPointUsd: number;
    };
    minSafetyScore?: number;
  };
  grayAreaBypass?: {
    label: string;
    costReductionOrAvoidancePct: number;
    quarterlyDetectionChance: number;
    scandalFineUsd: number;
    imagePenaltyReliability: number;
  };
}

export interface BoardEventChoice {
  id: string;
  label: string;
  description: string;
  isRisky?: boolean;
  immediateCashDeltaUsd?: number;
  imageDeltas?: Partial<Record<ImageAxis, number>>;
  playerModifiers?: {
    durationQuarters: number;
    productionCostMultiplier?: number;
    demandMultiplier?: number;
    rdSpeedMultiplier?: number;
    restrictedExportRegions?: string[];
    guaranteedRevenuePerQuarterUsd?: number;
  };
  riskCheck?: {
    quarterlyDetectionChance: number;
    scandalCashPenaltyUsd: number;
    scandalImagePenalty: number;
  };
}

export interface EventDefinition {
  id: string;
  title: string;
  description: string;
  trigger:
    | { type: 'date'; year: number; quarter: 1 | 2 | 3 | 4 }
    | { type: 'condition'; minYear: number; conditionKey: 'low_cash' | 'high_market_share' | 'recall_crisis' };
  durationQuarters: number;
  affectedRegionIds: string[] | 'global';
  macroModifiers: {
    demandMultiplier?: number;
    steelPriceMultiplier?: number;
    rubberPriceMultiplier?: number;
    fuelPriceMultiplier?: number;
    interestRateDeltaPct?: number;
  };
  choices: BoardEventChoice[];
}

export interface ManufacturerDefinition {
  id: string;
  defaultName: string;
  shortName: string;
  foundedYear: number;
  /** Earliest founding quarter in foundedYear (default 1) */
  foundedQuarter?: 1 | 2 | 3 | 4;
  /** One sentence shown to the player when the brand enters the market */
  foundingStory?: string;
  homeRegionId: string;
  brandColor: string;
  startingCashUsd: number;
  personality: {
    massMarket: number;
    luxuryFocus: number;
    innovation: number;
    aggressiveness: number;
    riskAppetite: number;
  };
  startingImage: Record<ImageAxis, number>;
  mergerRule?: {
    year: number;
    quarter: 1 | 2 | 3 | 4;
    mergeWithId: string;
    resultingName: string;
  };
  parentCompanyId?: string;
}

export interface SupplierOffering {
  offeringId: string;
  name: string;
  componentType: 'engine' | 'transmission' | 'chassis' | 'subsystem_kit';
  availableFromYear: number;
  availableUntilYear?: number;
  unitPriceUsd: number;
  grantedComplianceTags: string[];
  baseStats: Partial<Record<AttributeKey, number>>;
}

export interface SupplierDefinition {
  id: string;
  defaultName: string;
  foundedYear: number;
  homeRegionId: string;
  specialtyCategories: Array<'engine' | 'transmission' | 'chassis' | 'body' | 'safety' | 'electronics'>;
  catalogOfferings: SupplierOffering[];
  qualityScore: number;
  supplyRiskBase: number;
}

export interface ManagerArchetype {
  id: string;
  role: ManagerRole;
  tier: 'junior' | 'senior' | 'veteran';
  title: string;
  availableFromYear: number;
  quarterlySalaryUsd: number;
  perkDescription: string;
  perkEffect: {
    metric: 'sales_velocity' | 'retooling_discount' | 'rd_speed' | 'loan_spread_bps';
    value: number;
  };
  defaultRules: Record<string, boolean | number | string>;
}

export interface NamePack {
  packId: string;
  packName: string;
  author: string;
  version: string;
  overrides: {
    manufacturers: Record<string, { name: string; shortName?: string; brandColor?: string }>;
    suppliers: Record<string, { name: string }>;
    regions?: Record<string, { name: string }>;
  };
}

export interface StaticGameDataset {
  eras: EraDefinition[];
  regions: RegionDefinition[];
  commodities: CommodityDefinition[];
  bodyStyles: BodyStyleDefinition[];
  technologies: TechnologyDefinition[];
  regulations: RegulationDefinition[];
  events: EventDefinition[];
  manufacturers: ManufacturerDefinition[];
  suppliers: SupplierDefinition[];
  managers: ManagerArchetype[];
}
