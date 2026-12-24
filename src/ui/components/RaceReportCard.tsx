import React from 'react';
import { Flag } from 'lucide-react';
import { RACE_EFFORTS, RACE_KINDS } from '../../engine/modules/motorsport';
import type { RaceReport } from '../../engine/types/gameState';
import { formatCurrency } from './UiPrimitives';

const TOP_PLACES = 3;

/** Result of a race: the first three and the player's own car */
export const RaceReportCard: React.FC<{ report: RaceReport }> = ({ report }) => {
  const { player } = report;
  const rows = report.classification.filter(
    (entry, index) => (entry.rank !== null && index < TOP_PLACES) || entry.isPlayer
  );
  const starters = report.classification.length;
  const finishers = report.classification.filter((entry) => entry.rank !== null).length;
  return (
    <article className="font-ui rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3">
      <h4 className="font-display flex items-center gap-1.5 text-sm font-bold leading-tight text-[var(--text-primary)]">
        <Flag className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
        <span>
          {report.name} {report.year}
        </span>
      </h4>
      <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
        {RACE_KINDS[report.kind].label}, {starters} Starter, {finishers} im Ziel. {report.headline}.
      </p>
      {player && (
        <p className="mt-1.5 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
          {player.summary}{' '}
          <span className="font-normal text-[var(--text-secondary)]">
            Einsatz: {RACE_EFFORTS[player.effort].label}
            {player.prizeUsd > 0 && `, Preisgeld ${formatCurrency(player.prizeUsd)}`}
            {player.skillPoints > 0 &&
              `, ${player.skillPoints} ${player.skillPoints === 1 ? 'Kompetenzpunkt' : 'Kompetenzpunkte'}`}
            .
          </span>
        </p>
      )}
      <ol className="mt-2 flex flex-col gap-1">
        {rows.map((entry) => (
          <li
            key={entry.companyId}
            className={`flex items-baseline gap-2 rounded-[var(--radius-control)] px-2 py-1 text-xs ${
              entry.isPlayer
                ? 'bg-[var(--accent-soft)] font-bold text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            <span className="font-mono-num w-8 shrink-0">
              {entry.rank === null ? 'aus' : `${entry.rank}.`}
            </span>
            <span className="min-w-0 flex-1 leading-snug">
              {entry.modelName}
              <span className="block text-[11px] font-normal">{entry.companyName}</span>
            </span>
          </li>
        ))}
      </ol>
    </article>
  );
};
