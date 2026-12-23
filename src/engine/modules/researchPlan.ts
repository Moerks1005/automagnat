import { SKILL_MAP, type SkillDefinition } from '../../data/skills';
import type { StaticGameDataset, TechnologyDefinition } from '../types/dataSchemas';
import type { ActiveTechProject, CompanyState, PatentRecord } from '../types/gameState';

/**
 * The player's research and training take several quarters and run one after the other.
 * Rivals keep the base effort from the data files: they only start in the historical year,
 * so this pace decides how early the player has to begin to be first.
 */
const TECH_EFFORT = 2.5;
const SKILL_EFFORT = 3;
/** The basics of 1900 come faster, otherwise a new company could not build its first good car */
const BASIC_SKILL_EFFORT = 2;

export const TECH_LEAD_YEARS = 3;

export interface EffortPlan {
  points: number;
  /** Money cannot make it faster than this */
  minQuarters: number;
}

export function getTechEffort(tech: TechnologyDefinition): EffortPlan {
  const base = tech.rdPointsCost;
  return {
    points: Math.round((base * TECH_EFFORT) / 10) * 10,
    minQuarters: base < 400 ? 3 : base < 700 ? 4 : base < 1000 ? 5 : 6,
  };
}

export function getSkillEffort(skill: SkillDefinition): EffortPlan {
  return skill.tier === 1
    ? { points: skill.kpCost * BASIC_SKILL_EFFORT, minQuarters: 2 }
    : { points: skill.kpCost * SKILL_EFFORT, minQuarters: skill.tier + 2 };
}

/** Quarters until a topic is finished, or null when no points are coming in */
export function estimateQuarters(
  effort: EffortPlan,
  progress: number,
  pointsPerQuarter: number
): number | null {
  const perQuarter = Math.min(pointsPerQuarter, Math.ceil(effort.points / effort.minQuarters));
  if (perQuarter <= 0) return null;
  return Math.max(1, Math.ceil((effort.points - progress) / perQuarter));
}

// ---------------------------------------------------------------- Technologies

export interface TechPlanContext {
  dataset: StaticGameDataset;
  patents: PatentRecord[];
  year: number;
  currentQ: number;
}

/** All planned technologies in order, including the one being researched */
export function getTechPlan(company: CompanyState): string[] {
  const queue = company.techQueue ?? [];
  const activeId = company.activeTechProject?.techId;
  return activeId && !queue.includes(activeId) ? [activeId, ...queue] : queue;
}

/** Drops what is finished, too early, or placed before something it builds on */
export function sanitizeTechPlan(
  techIds: string[],
  unlockedTechIds: string[],
  dataset: StaticGameDataset,
  year: number
): string[] {
  const unlocked = new Set(unlockedTechIds);
  const plan: string[] = [];
  for (const id of techIds) {
    const tech = dataset.technologies.find((t) => t.id === id);
    if (!tech || unlocked.has(id) || plan.includes(id)) continue;
    if (tech.historicalYear - TECH_LEAD_YEARS > year) continue;
    if (tech.prerequisites.every((p) => unlocked.has(p) || plan.includes(p))) plan.push(id);
  }
  return plan;
}

export function isTechBlockedByPatent(
  techId: string,
  companyId: string,
  patents: PatentRecord[],
  currentQ: number
): boolean {
  return patents.some(
    (p) =>
      p.techId === techId &&
      p.ownerCompanyId !== companyId &&
      p.expiresQuarter > currentQ &&
      p.policy === 'exclusive'
  );
}

export function createTechProject(
  tech: TechnologyDefinition,
  progressPoints = 0
): ActiveTechProject {
  const effort = getTechEffort(tech);
  return {
    techId: tech.id,
    progressPoints,
    requiredPoints: effort.points,
    minQuarters: effort.minQuarters,
  };
}

