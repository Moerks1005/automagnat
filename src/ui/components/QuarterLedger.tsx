import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { QuarterReport } from '../../engine/types/report';
import {
  buildCashSteps,
  buildLedgerRows,
  explainQuarterResult,
  type CashStep,
} from '../lib/quarterResult';
import { formatCurrency } from './UiPrimitives';

function amountColor(amountUsd: number): string {
  if (Math.round(amountUsd) === 0) return 'text-[var(--text-muted)]';
  return amountUsd > 0 ? 'text-[var(--status-green-text)]' : 'text-[var(--text-primary)]';
}

const TotalLine: React.FC<{ label: string; amountUsd: number; signed?: boolean }> = ({
  label,
  amountUsd,
  signed = false,
}) => (
  <div className="flex items-center justify-between gap-2 py-2 font-bold">
    <span className="font-ui text-sm text-[var(--text-primary)]">{label}</span>
    <span
      className={`font-mono-num text-sm ${
        !signed
          ? 'text-[var(--text-primary)]'
          : amountUsd >= 0
            ? 'text-[var(--status-green-text)]'
            : 'text-[var(--status-red-text)]'
      }`}
    >
      {formatCurrency(amountUsd, { signed })}
    </span>
  </div>
);

const CashSteps: React.FC<{ report: QuarterReport; steps: CashStep[] }> = ({ report, steps }) => (
  <div className="divide-y divide-[var(--border-subtle)] text-xs">
    <TotalLine label="Kasse vorher" amountUsd={report.startingCashUsd ?? 0} />
    {steps.map((step, index) => (
      <div key={`${step.label}-${index}`} className="flex items-center justify-between gap-2 py-2">
        <span className="font-ui min-w-0 text-[var(--text-secondary)] [overflow-wrap:anywhere]">
          {step.label}
        </span>
        <span className={`font-mono-num shrink-0 font-semibold ${amountColor(step.amountUsd)}`}>
          {formatCurrency(step.amountUsd, { signed: true })}
        </span>
      </div>
    ))}
    <TotalLine label="Kasse jetzt" amountUsd={report.financialSummary.endingCashUsd} />
  </div>
);

/** All income and expenses; a tap on a line explains it and compares it with the quarter before */
export const QuarterLedger: React.FC<{ report: QuarterReport }> = ({ report }) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const steps = buildCashSteps(report);

  return (
    <div className="flex flex-col gap-3">
      <p className="font-ui text-xs text-[var(--text-muted)]">
        Tippen Sie auf eine Zeile, um zu sehen, was dahintersteckt.
      </p>
      <div className="divide-y divide-[var(--border-subtle)] text-xs">
        {buildLedgerRows(report).map((row) => {
          const isOpen = openKey === row.key;
          return (
            <div key={row.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenKey(isOpen ? null : row.key)}
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-2 py-1.5 text-left"
              >
                <span className="font-ui flex min-w-0 items-center gap-1.5 text-[var(--text-secondary)]">
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] transition-transform ${isOpen ? '' : '-rotate-90'}`}
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{row.label}</span>
                </span>
                <span className={`font-mono-num shrink-0 font-semibold ${amountColor(row.amountUsd)}`}>
                  {formatCurrency(row.amountUsd, { signed: true })}
                </span>
              </button>
              {isOpen && (
                <p className="font-ui pb-2.5 pl-5 text-[13px] leading-snug text-[var(--text-secondary)]">
                  {row.explanation}
                  {row.previousUsd !== null &&
                    ` Im Quartal davor: ${formatCurrency(row.previousUsd, { signed: true })}.`}
                </p>
              )}
            </div>
          );
        })}
        <TotalLine label="Ergebnis" amountUsd={report.financialSummary.netProfitUsd} signed />
      </div>

      {steps && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-1">
          <CashSteps report={report} steps={steps} />
        </div>
      )}
    </div>
  );
};

/** Shown at the top of the report whenever the result or the cash went down */
export const LossExplanation: React.FC<{ report: QuarterReport }> = ({ report }) => {
  const { netProfitUsd, endingCashUsd } = report.financialSummary;
  const cashFell = report.startingCashUsd !== undefined && endingCashUsd < report.startingCashUsd;
  if (netProfitUsd >= 0 && !cashFell) return null;

  const { headline, withoutOneOffsUsd, causes, notes, cashDiffers } = explainQuarterResult(report);
  const steps = cashDiffers ? buildCashSteps(report) : null;

  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--status-red-border)] bg-[var(--bg-surface)] p-3">
      <h4 className="font-display text-base font-bold text-[var(--text-primary)]">{headline}</h4>
      {netProfitUsd < 0 && (
        <>
          {causes.length > 0 && (
            <ul className="mt-1.5 divide-y divide-[var(--border-subtle)]">
              {causes.map((cause, index) => (
                <li
                  key={`${cause.label}-${index}`}
                  className="flex items-center justify-between gap-3 py-2 text-[13px]"
                >
                  <span className="font-ui min-w-0 leading-snug text-[var(--text-secondary)] [overflow-wrap:anywhere]">
                    {cause.label}
                  </span>
                  <span className="font-mono-num shrink-0 font-bold text-[var(--status-red-text)]">
                    {formatCurrency(cause.amountUsd, { signed: true })}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {withoutOneOffsUsd !== null && (
            <p className="font-ui mt-1.5 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
              Ohne einmalige Posten wäre das Ergebnis{' '}
              {formatCurrency(withoutOneOffsUsd, { signed: true })} gewesen.
            </p>
          )}
          {notes.map((note) => (
            <p
              key={note}
              className="font-ui mt-1.5 text-[13px] leading-snug text-[var(--text-secondary)]"
            >
              {note}
            </p>
          ))}
        </>
      )}
      {steps && (
        <div className="mt-2 border-t border-[var(--border-subtle)]">
          <CashSteps report={report} steps={steps} />
        </div>
      )}
    </section>
  );
};
