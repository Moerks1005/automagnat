import {
  FACTORY_TIERS,
  SHIFT_CONFIG,
  computeFactoryCapacity,
  computeFactoryFixedCostUsd,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  syncFactoryFigures,
  type FactoryShifts,
} from '../factoryTiers';
import {
  buildsModel,
  fitToCapacity,
  getPlantOrders,
  planPlantOrders,
  setPlantOrders,
} from '../productionLines';
import type { FactoryState, ProductionOrder, VehicleModel } from '../types/gameState';
import {
  countModelStock,
  estimateDemand,
  getCapacity,
  getWantedUnits,
  hasDuty,
  pay,
  type DutyContext,
} from './managerDuties';
import { getBuildingDiscount } from './managerSkill';
import { isInProduction } from './rd';
import { MIN_EXPORT_PROFIT_RATIO, computeExportProfitRatio } from './shipping';

/** First batch of a car nobody has seen yet */
const FIRST_BATCH_UNITS = 25;

function findBuiltModels(ctx: DutyContext, factory: FactoryState): VehicleModel[] {
  return getPlantOrders(factory)
    .map((order) => ctx.company.models.find((m) => m.id === order.modelId))
    .filter((m): m is VehicleModel => m !== undefined && isInProduction(m));
}

/** Gives cars without a plant a place, and idle plants a car */
function assignModels(ctx: DutyContext): void {
  const { company, state, dataset, manualOverrideKeys, logs } = ctx;
  const discount = getBuildingDiscount(company, state.date.totalQuartersElapsed, dataset);
  const models = company.models.filter(isInProduction);
  const plants = company.factories.filter(
    (f) => f.status === 'active' && !manualOverrideKeys.has(`factory_model:${f.id}`)
  );
  const isBuilt = (model: VehicleModel) => company.factories.some((f) => buildsModel(f, model.id));

  const place = (model: VehicleModel, candidates: FactoryState[]): boolean => {
    const options = candidates.map((factory) => {
      const orders = getPlantOrders(factory);
      const units = Math.min(FIRST_BATCH_UNITS, Math.floor(factory.capacityPerQuarter / (orders.length + 1)));
      const attempt = (kept: ProductionOrder[]) =>
        planPlantOrders(
          factory,
          [...fitToCapacity(kept, factory.capacityPerQuarter - units), { modelId: model.id, units }],
          company.models
        );
      let plan = attempt(orders);
      if (plan.rejectedModelIds.length > 0) {
        // No line left: a car that nobody asks for any more has to make way
        const kept = orders.filter((order) => {
          const other = company.models.find((m) => m.id === order.modelId);
          return other && getWantedUnits(other) !== 0;
        });
        if (kept.length < orders.length) plan = attempt(kept);
      }
      return { factory, plan, isIdle: orders.length === 0 };
    });
    const possible = options
      .filter(({ plan }) => plan.rejectedModelIds.length === 0)
      .sort(
        (a, b) =>
          Number(b.isIdle) - Number(a.isIdle) || a.plan.setupCostUsd - b.plan.setupCostUsd
      );
    for (const { factory, plan } of possible) {
      const costUsd = Math.round(plan.setupCostUsd * (1 - discount));
      if (!pay(ctx, `Neue Linie in „${factory.name}“ (Produktionsleitung)`, costUsd)) continue;
      setPlantOrders(factory, plan.orders, company.models);
      logs.push({
        role: 'production',
        message: `„${model.name}“ wird jetzt in „${factory.name}“ gebaut${costUsd > 0 ? `, die neue Linie kostet $${costUsd.toLocaleString('de-DE')}` : ''}.`,
      });
      return true;
    }
    return false;
  };

  // A car that was taken off the plants on purpose stays off
  for (const model of models) {
    if (!isBuilt(model) && (model.experienceUnits ?? 0) === 0) place(model, plants);
  }
  for (const factory of plants) {
    if (getPlantOrders(factory).length > 0) continue;
    const mostWanted = [...models].sort(
      (a, b) => (getWantedUnits(b) ?? FIRST_BATCH_UNITS) - (getWantedUnits(a) ?? FIRST_BATCH_UNITS)
    )[0];
    if (mostWanted) place(mostWanted, [factory]);
  }
}

function planUnits(ctx: DutyContext, model: VehicleModel): number {
  const { company, manager } = ctx;
  const stock = countModelStock(company, model.id);
  const demand = estimateDemand(ctx, model);
  if (demand === null) return Math.max(0, FIRST_BATCH_UNITS - stock);
  const bufferPct = Number(manager.rules.safetyBufferPct ?? 15);
  return Math.max(0, Math.round(demand * (1 + bufferPct / 100)) - stock);
}

