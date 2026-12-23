import type { IncomeStatement, OneOffPayment, QuarterReport } from '../../engine/types/report';

export interface LedgerRow {
  key: string;
  label: string;
  /** Positive = money in, negative = money out */
  amountUsd: number;
  /** Same row one quarter earlier, null when unknown or not comparable */
  previousUsd: number | null;
  explanation: string;
}

export interface ResultCause {
  label: string;
  /** Effect on the result, negative = made it worse */
  amountUsd: number;
}

export interface ResultExplanation {
  headline: string;
  /** Result without the one-off costs, null when there were none */
  withoutOneOffsUsd: number | null;
  causes: ResultCause[];
  notes: string[];
  /** True when the cash moved differently from the result */
  cashDiffers: boolean;
}

export interface CashStep {
  label: string;
  amountUsd: number;
}

const usd = (value: number): string => `$${Math.abs(Math.round(value)).toLocaleString('de-DE')}`;
const count = (value: number): string => Math.round(value).toLocaleString('de-DE');
const cars = (value: number): string => (Math.round(value) === 1 ? '1 Auto' : `${count(value)} Autos`);

interface RowDefinition {
  key: string;
  label: string;
  amount: (fs: IncomeStatement) => number;
  explanation: (report: QuarterReport) => string;
}

const ROWS: RowDefinition[] = [
  {
    key: 'revenue',
    label: 'Einnahmen aus Verkäufen',
    amount: (fs) => fs.revenueUsd,
    explanation: (r) =>
      r.unitsSold > 0
        ? `${cars(r.unitsSold)} verkauft, im Schnitt für ${usd(r.financialSummary.revenueUsd / r.unitsSold)}.`
        : 'In diesem Quartal wurde kein Auto verkauft.',
  },
  {
    key: 'cogs',
    label: 'Herstellung der gebauten Autos',
    amount: (fs) => -fs.cogsUsd,
    explanation: (r) =>
      r.unitsProduced > 0
        ? `${cars(r.unitsProduced)} gebaut, im Schnitt für ${usd(r.financialSummary.cogsUsd / r.unitsProduced)}. Bezahlt wird beim Bauen, auch wenn ein Auto erst später verkauft wird.`
        : 'Material und Arbeit für Zusatzausstattung verkaufter Autos.',
  },
  {
    key: 'logistics',
    label: 'Transport und Zölle',
    amount: (fs) => -fs.logisticsAndTariffsUsd,
    explanation: () =>
      'Fällt an, sobald gebaute Autos in die Regionen geliefert werden. Lieferungen ins Ausland kosten zusätzlich Zoll.',
  },
  {
    key: 'plants',
    label: 'Fixkosten der Werke',
    amount: (fs) => -fs.factoryFixedCostsUsd,
    explanation: () =>
      'Jedes fertige Werk kostet das jedes Quartal, auch bei Umrüstung oder Stillstand.',
  },
  {
    key: 'rd',
    label: 'Entwicklung',
    amount: (fs) => -fs.rdExpenseUsd,
    explanation: () => 'Ihr eingestelltes Entwicklungsgeld pro Quartal. Sie ändern es unter Konzern, Finanzen.',
  },
  {
    key: 'marketing',
    label: 'Werbung',
    amount: (fs) => -fs.marketingExpenseUsd,
    explanation: () => 'Ihr eingestelltes Werbegeld plus alle laufenden Kampagnen.',
  },
  {
    key: 'managers',
    label: 'Gehälter der Abteilungsleiter',
    amount: (fs) => -fs.managerSalariesUsd,
    explanation: () => 'Festes Gehalt für jede besetzte Leitungsstelle.',
  },
  {
    key: 'staff',
    label: 'Löhne der Fachkräfte',
    amount: (fs) => -(fs.staffWagesUsd ?? 0),
    explanation: () => 'Laufender Lohn. Besser ausgebildete Fachkräfte kosten jedes Quartal mehr.',
  },
  {
    key: 'crew',
    label: 'Anlernen und Sozialleistungen',
    amount: (fs) => -(fs.workforceCostsUsd ?? 0),
    explanation: () =>
      'Neue Arbeiter anlernen, dazu Kantine und Wohnungen. Die Löhne selbst stecken in der Herstellung.',
  },
  {
    key: 'dealers',
    label: 'Händlernetz',
    amount: (fs) => -(fs.dealerNetworkCostsUsd ?? 0),
    explanation: () => 'Laufende Kosten aller Händler und Werkstätten in allen Regionen.',
  },
  {
    key: 'warranty',
    label: 'Garantiefälle',
    amount: (fs) => -(fs.warrantyCostsUsd ?? 0),
    explanation: () =>
      'Reparaturen an bereits verkauften Autos. Weniger zuverlässige Autos kosten hier mehr.',
  },
  {
    key: 'inventory',
    label: 'Lager und Wertverlust',
    amount: (fs) => -fs.inventoryHoldingUsd,
    explanation: () =>
      'Kosten für unverkaufte Autos. Stehen sie länger als ein Jahr, verdoppeln sich die Kosten.',
  },
  {
    key: 'penalties',
    label: 'Strafen und Rückrufe',
    amount: (fs) => -fs.penaltiesAndRecallsUsd,
    explanation: () => 'Rückrufe, Skandale und Abgaben für Autos, die ein Gesetz nicht erfüllen.',
  },
  {
    key: 'patents',
    label: 'Patentgebühren',
    amount: (fs) => fs.licenseNetUsd,
    explanation: () => 'Einnahmen aus eigenen Patenten minus Gebühren für fremde Patente.',
  },
  {
    key: 'carLoanInterest',
    label: 'Zinsen aus Ratenkäufen',
    amount: (fs) => fs.carLoanInterestUsd ?? 0,
    explanation: () => 'Zahlen Käufer, die ihr Auto bei Ihnen abstottern.',
  },
  {
    key: 'carLoanLosses',
    label: 'Ausgefallene Raten',
    amount: (fs) => -(fs.carLoanLossesUsd ?? 0),
    explanation: () =>
      'Käufer, die nicht mehr zahlen. Der Erlös aus den zurückgeholten Autos ist schon abgezogen.',
  },
  {
    key: 'carLoanFees',
    label: 'Gebühren für Ratenkäufe',
    amount: (fs) => -(fs.carLoanFeesUsd ?? 0),
    explanation: () => 'Gebühren der Bank und Verwaltung der Verträge.',
  },
  {
    key: 'interest',
    label: 'Kreditzinsen',
    amount: (fs) => -fs.interestExpenseUsd,
    explanation: () => 'Nur die Zinsen. Die Tilgung steht unten bei der Kasse.',
  },
  {
    key: 'tax',
    label: 'Steuern',
    amount: (fs) => -fs.taxExpenseUsd,
    explanation: () =>
      '18 % auf den Gewinn vor einmaligen Ausgaben. Deshalb können Steuern auch in einem Verlustquartal anfallen.',
  },
];

