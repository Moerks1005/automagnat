import type { FactoryTierId, ImageAxis, ManagerRole } from './dataSchemas';
import type { StaffDepartmentId, StaffTier } from '../../data/skills';
import type {
  BodyMaterial,
  CarFinancePolicy,
  ChassisSpec,
  ComponentType,
  DealerNetworkTier,
  DealerServiceLevel,
  DifficultyPreset,
  EngineSpec,
  ExtraFeatureConfig,
  InteriorLevel,
  MarketingCampaignType,
  PaintFinish,
  RaceEffort,
  RegionalBrandCampaignFocus,
  TransmissionSpec,
  TuningFocus,
  WageDemandAnswer,
  WarrantyPolicyTier,
  WorkforcePolicy,
} from './gameState';

export interface NewGameConfig {
  companyName: string;
  homeRegionId: string;
  difficulty: DifficultyPreset;
  seed: number;
  namePackId?: string;
}

export interface StartComponentRdPayload {
  name: string;
  type: ComponentType;
  engineSpec?: EngineSpec;
  transmissionSpec?: TransmissionSpec;
  chassisSpec?: ChassisSpec;
}

export interface StartModelDesignPayload {
  name: string;
  bodyStyleId: string;
  engineId: string;
  transmissionId: string;
  chassisId: string;
  interiorLevel: InteriorLevel;
  bodyMaterial: BodyMaterial;
  qaLevel: number;
  cutCornersActive: boolean;
  materialQuality?: number;
  workmanshipQuality?: number;
  tuningFocus?: TuningFocus;
  paintFinish?: PaintFinish;
  visualVariantIndex?: number;
  extraFeatures?: ExtraFeatureConfig[];
  subsystemTechIds: string[];
  supplierKitIds: string[];
  initialPriceUsd: number;
  enabledRegionIds: string[];
}

export interface StartFaceliftPayload {
  modelId: string;
  engineId?: string;
  transmissionId?: string;
  chassisId?: string;
  interiorLevel?: InteriorLevel;
  bodyMaterial?: BodyMaterial;
  qaLevel?: number;
  cutCornersActive?: boolean;
  materialQuality?: number;
  workmanshipQuality?: number;
  tuningFocus?: TuningFocus;
  paintFinish?: PaintFinish;
  visualVariantIndex?: number;
  extraFeatures?: ExtraFeatureConfig[];
  subsystemTechIds?: string[];
  supplierKitIds?: string[];
}

export interface CreateModelVariantPayload {
  parentModelId: string;
  variantLabel: string;
  name?: string;
  engineId: string;
  transmissionId: string;
  interiorLevel: InteriorLevel;
  bodyMaterial?: BodyMaterial;
  qaLevel: number;
  cutCornersActive: boolean;
  materialQuality?: number;
  workmanshipQuality?: number;
  tuningFocus?: TuningFocus;
  paintFinish?: PaintFinish;
  visualVariantIndex?: number;
  extraFeatures?: ExtraFeatureConfig[];
  subsystemTechIds: string[];
  supplierKitIds: string[];
  initialPriceUsd: number;
  enabledRegionIds: string[];
}

export interface StartModelCampaignPayload {
  modelId: string;
  type: MarketingCampaignType;
  scope: 'global' | 'region';
  targetRegionId?: string;
  quarterlyBudgetUsd: number;
  durationQuarters: number;
}

