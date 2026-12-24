import React from 'react';
import {
  MAX_WAGE_PCT,
  MIN_WAGE_PCT,
  WELFARE_CONFIG,
  changeWorkforcePolicy,
  computeCrewCostFactors,
  computeMoodFactors,
  computeSettledCrew,
  computeStrikeChance,
  computeTurnoverRate,
  computeWageAfter,
  getWeeklyHours,
  getWorkforcePolicy,
  isCrisisInRegion,
} from '../../engine/modules/workforce';
import { STATIC_DATASET } from '../../data/index';
import type {
  FactoryState,
  WageDemandAnswer,
  WelfareLevel,
  WorkforcePolicy,
  WorkingHours,
} from '../../engine/types/gameState';
import { useGameStore } from '../../store/useGameStore';
import { findPlanned, planCommand } from '../lib/planCommand';
import { OptionRow } from './OptionRow';
import { Term } from './Term';
import { EraCard, SegmentedTabs, SliderField, formatNumber } from './UiPrimitives';

const HOURS: WorkingHours[] = ['long', 'usual', 'short'];
const WELFARE_LEVELS: WelfareLevel[] = [0, 1, 2];

const ANSWERS: Array<{ answer: WageDemandAnswer; title: string }> = [
  { answer: 'accept', title: 'Zustimmen' },
  { answer: 'compromise', title: 'Die Hälfte anbieten' },
  { answer: 'refuse', title: 'Ablehnen' },
];

function describeMood(mood: number): { label: string; color: string } {
  if (mood >= 62) return { label: 'gut', color: 'var(--status-green-border)' };
  if (mood >= 48) return { label: 'in Ordnung', color: 'var(--accent-primary)' };
  if (mood >= 35) return { label: 'gereizt', color: 'var(--status-yellow-border)' };
  return { label: 'schlecht', color: 'var(--status-red-border)' };
}

