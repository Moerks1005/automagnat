import React, { useState } from 'react';
import { SKILL_BRANCHES, SKILL_MAP, SKILLS } from '../../data/index';
import type { SkillDefinition } from '../../data/skills';
import { getSkillEffort } from '../../engine/modules/researchPlan';
import type { GameState } from '../../engine/types/gameState';
import { useGameStore } from '../../store/useGameStore';
import {
  appendToPlan,
  estimateSkillPointsPerQuarter,
  formatFinish,
  formatQuarters,
  getPlannedSkillIds,
  isSkillLearnable,
  moveUpInPlan,
  putFirstInPlan,
  scheduleSkillPlan,
  skillPrerequisites,
  withPrerequisites,
} from '../lib/researchPlanView';
import { BottomSheet } from './BottomSheet';
import {
  ProgressBar,
  ResearchPlanCard,
  ResearchTree,
  type TopicStatus,
  type TreeTopic,
} from './ResearchPlanner';
import { PlanActions, TagList } from './TechPlanner';
import { formatCurrency } from './UiPrimitives';

const GROUPS = SKILL_BRANCHES.map((b) => ({ id: b.id as string, label: b.shortLabel }));

export const SkillPlanner: React.FC<{ gameState: GameState }> = ({ gameState }) => {
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const replaceCommands = useGameStore((s) => s.replaceCommands);
  const [openId, setOpenId] = useState<string | null>(null);

  const player = gameState.playerCompany;
  const { year } = gameState.date;
  const unlocked = player.unlockedSkillIds ?? [];
  const plan = getPlannedSkillIds(gameState, pendingCommands);
  const pointsPerQuarter = estimateSkillPointsPerQuarter(gameState);
  const schedule = scheduleSkillPlan(player, plan, pointsPerQuarter);

  const savePlan = (skillIds: string[]) => {
    const unchanged = skillIds.join() === (player.skillQueue ?? []).join();
    replaceCommands(
      ['setSkillQueue', 'unlockSkill'],
      unchanged ? null : { type: 'setSkillQueue', payload: { skillIds } }
    );
  };
  const chainOf = (id: string) => withPrerequisites(id, skillPrerequisites, unlocked);
  const removeFromPlan = (id: string) => savePlan(plan.filter((p) => !chainOf(p).includes(id)));

  const durationLabel = (id: string): string => {
    const quarters = scheduleSkillPlan(player, [id], pointsPerQuarter).get(id);
    return quarters ? formatQuarters(quarters) : 'zu wenig Kompetenzpunkte';
  };
  const statusOf = (skill: SkillDefinition): TopicStatus => {
    if (unlocked.includes(skill.id)) return 'done';
    if (skill.availableFromYear > year) return 'later';
    return isSkillLearnable(skill, player, year) ? 'open' : 'needs';
  };

  const topics: TreeTopic[] = SKILLS.map((skill) => {
    const status = statusOf(skill);
    const parentId = skill.prerequisites[0];
    return {
      id: skill.id,
      name: skill.name,
      groupId: skill.branch,
      parentId,
      parentName: parentId ? SKILL_MAP.get(parentId)?.name : undefined,
      status,
      detail:
        status === 'done'
          ? 'Erlernt'
          : status === 'later'
            ? `Ab ${skill.availableFromYear}`
            : `${durationLabel(skill.id)} · ${formatCurrency(skill.cashCostUsd)}`,
    };
  });

  const progressOf = (skill: SkillDefinition) =>
    (player.skillProgress?.[skill.id] ?? 0) / getSkillEffort(skill).points;

  const planItems = plan.map((id, index) => {
    const skill = SKILL_MAP.get(id);
    return {
      id,
      name: skill?.name ?? id,
      progress: skill ? progressOf(skill) : 0,
      finishLabel: formatFinish(gameState.date, schedule.get(id)),
      canMoveUp: index > 0 && !skillPrerequisites(id).includes(plan[index - 1]),
    };
  });

  const selected = openId ? SKILL_MAP.get(openId) : undefined;
  const selectedStatus = selected ? statusOf(selected) : 'later';
  const planPosition = selected ? plan.indexOf(selected.id) : -1;
  const missing = selected
    ? chainOf(selected.id).filter((id) => id !== selected.id && !plan.includes(id))
    : [];
  const act = (action: () => void) => () => {
    action();
    setOpenId(null);
  };

  return (
    <>
      <ResearchPlanCard
        title="Lernplan"
        runningLabel="Wird gelernt"
        items={planItems}
        emptyText="Ihre Firma lernt gerade nichts dazu. Tippen Sie unten bei einer Kompetenz auf das Plus. Mehrere Kompetenzen werden der Reihe nach gelernt."
        note={`${player.skillPoints ?? 0} Kompetenzpunkte vorhanden, etwa ${pointsPerQuarter} kommen pro Quartal dazu. Sie fließen von selbst in den Plan. Das Geld wird in Raten bezahlt.`}
        onMoveUp={(id) => savePlan(moveUpInPlan(plan, id))}
        onRemove={removeFromPlan}
        onOpen={setOpenId}
      />

      <ResearchTree
        groups={GROUPS}
        topics={topics}
        plan={plan}
        onAdd={(id) => savePlan(appendToPlan(plan, chainOf(id)))}
        onOpen={setOpenId}
        footer={(branchId) => (
          <img
            key={branchId}
            src={`${import.meta.env.BASE_URL}skills/branch_${branchId}.webp`}
            alt=""
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="mt-3 block h-auto w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)]"
          />
        )}
      />

      {selected && (
        <BottomSheet
          open
          onOpenChange={(open) => !open && setOpenId(null)}
          title={selected.name}
          subtitle={
            selectedStatus === 'done'
              ? 'Erlernt'
              : selectedStatus === 'later'
                ? `Ab ${selected.availableFromYear} verfügbar`
                : planPosition >= 0
                  ? `Platz ${planPosition + 1} im Lernplan, ${formatFinish(gameState.date, schedule.get(selected.id))}`
                  : `Lernzeit: ${durationLabel(selected.id)}`
          }
          footer={
            selectedStatus === 'done' || selectedStatus === 'later' ? undefined : (
              <PlanActions
                inPlan={planPosition >= 0}
                isFirst={planPosition === 0}
                startLabel="Sofort lernen"
                onStartNow={act(() => savePlan(putFirstInPlan(plan, chainOf(selected.id))))}
                onAppend={act(() => savePlan(appendToPlan(plan, chainOf(selected.id))))}
                onRemove={act(() => removeFromPlan(selected.id))}
              />
            )
          }
        >
          <div className="font-ui flex flex-col gap-3 text-[13px] leading-snug text-[var(--text-secondary)]">
            {selected.id === 'skill_wind_tunnel_unibody' && (
              <img
                src={`${import.meta.env.BASE_URL}skills/milestone_wind_tunnel.webp`}
                alt="Windkanal"
                loading="lazy"
                className="block h-auto w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)]"
              />
            )}
            {selectedStatus !== 'done' && progressOf(selected) > 0 && (
              <ProgressBar value={progressOf(selected)} />
            )}
            <p>{selected.description}</p>
            <TagList tags={selected.effectsSummary} />
            {selectedStatus !== 'done' && (
              <p>
                Kostet insgesamt {formatCurrency(selected.cashCostUsd)}, verteilt auf die Lernzeit,
                und {getSkillEffort(selected).points} Kompetenzpunkte.
              </p>
            )}
            {selectedStatus !== 'done' && missing.length > 0 && (
              <p>
                Davor nötig:{' '}
                <strong className="text-[var(--text-primary)]">
                  {missing.map((id) => SKILL_MAP.get(id)?.name ?? id).join(', ')}
                </strong>
                {selectedStatus === 'later' ? '.' : '. Kommt automatisch mit in den Plan.'}
              </p>
            )}
          </div>
        </BottomSheet>
      )}
    </>
  );
};