export type PlayerCommand =
  | { type: 'startComponentRd'; payload: StartComponentRdPayload }
  | { type: 'buySupplierComponent'; payload: { supplierId: string; offeringId: string; customName?: string } }
  | { type: 'startModelDesign'; payload: StartModelDesignPayload }
  | { type: 'startFacelift'; payload: StartFaceliftPayload }
  | { type: 'createModelVariant'; payload: CreateModelVariantPayload }
  | { type: 'discontinueModel'; payload: { modelId: string } }
  | { type: 'setModelPrice'; payload: { modelId: string; regionId: string; priceUsd: number } }
  | { type: 'setModelGlobalPrice'; payload: { modelId: string; priceUsd: number } }
  | { type: 'toggleModelRegion'; payload: { modelId: string; regionId: string; enabled: boolean } }
  | { type: 'setModelQaAndShortcut'; payload: { modelId: string; qaLevel: number; cutCornersActive: boolean } }
  | { type: 'toggleGrayAreaBypass'; payload: { modelId: string; regionId: string; regulationId: string; enabled: boolean } }
  | { type: 'startModelCampaign'; payload: StartModelCampaignPayload }
  | { type: 'cancelModelCampaign'; payload: { campaignId: string } }
  | { type: 'setRegionalDealerTier'; payload: { regionId: string; tier: DealerNetworkTier } }
  | { type: 'setRegionalServiceLevel'; payload: { regionId: string; serviceLevel: DealerServiceLevel } }
  | { type: 'setWarrantyPolicy'; payload: { policy: WarrantyPolicyTier } }
  | {
      type: 'startRegionalBrandCampaign';
      payload: {
        regionId: string;
        focus: RegionalBrandCampaignFocus;
        quarterlyBudgetUsd: number;
        durationQuarters: number;
      };
    }
  | { type: 'cancelRegionalBrandCampaign'; payload: { campaignId: string } }
  | { type: 'startTechResearch'; payload: { techId: string } }
  | { type: 'unlockSkill'; payload: { skillId: string } }
  /** Replaces the whole research plan; the first entry is researched right away */
  | { type: 'setTechQueue'; payload: { techIds: string[] } }
  /** Replaces the whole learning plan; the first entry is learned right away */
  | { type: 'setSkillQueue'; payload: { skillIds: string[] } }
  | { type: 'setDepartmentStaffTier'; payload: { departmentId: StaffDepartmentId; tier: StaffTier } }
  | { type: 'setPatentPolicy'; payload: { techId: string; policy: 'exclusive' | 'open_license' | 'regional_exclusive'; royaltyPerUnitUsd: number } }
  | { type: 'licensePatent'; payload: { techId: string } }
  | { type: 'buildFactory'; payload: { regionId: string; name: string; tier: FactoryTierId } }
  | { type: 'upgradeFactory'; payload: { factoryId: string; targetTier: FactoryTierId } }
  | { type: 'expandFactory'; payload: { factoryId: string } }
  | { type: 'setFactoryShifts'; payload: { factoryId: string; shifts: 1 | 2 | 3 } }
  /** Everything the plant should build from now on; models left out are no longer built */
  | {
      type: 'setFactoryOrders';
      payload: { factoryId: string; orders: Array<{ modelId: string; units: number }> };
    }
  | { type: 'assignFactoryModel'; payload: { factoryId: string; modelId: string | null } }
  | { type: 'setFactoryProduction'; payload: { factoryId: string; targetUnits: number } }
  | { type: 'setFactoryVariantSplit'; payload: { factoryId: string; splits: Record<string, number> } }
  | { type: 'setExportAllocations'; payload: { factoryId: string; allocations: Record<string, number> } }
  | { type: 'takeLoan'; payload: { loanType: 'bank_loan' | 'bond'; principalUsd: number; termQuarters: number } }
  | { type: 'repayLoan'; payload: { loanId: string; amountUsd: number } }
  | { type: 'setBudgets'; payload: { rdBudgetUsd: number; marketingBudgetUsd: number; marketingFocus: ImageAxis } }
  | { type: 'hireManager'; payload: { archetypeId: string } }
  | { type: 'fireManager'; payload: { role: ManagerRole } }
  | { type: 'updateManagerRules'; payload: { role: ManagerRole; enabled: boolean; rules: Record<string, boolean | number | string> } }
  | { type: 'setWorkforcePolicy'; payload: WorkforcePolicy }
  | { type: 'answerWageDemand'; payload: { answer: WageDemandAnswer } }
  | { type: 'setCarFinance'; payload: CarFinancePolicy }
  /** Enters a car in the race of the coming quarter */
  | { type: 'enterRace'; payload: { modelId: string; effort: RaceEffort } }
  | { type: 'resolveBoardEvent'; payload: { eventId: string; choiceId: string } };