function adjustVolumes(ctx: DutyContext): void {
  const { company, manualOverrideKeys, logs } = ctx;
  const plants = company.factories.filter(
    (f) => f.status === 'active' && !manualOverrideKeys.has(`factory_prod:${f.id}`)
  );
  // What the player has fixed by hand counts towards the plan
  const missing = new Map<string, number>();
  const openCapacity = new Map<string, number>();
  for (const model of company.models.filter(isInProduction)) {
    const fixed = company.factories
      .filter((f) => f.status === 'active' && !plants.includes(f))
      .flatMap(getPlantOrders)
      .reduce((sum, order) => sum + (order.modelId === model.id ? order.units : 0), 0);
    missing.set(model.id, Math.max(0, planUnits(ctx, model) - fixed));
    openCapacity.set(
      model.id,
      plants.reduce((sum, f) => sum + (buildsModel(f, model.id) ? f.capacityPerQuarter : 0), 0)
    );
  }

  for (const factory of plants) {
    const orders = getPlantOrders(factory);
    const wishes = orders.map((order) => {
      const open = openCapacity.get(order.modelId);
      const units = missing.get(order.modelId);
      if (!open || units === undefined) return order;
      const share = factory.capacityPerQuarter / open;
      return { ...order, units: Math.min(factory.capacityPerQuarter, Math.round(units * share)) };
    });
    const planned = fitToCapacity(wishes, factory.capacityPerQuarter);
    const changes = planned
      .map((order, i) => ({ ...order, previousUnits: orders[i].units }))
      .filter((order) => order.units !== order.previousUnits);
    if (changes.length === 0) continue;
    setPlantOrders(factory, planned, company.models);

    const texts = changes
      .filter((c) => Math.abs(c.units - c.previousUnits) >= 4)
      .map((c) => {
        const name = company.models.find((m) => m.id === c.modelId)?.name ?? c.modelId;
        return `${name} ${c.previousUnits} → ${c.units}`;
      });
    if (texts.length > 0) {
      logs.push({
        role: 'production',
        message: `Stückzahl in „${factory.name}“ angepasst: ${texts.join(', ')} pro Quartal.`,
      });
    }
  }
}

function routeExports(ctx: DutyContext): void {
  const { company, state, dataset, manualOverrideKeys } = ctx;
  for (const factory of company.factories) {
    if (factory.status !== 'active' || manualOverrideKeys.has(`factory_alloc:${factory.id}`)) continue;
    const builtModels = findBuiltModels(ctx, factory);
    if (builtModels.length === 0) continue;

    const scores: Record<string, number> = {};
    for (const region of dataset.regions) {
      const isLocal = region.id === factory.regionId;
      const presence = company.dealerPresence[region.id] ?? 0;
      if (presence < 0.05 && !isLocal) continue;

      const sellable = builtModels.filter(
        (model) =>
          model.regionalSalesEnabled[region.id] &&
          model.complianceByRegion[region.id]?.status !== 'banned'
      );
      if (sellable.length === 0) continue;
      // Models of one plant share its routes, so the most profitable one decides
      const profitRatio = Math.max(
        ...sellable.map((model) =>
          computeExportProfitRatio(model, factory.regionId, region.id, state, dataset)
        )
      );
      if (profitRatio < MIN_EXPORT_PROFIT_RATIO) continue;

      // Cars go where buyers were last seen; new markets are supplied by their size
      const demanded = sellable.reduce((sum, model) => {
        const demand = model.lastQuarterDemand?.[region.id];
        return sum + (demand ? Math.min(demand.interestedUnits, demand.dealerCapacity) : 0);
      }, 0);
      const stock = sellable.reduce(
        (sum, model) => sum + (company.regionalInventory[region.id]?.[model.id] ?? 0),
        0
      );
      const marketPull =
        (state.regionStates[region.id]?.totalMarketSizeUnits ?? 100) * Math.max(0.08, presence);
      const hasHistory = builtModels.some((m) => m.lastQuarterDemand);
      scores[region.id] = hasHistory
        ? Math.max(0.5, demanded * 1.15 - stock)
        : marketPull * Math.min(1, profitRatio) * (isLocal ? 1.6 : 1);
    }

    const scoreSum = Object.values(scores).reduce((sum, score) => sum + score, 0);
    const allocations: Record<string, number> = {};
    for (const [regionId, score] of Object.entries(scores)) {
      const pct = Math.round((score / scoreSum) * 100);
      if (pct > 0) allocations[regionId] = pct;
    }
    if (Object.keys(allocations).length > 0) factory.exportAllocations = allocations;
  }
}

/** Average profit per car sold last quarter, before overheads */
function computeUnitMarginUsd(models: VehicleModel[]): number {
  const sold = models.reduce((sum, m) => sum + m.lastQuarterUnitsSold, 0);
  if (sold <= 0) return 0;
  const grossUsd = models.reduce(
    (sum, m) => sum + m.lastQuarterRevenueUsd - m.lastQuarterUnitsSold * m.unitCostUsd,
    0
  );
  return grossUsd / sold;
}

