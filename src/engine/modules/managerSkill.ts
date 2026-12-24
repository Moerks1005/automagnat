import type { ManagerArchetype, ManagerRole, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, ManagerState } from '../types/gameState';

type ManagerTier = ManagerArchetype['tier'];

/** Respected brands attract better people: prestige a company needs before they apply */
export const MIN_PRESTIGE_TO_HIRE: Record<ManagerTier, number> = {
  junior: 0,
  senior: 36,
  veteran: 48,
};

const BASE_SKILL: Record<ManagerTier, number> = { junior: 10, senior: 22, veteran: 34 };
const SKILL_PER_PRESTIGE = 0.8;
/** Knowing the company helps, half a point per quarter */
const SKILL_PER_QUARTER = 0.5;
const MAX_EXPERIENCE_SKILL = 8;
const MAX_SKILL = 98;

/** 0..100; follows the prestige of the brand, because good people give more for a name they are proud of */
export function computeManagerSkill(
  tier: ManagerTier,
  prestige: number,
  quartersEmployed = 0
): number {
  const experience = Math.min(
    MAX_EXPERIENCE_SKILL,
    Math.max(0, quartersEmployed) * SKILL_PER_QUARTER
  );
  return Math.round(
    Math.min(MAX_SKILL, BASE_SKILL[tier] + prestige * SKILL_PER_PRESTIGE + experience)
  );
}

function getTier(archetypeId: string): ManagerTier {
  if (archetypeId.includes('veteran')) return 'veteran';
  return archetypeId.includes('senior') ? 'senior' : 'junior';
}

export function getManagerSkill(
  company: CompanyState,
  manager: ManagerState,
  currentQuarter: number
): number {
  return computeManagerSkill(
    getTier(manager.archetypeId),
    company.globalImage.prestige,
    currentQuarter - (manager.hiredQuarter ?? currentQuarter)
  );
}

/** Scales what a post is worth on paper by the person holding it; 1 at a skill of 50 */
export function computePerkFactor(skill: number): number {
  return 0.5 + skill / 100;
}

/** The special benefit of a manager after skill, or 0 if the post is vacant */
export function getManagerPerk(
  company: CompanyState,
  role: ManagerRole,
  metric: ManagerArchetype['perkEffect']['metric'],
  currentQuarter: number,
  dataset: Pick<StaticGameDataset, 'managers'>
): number {
  const manager = company.managers[role];
  const perk = dataset.managers.find((m) => m.id === manager?.archetypeId)?.perkEffect;
  if (!manager || perk?.metric !== metric) return 0;
  return perk.value * computePerkFactor(getManagerSkill(company, manager, currentQuarter));
}

/** Discount on conversions, new halls and lines */
export function getBuildingDiscount(
  company: CompanyState,
  currentQuarter: number,
  dataset: Pick<StaticGameDataset, 'managers'>
): number {
  if (!company.managers.production?.enabled) return 0;
  return getManagerPerk(company, 'production', 'retooling_discount', currentQuarter, dataset);
}

/** Largest misjudgement in either direction, as a share of the true value */
export function computeJudgementSpread(skill: number, spreadWithoutSkill: number): number {
  return spreadWithoutSkill * (1 - skill / 100);
}

/** Even a beginner has a feeling for the price; how many buyers come is harder to guess */
export const PRICE_MISJUDGEMENT = 0.45;
export const DEMAND_MISJUDGEMENT = 0.9;

/** Factor around 1 by which a manager misjudges a matter; the same until the given period ends */
export function misjudge(
  skill: number,
  spreadWithoutSkill: number,
  seed: number,
  topic: string,
  period: number
): number {
  let hash = (seed ^ Math.imul(period + 1, 2654435761)) >>> 0;
  for (let i = 0; i < topic.length; i++) {
    hash = Math.imul(hash ^ topic.charCodeAt(i), 16777619) >>> 0;
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507) >>> 0;
  const direction = ((hash ^ (hash >>> 13)) >>> 0) / 0xffffffff;
  return 1 + (direction * 2 - 1) * computeJudgementSpread(skill, spreadWithoutSkill);
}

/** Working capital a manager never touches */
const UNTOUCHABLE_CASH_USD = 15000;
export const DEFAULT_INVESTMENT_PCT = 20;

/** What a manager may spend this quarter under the rules of their post */
export function getSpendableUsd(cashUsd: number, manager: ManagerState): number {
  const share = Number(manager.rules.investmentPct ?? DEFAULT_INVESTMENT_PCT) / 100;
  return Math.max(0, Math.min(cashUsd * share, cashUsd - UNTOUCHABLE_CASH_USD));
}