/** One-off payments of the result; whatever has no name of its own is shown as a remainder */
export function getResultOneOffs(report: QuarterReport): OneOffPayment[] {
  const named = (report.oneOffPayments ?? []).filter((p) => p.inResult);
  const rest =
    report.financialSummary.eventCashDeltaUsd - named.reduce((sum, p) => sum + p.amountUsd, 0);
  if (Math.abs(rest) < 1) return named;
  return [
    ...named,
    {
      label: named.length > 0 ? 'Weitere einmalige Posten' : 'Kompetenzen, Fachkräfte und Lizenzen',
      amountUsd: rest,
      inResult: true,
    },
  ];
}

export function buildLedgerRows(report: QuarterReport): LedgerRow[] {
  const fs = report.financialSummary;
  const previous = report.previousQuarter?.financialSummary;
  const rows = ROWS.map((def) => ({
    key: def.key,
    label: def.label,
    amountUsd: def.amount(fs),
    previousUsd: previous ? def.amount(previous) : null,
    explanation: def.explanation(report),
  })).filter(
    (row) => row.key === 'revenue' || Math.round(row.amountUsd) !== 0 || Boolean(row.previousUsd)
  );
  const oneOffs = getResultOneOffs(report).map((payment, index) => ({
    key: `oneoff-${index}`,
    label: payment.label,
    amountUsd: payment.amountUsd,
    previousUsd: null,
    explanation:
      payment.explanation ??
      'Einmalig durch Ihre Entscheidung. Kommt nächstes Quartal nicht wieder.',
  }));
  return [...rows, ...oneOffs];
}

/** From the cash before the quarter to the cash after it, or null for reports of older versions */
export function buildCashSteps(report: QuarterReport): CashStep[] | null {
  if (report.startingCashUsd === undefined) return null;
  const fs = report.financialSummary;
  const steps: CashStep[] = [
    { label: fs.netProfitUsd < 0 ? 'Verlust' : 'Gewinn', amountUsd: fs.netProfitUsd },
    ...(report.oneOffPayments ?? [])
      .filter((p) => !p.inResult)
      .map((p) => ({ label: p.label, amountUsd: p.amountUsd })),
    {
      label:
        (fs.carLoansChangeUsd ?? 0) > 0
          ? 'Noch nicht bezahlt: neue Raten'
          : 'Raten von Käufern eingegangen',
      amountUsd: -(fs.carLoansChangeUsd ?? 0),
    },
    { label: 'Tilgung laufender Kredite', amountUsd: -(fs.loanPrincipalRepaidUsd ?? 0) },
    { label: 'Notkredit der Bank', amountUsd: fs.overdraftUsd ?? 0 },
  ];
  return steps.filter((step) => Math.round(step.amountUsd) !== 0);
}

