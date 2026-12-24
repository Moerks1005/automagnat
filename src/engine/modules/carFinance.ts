import type { BuyerSegment, StaticGameDataset } from '../types/dataSchemas';
import type {
  CarFinanceMode,
  CarFinancePolicy,
  CarLoanCohort,
  CompanyState,
  CreditTerms,
  GameState,
} from '../types/gameState';
import { getRivalStrategy, type RivalStrategyId } from './rivalStrategy';

export const BANK_CREDIT_FROM_YEAR = 1912;
export const OWN_FINANCE_FROM_YEAR = 1919;
export const FINANCE_COMPANY_COST_USD = 25000;
export const DEFAULT_CREDIT_LIMIT_USD = 100000;

export const NO_CAR_FINANCE: CarFinancePolicy = {
  mode: 'none',
  terms: 'usual',
  limitUsd: DEFAULT_CREDIT_LIMIT_USD,
};

export interface CreditTermsConfig {
  label: string;
  /** Paid at once, share of the price */
  downPayment: number;
  quarters: number;
  annualRatePct: number;
  /** Share of the outstanding money that fails in a normal quarter */
  defaultRate: number;
  /** How many buyers these terms win over; 1 = usual terms */
  appeal: number;
}

export const CREDIT_TERMS: Record<CreditTerms, CreditTermsConfig> = {
  strict: { label: 'Streng', downPayment: 0.5, quarters: 4, annualRatePct: 11, defaultRate: 0.003, appeal: 0.65 },
  usual: { label: 'Üblich', downPayment: 0.33, quarters: 6, annualRatePct: 12, defaultRate: 0.007, appeal: 1 },
  easy: { label: 'Locker', downPayment: 0.2, quarters: 8, annualRatePct: 13, defaultRate: 0.016, appeal: 1.3 },
};

/** A partner bank picks its customers carefully */
const BANK_APPEAL = 0.6;
const BANK_DOWN_PAYMENT = 0.45;
/** Charged on the money that the bank lends to buyers */
const BANK_FEE = 0.025;
/** Contracts beyond the own limit are passed on to a bank at a discount */
const EXCESS_DISCOUNT = 0.06;
const ADMIN_COST_SHARE = 0.012;
/** The own finance company never lends more than this share of the cash at the start of the quarter */
export const MAX_CASH_SHARE = 0.5;
/** What is lost for good after the car has been taken back and sold */
const LOSS_AFTER_REPOSSESSION = 0.55;
/** Share of the outstanding instalments that a bank accepts as collateral */
export const RECEIVABLES_COLLATERAL = 0.7;

/** Share of buyers who would rather pay in instalments, USA */
const CREDIT_DEMAND_ANCHORS: Array<[year: number, share: number]> = [
  [1909, 0],
  [1914, 0.08],
  [1919, 0.35],
  [1925, 0.65],
  [1930, 0.75],
];
const OVERSEAS_DELAY_YEARS = 6;
const OVERSEAS_LEVEL = 0.6;

const SEGMENT_INTEREST: Record<BuyerSegment, number> = {
  economy: 1.1,
  family: 1,
  utility: 1.05,
  executive: 0.5,
  sport: 0.45,
  luxury: 0.1,
};
const UTILITY_PER_CREDIT_BUYER = 0.55;

const RIVAL_START_YEAR: Record<RivalStrategyId, number> = {
  range: 1919,
  mass: 1923,
  sport: 1925,
  luxury: 1929,
};
const RIVAL_OVERSEAS_DELAY_YEARS = 5;

function isNorthAmerica(regionId: string): boolean {
  return regionId.startsWith('us_') || regionId === 'canada';
}

export function getCarFinance(company: CompanyState): CarFinancePolicy {
  return company.carFinance ?? NO_CAR_FINANCE;
}

export function isFinanceModeAvailable(mode: CarFinanceMode, year: number): boolean {
  if (mode === 'none') return true;
  return year >= (mode === 'bank' ? BANK_CREDIT_FROM_YEAR : OWN_FINANCE_FROM_YEAR);
}

/** Share of buyers in a region who would like to pay in instalments, 0..1 */
export function computeCreditDemandShare(regionId: string, year: number): number {
  const american = isNorthAmerica(regionId);
  const localYear = american ? year : year - OVERSEAS_DELAY_YEARS;
  const level = american ? 1 : OVERSEAS_LEVEL;
  const next = CREDIT_DEMAND_ANCHORS.findIndex(([y]) => y >= localYear);
  if (next === 0) return 0;
  if (next === -1) return CREDIT_DEMAND_ANCHORS[CREDIT_DEMAND_ANCHORS.length - 1][1] * level;
  const [fromYear, from] = CREDIT_DEMAND_ANCHORS[next - 1];
  const [toYear, to] = CREDIT_DEMAND_ANCHORS[next];
  return (from + ((to - from) * (localYear - fromYear)) / (toYear - fromYear)) * level;
}

/** How much more attractive a car becomes for a buyer group when it can be paid off */
export function computeCreditUtility(
  policy: CarFinancePolicy,
  regionId: string,
  segment: BuyerSegment,
  year: number
): number {
  if (policy.mode === 'none') return 0;
  const appeal = policy.mode === 'bank' ? BANK_APPEAL : CREDIT_TERMS[policy.terms].appeal;
  return (
    computeCreditDemandShare(regionId, year) *
    appeal *
    SEGMENT_INTEREST[segment] *
    UTILITY_PER_CREDIT_BUYER
  );
}

