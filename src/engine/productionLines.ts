import { FACTORY_TIERS, computeFactoryFixedCostUsd, computeFactoryValueUsd } from './factoryTiers';
import type { PlayerCommand } from './types/commands';
import type { FactoryState, ProductionOrder, VehicleModel } from './types/gameState';

/** Equipping one more line, as a share of what the plant cost to build */
const LINE_SETUP_COST_SHARE = 0.08;

type ModelFamilyMember = Pick<VehicleModel, 'id' | 'parentModelId' | 'status'>;

/** Everything a plant builds, whether it is one model or several */
export function getPlantOrders(factory: FactoryState): ProductionOrder[] {
  if (factory.assignedModelId === null) return [];
  return [
    { modelId: factory.assignedModelId, units: factory.targetProductionUnits },
    ...(factory.additionalOrders ?? []),
  ];
}

export function getPlannedUnits(factory: FactoryState): number {
  return getPlantOrders(factory).reduce((sum, order) => sum + order.units, 0);
}

export function getUnitsOfModel(factory: FactoryState, modelId: string): number {
  return getPlantOrders(factory).find((order) => order.modelId === modelId)?.units ?? 0;
}

export function buildsModel(factory: FactoryState, modelId: string): boolean {
  return getPlantOrders(factory).some((order) => order.modelId === modelId);
}

/** Models that share a line without retooling: a car and the variants derived from it */
export function getFamilyId(modelId: string, models: ModelFamilyMember[]): string {
  return models.find((m) => m.id === modelId)?.parentModelId ?? modelId;
}

/** Craftsmen build any car by hand; every other plant needs a line for each model family */
export function getMaxLines(factory: Pick<FactoryState, 'tier' | 'expansionLevel'>): number {
  const { baseLines } = FACTORY_TIERS[factory.tier];
  return baseLines === null ? Infinity : baseLines + (factory.expansionLevel ?? 0);
}

export function computeLineSetupCostUsd(factory: FactoryState): number {
  if (getMaxLines(factory) === Infinity) return 0;
  return Math.round(computeFactoryValueUsd(factory) * LINE_SETUP_COST_SHARE);
}

/** Splits whole units by weight without losing one */
export function splitUnits(totalUnits: number, weights: number[]): number[] {
  const weightSum = weights.reduce((sum, w) => sum + w, 0);
  if (totalUnits <= 0 || weightSum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (totalUnits * w) / weightSum);
  const units = exact.map(Math.floor);
  const missing = totalUnits - units.reduce((sum, u) => sum + u, 0);
  exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, missing)
    .forEach(({ index }) => {
      units[index] += 1;
    });
  return units;
}

/** Shrinks all orders evenly when together they exceed what the plant can build */
export function fitToCapacity<T extends { units: number }>(orders: T[], capacity: number): T[] {
  const total = orders.reduce((sum, order) => sum + order.units, 0);
  if (total <= capacity) return orders;
  const units = splitUnits(capacity, orders.map((order) => order.units));
  return orders.map((order, i) => ({ ...order, units: units[i] }));
}

export interface PlantPlan {
  orders: ProductionOrder[];
  /** Lines that have to be equipped in addition to the existing ones */
  newLines: number;
  setupCostUsd: number;
  /** Models for which the plant has no line left */
  rejectedModelIds: string[];
}

/**
 * Works out what a wish list of models means for a plant. A line given up in the same quarter is
 * retooled for a new model free of charge; any further line has to be bought.
 */
export function planPlantOrders(
  factory: FactoryState,
  wanted: Array<Pick<ProductionOrder, 'modelId' | 'units'>>,
  models: ModelFamilyMember[]
): PlantPlan {
  const familyOf = (modelId: string) => getFamilyId(modelId, models);
  const current = getPlantOrders(factory);
  const setupByFamily = new Map<string, number>();
  for (const order of current) setupByFamily.set(familyOf(order.modelId), order.setupQuarters ?? 0);

  const unitsByModel = new Map<string, number>();
  for (const { modelId, units } of wanted) {
    const model = models.find((m) => m.id === modelId);
    if (!model || model.status === 'discontinued') continue;
    unitsByModel.set(modelId, Math.max(0, Math.round(units)));
  }

  const wantedFamilies = [...new Set([...unitsByModel.keys()].map(familyOf))];
  const kept = wantedFamilies.filter((id) => setupByFamily.has(id));
  const added = wantedFamilies
    .filter((id) => !setupByFamily.has(id))
    .slice(0, Math.max(0, getMaxLines(factory) - kept.length));
  // The first line of an idle plant is already there and ready to start
  const existingLines = Math.max(1, setupByFamily.size);
  const newLines =
    getMaxLines(factory) === Infinity
      ? 0
      : Math.max(0, kept.length + added.length - existingLines);

  // Lines of a plant that is being built or converted are equipped along with it
  const setupQuarters = factory.status === 'active' ? FACTORY_TIERS[factory.tier].retoolQuarters : 0;
  added.forEach((id, i) => setupByFamily.set(id, current.length === 0 && i === 0 ? 0 : setupQuarters));

  const orders: ProductionOrder[] = [];
  const rejectedModelIds: string[] = [];
  for (const [modelId, units] of unitsByModel) {
    const family = familyOf(modelId);
    if (!kept.includes(family) && !added.includes(family)) {
      rejectedModelIds.push(modelId);
      continue;
    }
    const wait = setupByFamily.get(family) ?? 0;
    orders.push(wait > 0 ? { modelId, units, setupQuarters: wait } : { modelId, units });
  }
  return {
    orders: fitToCapacity(orders, factory.capacityPerQuarter),
    newLines,
    setupCostUsd: newLines * computeLineSetupCostUsd(factory),
    rejectedModelIds,
  };
}

