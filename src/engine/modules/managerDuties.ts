import { getUnitsOfModel } from '../productionLines';
import type { StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, ManagerState, VehicleModel } from '../types/gameState';
import type { ManagerActionLog } from '../types/report';
import { DEMAND_MISJUDGEMENT, getSpendableUsd, misjudge } from './managerSkill';
import { computeDeliveryCostUsd } from './shipping';

export interface ManagerPayment {
  label: string;
  amountUsd: number;
}

/** What a manager needs to do the work of a quarter */
export interface DutyContext {
  state: GameState;
  company: CompanyState;
  dataset: StaticGameDataset;
  manager: ManagerState;
  skill: number;
  /** Decisions the player made this quarter; managers leave them alone */
  manualOverrideKeys: Set<string>;
  logs: ManagerActionLog[];
  payments: ManagerPayment[];
}

/** Duties added after a manager was hired stay off until the player hands them over */
export function hasDuty(ctx: DutyContext, rule: string): boolean {
  return ctx.manager.rules[rule] === true;
}

/** Pays from the manager's budget for this quarter, or refuses */
export function pay(ctx: DutyContext, label: string, costUsd: number): boolean {
  const spent = ctx.payments.reduce((sum, p) => sum + p.amountUsd, 0);
  const cashBeforeUsd = ctx.company.cashUsd + spent;
  if (spent + costUsd > getSpendableUsd(cashBeforeUsd, ctx.manager)) return false;
  ctx.company.cashUsd -= costUsd;
  if (costUsd > 0) ctx.payments.push({ label, amountUsd: costUsd });
  return true;
}

export function countModelStock(company: CompanyState, modelId: string): number {
  return Object.values(company.regionalInventory).reduce((sum, r) => sum + (r[modelId] ?? 0), 0);
}

/** Cars per quarter that would find a buyer and a dealer, or null for a car nobody has seen yet */
export function getWantedUnits(model: VehicleModel): number | null {
  if (model.lastQuarterDemand) {
    const wanted = Object.values(model.lastQuarterDemand).reduce(
      (sum, d) => sum + Math.max(d.soldUnits, Math.min(d.interestedUnits, d.dealerCapacity)),
      0
    );
    if (wanted > 0 || model.cumulativeUnitsSold > 0) return wanted;
  }
  return model.cumulativeUnitsSold > 0 ? model.lastQuarterUnitsSold : null;
}

/** The manager's own estimate of the demand for the coming quarter */
export function estimateDemand(ctx: DutyContext, model: VehicleModel): number | null {
  const wanted = getWantedUnits(model);
  if (wanted === null) return null;
  const { seed, date } = ctx.state;
  return (
    wanted *
    misjudge(ctx.skill, DEMAND_MISJUDGEMENT, seed, `demand:${model.id}`, date.totalQuartersElapsed)
  );
}

export function getCapacity(company: CompanyState): number {
  return company.factories.reduce(
    (sum, f) => sum + (f.status === 'active' ? f.capacityPerQuarter : 0),
    0
  );
}

/** Cheapest way to get a car into a region; plants that build it already are preferred */
export function computeSupplyCostUsd(
  ctx: DutyContext,
  model: VehicleModel,
  regionId: string
): number {
  const { company, state, dataset } = ctx;
  const building = company.factories.filter((f) => getUnitsOfModel(f, model.id) > 0);
  const plants = building.length > 0 ? building : company.factories;
  if (plants.length === 0) return model.unitCostUsd;
  return (
    model.unitCostUsd +
    Math.min(
      ...plants.map((f) =>
        computeDeliveryCostUsd(model.unitCostUsd, f.regionId, regionId, state, dataset)
      )
    )
  );
}