/** Share of the turnover in a region that buyers borrow instead of paying at once */
export function computeFinancedShare(
  policy: CarFinancePolicy,
  regionId: string,
  year: number
): number {
  if (policy.mode === 'none') return 0;
  const [appeal, downPayment] =
    policy.mode === 'bank'
      ? [BANK_APPEAL, BANK_DOWN_PAYMENT]
      : [CREDIT_TERMS[policy.terms].appeal, CREDIT_TERMS[policy.terms].downPayment];
  return Math.min(0.85, computeCreditDemandShare(regionId, year) * appeal) * (1 - downPayment);
}

export function sumReceivablesUsd(company: CompanyState): number {
  return (company.carLoans ?? []).reduce((sum, c) => sum + c.remainingUsd, 0);
}

/** In a slump people lose their jobs and stop paying */
export function computeDefaultRate(terms: CreditTerms, demandMultiplier: number): number {
  const slump = Math.max(0, 1 - demandMultiplier);
  return CREDIT_TERMS[terms].defaultRate * Math.min(5, 1 + slump * 7.7);
}

export interface CarFinanceResult {
  interestUsd: number;
  lossesUsd: number;
  feesUsd: number;
  /** Growth of the money that buyers owe; the cash shrinks by the same amount */
  receivablesChangeUsd: number;
}

/** Collects the instalments of the quarter and finances the cars just sold */
export function settleCarFinance(
  company: CompanyState,
  revenueByRegion: Record<string, number>,
  state: GameState,
  cashAtStartUsd: number
): CarFinanceResult {
  const policy = getCarFinance(company);
  const { year } = state.date;
  const owedBefore = sumReceivablesUsd(company);
  let interestUsd = 0;
  let lossesUsd = 0;

  const loans: CarLoanCohort[] = [];
  for (const cohort of company.carLoans ?? []) {
    const demand = state.regionStates[cohort.regionId]?.effectiveDemandMultiplier ?? 1;
    const failedUsd = cohort.remainingUsd * computeDefaultRate(cohort.terms, demand);
    const performingUsd = cohort.remainingUsd - failedUsd;
    lossesUsd += failedUsd * LOSS_AFTER_REPOSSESSION;
    interestUsd += (performingUsd * CREDIT_TERMS[cohort.terms].annualRatePct) / 400;
    const remainingUsd = Math.round(performingUsd * (1 - 1 / cohort.quartersRemaining));
    if (remainingUsd > 0) {
      loans.push({ ...cohort, remainingUsd, quartersRemaining: cohort.quartersRemaining - 1 });
    }
  }

  const financedByRegion = Object.entries(revenueByRegion)
    .map(([regionId, revenueUsd]) => ({
      regionId,
      amountUsd: Math.round(revenueUsd * computeFinancedShare(policy, regionId, year)),
    }))
    .filter((entry) => entry.amountUsd > 0);
  const financedUsd = financedByRegion.reduce((sum, entry) => sum + entry.amountUsd, 0);

  let feesUsd = 0;
  if (policy.mode === 'bank') {
    feesUsd = financedUsd * BANK_FEE;
  } else if (policy.mode === 'own' && financedUsd > 0) {
    const stillOwedUsd = loans.reduce((sum, c) => sum + c.remainingUsd, 0);
    const lendableUsd = Math.min(
      Math.max(0, policy.limitUsd - stillOwedUsd),
      Math.max(0, cashAtStartUsd) * MAX_CASH_SHARE
    );
    const lentShare = Math.min(1, lendableUsd / financedUsd);
    for (const { regionId, amountUsd } of financedByRegion) {
      const remainingUsd = Math.round(amountUsd * lentShare);
      if (remainingUsd <= 0) continue;
      loans.push({
        regionId,
        remainingUsd,
        quartersRemaining: CREDIT_TERMS[policy.terms].quarters,
        terms: policy.terms,
      });
    }
    feesUsd =
      financedUsd * lentShare * ADMIN_COST_SHARE + financedUsd * (1 - lentShare) * EXCESS_DISCOUNT;
  }

  if (company.carLoans || loans.length > 0) company.carLoans = loans;
  return {
    interestUsd: Math.round(interestUsd),
    lossesUsd: Math.round(lossesUsd),
    feesUsd: Math.round(feesUsd),
    receivablesChangeUsd: sumReceivablesUsd(company) - owedBefore,
  };
}

/** Rivals work with partner banks, some earlier than others */
export function updateRivalCarFinance(
  company: CompanyState,
  year: number,
  dataset: StaticGameDataset
): void {
  if (getCarFinance(company).mode !== 'none') return;
  const manufacturer = dataset.manufacturers.find((m) => m.id === company.id);
  const strategy = manufacturer ? getRivalStrategy(manufacturer.personality) : 'range';
  const delay = isNorthAmerica(company.homeRegionId) ? 0 : RIVAL_OVERSEAS_DELAY_YEARS;
  if (year >= RIVAL_START_YEAR[strategy] + delay) {
    company.carFinance = { ...NO_CAR_FINANCE, mode: 'bank' };
  }
}
