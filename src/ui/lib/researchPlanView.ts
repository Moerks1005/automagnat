import { SKILL_MAP, SKILLS, STATIC_DATASET, TECH_MAP, getEraForYear } from '../../data/index';
import type { SkillDefinition } from '../../data/skills';
import { computeRdPointsPerProject, getPlayerRdSpeedMultiplier } from '../../engine/modules/rd';
import {
  type EffortPlan,
  estimateQuarters,
  getSkillEffort,
  getTechEffort,
  getTechPlan,
  sanitizeSkillPlan,
  sanitizeTechPlan,
} from '../../engine/modules/researchPlan';
import { computeCompanyCapabilities } from '../../engine/modules/skillsWorkforce';
import type { PlayerCommand } from '../../engine/types/commands';
import type { CompanyState, GameState } from '../../engine/types/gameState';

/** The plan as it will stand once the noted decisions are carried out */
export function getPlannedTechIds(gameState: GameState, pending: PlayerCommand[]): string[] {
  const player = gameState.playerCompany;
  let plan = getTechPlan(player);
  for (const cmd of pending) {
    if (cmd.type === 'setTechQueue') plan = cmd.payload.techIds;
    if (cmd.type === 'startTechResearch') {
      const { techId } = cmd.payload;
      plan = [techId, ...plan.filter((id) => id !== techId)];
    }
  }
  return sanitizeTechPlan(plan, player.unlockedTechIds, STATIC_DATASET, gameState.date.year);
}

export function getPlannedSkillIds(gameState: GameState, pending: PlayerCommand[]): string[] {
  const player = gameState.playerCompany;
  let plan = player.skillQueue ?? [];
  for (const cmd of pending) {
    if (cmd.type === 'setSkillQueue') plan = cmd.payload.skillIds;
    if (cmd.type === 'unlockSkill') plan = [...plan, cmd.payload.skillId];
  }
  return sanitizeSkillPlan(plan, player.unlockedSkillIds ?? [], gameState.date.year);
}

export function isSkillLearnable(skill: SkillDefinition, company: CompanyState, year: number): boolean {
  const unlocked = company.unlockedSkillIds ?? [];
  return (
    !unlocked.includes(skill.id) &&
    skill.availableFromYear <= year &&
    skill.prerequisites.every((p) => unlocked.includes(p))
  );
}

/** Learnable now and not in the plan yet */
export function countOpenSkills(gameState: GameState, plannedIds: string[]): number {
  return SKILLS.filter(
    (s) =>
      !plannedIds.includes(s.id) && isSkillLearnable(s, gameState.playerCompany, gameState.date.year)
  ).length;
}

/** The topic with everything it builds on, in the order in which it has to be worked on */
export function withPrerequisites(
  id: string,
  getPrerequisites: (id: string) => string[],
  unlockedIds: string[]
): string[] {
  if (unlockedIds.includes(id)) return [];
  const chain = getPrerequisites(id).flatMap((p) =>
    withPrerequisites(p, getPrerequisites, unlockedIds)
  );
  return [...new Set([...chain, id])];
}

export const techPrerequisites = (id: string): string[] => TECH_MAP.get(id)?.prerequisites ?? [];
export const skillPrerequisites = (id: string): string[] => SKILL_MAP.get(id)?.prerequisites ?? [];

export function appendToPlan(plan: string[], topicIds: string[]): string[] {
  return [...plan, ...topicIds.filter((id) => !plan.includes(id))];
}

export function putFirstInPlan(plan: string[], topicIds: string[]): string[] {
  return [...topicIds, ...plan.filter((id) => !topicIds.includes(id))];
}

export function moveUpInPlan(plan: string[], id: string): string[] {
  const index = plan.indexOf(id);
  if (index < 1) return plan;
  const next = [...plan];
  [next[index - 1], next[index]] = [next[index], next[index - 1]];
  return next;
}

/** Progress and effort of a technology, whether running, paused or not begun */
export function getTechProgress(
  company: CompanyState,
  techId: string
): { progress: number; effort: EffortPlan } {
  const project =
    company.activeTechProject?.techId === techId
      ? company.activeTechProject
      : company.pausedTechProjects?.[techId];
  if (project) {
    return {
      progress: project.progressPoints,
      effort: { points: project.requiredPoints, minQuarters: project.minQuarters ?? 1 },
    };
  }
  const tech = TECH_MAP.get(techId);
  return { progress: 0, effort: tech ? getTechEffort(tech) : { points: 1, minQuarters: 1 } };
}

