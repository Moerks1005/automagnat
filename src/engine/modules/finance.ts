import { MANAGER_MAP } from '../../data/index';
import { computeFactoryValueUsd } from '../factoryTiers';
import { RECEIVABLES_COLLATERAL, sumReceivablesUsd, type CarFinanceResult } from './carFinance';
import type { CompanyState, LoanRecord } from '../types/gameState';
import type { IncomeStatement } from '../types/report';

export interface QuarterFinanceParams {
  revenueUsd: number;
  cogsUsd: number;
  logisticsAndTariffsUsd: number;
  factoryFixedUsd: number;
  penaltiesAndRecallsUsd: number;
  licenseNetUsd: number;
  eventCashDeltaUsd: number;
  baseRatePct: number;
  taxRatePct: number;
  managerSalariesUsd?: number;
  staffWagesUsd?: number;
  dealerNetworkCostsUsd?: number;
  warrantyCostsUsd?: number;
  inventoryHoldingUsd?: number;
  extraMarketingExpenseUsd?: number;
  workforceCostsUsd?: number;
  carFinance?: CarFinanceResult;
  quarterIndex?: number;
}

export function getCfoLoanSpreadDiscountPct(company: CompanyState): number {
  const financeMgr = company.managers.finance;
  if (!financeMgr) return 0;
  const archetype = MANAGER_MAP.get(financeMgr.archetypeId);
  if (!archetype || archetype.perkEffect.metric !== 'loan_spread_bps') {
    // Fallback by tier if manager map wasn't matched
    if (financeMgr.archetypeId.includes('veteran')) return 1.25;
    if (financeMgr.archetypeId.includes('senior')) return 0.85;
    if (financeMgr.archetypeId.includes('junior')) return 0.5;
    return 0;
  }
  const raw = Math.abs(archetype.perkEffect.value);
  return raw >= 5 ? raw / 100 : raw;
}

export function computeCreditSpreadPct(ratingScore: number, company?: CompanyState): number {
  let baseSpread = 3.2;
  if (ratingScore >= 90) baseSpread = 0.8;
  else if (ratingScore >= 75) baseSpread = 1.6;
  else if (ratingScore >= 60) baseSpread = 2.6;
  else if (ratingScore >= 45) baseSpread = 4.2;
  else if (ratingScore >= 30) baseSpread = 6.5;
  else baseSpread = 9.5;

  const discount = company ? getCfoLoanSpreadDiscountPct(company) : 0;
  return Math.max(0.25, Number((baseSpread - discount).toFixed(2)));
}

/**
 * Total debt a bank tolerates: plants, net cash and sales as collateral, scaled by creditworthiness.
 */
export function computeCreditLimitUsd(company: CompanyState): number {
  const debtUsd = company.loans.reduce((sum, l) => sum + Math.max(0, l.remainingUsd), 0);
  const plantValueUsd = company.factories.reduce(
    (sum, f) => sum + computeFactoryValueUsd(f),
    0
  );
  const quarterlyRevenueUsd = company.models.reduce(
    (sum, m) => sum + Math.max(0, m.lastQuarterRevenueUsd),
    0
  );
  const collateralUsd =
    60000 +
    plantValueUsd * 0.9 +
    Math.max(0, company.cashUsd - debtUsd) * 0.6 +
    quarterlyRevenueUsd * 4 * 0.8 +
    sumReceivablesUsd(company) * RECEIVABLES_COLLATERAL;
  const ratingFactor = Math.max(0, Math.min(1.35, (company.creditRatingScore - 15) / 50));
  return Math.round((collateralUsd * ratingFactor) / 1000) * 1000;
}

export function computeAvailableCreditUsd(company: CompanyState): number {
  const debtUsd = company.loans.reduce((sum, l) => sum + Math.max(0, l.remainingUsd), 0);
  return Math.max(0, Math.floor((computeCreditLimitUsd(company) - debtUsd) / 1000) * 1000);
}

export function computeManagerSalariesUsd(company: CompanyState): number {
  let total = 0;
  for (const mgr of Object.values(company.managers)) {
    if (!mgr) continue;
    const archetype = MANAGER_MAP.get(mgr.archetypeId);
    if (archetype) {
      total += archetype.quarterlySalaryUsd;
    } else if (mgr.archetypeId.includes('veteran')) {
      total += 4200;
    } else if (mgr.archetypeId.includes('senior')) {
      total += 2400;
    } else {
      total += 1200;
    }
  }
  return Math.round(total);
}

export function computeInventoryHoldingUsd(company: CompanyState): number {
  let total = 0;
  for (const [regionId, modelStocks] of Object.entries(company.regionalInventory)) {
    for (const [modelId, units] of Object.entries(modelStocks)) {
      if (units <= 0) continue;
      const model = company.models.find((m) => m.id === modelId);
      const unitValue = model?.unitCostUsd ?? 500;
      const age = company.inventoryAgeQuarters[regionId]?.[modelId] ?? 0;
      const depreciationRate = age > 4 ? 0.045 : 0;
      total += units * unitValue * (0.045 + depreciationRate);
    }
  }
  return Math.round(total);
}

