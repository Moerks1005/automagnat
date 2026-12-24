import type { ManagerRole } from './dataSchemas';
import type {
  AnnualMagazineAwards,
  AnnualTop10Report,
  BrandImage,
  MagazineComparisonTest,
  MediaReview,
  RaceReport,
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
  /** Recruiting, training and welfare; the wages themselves are part of the production costs */
  workforceCostsUsd?: number;
  /** Instalment sales: interest from buyers */
  carLoanInterestUsd?: number;
  /** Instalment sales: buyers who stopped paying */
  carLoanLossesUsd?: number;
  /** Instalment sales: bank fees and administration */
  carLoanFeesUsd?: number;
  /** Growth of the money buyers still owe: lowers the cash, not the result */
  carLoansChangeUsd?: number;
  /** Regular instalments on loans: they lower the cash, not the result. Missing in older saves */
  loanPrincipalRepaidUsd?: number;
  /** Overdraft the bank granted because the cash would have dropped below zero */
  overdraftUsd?: number;
}

/** A single payment caused by one decision, as opposed to the running costs of every quarter */
export interface OneOffPayment {
  label: string;
  amountUsd: number;
  /** True when it is part of the net result, false when it only moves cash (plants, dealers, loans) */
  inResult: boolean;
  /** Replaces the default remark that the payment does not come back next quarter */
  explanation?: string;
}

/** Figures of the quarter before, for comparison in the report */
export interface PreviousQuarterFigures {
  financialSummary: IncomeStatement;
  unitsProduced: number;
  unitsSold: number;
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
  /** Missing in reports saved by older versions */
  | 'credit'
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
  kind: 'founded' | 'merged' | 'bankrupt' | 'price_war';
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
  /** The following three are missing in reports saved by older versions */
  startingCashUsd?: number;
  oneOffPayments?: OneOffPayment[];
  previousQuarter?: PreviousQuarterFigures;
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
  /** Wage disputes and strikes in the player's plants */
  workforceNews?: string[];
  raceReport?: RaceReport;
  /** Names of technologies and competences finished this quarter */
  finishedResearch?: string[];
  mediaReviews?: ModelMediaReviewEntry[];
  magazineComparisonTests?: MagazineComparisonTest[];
  annualMagazineAwards?: AnnualMagazineAwards;
  annualTop10?: AnnualTop10Report;
  brandImageAfter: BrandImage;
  historySnapshot: HistorySnapshot;
}
