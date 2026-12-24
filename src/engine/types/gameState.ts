import type {
  AttributeKey,
  BuyerSegment,
  CommodityId,
  EraThemeId,
  EventDefinition,
  FactoryTierId,
  ImageAxis,
  ManagerRole,
  RegionMacroAnchor,
} from './dataSchemas';
import type { StaffDepartmentId, StaffTier } from '../../data/skills';
import type { PreviousQuarterFigures } from './report';

export type DifficultyPreset = 'realistic' | 'hardcore' | 'pioneer';

export type VehicleAttributes = Record<AttributeKey, number>;
export type BrandImage = Record<ImageAxis, number>;

export type ComponentType = 'engine' | 'transmission' | 'chassis';

export interface EngineSpec {
  cylinders: 1 | 2 | 4 | 6 | 8;
  layout: 'inline' | 'v' | 'boxer';
  boreMm: number;
  strokeMm: number;
  displacementCc: number;
  valvetrain: 'sv' | 'ohv' | 'ohc';
  cooling: 'air' | 'water';
  ignition: 'magneto' | 'battery_coil';
  hasElectricStarter: boolean;
  hasHighCompression?: boolean;
  hasSupercharger?: boolean;
  powerFocus: number;      // 0..100
  durabilityFocus: number; // 0..100
  costFocus: number;       // 0..100
}

export interface TransmissionSpec {
  gears: 2 | 3 | 4;
  shiftType: 'sliding_mesh' | 'synchromesh' | 'planetary';
  ratioFocus: number; // 0 (Anzug/Steigung) .. 100 (Vmax/Reisetempo)
  torqueRatingNm?: number; // Ausgelegtes Max-Drehmoment (50..450 Nm)
  driveType?: 'chain' | 'shaft_rwd' | 'fwd';
}

export interface ChassisSpec {
  frameType: 'wood_ladder' | 'steel_ladder' | 'backbone' | 'unibody';
  wheelbaseMm: number;
  trackWidthMm?: number; // Spurweite 1150..1600 mm (beeinflusst Motorbreite & Kurvenstabilität)
  suspensionType: 'leaf_solid' | 'coil_independent';
  suspensionStiffness?: number; // 0 (weich/Komfort) .. 100 (straff/Sport)
  brakeType: 'rear_mechanical' | 'four_wheel_mechanical' | 'four_wheel_hydraulic';
  ruggednessFocus: number; // 0..100
}

export interface ComponentDesign {
  id: string;
  name: string;
  type: ComponentType;
  engineSpec?: EngineSpec;
  transmissionSpec?: TransmissionSpec;
  chassisSpec?: ChassisSpec;
  isSupplierPart: boolean;
  supplierId?: string;
  offeringId?: string;
  status: 'in_rd' | 'ready';
  rdProgress: number;
  rdRequired: number;
  unitCostUsd: number;
  weightKg: number;
  racHorsepower: number;
  complianceTags: string[];
  stats: Partial<VehicleAttributes>;
  designedQuarter: number;
}

export type InteriorLevel = 'basic' | 'standard' | 'comfort' | 'luxury';
export type BodyMaterial = 'wood_steel' | 'all_steel';
export type TuningFocus = 'comfort' | 'balanced' | 'sport' | 'utility';
export type PaintFinish = 'basic_black' | 'standard_color' | 'two_tone_lacquer' | 'coachbuilt_gloss';

export interface ExtraFeatureConfig {
  featureId: string;
  mode: 'standard' | 'optional';
}

export interface GradeRange {
  min: number; // 1.0 .. 6.0
  max: number; // 1.0 .. 6.0
}

export interface MediaReviewSubGradeRanges {
  powertrain: GradeRange;
  comfortStyle: GradeRange;
  quality: GradeRange;
  safetyTech: GradeRange;
  valueForMoney: GradeRange;
}

export interface MediaReviewEstimate {
  overallRange: GradeRange;
  subGradeRanges: MediaReviewSubGradeRanges;
  confidenceLabel: 'Gering' | 'Mittel' | 'Hoch' | 'Sehr hoch';
  outlierChancePct: number;
  publicationName: string;
}

export interface MediaReviewSubGrades {
  powertrain: number;     // 1.0 .. 6.0
  comfortStyle: number;   // 1.0 .. 6.0
  quality: number;        // 1.0 .. 6.0
  safetyTech: number;     // 1.0 .. 6.0
  valueForMoney: number;  // 1.0 .. 6.0
}