function getEffectiveLoanAnnualRatePct(
  loan: LoanRecord,
  baseRatePct: number,
  ratingScore: number,
  company: CompanyState
): number {
  if (loan.type === 'emergency_overdraft') {
    return Math.max(loan.annualRatePct, baseRatePct + 16);
  }
  if (loan.type === 'bank_loan') {
    return Math.max(2.5, Number((baseRatePct + computeCreditSpreadPct(ratingScore, company)).toFixed(2)));
  }
  return loan.annualRatePct;
}

export function calculateInterestAndCreditRating(
  company: CompanyState,
  baseRatePct: number
): { interestUsd: number; principalRepaidUsd: number; updatedRating: number } {
  const totalDebt = company.loans.reduce((sum, l) => sum + Math.max(0, l.remainingUsd), 0);
  const hasOverdraft = company.loans.some(
    (l) => l.type === 'emergency_overdraft' && l.remainingUsd > 0
  );

  // Target credit rating calculation (0..100)
  let targetRating = 62;
  if (company.cashUsd >= 180000) targetRating += 16;
  else if (company.cashUsd >= 75000) targetRating += 10;
  else if (company.cashUsd >= 25000) targetRating += 4;
  else if (company.cashUsd >= 5000) targetRating -= 6;
  else targetRating -= 18;

  const debtRatio = totalDebt / Math.max(20000, company.cashUsd + 30000);
  targetRating -= Math.min(30, debtRatio * 11);

  if (company.lastQuarterProfitUsd > 25000) targetRating += 10;
  else if (company.lastQuarterProfitUsd > 0) targetRating += 4;
  else if (company.lastQuarterProfitUsd > -15000) targetRating -= 7;
  else targetRating -= 16;

  targetRating -= company.insolvencyQuarters * 18;
  if (hasOverdraft) targetRating -= 12;
  targetRating += (company.globalImage.reliability - 50) * 0.14;

  const blended = company.creditRatingScore * 0.6 + targetRating * 0.4;
  const updatedRating = Math.max(5, Math.min(98, Number(blended.toFixed(1))));

  let interestUsd = 0;
  let principalRepaidUsd = 0;

  for (const loan of company.loans) {
    if (loan.remainingUsd <= 0) continue;
    const annualPct = getEffectiveLoanAnnualRatePct(loan, baseRatePct, updatedRating, company);
    const quarterlyRate = annualPct / 100 / 4;
    const interest = Math.round(loan.remainingUsd * quarterlyRate);
    interestUsd += interest;

    let principal = 0;
    if (loan.quartersRemaining <= 1) {
      principal = Math.round(loan.remainingUsd);
    } else {
      const linearPrincipal = Math.round(loan.remainingUsd / loan.quartersRemaining);
      const amortizedPrincipal = Math.max(0, Math.round(loan.quarterlyPaymentUsd - interest));
      principal = Math.min(
        Math.round(loan.remainingUsd),
        Math.max(linearPrincipal, amortizedPrincipal)
      );
    }
    principalRepaidUsd += principal;
  }

  return {
    interestUsd: Math.round(interestUsd),
    principalRepaidUsd: Math.round(principalRepaidUsd),
    updatedRating,
  };
}

