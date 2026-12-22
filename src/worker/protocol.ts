import type { NewGameConfig, PlayerCommand, StartComponentRdPayload, StartModelDesignPayload } from '../engine/types/commands';
import type {
  GameState,
  MediaReviewEstimate,
  VehicleAttributes,
} from '../engine/types/gameState';
import type { QuarterReport } from '../engine/types/report';
import type {
  ChassisEngineeringMetrics,
  EngineEngineeringMetrics,
  TransmissionEngineeringMetrics,
  VehicleEngineeringReport,
} from '../engine/modules/componentEngineering';
import type { ModelSalesForecast, ModelSalesForecastRequest } from '../engine/modules/forecast';
import type { StaffDepartmentId } from '../data/skills';

export interface CompanyCapabilitySummary {
  maxMaterialQuality: number;
  maxWorkmanshipQuality: number;
  maxQaLevel: number;
  deptExecution: Record<StaffDepartmentId, number>;
  reviewRangeHalfWidth: number;
  outlierChancePct: number;
}

export interface ComponentPreviewResult {
  unitCostUsd: number;
  weightKg: number;
  racHorsepower: number;
  rdRequiredPoints: number;
  stats: Partial<VehicleAttributes>;
  /** Estimated share (%) this component contributes toward current era's 100-point vehicle rating caps */
  eraRatingImpactPct?: Partial<VehicleAttributes>;
  complianceTags: string[];
  engineMetrics?: EngineEngineeringMetrics;
  transmissionMetrics?: TransmissionEngineeringMetrics;
  chassisMetrics?: ChassisEngineeringMetrics;
}

export interface VehiclePreviewResult {
  attributes: VehicleAttributes;
  safetyStars: number;
  unitCostUsd: number;
  weightKg: number;
  racHorsepower: number;
  rdRequiredPoints: number;
  platformSharingDiscountPct: number;
  /** Price home market buyers still consider fair for this car */
  fairPriceUsd?: number;
  optionalExtraRevenuePerUnitUsd: number;
  optionalExtraCostPerUnitUsd: number;
  estimatedMediaReviewRange?: MediaReviewEstimate;
  capabilitySummary?: CompanyCapabilitySummary;
  engineeringReport?: VehicleEngineeringReport;
}

export type WorkerRequest =
  | { id: string; type: 'INIT_GAME'; payload: NewGameConfig }
  | { id: string; type: 'STEP_QUARTER'; payload: { state: GameState; commands: PlayerCommand[] } }
  | { id: string; type: 'FORECAST_MODEL_SALES'; payload: ModelSalesForecastRequest }
  | { id: string; type: 'PREVIEW_COMPONENT'; payload: { state: GameState; draft: StartComponentRdPayload } }
  | { id: string; type: 'PREVIEW_VEHICLE'; payload: { state: GameState; draft: StartModelDesignPayload } };

export type WorkerResponse =
  | { id: string; type: 'INIT_GAME_RESULT'; payload: { state: GameState } }
  | { id: string; type: 'STEP_QUARTER_RESULT'; payload: { state: GameState; report: QuarterReport } }
  | { id: string; type: 'FORECAST_MODEL_SALES_RESULT'; payload: ModelSalesForecast }
  | { id: string; type: 'PREVIEW_COMPONENT_RESULT'; payload: ComponentPreviewResult }
  | { id: string; type: 'PREVIEW_VEHICLE_RESULT'; payload: VehiclePreviewResult }
  | { id: string; type: 'ERROR'; error: string };