export interface MediaReview {
  overallGrade: number; // 1.0 .. 6.0 (German school grade: 1.0 best, 6.0 worst)
  verdictLabel: string;
  publicationName: string;
  reviewedYear: number;
  reviewedQuarter: 1 | 2 | 3 | 4;
  subGrades: MediaReviewSubGrades;
  estimatedRange?: GradeRange;
  outlierHighlight?: string;
  summary: string;
  pros: string[];
  cons: string[];
  salesImpactPct: number;
}

export interface MagazineArticleEntry {
  id: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  modelId: string;
  modelName: string;
  companyId: string;
  companyName: string;
  isPlayer: boolean;
  bodyStyleId: string;
  eraThemeId: EraThemeId;
  visualVariantIndex?: number;
  isFacelift: boolean;
  headline: string;
  avgPriceUsd: number;
  review: MediaReview;
}

export interface MagazineComparisonParticipant {
  modelId: string;
  modelName: string;
  companyId: string;
  companyName: string;
  isPlayer: boolean;
  bodyStyleId: string;
  eraThemeId: EraThemeId;
  visualVariantIndex?: number;
  avgPriceUsd: number;
  rank: number;
  overallGrade: number;
  subGrades: MediaReviewSubGrades;
  verdictSnippet: string;
}

export interface MagazineComparisonTest {
  id: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  segment: BuyerSegment;
  introText: string;
  winnerSummary: string;
  participants: MagazineComparisonParticipant[];
}

export type MagazineAwardCategoryId =
  | 'car_of_the_year'
  | 'best_economy'
  | 'best_family'
  | 'best_luxury'
  | 'best_sport'
  | 'best_utility'
  | 'best_value';

export interface AnnualAwardWinner {
  categoryId: MagazineAwardCategoryId;
  categoryLabel: string;
  modelId: string;
  modelName: string;
  companyId: string;
  companyName: string;
  isPlayer: boolean;
  bodyStyleId: string;
  eraThemeId: EraThemeId;
  visualVariantIndex?: number;
  overallGrade: number;
  yearUnitsSold: number;
  avgPriceUsd: number;
  laudatio: string;
}

export interface AnnualMagazineAwards {
  year: number;
  editorialSummary: string;
  winners: AnnualAwardWinner[];
}

export interface AutoFotoMagazineState {
  articles: MagazineArticleEntry[];
  comparisonTests: MagazineComparisonTest[];
  annualAwards: AnnualMagazineAwards[];
  /** Newest first; missing in older saves */
  raceReports?: RaceReport[];
}

export type MarketingCampaignType =
  | 'print_posters'
  | 'auto_show'
  | 'reliability_trial'
  | 'price_promo';

export interface ModelMarketingCampaign {
  id: string;
  modelId: string;
  type: MarketingCampaignType;
  scope: 'global' | 'region';
  targetRegionId?: string;
  quarterlyBudgetUsd: number;
  quartersTotal: number;
  quartersRemaining: number;
  startedQuarter: number;
}

export type DealerNetworkTier =
  | 'none'
  | 'factory_direct'
  | 'capitals'
  | 'major_cities'
  | 'small_towns';

export type DealerServiceLevel = 0 | 1 | 2;

export interface RegionalDealerNetwork {
  tier: DealerNetworkTier;
  branchCount: number;
  serviceLevel: DealerServiceLevel;
}

export type WarrantyPolicyTier =
  | 'statutory'
  | 'extended_1y'
  | 'extended_2y'
  | 'lifetime_powertrain';

export type RegionalBrandCampaignFocus = 'awareness' | ImageAxis;

export interface RegionalBrandCampaign {
  id: string;
  regionId: string;
  focus: RegionalBrandCampaignFocus;
  quarterlyBudgetUsd: number;
  quartersTotal: number;
  quartersRemaining: number;
  startedQuarter: number;
}

export interface GlobalModelRankingEntry {
  rank: number;
  modelId: string;
  modelName: string;
  companyId: string;
  companyName: string;
  isPlayer: boolean;
  bodyStyleId: string;
  yearUnitsSold: number;
  quarterUnitsSold: number;
  cumulativeUnitsSold: number;
  avgPriceUsd: number;
  mediaGrade: number | null;
  eraThemeId: EraThemeId;
  parentModelId?: string;
  variantLabel?: string;
}

export interface AnnualTop10Report {
  year: number;
  totalGlobalYearUnits: number;
  entries: GlobalModelRankingEntry[];
  playerBestRank: number | null;
}

export interface UnmetRegulationDetail {
  regulationId: string;
  type: 'mandate' | 'penalty' | 'rating_factor';
  detail: string;
  canGrayBypass: boolean;
}