export function finalizeQuarterFinances(
  company: CompanyState,
  params: QuarterFinanceParams
): IncomeStatement {
  const rdExpenseUsd = Math.round(Math.max(0, company.rdBudgetUsd));
  const marketingExpenseUsd = Math.round(
    Math.max(0, company.marketingBudgetUsd) + Math.max(0, params.extraMarketingExpenseUsd ?? 0)
  );
  const managerSalariesUsd = Math.round(
    params.managerSalariesUsd ?? computeManagerSalariesUsd(company)
  );
  const staffWagesUsd = Math.round(Math.max(0, params.staffWagesUsd ?? 0));
  const dealerNetworkCostsUsd = Math.round(Math.max(0, params.dealerNetworkCostsUsd ?? 0));
  const warrantyCostsUsd = Math.round(Math.max(0, params.warrantyCostsUsd ?? 0));
  const inventoryHoldingUsd = Math.round(
    params.inventoryHoldingUsd ?? computeInventoryHoldingUsd(company)
  );

  const { interestUsd, updatedRating } = calculateInterestAndCreditRating(
    company,
    params.baseRatePct
  );
  company.creditRatingScore = updatedRating;

  // Apply loan principal payments and update remaining loan balances
  let actualPrincipalRepaid = 0;
  const remainingLoans: LoanRecord[] = [];
  for (const loan of company.loans) {
    if (loan.remainingUsd <= 0) continue;
    const annualPct = getEffectiveLoanAnnualRatePct(loan, params.baseRatePct, updatedRating, company);
    const interest = Math.round(loan.remainingUsd * (annualPct / 100 / 4));
    let principal: number;
    if (loan.quartersRemaining <= 1) {
      principal = Math.round(loan.remainingUsd);
    } else {
      const linearPrincipal = Math.round(loan.remainingUsd / loan.quartersRemaining);
      const amortizedPrincipal = Math.max(0, Math.round(loan.quarterlyPaymentUsd - interest));
      principal = Math.min(
        Math.round(loan.remainingUsd),
        Math.max(linearPrincipal, amortizedPrincipal)
      );
    }
    actualPrincipalRepaid += principal;

    const nextRemaining = Math.round(loan.remainingUsd - principal);
    const nextQuarters = Math.max(0, loan.quartersRemaining - 1);
    if (nextRemaining > 0 && nextQuarters > 0) {
      remainingLoans.push({
        ...loan,
        annualRatePct: loan.type === 'bank_loan' ? annualPct : loan.annualRatePct,
        remainingUsd: nextRemaining,
        quartersRemaining: nextQuarters,
      });
    }
  }
  company.loans = remainingLoans;

  const workforceCostsUsd = Math.round(Math.max(0, params.workforceCostsUsd ?? 0));
  const { carFinance } = params;
  const carFinanceNetUsd = carFinance
    ? carFinance.interestUsd - carFinance.lossesUsd - carFinance.feesUsd
    : 0;

  const operatingProfit =
    params.revenueUsd -
    params.cogsUsd -
    params.logisticsAndTariffsUsd -
    params.factoryFixedUsd -
    rdExpenseUsd -
    marketingExpenseUsd -
    managerSalariesUsd -
    staffWagesUsd -
    dealerNetworkCostsUsd -
    warrantyCostsUsd -
    inventoryHoldingUsd -
    workforceCostsUsd -
    params.penaltiesAndRecallsUsd +
    params.licenseNetUsd +
    carFinanceNetUsd -
    interestUsd;

  const taxExpenseUsd =
    operatingProfit > 0 ? Math.round(operatingProfit * (Math.max(0, params.taxRatePct) / 100)) : 0;

  const netProfitUsd = Math.round(operatingProfit - taxExpenseUsd + params.eventCashDeltaUsd);

  company.cashUsd = Math.round(
    company.cashUsd +
      netProfitUsd -
      actualPrincipalRepaid -
      (carFinance?.receivablesChangeUsd ?? 0)
  );

  let overdraftUsd = 0;
  if (company.cashUsd < 0) {
    const shortfall = Math.abs(company.cashUsd);
    overdraftUsd = shortfall;
    const punitiveRate = Math.max(22, Number((params.baseRatePct + 16).toFixed(2)));
    const termQuarters = 4;
    const quarterlyPaymentUsd = Math.ceil((shortfall * (1 + punitiveRate / 100 / 2)) / termQuarters);

    const qTag = params.quarterIndex ?? company.insolvencyQuarters + 1;
    company.loans.push({
      id: `overdraft_${company.id}_q${qTag}_${company.loans.length}`,
      type: 'emergency_overdraft',
      principalUsd: shortfall,
      remainingUsd: shortfall,
      annualRatePct: punitiveRate,
      quartersRemaining: termQuarters,
      quarterlyPaymentUsd,
    });
    company.cashUsd = 0;
    company.insolvencyQuarters += 1;
  } else {
    const stillHasOverdraft = company.loans.some(
      (l) => l.type === 'emergency_overdraft' && l.remainingUsd > 0
    );
    if (!stillHasOverdraft && company.cashUsd > 0) {
      company.insolvencyQuarters = 0;
    } else if (stillHasOverdraft && netProfitUsd > 0 && company.cashUsd >= 5000) {
      company.insolvencyQuarters = Math.max(0, company.insolvencyQuarters - 1);
    }
  }

  company.lastQuarterProfitUsd = netProfitUsd;

  return {
    revenueUsd: Math.round(params.revenueUsd),
    cogsUsd: Math.round(params.cogsUsd),
    logisticsAndTariffsUsd: Math.round(params.logisticsAndTariffsUsd),
    factoryFixedCostsUsd: Math.round(params.factoryFixedUsd),
    rdExpenseUsd,
    marketingExpenseUsd,
    managerSalariesUsd,
    staffWagesUsd,
    dealerNetworkCostsUsd,
    warrantyCostsUsd,
    inventoryHoldingUsd,
    ...(workforceCostsUsd ? { workforceCostsUsd } : {}),
    ...(carFinance?.interestUsd ? { carLoanInterestUsd: carFinance.interestUsd } : {}),
    ...(carFinance?.lossesUsd ? { carLoanLossesUsd: carFinance.lossesUsd } : {}),
    ...(carFinance?.feesUsd ? { carLoanFeesUsd: carFinance.feesUsd } : {}),
    ...(carFinance?.receivablesChangeUsd
      ? { carLoansChangeUsd: carFinance.receivablesChangeUsd }
      : {}),
    penaltiesAndRecallsUsd: Math.round(params.penaltiesAndRecallsUsd),
    licenseNetUsd: Math.round(params.licenseNetUsd),
    interestExpenseUsd: Math.round(interestUsd),
    taxExpenseUsd,
    eventCashDeltaUsd: Math.round(params.eventCashDeltaUsd),
    netProfitUsd,
    endingCashUsd: company.cashUsd,
    loanPrincipalRepaidUsd: Math.round(actualPrincipalRepaid),
    overdraftUsd: Math.round(overdraftUsd),
  };
}
