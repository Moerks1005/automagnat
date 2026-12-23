import React from 'react';
import {
  BANK_CREDIT_FROM_YEAR,
  CREDIT_TERMS,
  FINANCE_COMPANY_COST_USD,
  MAX_CASH_SHARE,
  OWN_FINANCE_FROM_YEAR,
  computeCreditDemandShare,
  computeCreditUtility,
  computeDefaultRate,
  getCarFinance,
  isFinanceModeAvailable,
  sumReceivablesUsd,
} from '../../engine/modules/carFinance';
import type { CarFinanceMode, CarFinancePolicy, CreditTerms } from '../../engine/types/gameState';
import { useGameStore } from '../../store/useGameStore';
import { findPlanned, planCommand } from '../lib/planCommand';
import { OptionRow } from './OptionRow';
import { Term } from './Term';
import { EraCard, SegmentedTabs, SliderField, StatPill, formatCurrency } from './UiPrimitives';

const TERMS: CreditTerms[] = ['strict', 'usual', 'easy'];
const LIMIT_STEP_USD = 25000;
const CRISIS_DEMAND = 0.45;

const formatPct = (share: number): string =>
  `${(share * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`;

function isSamePolicy(a: CarFinancePolicy, b: CarFinancePolicy): boolean {
  if (a.mode !== b.mode) return false;
  return a.mode !== 'own' || (a.terms === b.terms && a.limitUsd === b.limitUsd);
}

export interface CarFinancePanelProps {
  regionId: string;
  regionName: string;
}

/** Whether buyers may pay in instalments, and who carries the risk */
export const CarFinancePanel: React.FC<CarFinancePanelProps> = ({ regionId, regionName }) => {
  const gameState = useGameStore((s) => s.gameState);
  const lastReport = useGameStore((s) => s.lastReport);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  if (!gameState) return null;

  const { playerCompany: company, date } = gameState;
  const saved = getCarFinance(company);
  const policy = findPlanned(pendingCommands, 'setCarFinance')?.payload ?? saved;
  const setPolicy = (patch: Partial<CarFinancePolicy>) => {
    const next = { ...policy, ...patch };
    planCommand(
      'setCarFinance',
      isSamePolicy(next, saved) ? null : { type: 'setCarFinance', payload: next }
    );
  };

  const demandShare = computeCreditDemandShare(regionId, date.year);
  const isFounded = Boolean(company.carLoans);
  const owedUsd = sumReceivablesUsd(company);
  const terms = CREDIT_TERMS[policy.terms];
  const fs = lastReport?.financialSummary;
  const lastEarnedUsd =
    (fs?.carLoanInterestUsd ?? 0) - (fs?.carLoanLossesUsd ?? 0) - (fs?.carLoanFeesUsd ?? 0);
  const maxLimitUsd = Math.max(
    500000,
    Math.ceil((company.cashUsd * 1.5) / LIMIT_STEP_USD) * LIMIT_STEP_USD,
    policy.limitUsd
  );

  const interestGain = (mode: CarFinanceMode) =>
    Math.exp(computeCreditUtility({ ...policy, mode }, regionId, 'family', date.year)) - 1;
  const options: Array<{ mode: CarFinanceMode; title: string; detail: string; description: string }> =
    [
      {
        mode: 'none',
        title: 'Nur Barzahlung',
        detail: 'Kein Risiko, keine Kosten',
        description: 'Käufer zahlen den ganzen Preis bei der Übergabe.',
      },
      {
        mode: 'bank',
        title: 'Partnerbank',
        detail: isFinanceModeAvailable('bank', date.year)
          ? 'Gebühr 2,5 % der verliehenen Summe, kein Risiko'
          : `Ab ${BANK_CREDIT_FROM_YEAR} möglich`,
        description:
          'Die Bank zahlt Ihnen das Auto sofort und trägt alle Ausfälle. Sie nimmt aber nur sichere Kunden.',
      },
      {
        mode: 'own',
        title: 'Eigene Finanzgesellschaft',
        detail: !isFinanceModeAvailable('own', date.year)
          ? `Ab ${OWN_FINANCE_FROM_YEAR} möglich`
          : isFounded
            ? 'Zinsen für Sie, Ausfälle auch'
            : `Gründung einmalig ${formatCurrency(FINANCE_COMPANY_COST_USD)}, Zinsen für Sie, Ausfälle auch`,
        description:
          'Sie verleihen das Geld selbst. Ihre Kasse sinkt zuerst und füllt sich mit den Raten. In einer Krise zahlen viele nicht mehr.',
      },
    ];

  return (
    <EraCard>
      <div className="flex flex-col gap-3">
        <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
          {demandShare < 0.01
            ? `In ${regionName} fragt noch kaum jemand nach Ratenzahlung.`
            : `In ${regionName} möchten etwa ${Math.round(demandShare * 100)} % der Käufer in Raten zahlen.`}{' '}
          Ihre Wahl gilt für alle Regionen.
        </p>

        <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Ratenkauf">
          {options.map(({ mode, title, detail, description }) => {
            const gain = Math.round(interestGain(mode) * 100);
            return (
              <OptionRow
                key={mode}
                selected={policy.mode === mode}
                disabled={!isFinanceModeAvailable(mode, date.year)}
                onSelect={() => setPolicy({ mode })}
                title={title}
                value={mode !== 'none' && gain > 0 ? `+${gain} % Interesse` : ''}
                detail={detail}
                description={policy.mode === mode ? description : undefined}
              />
            );
          })}
        </div>

        {policy.mode === 'own' && (
          <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-col gap-1.5">
              <h4 className="font-ui text-sm font-semibold text-[var(--text-primary)]">
                Bedingungen
              </h4>
              <SegmentedTabs
                size="sm"
                value={policy.terms}
                onChange={(next) => setPolicy({ terms: next })}
                options={TERMS.map((id) => ({ value: id, label: CREDIT_TERMS[id].label }))}
              />
              <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                Anzahlung {formatPct(terms.downPayment)}, Rest in {terms.quarters} Quartalen zu{' '}
                {terms.annualRatePct} % Zinsen im Jahr. Pro Quartal fallen etwa{' '}
                {formatPct(computeDefaultRate(policy.terms, 1))} der Raten aus, in einer schweren
                Krise {formatPct(computeDefaultRate(policy.terms, CRISIS_DEMAND))}.
              </p>
            </div>
            <SliderField
              label="Höchstens verleihen"
              value={policy.limitUsd}
              min={0}
              max={maxLimitUsd}
              step={LIMIT_STEP_USD}
              onChange={(limitUsd) => setPolicy({ limitUsd })}
              formatValue={(v) => formatCurrency(v)}
            />
            <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
              Pro Quartal geht höchstens {formatPct(MAX_CASH_SHARE)} Ihrer Kasse in neue Raten.
              Verträge darüber hinaus kauft eine Bank mit 6 % Abschlag.
            </p>
          </div>
        )}

        {(owedUsd > 0 || lastEarnedUsd !== 0) && (
          <div className="grid grid-cols-2 gap-2">
            <StatPill
              label={<Term id="receivables" />}
              value={formatCurrency(owedUsd, { compact: true })}
            />
            <StatPill
              label="Zinsen minus Kosten"
              value={formatCurrency(lastEarnedUsd, { compact: true, signed: true })}
              tone={lastEarnedUsd >= 0 ? 'good' : 'bad'}
            />
          </div>
        )}
      </div>
    </EraCard>
  );
};