export interface ModelComplianceResult {
  status: 'compliant' | 'penalized' | 'banned';
  penaltyPerUnitUsd: number;
  unmetRegulations: UnmetRegulationDetail[];
  effectiveSafetyStars: number;
}

export interface VehicleModel {
  id: string;
  name: string;
  bodyStyleId: string;
  engineId: string;
  transmissionId: string;
  chassisId: string;
  interiorLevel: InteriorLevel;
  bodyMaterial: BodyMaterial;
  qaLevel: number;           // 0.5 .. 1.5 (1.0 = Standard)
  cutCornersActive: boolean; // Riskante Material-/QS-Einsparung (-14 % Kosten, erhöhtes Rückrufrisiko)
  materialQuality?: number;    // 0 .. 100 (50 = Standard)
  workmanshipQuality?: number; // 0 .. 100 (50 = Standard)
  tuningFocus?: TuningFocus;
  paintFinish?: PaintFinish;
  visualVariantIndex?: number; // 1 .. 10
  extraFeatures?: ExtraFeatureConfig[];
  optionalExtraRevenuePerUnitUsd?: number;
  optionalExtraCostPerUnitUsd?: number;
  mediaReview?: MediaReview;
  parentModelId?: string;
  variantLabel?: string;
  launchedYear?: number;
  currentYearUnitsSold?: number;
  lastYearUnitsSold?: number;
  subsystemTechIds: string[];
  supplierKitIds: string[];
  status: 'in_rd' | 'facelift' | 'active' | 'discontinued';
  rdProgress: number;
  rdRequired: number;
  ageQuarters: number;
  faceliftCount: number;
  attributes: VehicleAttributes;
  safetyStars: number; // 1.0 .. 5.0
  unitCostUsd: number;
  weightKg: number;
  racHorsepower: number;
  fleetOnRoad: number;
  regionalPrices: Record<string, number>;
  regionalSalesEnabled: Record<string, boolean>;
  grayAreaBypasses: Record<string, string[]>; // regionId -> regulationIds
  complianceByRegion: Record<string, ModelComplianceResult>;
  platformSharingDiscountPct: number;
  lastQuarterUnitsSold: number;
  /** Player only: buyers and dealers per region, the figures managers plan with */
  lastQuarterDemand?: Record<
    string,
    { interestedUnits: number; soldUnits: number; dealerCapacity: number }
  >;
  lastQuarterRevenueUsd: number;
  lastQuarterProfitUsd: number;
  cumulativeUnitsSold: number;
  /** Cars built so far as far as the experience still applies to the present version */
  experienceUnits?: number;
  /** The improved version in development; the current one stays in production until it is ready */
  /** Rivals: the older car this one takes over from once it is ready */
  replacesModelId?: string;
  pendingFacelift?: ModelFaceliftPlan;
  raceFame?: RaceFame;
}

/** Everything a facelift changes about a car */
export type ModelFaceliftPlan = Pick<
  VehicleModel,
  | 'engineId'
  | 'transmissionId'
  | 'chassisId'
  | 'interiorLevel'
  | 'bodyMaterial'
  | 'qaLevel'
  | 'cutCornersActive'
  | 'materialQuality'
  | 'workmanshipQuality'
  | 'tuningFocus'
  | 'paintFinish'
  | 'visualVariantIndex'
  | 'extraFeatures'
  | 'subsystemTechIds'
  | 'supplierKitIds'
  | 'platformSharingDiscountPct'
>;

/** One of the models a plant builds */
export interface ProductionOrder {
  modelId: string;
  units: number;
  /** Quarters until the line for this model is equipped; the rest of the plant keeps working */
  setupQuarters?: number;
}

export interface FactoryState {
  id: string;
  regionId: string;
  name: string;
  tier: FactoryTierId;
  capacityPerQuarter: number;
  fixedCostPerQuarterUsd: number;
  status: 'building' | 'retooling' | 'active';
  quartersRemaining: number;
  pendingTier?: FactoryTierId;
  /** Number of times the plant has been doubled in size */
  expansionLevel?: number;
  /** The plant keeps producing while its new halls are built */
  expansionQuartersRemaining?: number;
  shifts?: 1 | 2 | 3;
  /** The first model of the plant and its cars per quarter; see productionLines.ts for all of them */
  assignedModelId: string | null;
  targetProductionUnits: number;
  /** Further models built in the same plant (player only) */
  additionalOrders?: ProductionOrder[];
  /** Equipped lines, if there is more than one */
  lineCount?: number;
  exportAllocations: Record<string, number>; // regionId -> Anteilgewicht (0..100)
  lastQuarterProducedUnits: number;
  /** Player only: rivals always pay the usual wages and have an average crew */
  workforce?: PlantWorkforce;
}