/** Puts the first possible technology of the plan to work. A paused one keeps its progress. */
function startFirstOfPlan(company: CompanyState, ctx: TechPlanContext): void {
  const active = company.activeTechProject;
  const nextId = (company.techQueue ?? []).find((id) => {
    const tech = ctx.dataset.technologies.find((t) => t.id === id);
    return (
      tech?.prerequisites.every((p) => company.unlockedTechIds.includes(p)) &&
      (id === active?.techId ||
        !isTechBlockedByPatent(id, company.id, ctx.patents, ctx.currentQ))
    );
  });
  if (active && active.techId === nextId) return;

  const paused = { ...(company.pausedTechProjects ?? {}) };
  if (active && !company.unlockedTechIds.includes(active.techId) && active.progressPoints > 0) {
    paused[active.techId] = active;
  }
  const tech = nextId ? ctx.dataset.technologies.find((t) => t.id === nextId) : undefined;
  company.activeTechProject = tech ? (paused[tech.id] ?? createTechProject(tech)) : null;
  if (nextId) delete paused[nextId];
  company.pausedTechProjects = paused;
}

export function setTechPlan(company: CompanyState, techIds: string[], ctx: TechPlanContext): void {
  company.techQueue = sanitizeTechPlan(techIds, company.unlockedTechIds, ctx.dataset, ctx.year);
  startFirstOfPlan(company, ctx);
}

/** Removes finished entries and starts the next topic once the current one is done */
export function continueTechPlan(company: CompanyState, ctx: TechPlanContext): void {
  const active = company.activeTechProject;
  if (active && company.unlockedTechIds.includes(active.techId)) company.activeTechProject = null;
  company.techQueue = sanitizeTechPlan(
    getTechPlan(company),
    company.unlockedTechIds,
    ctx.dataset,
    ctx.year
  );
  if (!company.activeTechProject) startFirstOfPlan(company, ctx);
}

// ---------------------------------------------------------------- Competences

export function sanitizeSkillPlan(
  skillIds: string[],
  unlockedSkillIds: string[],
  year: number
): string[] {
  const unlocked = new Set(unlockedSkillIds);
  const plan: string[] = [];
  for (const id of skillIds) {
    const skill = SKILL_MAP.get(id);
    if (!skill || unlocked.has(id) || plan.includes(id) || skill.availableFromYear > year) continue;
    if (skill.prerequisites.every((p) => unlocked.has(p) || plan.includes(p))) plan.push(id);
  }
  return plan;
}

export interface TrainingResult {
  cashCostUsd: number;
  /** The topic that was paid for this quarter */
  skillName?: string;
  completedSkillName?: string;
  /** Set when the next instalment could not be paid */
  unpaid?: { skillName: string; instalmentUsd: number };
}

/**
 * One quarter of learning: collected competence points flow into the first topic of the plan,
 * and its price is paid in step with the progress instead of all at once.
 */
export function advanceSkillTraining(company: CompanyState, year: number): TrainingResult {
  const plan = sanitizeSkillPlan(company.skillQueue ?? [], company.unlockedSkillIds ?? [], year);
  company.skillQueue = plan;
  const skill = plan.length > 0 ? SKILL_MAP.get(plan[0]) : undefined;
  if (!skill) return { cashCostUsd: 0 };

  const effort = getSkillEffort(skill);
  const before = company.skillProgress?.[skill.id] ?? 0;
  const points = Math.min(
    Math.max(0, company.skillPoints ?? 0),
    Math.ceil(effort.points / effort.minQuarters),
    effort.points - before
  );
  const after = before + points;
  const paidUntil = (progress: number) => Math.round((skill.cashCostUsd * progress) / effort.points);
  const instalmentUsd = paidUntil(after) - paidUntil(before);
  if (instalmentUsd > company.cashUsd) {
    return { cashCostUsd: 0, unpaid: { skillName: skill.name, instalmentUsd } };
  }

  company.cashUsd -= instalmentUsd;
  company.skillPoints = (company.skillPoints ?? 0) - points;
  const progress = { ...(company.skillProgress ?? {}), [skill.id]: after };
  company.skillProgress = progress;
  if (after < effort.points) return { cashCostUsd: instalmentUsd, skillName: skill.name };

  delete progress[skill.id];
  company.unlockedSkillIds = [...(company.unlockedSkillIds ?? []), skill.id];
  company.skillQueue = plan.slice(1);
  return { cashCostUsd: instalmentUsd, skillName: skill.name, completedSkillName: skill.name };
}
