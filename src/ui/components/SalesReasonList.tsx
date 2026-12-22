import React from 'react';
import { ArrowRight } from 'lucide-react';
import { REGION_MAP } from '../../data/index';
import type { GameState } from '../../engine/types/gameState';
import type { QuarterReport } from '../../engine/types/report';
import { resolveRegionName } from '../../storage/namePackService';
import { useNamePackStore } from '../../store/useNamePackStore';
import { goToTarget } from '../lib/navigation';
import { explainModelSales } from '../lib/salesReasons';
import { formatCurrency } from './UiPrimitives';

export interface SalesReasonListProps {
  report: QuarterReport;
  state: GameState;
}

/** Per model: how many wanted it, how many got it, why, and the button to the matching setting */
export const SalesReasonList: React.FC<SalesReasonListProps> = ({ report, state }) => {
  const activePack = useNamePackStore((s) => s.activePack);
  const nameRegion = (id: string) =>
    resolveRegionName(id, activePack, REGION_MAP.get(id)?.defaultName ?? id);

  return (
    <div className="flex flex-col gap-2">
      {report.modelSummaries.map((summary) => {
        const reason = explainModelSales(summary, state, nameRegion);
        if (!reason && summary.unitsSold === 0 && summary.unitsProduced === 0) return null;
        return (
          <div
            key={summary.modelId}
            className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
          >
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display min-w-0 text-sm font-bold text-[var(--text-primary)] [overflow-wrap:anywhere]">
                {summary.modelName}
              </span>
              <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--text-primary)]">
                {formatCurrency(summary.grossProfitUsd, { signed: true })}
              </span>
            </div>
            <p className="font-ui mt-0.5 text-[13px] leading-snug text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">
                {reason?.headline ?? `${summary.unitsSold} verkauft`}.
              </strong>{' '}
              {reason?.reason}
            </p>
            {reason && (
              <button
                type="button"
                onClick={() => goToTarget(reason.action.target)}
                className={`era-btn mt-2 min-h-[40px] px-3 text-xs ${
                  reason.isProblem ? 'era-btn-primary' : 'era-btn-secondary'
                }`}
              >
                <span>{reason.action.label}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