export type WorkingHours = 'long' | 'usual' | 'short';
export type WelfareLevel = 0 | 1 | 2;

/** How the company treats its workers; applies to all of its plants */
export interface WorkforcePolicy {
  /** 100 = what other employers in the region pay */
  wagePct: number;
  hours: WorkingHours;
  welfare: WelfareLevel;
}

export interface PlantWorkforce {
  workers: number;
  /** 0..100 */
  mood: number;
  /** 0..100, how well the crew knows its work */
  routine: number;
  lastHired: number;
  lastLeft: number;
  lastLaidOff: number;
  lastWagesUsd: number;
  /** Weeks lost to a strike in the last quarter */
  lastStrikeWeeks: number;
}

export type WageDemandAnswer = 'accept' | 'compromise' | 'refuse';

/** The workers of a plant want more money and expect an answer within the quarter */
export interface WageDemand {
  factoryId: string;
  raisePct: number;
}

export type CarFinanceMode = 'none' | 'bank' | 'own';
export type CreditTerms = 'strict' | 'usual' | 'easy';

/** Whether and how buyers can pay in instalments */
export interface CarFinancePolicy {
  mode: CarFinanceMode;
  terms: CreditTerms;
  /** Own finance company only: most money it may have lent at any time */
  limitUsd: number;
}

/** Money lent to buyers of one region in one quarter */
export interface CarLoanCohort {
  regionId: string;
  remainingUsd: number;
  quartersRemaining: number;
  terms: CreditTerms;
}

export type RaceKind = 'reliability' | 'grand_prix' | 'hill_climb';
export type RaceEffort = 'stock' | 'tuned' | 'works';

export interface RaceEntry {
  modelId: string;
  effort: RaceEffort;
}

/** After a good race people talk about the car for a while */
export interface RaceFame {
  utility: number;
  expiresQuarter: number;
}

export interface RaceClassificationEntry {
  /** null = did not finish */
  rank: number | null;
  companyId: string;
  companyName: string;
  modelName: string;
  isPlayer: boolean;
}

export interface RaceReport {
  id: string;
  name: string;
  kind: RaceKind;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  headline: string;
  classification: RaceClassificationEntry[];
  /** Only if the player took part */
  player?: {
    modelName: string;
    effort: RaceEffort;
    rank: number | null;
    summary: string;
    prizeUsd: number;
    skillPoints: number;
  };
}

export interface LoanRecord {
  id: string;
  type: 'bank_loan' | 'bond' | 'emergency_overdraft';
  principalUsd: number;
  remainingUsd: number;
  annualRatePct: number;
  quartersRemaining: number;
  quarterlyPaymentUsd: number;
}

export interface ManagerState {
  role: ManagerRole;
  archetypeId: string;
  hiredQuarter: number;
  enabled: boolean;
  rules: Record<string, boolean | number | string>;
}

export interface ActivePlayerModifier {
  id: string;
  sourceEventId: string;
  choiceId: string;
  expiresQuarter: number;
  productionCostMultiplier?: number;
  demandMultiplier?: number;
  rdSpeedMultiplier?: number;
  restrictedExportRegions?: string[];
  guaranteedRevenuePerQuarterUsd?: number;
}

export interface ActiveGrayAreaRisk {
  id: string;
  source: 'regulation_bypass' | 'event_choice';
  label: string;
  modelId?: string;
  regionId?: string;
  regulationId?: string;
  quarterlyDetectionChance: number;
  scandalCashPenaltyUsd: number;
  scandalImagePenalty: number;
  startedQuarter: number;
}

export interface ActiveTechProject {
  techId: string;
  progressPoints: number;
  requiredPoints: number;
  /** Upper limit of the pace, however large the budget is */
  minQuarters?: number;
}

