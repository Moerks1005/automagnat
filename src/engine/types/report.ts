import type { ManagerRole } from './dataSchemas';
import type {
  AnnualMagazineAwards,
  AnnualTop10Report,
  BrandImage,
  MagazineComparisonTest,
  MediaReview,
} from './gameState';

export interface IncomeStatement {
  revenueUsd: number;
  cogsUsd: number;
  logisticsAndTariffsUsd: number;
  factoryFixedCostsUsd: number;
  rdExpenseUsd: number;
  marketingExpenseUsd: number;
  managerSalariesUsd: number;
  staffWagesUsd?: number;
  dealerNetworkCostsUsd?: number;
  warrantyCostsUsd?: number;
  inventoryHoldingUsd: number;
  penaltiesAndRecallsUsd: number;
  licenseNetUsd: number;
  interestExpenseUsd: number;
  taxExpenseUsd: number;
  eventCashDeltaUsd: number;
  netProfitUsd: number;
  endingCashUsd: number;
}

export interface RegulatoryAlert {
  regionId: string;
  modelId: string;
  modelName: string;
  regulationId: string;
  status: 'warning' | 'penalized' | 'banned';
  message: string;
}

export interface ManagerActionLog {
  role: ManagerRole;
  message: string;
}

export type SalesDriverKey =
  | 'price'
  | 'quality'
  | 'image'
  | 'body'
  | 'age'
  | 'press'
  | 'marketing';

/** What limited sales: buyers ('demand'), cars in stock ('stock') or dealer capacity ('dealers') */
export type SalesBottleneck = 'demand' | 'stock' | 'dealers';

export interface RegionSalesDiagnostics {
  regionId: string;
  interestedUnits: number;
  soldUnits: number;
  stockBefore: number;
  dealerCapacity: number;
  marketSizeUnits: number;
  bottleneck: SalesBottleneck;
  drivers: Record<SalesDriverKey, number>;
}

export interface ModelMarketDiagnostics {
  interestedUnits: number;
  soldUnits: number;
  regions: RegionSalesDiagnostics[];
}

export interface ModelSalesSummary {
  modelId: string;
  modelName: string;
  unitsProduced: number;
  unitsSold: number;
  revenueUsd: number;
  grossProfitUsd: number;
  topRegionId: string | null;
  /** Missing in reports saved by older versions */
  diagnostics?: ModelMarketDiagnostics;
}

export interface ModelMediaReviewEntry {
  modelId: string;
  modelName: string;
  isFacelift: boolean;
  review: MediaReview;
}

export interface BrandNewsEntry {
  kind: 'founded' | 'merged' | 'bankrupt';
  companyId: string;
  companyName: string;
  regionId: string;
  text: string;
}

export interface HistorySnapshot {
  quarterIndex: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  cashUsd: number;
  revenueUsd: number;
  netProfitUsd: number;
  globalMarketSharePct: number;
  unitsProduced: number;
  unitsSold: number;
  avgBrandImage: number;
  debtUsd: number;
}

export interface QuarterReport {
  date: {
    year: number;
    quarter: 1 | 2 | 3 | 4;
    totalQuartersElapsed: number;
    eraId: string;
  };
  financialSummary: IncomeStatement;
  unitsProduced: number;
  unitsSold: number;
  globalMarketSharePct: number;
  modelSummaries: ModelSalesSummary[];
  managerActionLogs: ManagerActionLog[];
  regulatoryAlerts: RegulatoryAlert[];
  recallAndScandalEvents: string[];
  patentNews: string[];
  supplierNews: string[];
  aiHighlights: string[];
  /** Newly founded or merged rival brands this quarter */
  brandNews?: BrandNewsEntry[];
  /** Player orders that could not be carried out, with the reason */
  rejectedCommands?: string[];
  skillPointsEarned?: number;
  mediaReviews?: ModelMediaReviewEntry[];
  magazineComparisonTests?: MagazineComparisonTest[];
  annualMagazineAwards?: AnnualMagazineAwards;
  annualTop10?: AnnualTop10Report;
  brandImageAfter: BrandImage;
  historySnapshot: HistorySnapshot;
}