/** Points per quarter that reach research, after sharing with cars and parts in development */
export function estimateTechPointsPerQuarter(
  gameState: GameState,
  pending: PlayerCommand[],
  rdBudgetUsd: number
): number {
  const player = gameState.playerCompany;
  const { year, totalQuartersElapsed } = gameState.date;
  const otherProjects =
    player.components.filter((c) => c.status === 'in_rd').length +
    player.models.filter((m) => m.status === 'in_rd' || m.status === 'facelift').length +
    pending.filter((c) =>
      ['startComponentRd', 'startModelDesign', 'startFacelift', 'createModelVariant'].includes(c.type)
    ).length;
  const speed = getPlayerRdSpeedMultiplier(
    player,
    STATIC_DATASET,
    totalQuartersElapsed,
    getEraForYear(year),
    year
  );
  return computeRdPointsPerProject(rdBudgetUsd, speed, otherProjects + 1);
}

/** Quarters from now until each topic is finished; null once nothing moves any more */
export function scheduleTechPlan(
  company: CompanyState,
  plan: string[],
  pointsPerQuarter: number
): Map<string, number | null> {
  const schedule = new Map<string, number | null>();
  let total: number | null = 0;
  for (const id of plan) {
    const { progress, effort } = getTechProgress(company, id);
    const quarters = estimateQuarters(effort, progress, pointsPerQuarter);
    total = total === null || quarters === null ? null : total + quarters;
    schedule.set(id, total);
  }
  return schedule;
}

/** Rough income of competence points per quarter at the current level of business */
export function estimateSkillPointsPerQuarter(gameState: GameState): number {
  const player = gameState.playerCompany;
  const { year } = gameState.date;
  const produced = player.factories.reduce((s, f) => s + f.lastQuarterProducedUnits, 0);
  const sold = player.models.reduce((s, m) => s + m.lastQuarterUnitsSold, 0);
  const points =
    5 +
    Math.min(12, Math.floor(Math.max(0, player.rdBudgetUsd) / 900)) +
    Math.min(16, Math.floor(Math.sqrt(produced) * 0.85)) +
    Math.min(12, Math.floor(Math.sqrt(sold) * 0.7));
  return Math.round(points * computeCompanyCapabilities(player, getEraForYear(year), year).kpGainMultiplier);
}

const SCHEDULE_HORIZON_QUARTERS = 80;

/** Unspent points are used first, so the start of the plan can be faster than the income */
export function scheduleSkillPlan(
  company: CompanyState,
  plan: string[],
  pointsPerQuarter: number
): Map<string, number | null> {
  const schedule = new Map<string, number | null>(plan.map((id) => [id, null]));
  let stock = Math.max(0, company.skillPoints ?? 0);
  let quarter = 0;
  for (const id of plan) {
    const skill = SKILL_MAP.get(id);
    if (!skill) continue;
    const effort = getSkillEffort(skill);
    let progress = company.skillProgress?.[id] ?? 0;
    while (progress < effort.points && quarter < SCHEDULE_HORIZON_QUARTERS) {
      quarter += 1;
      const points = Math.min(
        stock,
        Math.ceil(effort.points / effort.minQuarters),
        effort.points - progress
      );
      progress += points;
      stock += pointsPerQuarter - points;
    }
    if (progress < effort.points) break;
    schedule.set(id, quarter);
  }
  return schedule;
}

export function formatFinish(date: GameState['date'], quartersFromNow: number | null | undefined): string {
  if (quartersFromNow === null || quartersFromNow === undefined) return 'ohne Fortschritt';
  const index = date.year * 4 + (date.quarter - 1) + quartersFromNow - 1;
  return `fertig Ende Q${(index % 4) + 1} ${Math.floor(index / 4)}`;
}

export const formatQuarters = (quarters: number): string =>
  quarters === 1 ? '1 Quartal' : `${quarters} Quartale`;