/** Writes orders to a plant. Models that can be built come first, so the main order is always ready */
export function setPlantOrders(
  factory: FactoryState,
  orders: ProductionOrder[],
  models: ModelFamilyMember[]
): void {
  let next = [...orders].sort(
    (a, b) => Number((a.setupQuarters ?? 0) > 0) - Number((b.setupQuarters ?? 0) > 0)
  );
  // With no line ready the whole plant stands still until the first one is
  const wait = next.length > 0 ? Math.min(...next.map((order) => order.setupQuarters ?? 0)) : 0;
  if (wait > 0) {
    if (factory.status === 'active') {
      factory.status = 'retooling';
      factory.quartersRemaining = wait;
    } else if (!factory.pendingTier) {
      factory.quartersRemaining += wait;
    }
    next = next
      .map(({ modelId, units, setupQuarters = 0 }) =>
        setupQuarters > wait
          ? { modelId, units, setupQuarters: setupQuarters - wait }
          : { modelId, units }
      )
      .sort((a, b) => Number('setupQuarters' in a) - Number('setupQuarters' in b));
  }

  const [main, ...additional] = next;
  factory.assignedModelId = main?.modelId ?? null;
  factory.targetProductionUnits = main?.units ?? 0;
  factory.additionalOrders = additional.length > 0 ? additional : undefined;

  const families = new Set(next.map((order) => getFamilyId(order.modelId, models))).size;
  const lineCount = getMaxLines(factory) === Infinity ? 1 : Math.max(1, families);
  if (lineCount !== (factory.lineCount ?? 1)) {
    factory.lineCount = lineCount > 1 ? lineCount : undefined;
    factory.fixedCostPerQuarterUsd = computeFactoryFixedCostUsd(factory);
  }
}

/**
 * After a conversion all lines are equipped, but there may be fewer of them than the models the
 * plant built by hand. Returns the models that had to go.
 */
export function dropOrdersWithoutLine(
  factory: FactoryState,
  models: ModelFamilyMember[]
): string[] {
  const orders = getPlantOrders(factory);
  const unitsByFamily = new Map<string, number>();
  for (const order of orders) {
    const family = getFamilyId(order.modelId, models);
    unitsByFamily.set(family, (unitsByFamily.get(family) ?? 0) + order.units);
  }
  const kept = new Set(
    [...unitsByFamily]
      .sort((a, b) => b[1] - a[1])
      .slice(0, getMaxLines(factory))
      .map(([family]) => family)
  );
  const staysOn = (order: ProductionOrder) => kept.has(getFamilyId(order.modelId, models));
  setPlantOrders(
    factory,
    orders.filter(staysOn).map(({ modelId, units }) => ({ modelId, units })),
    models
  );
  return orders.filter((order) => !staysOn(order)).map((order) => order.modelId);
}

/** Turns the older split between a car and its variants into orders of their own */
export function applyVariantSplit(
  factory: FactoryState,
  splits: Record<string, number>,
  models: ModelFamilyMember[]
): ProductionOrder[] {
  const main = factory.assignedModelId;
  if (main === null) return [];
  const familyId = getFamilyId(main, models);
  const members = models.filter(
    (m) =>
      (m.status === 'active' || m.status === 'facelift') &&
      getFamilyId(m.id, models) === familyId &&
      (splits[m.id] ?? 0) > 0
  );
  const orders = getPlantOrders(factory);
  if (members.length === 0) return orders;
  const isMember = (order: ProductionOrder) => getFamilyId(order.modelId, models) === familyId;
  const total = orders.filter(isMember).reduce((sum, order) => sum + order.units, 0);
  const units = splitUnits(total, members.map((m) => splits[m.id]));
  return [
    ...members.map((m, i) => ({ modelId: m.id, units: units[i] })),
    ...orders.filter((order) => !isMember(order)),
  ];
}

export type PlantOrderCommand = Extract<
  PlayerCommand,
  {
    type:
      | 'setFactoryOrders'
      | 'assignFactoryModel'
      | 'setFactoryProduction'
      | 'setFactoryVariantSplit';
  }
>;

export function isPlantOrderCommand(cmd: PlayerCommand): cmd is PlantOrderCommand {
  return (
    cmd.type === 'setFactoryOrders' ||
    cmd.type === 'assignFactoryModel' ||
    cmd.type === 'setFactoryProduction' ||
    cmd.type === 'setFactoryVariantSplit'
  );
}

/** The models and amounts a command asks for, given what the plant builds so far */
export function resolveWantedOrders(
  cmd: PlantOrderCommand,
  factory: FactoryState,
  models: ModelFamilyMember[]
): Array<Pick<ProductionOrder, 'modelId' | 'units'>> {
  switch (cmd.type) {
    case 'setFactoryOrders':
      return cmd.payload.orders;
    case 'assignFactoryModel': {
      if (cmd.payload.modelId === null) return [];
      // A freshly assigned plant starts at full capacity instead of silently building nothing
      const units = getPlannedUnits(factory) || factory.capacityPerQuarter;
      return [{ modelId: cmd.payload.modelId, units }];
    }
    case 'setFactoryProduction': {
      const orders = getPlantOrders(factory);
      const target = Math.max(
        0,
        Math.min(factory.capacityPerQuarter, Math.round(cmd.payload.targetUnits))
      );
      const hasUnits = orders.some((order) => order.units > 0);
      const units = splitUnits(target, orders.map((order) => (hasUnits ? order.units : 1)));
      return orders.map((order, i) => ({ modelId: order.modelId, units: units[i] }));
    }
    case 'setFactoryVariantSplit':
      return applyVariantSplit(factory, cmd.payload.splits, models);
  }
}