function setShifts(ctx: DutyContext, factory: FactoryState, shifts: FactoryShifts): void {
  factory.shifts = shifts;
  syncFactoryFigures(factory);
  setPlantOrders(
    factory,
    fitToCapacity(getPlantOrders(factory), factory.capacityPerQuarter),
    ctx.company.models
  );
}

/** Adds halls or shifts while cars sell out, and sends shifts home when they do not */
function adjustCapacity(ctx: DutyContext): void {
  const { company, state, dataset, manualOverrideKeys, logs } = ctx;
  const plants = company.factories.filter(
    (f) => f.status === 'active' && !manualOverrideKeys.has(`factory_size:${f.id}`)
  );
  const models = company.models.filter((m) => isInProduction(m) && m.cumulativeUnitsSold > 0);
  if (plants.length === 0 || models.length === 0) return;

  const demand = models.reduce((sum, m) => sum + (estimateDemand(ctx, m) ?? 0), 0);
  const capacity = getCapacity(company);
  if (demand < capacity * 0.5) {
    const plant = plants.find((f) => (f.shifts ?? 1) > 1);
    if (plant) {
      setShifts(ctx, plant, ((plant.shifts ?? 1) - 1) as FactoryShifts);
      logs.push({ role: 'production', message: `Eine Schicht in „${plant.name}“ gestrichen, weil zu wenig zu tun ist.` });
    }
    return;
  }
  // Halls under construction will help soon
  if (demand <= capacity || company.factories.some((f) => f.expansionQuartersRemaining)) return;

  const marginUsd = computeUnitMarginUsd(models);
  const discount = getBuildingDiscount(company, state.date.totalQuartersElapsed, dataset);
  const paysOff = (addedCapacity: number, addedFixedUsd: number, unitMarginUsd: number) =>
    Math.min(demand - capacity, addedCapacity) * 0.8 * unitMarginUsd > addedFixedUsd * 1.3;

  for (const plant of [...plants].sort((a, b) => b.capacityPerQuarter - a.capacityPerQuarter)) {
    const offer = getExpansionOffer(plant);
    if (
      offer &&
      paysOff(
        offer.capacityPerQuarter - plant.capacityPerQuarter,
        offer.fixedCostPerQuarterUsd - plant.fixedCostPerQuarterUsd,
        marginUsd
      )
    ) {
      const costUsd = Math.round(offer.costUsd * (1 - discount));
      if (pay(ctx, `Neue Hallen für „${plant.name}“ (Produktionsleitung)`, costUsd)) {
        plant.expansionQuartersRemaining = offer.quarters;
        logs.push({
          role: 'production',
          message: `Neue Hallen für „${plant.name}“ in Auftrag gegeben ($${costUsd.toLocaleString('de-DE')}), weil mehr Autos gefragt sind, als Sie bauen können.`,
        });
        return;
      }
    }
    const shifts = ((plant.shifts ?? 1) + 1) as FactoryShifts;
    if (shifts > FACTORY_TIERS[plant.tier].maxShifts) continue;
    const larger = { ...plant, shifts };
    const extraWage = SHIFT_CONFIG[shifts].laborFactor - SHIFT_CONFIG[plant.shifts ?? 1].laborFactor;
    const extraWageUsd = models[0].unitCostUsd * 0.35 * extraWage;
    if (
      paysOff(
        computeFactoryCapacity(larger) - plant.capacityPerQuarter,
        computeFactoryFixedCostUsd(larger) - plant.fixedCostPerQuarterUsd,
        marginUsd - extraWageUsd
      ) &&
      pay(ctx, `Neue Schicht in „${plant.name}“ (Produktionsleitung)`, computeShiftChangeCostUsd(plant, shifts))
    ) {
      setShifts(ctx, plant, shifts);
      logs.push({
        role: 'production',
        message: `„${plant.name}“ arbeitet jetzt in ${shifts} Schichten, weil mehr Autos gefragt sind.`,
      });
      return;
    }
  }

  if (demand > capacity * 1.3 && plants.every((f) => !getExpansionOffer(f))) {
    logs.push({
      role: 'production',
      message: 'Empfehlung: Die Werke sind voll und nicht weiter ausbaubar. Eine modernere Fertigung oder ein neues Werk entscheiden Sie selbst.',
    });
  }
}

export function runProductionDuties(ctx: DutyContext): void {
  const { rules } = ctx.manager;
  if (hasDuty(ctx, 'autoAssignModels')) assignModels(ctx);
  if (hasDuty(ctx, 'autoExpand')) adjustCapacity(ctx);
  if (rules.autoAdjustVolume !== false) adjustVolumes(ctx);
  if (rules.autoOptimizeExportRouting !== false) routeExports(ctx);
}