export interface CompanyState {
  id: string;
  isPlayer: boolean;
  name?: string;
  homeRegionId: string;
  cashUsd: number;
  loans: LoanRecord[];
  factories: FactoryState[];
  components: ComponentDesign[];
  models: VehicleModel[];
  unlockedTechIds: string[];
  activeTechProject: ActiveTechProject | null;
  /** Technologies to research one after the other, including the active one */
  techQueue?: string[];
  /** Begun but interrupted research, by technology */
  pausedTechProjects?: Record<string, ActiveTechProject>;
  unlockedSkillIds?: string[];
  skillPoints?: number;
  /** Competences to learn one after the other; the first one is being learned */
  skillQueue?: string[];
  /** Points already spent on competences that are not finished */
  skillProgress?: Record<string, number>;
  staffTiers?: Record<StaffDepartmentId, StaffTier>;
  managers: Partial<Record<ManagerRole, ManagerState>>;
  globalImage: BrandImage;
  regionalImages: Record<string, BrandImage>;
  regionalInventory: Record<string, Record<string, number>>; // regionId -> modelId -> units
  inventoryAgeQuarters: Record<string, Record<string, number>>;
  dealerPresence: Record<string, number>; // regionId -> 0..1 (derived effective reach from dealership tier + service)
  regionalDealerships?: Record<string, RegionalDealerNetwork>; // regionId -> explicit dealership network config
  regionalBrandAwareness?: Record<string, number>; // regionId -> 0..100 brand awareness
  regionalBrandCampaigns?: RegionalBrandCampaign[];
  warrantyPolicy?: WarrantyPolicyTier;
  lastQuarterWarrantyCostUsd?: number;
  lastQuarterDealerNetworkCostUsd?: number;
  marketingBudgetUsd: number;
  marketingFocus: ImageAxis;
  marketingCampaigns?: ModelMarketingCampaign[];
  rdBudgetUsd: number;
  activePlayerModifiers: ActivePlayerModifier[];
  activeGrayAreaRisks: ActiveGrayAreaRisk[];
  insolvencyQuarters: number;
  totalUnitsSold: number;
  totalRevenueUsd: number;
  lastQuarterProfitUsd: number;
  creditRatingScore: number; // 0..100
  /** Rivals only: prices cut to win back buyers from a competitor */
  priceWar?: {
    regionId: string;
    priceFactor: number;
    startedQuarter: number;
    expiresQuarter: number;
  };
  workforcePolicy?: WorkforcePolicy;
  wageDemand?: WageDemand;
  /** Quarter of the last wage dispute; the workers wait a while before the next one */
  lastWageDisputeQuarter?: number;
  carFinance?: CarFinancePolicy;
  /** Instalments buyers still owe the company's own finance company */
  carLoans?: CarLoanCohort[];
  parentCompanyId?: string;
  publicListing?: unknown;
}

export interface PatentRecord {
  techId: string;
  ownerCompanyId: string;
  grantedQuarter: number;
  expiresQuarter: number;
  policy: 'exclusive' | 'open_license' | 'regional_exclusive';
  royaltyPerUnitUsd: number;
  licenseeCompanyIds: string[];
}

export interface ActiveRegulationState {
  regulationId: string;
  status: 'announced' | 'active';
  quartersUntilEffective: number;
}

export interface ActiveEventState {
  eventId: string;
  expiresQuarter: number;
  affectedRegionIds: string[] | 'global';
  macroModifiers: EventDefinition['macroModifiers'];
}

export interface RegionRuntimeState {
  regionId: string;
  macro: RegionMacroAnchor;
  effectiveDemandMultiplier: number;
  activeBodyStyleWeights: Record<string, number>;
  totalMarketSizeUnits: number;
  /** Additional buyers drawn in by affordable cars; 1 = none */
  affordabilityFactor?: number;
  companyMarketShares: Record<string, number>;
}

export interface GameOverSummary {
  status: 'bankruptcy' | 'victory_1935';
  reason: string;
  quarterIndex: number;
  summaryMetrics: Record<string, number>;
}

export interface GameState {
  schemaVersion: number;
  difficulty: DifficultyPreset;
  seed: number;
  prngState: number;
  companyName: string;
  date: {
    year: number;
    quarter: 1 | 2 | 3 | 4;
    totalQuartersElapsed: number;
    currentEraId: string;
  };
  playerCompany: CompanyState;
  aiCompanies: CompanyState[];
  patents: PatentRecord[];
  activeRegulations: ActiveRegulationState[];
  activeEvents: ActiveEventState[];
  triggeredEventIds: string[];
  pendingBoardEvents: EventDefinition[];
  regionStates: Record<string, RegionRuntimeState>;
  commodityPrices: Record<CommodityId, number>;
  /** What cars cost in the industry relative to the usual level of the year; 1 = as usual */
  marketPriceLevel?: number;
  annualTop10History?: AnnualTop10Report[];
  magazine?: AutoFotoMagazineState;
  gameOver?: GameOverSummary;
  /** Last quarter's figures, so that the next report can explain what changed */
  previousQuarter?: PreviousQuarterFigures;
  extensions?: {
    stockMarket?: unknown;
  };
}
