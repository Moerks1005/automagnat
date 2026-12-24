import React from 'react';
import {
  DEMAND_MISJUDGEMENT,
  PRICE_MISJUDGEMENT,
  computeJudgementSpread,
  computePerkFactor,
} from '../../engine/modules/managerSkill';
import type { ManagerArchetype } from '../../engine/types/dataSchemas';

function rateSkill(skill: number): string {
  if (skill >= 80) return 'hervorragend';
  if (skill >= 60) return 'gut';
  return skill >= 40 ? 'ordentlich' : 'schwach';
}

function formatPct(value: number): string {
  return value.toLocaleString('de-DE', { maximumFractionDigits: 1 });
}

function describePerk({ metric, value }: ManagerArchetype['perkEffect'], skill: number): string {
  const amount = value * computePerkFactor(skill);
  switch (metric) {
    case 'sales_velocity':
      return `Verkauf +${formatPct(amount * 100)} %`;
    case 'retooling_discount':
      return `Umbauten ${formatPct(amount * 100)} % billiger`;
    case 'rd_speed':
      return `Entwicklung +${formatPct(amount * 100)} %`;
    case 'loan_spread_bps':
      return `Kreditzinsen −${formatPct(amount / 100)} Prozentpunkte`;
    default:
      return '';
  }
}

function describeJudgement(role: ManagerArchetype['role'], skill: number): string {
  const pct = (spread: number) => Math.round(computeJudgementSpread(skill, spread) * 100);
  if (role === 'sales') return `Schätzt Preise bis zu ${pct(PRICE_MISJUDGEMENT)} % falsch ein. `;
  if (role === 'production') {
    return `Schätzt die Nachfrage bis zu ${pct(DEMAND_MISJUDGEMENT)} % falsch ein. `;
  }
  return '';
}

interface ManagerSkillMeterProps {
  archetype: ManagerArchetype;
  skill: number;
}

/** How good somebody is, and what that means for the company */
export const ManagerSkillMeter: React.FC<ManagerSkillMeterProps> = ({ archetype, skill }) => (
  <div className="mt-1.5 font-ui text-[11px] text-[var(--text-secondary)]">
    <div className="flex items-center gap-2">
      <span className="shrink-0 font-semibold text-[var(--text-primary)]">Können {skill}</span>
      <span
        className="h-1.5 min-w-0 flex-1 overflow-hidden rounded bg-[var(--bg-subtle)]"
        aria-hidden="true"
      >
        <span
          className="block h-full bg-[var(--accent-primary)]"
          style={{ width: `${skill}%` }}
        />
      </span>
      <span className="shrink-0">{rateSkill(skill)}</span>
    </div>
    <div className="mt-0.5 leading-snug">
      {describeJudgement(archetype.role, skill)}
      {describePerk(archetype.perkEffect, skill)}.
    </div>
  </div>
);
