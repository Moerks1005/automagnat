import type { ManagerRole } from './dataSchemas';
import type { AnnualTop10Report, BrandImage, MediaReview } from './gameState';

export interface IncomeStatement {
  revenueUsd: number;
  cogsUsd: number;
  logisticsAndTariffsUsd: number;
  factoryFixedCostsUsd: number;
  rdExpenseUsd: number;
  marketingExpenseUsd: number;
  managerSalariesUsd: number;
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

export interface ModelSalesSummary {
  modelId: string;
  modelName: string;
  unitsProduced: number;
  unitsSold: number;
  revenueUsd: number;
  grossProfitUsd: number;
  topRegionId: string | null;
}

export interface ModelMediaReviewEntry {
  modelId: string;
  modelName: string;
  isFacelift: boolean;
  review: MediaReview;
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
  mediaReviews?: ModelMediaReviewEntry[];
  annualTop10?: AnnualTop10Report;
  brandImageAfter: BrandImage;
  historySnapshot: HistorySnapshot;
}