function explainUnitEconomics(report: QuarterReport): string | null {
  const fs = report.financialSummary;
  if (report.unitsSold <= 0 || report.unitsProduced <= 0) return null;
  const marginUsd =
    fs.revenueUsd / report.unitsSold -
    (fs.cogsUsd + fs.logisticsAndTariffsUsd) / report.unitsProduced;
  const runningUsd =
    fs.factoryFixedCostsUsd +
    fs.rdExpenseUsd +
    fs.marketingExpenseUsd +
    fs.managerSalariesUsd +
    (fs.staffWagesUsd ?? 0) +
    (fs.workforceCostsUsd ?? 0) +
    (fs.carLoanLossesUsd ?? 0) +
    (fs.carLoanFeesUsd ?? 0) -
    (fs.carLoanInterestUsd ?? 0) +
    (fs.dealerNetworkCostsUsd ?? 0) +
    (fs.warrantyCostsUsd ?? 0) +
    fs.inventoryHoldingUsd +
    fs.interestExpenseUsd;
  if (marginUsd <= 0) {
    return `Jedes Auto kostet ${usd(marginUsd)} mehr, als es einbringt. Erhöhen Sie den Preis oder senken Sie die Stückkosten.`;
  }
  const breakEvenUnits = Math.ceil(runningUsd / marginUsd);
  // With a comfortable margin the loss has other causes, and this would only distract
  if (report.unitsSold > breakEvenUnits * 1.1) return null;
  return `Pro Auto bleiben nach Herstellung und Transport ${usd(marginUsd)} übrig. Um die laufenden Kosten von ${usd(runningUsd)} zu decken, müssen Sie ${cars(breakEvenUnits)} im Quartal verkaufen. Es waren ${count(report.unitsSold)}.`;
}

/** Why the quarter ended as it did: one-off costs first, then what got worse since last quarter */
export function explainQuarterResult(report: QuarterReport): ResultExplanation {
  const fs = report.financialSummary;
  const oneOffs = getResultOneOffs(report);
  const oneOffSum = oneOffs.reduce((sum, p) => sum + p.amountUsd, 0);
  const isLoss = fs.netProfitUsd < 0;
  const causes: ResultCause[] = oneOffs
    .filter((p) => !isLoss || p.amountUsd < 0)
    .map((p) => ({ label: p.label, amountUsd: p.amountUsd }));

  const previous = report.previousQuarter;
  if (previous) {
    const relevant = Math.max(500, Math.abs(fs.revenueUsd) * 0.02);
    const change = (row: LedgerRow) => row.amountUsd - (row.previousUsd ?? 0);
    const worse = buildLedgerRows(report)
      // More cars sold and built move together, so revenue and production are judged as a pair
      .filter((row) => row.previousUsd !== null && !['revenue', 'cogs', 'tax'].includes(row.key))
      .map((row) => ({ label: `${row.label}: mehr als im Vorquartal`, amountUsd: change(row) }));
    const prevFs = previous.financialSummary;
    worse.push({
      label: 'Verkäufe minus Herstellung: weniger als im Vorquartal',
      amountUsd: fs.revenueUsd - fs.cogsUsd - (prevFs.revenueUsd - prevFs.cogsUsd),
    });
    causes.push(
      ...worse
        .filter((c) => c.amountUsd <= -relevant)
        .sort((a, b) => a.amountUsd - b.amountUsd)
        .slice(0, 3)
    );
  }

  const notes: string[] = [];
  const unsold = report.unitsProduced - report.unitsSold;
  if (unsold > Math.max(3, report.unitsProduced * 0.05)) {
    notes.push(
      `Sie haben ${cars(unsold)} mehr gebaut als verkauft. Das hat ${usd((fs.cogsUsd / report.unitsProduced) * unsold)} gekostet und bringt erst Geld, wenn diese Autos verkauft sind.`
    );
  }
  const unitEconomics = isLoss ? explainUnitEconomics(report) : null;
  if (unitEconomics) notes.push(unitEconomics);

  const cashChangeUsd =
    report.startingCashUsd === undefined
      ? fs.netProfitUsd
      : fs.endingCashUsd - report.startingCashUsd;
  return {
    headline: isLoss
      ? `Warum Sie ${usd(fs.netProfitUsd)} Verlust gemacht haben`
      : 'Warum die Kasse trotz Gewinn gesunken ist',
    withoutOneOffsUsd: Math.abs(oneOffSum) >= 1 ? fs.netProfitUsd - oneOffSum : null,
    causes,
    notes,
    cashDiffers: Math.abs(cashChangeUsd - fs.netProfitUsd) >= 1,
  };
}