function formatChangePct(factor: number): string {
  const pct = Math.round((factor - 1) * 100);
  return pct === 0 ? 'unverändert' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)} %`;
}

function isSamePolicy(a: WorkforcePolicy, b: WorkforcePolicy): boolean {
  return a.wagePct === b.wagePct && a.hours === b.hours && a.welfare === b.welfare;
}

const PlantCrewRow: React.FC<{ factory: FactoryState }> = ({ factory }) => {
  const crew = factory.workforce;
  if (!crew) return null;
  const mood = describeMood(crew.mood);
  const moves = [
    crew.lastHired > 0 ? `${formatNumber(crew.lastHired)} neu` : null,
    crew.lastLeft > 0 ? `${formatNumber(crew.lastLeft)} gekündigt` : null,
    crew.lastLaidOff > 0 ? `${formatNumber(crew.lastLaidOff)} entlassen` : null,
  ].filter(Boolean);
  return (
    <li className="font-ui rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="min-w-0 text-[13px] font-bold leading-tight text-[var(--text-primary)]">
          {factory.name}
        </span>
        <span className="font-mono-num shrink-0 text-xs font-bold text-[var(--text-primary)]">
          {formatNumber(crew.workers)} Leute
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
          <div
            className="h-full rounded-full"
            style={{ width: `${crew.mood}%`, backgroundColor: mood.color }}
          />
        </div>
        <span className="shrink-0">
          Stimmung {mood.label} ({Math.round(crew.mood)})
        </span>
      </div>
      <p className="mt-1 text-xs leading-snug text-[var(--text-secondary)]">
        <Term id="crewRoutine" /> {Math.round(crew.routine)} von 100
        {moves.length > 0 && ` · ${moves.join(', ')}`}
      </p>
      {crew.lastStrikeWeeks > 0 && (
        <p className="mt-1 text-xs font-semibold text-[var(--status-red-text)]">
          Zuletzt {crew.lastStrikeWeeks} Wochen Streik
        </p>
      )}
    </li>
  );
};

/** Wages, hours and welfare for all plants, and the answer to an open wage demand */
export const WorkforceCard: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  if (!gameState) return null;

  const { playerCompany: company, date } = gameState;
  const plants = company.factories.filter((f) => f.workforce);
  const saved = getWorkforcePolicy(company);
  const policy = findPlanned(pendingCommands, 'setWorkforcePolicy')?.payload ?? saved;
  const setPolicy = (patch: Partial<WorkforcePolicy>) => {
    const next = { ...policy, ...patch };
    planCommand(
      'setWorkforcePolicy',
      isSamePolicy(next, saved) ? null : { type: 'setWorkforcePolicy', payload: next }
    );
  };

  const workers = plants.reduce((sum, f) => sum + (f.workforce?.workers ?? 0), 0);
  const averageMood =
    workers > 0
      ? plants.reduce(
          (sum, f) => sum + (f.workforce?.mood ?? 0) * (f.workforce?.workers ?? 0),
          0
        ) / workers
      : 0;

  // The demand as it stands once a planned raise has been granted
  const planned = structuredClone(company);
  changeWorkforcePolicy(planned, policy);
  const demand = company.wageDemand;
  const openDemand = planned.wageDemand;
  const demandPlant = company.factories.find((f) => f.id === demand?.factoryId);
  const answer = findPlanned(pendingCommands, 'answerWageDemand')?.payload.answer;

  const reference =
    [...company.factories].sort(
      (a, b) => (b.workforce?.workers ?? 0) - (a.workforce?.workers ?? 0)
    )[0] ?? null;
  const isCrisis = reference ? isCrisisInRegion(gameState, reference.regionId) : false;
  const settled = reference ? computeSettledCrew(reference, policy, isCrisis) : null;
  const settledBefore = reference ? computeSettledCrew(reference, saved, isCrisis) : null;
  const laborChange =
    settled && settledBefore
      ? computeCrewCostFactors(settled, policy).labor /
        computeCrewCostFactors(settledBefore, saved).labor
      : 1;

  return (
    <EraCard
      key={demand ? 'demand' : 'quiet'}
      collapsible
      defaultOpen={Boolean(demand)}
      title="Belegschaft"
      subtitle={
        workers > 0
          ? `${formatNumber(workers)} Leute, Stimmung ${describeMood(averageMood).label}, Lohn ${policy.wagePct} % des Üblichen`
          : 'Löhne, Arbeitszeit und Stimmung in Ihren Werken'
      }
    >
      <div className="flex flex-col gap-3">
        {demand && demandPlant && (
          <section className="flex flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] p-2.5">
            <img
              src={`${import.meta.env.BASE_URL}events/factory_strike.webp`}
              alt="Arbeiter vor dem Werkstor"
              loading="lazy"
              className="block h-auto w-full rounded-[var(--radius-control)]"
            />
            <h4 className="font-ui text-[13px] font-bold leading-snug text-[var(--status-red-text)]">
              {demandPlant.name}: {demand.raisePct} % mehr Lohn gefordert
            </h4>
            {openDemand ? (
              <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Antwort">
                {ANSWERS.map((option) => {
                  const strikePct = Math.round(
                    computeStrikeChance(gameState, option.answer, STATIC_DATASET) * 100
                  );
                  return (
                    <OptionRow
                      key={option.answer}
                      selected={answer === option.answer}
                      onSelect={() =>
                        planCommand('answerWageDemand', {
                          type: 'answerWageDemand',
                          payload: { answer: option.answer },
                        })
                      }
                      title={option.title}
                      value={`Lohn ${computeWageAfter(planned, option.answer)} %`}
                      detail={
                        strikePct > 0 ? `Streikgefahr ${strikePct} %` : 'Kein Streik, bessere Stimmung'
                      }
                    />
                  );
                })}
                <p className="font-ui text-xs leading-snug text-[var(--status-red-text)]">
                  Der neue Lohn gilt in allen Werken. Ohne Antwort gilt die Forderung als abgelehnt.
                  Ein Streik kostet 4 bis 11 Wochen Produktion.
                </p>
              </div>
            ) : (
              <p className="font-ui text-xs leading-snug text-[var(--text-primary)]">
                Ihre geplante Lohnerhöhung erfüllt die Forderung.
              </p>
            )}
          </section>
        )}

        {plants.length > 0 && (
          <ul className="flex flex-col gap-1.5">
            {plants.map((f) => (
              <PlantCrewRow key={f.id} factory={f} />
            ))}
          </ul>
        )}

        <SliderField
          label="Lohn"
          value={policy.wagePct}
          min={MIN_WAGE_PCT}
          max={MAX_WAGE_PCT}
          step={5}
          onChange={(wagePct) => setPolicy({ wagePct })}
          formatValue={(v) => `${v} % des Üblichen`}
        />

        <div className="flex flex-col gap-1.5">
          <h4 className="font-ui text-sm font-semibold text-[var(--text-primary)]">Arbeitswoche</h4>
          <SegmentedTabs
            size="sm"
            value={policy.hours}
            onChange={(hours) => setPolicy({ hours })}
            options={HOURS.map((hours) => ({
              value: hours,
              label: `${getWeeklyHours(hours, date.year)} Std.${hours === 'usual' ? ' (üblich)' : ''}`,
            }))}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <h4 className="font-ui text-sm font-semibold text-[var(--text-primary)]">
            Sozialleistungen
          </h4>
          <SegmentedTabs
            size="sm"
            value={String(policy.welfare)}
            onChange={(value) => setPolicy({ welfare: Number(value) as WelfareLevel })}
            options={WELFARE_LEVELS.map((level) => ({
              value: String(level),
              label: WELFARE_CONFIG[level].label,
            }))}
          />
          <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
            {WELFARE_CONFIG[policy.welfare].description}
            {policy.welfare > 0 &&
              ` Etwa $${WELFARE_CONFIG[policy.welfare].costPerWorkerUsd} pro Kopf und Quartal, je nach Lohnniveau.`}
          </p>
        </div>

        {reference && settled && (
          <section className="font-ui rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 text-xs leading-snug text-[var(--text-secondary)]">
            <h4 className="text-[13px] font-bold text-[var(--text-primary)]">
              So entwickelt es sich in {reference.name}
            </h4>
            <dl className="mt-1.5 grid grid-cols-3 gap-2 text-center">
              {[
                { label: <Term id="crewMood" />, value: `${Math.round(settled.mood)} von 100` },
                {
                  label: 'Kündigungen',
                  value: `${Math.round(computeTurnoverRate(settled.mood) * 100)} % im Quartal`,
                },
                { label: 'Lohn pro Auto', value: formatChangePct(laborChange) },
              ].map((item, index) => (
                <div key={index} className="flex min-w-0 flex-col-reverse">
                  <dt>{item.label}</dt>
                  <dd className="font-bold text-[var(--text-primary)]">{item.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2">
              {computeMoodFactors(reference, policy, isCrisis)
                .map((f) => `${f.label} ${f.points > 0 ? '+' : '−'}${Math.abs(f.points)}`)
                .join(' · ')}
            </p>
            <p className="mt-1">
              Eine Lohnsenkung verärgert sofort. Verbesserungen wirken über mehrere Quartale.
            </p>
          </section>
        )}
      </div>
    </EraCard>
  );
};
