import { syncFactoryFigures } from '../../engine/factoryTiers';
import {
  fitToCapacity,
  getFamilyId,
  getPlantOrders,
  isPlantOrderCommand,
  planPlantOrders,
  resolveWantedOrders,
  setPlantOrders,
} from '../../engine/productionLines';
import type { PlayerCommand } from '../../engine/types/commands';
import type { FactoryTierId } from '../../engine/types/dataSchemas';
import type { FactoryState, ProductionOrder, VehicleModel } from '../../engine/types/gameState';

/** A plant with all orders of the current quarter already applied */
export interface PlannedPlant {
  /** The plant as it stands today */
  plant: FactoryState;
  /** The same plant with the planned shifts and lines */
  base: FactoryState;
  orders: ProductionOrder[];
  plannedUnits: number;
  newLines: number;
  setupCostUsd: number;
  /** Quarters without any output that the planned change of models causes */
  standstillQuarters: number;
  hasNewModels: boolean;
  exportAllocations: Record<string, number>;
  queuedUpgradeTier: FactoryTierId | null;
  isExpansionQueued: boolean;
}

export function planPlant(
  plant: FactoryState,
  commands: PlayerCommand[],
  models: VehicleModel[],
  /** Part of the building costs the production manager saves, 0..1 */
  costDiscount: number
): PlannedPlant {
  const base: FactoryState = { ...plant };
  let exportAllocations = { ...plant.exportAllocations };
  let queuedUpgradeTier: FactoryTierId | null = null;
  let isExpansionQueued = false;
  let newLines = 0;
  let setupCostUsd = 0;

  // Shifts take effect right away, so all figures below already include a planned change
  for (const cmd of commands) {
    if (cmd.type === 'setFactoryShifts' && cmd.payload.factoryId === plant.id) {
      base.shifts = cmd.payload.shifts;
      syncFactoryFigures(base);
      setPlantOrders(base, fitToCapacity(getPlantOrders(base), base.capacityPerQuarter), models);
    }
  }
  for (const cmd of commands) {
    if (isPlantOrderCommand(cmd) && cmd.payload.factoryId === plant.id) {
      const plan = planPlantOrders(base, resolveWantedOrders(cmd, base, models), models);
      setPlantOrders(base, plan.orders, models);
      newLines += plan.newLines;
      setupCostUsd += Math.round(plan.setupCostUsd * (1 - costDiscount));
    } else if (cmd.type === 'setExportAllocations' && cmd.payload.factoryId === plant.id) {
      exportAllocations = { ...cmd.payload.allocations };
    } else if (cmd.type === 'upgradeFactory' && cmd.payload.factoryId === plant.id) {
      queuedUpgradeTier = cmd.payload.targetTier;
    } else if (cmd.type === 'expandFactory' && cmd.payload.factoryId === plant.id) {
      isExpansionQueued = true;
    }
  }

  const standstillQuarters =
    plant.status === 'active' && base.status === 'retooling' ? base.quartersRemaining : 0;
  const orders = getPlantOrders(base);
  const currentIds = getPlantOrders(plant).map((order) => order.modelId);
  return {
    plant,
    // The standstill only begins with the next quarter
    base: { ...base, status: plant.status, quartersRemaining: plant.quartersRemaining },
    orders,
    plannedUnits: orders.reduce((sum, order) => sum + order.units, 0),
    newLines,
    setupCostUsd,
    standstillQuarters,
    hasNewModels: orders.some((order) => !currentIds.includes(order.modelId)),
    exportAllocations,
    queuedUpgradeTier,
    isExpansionQueued,
  };
}

/** Adds a model with an even share of the plant, or less if fewer cars are wanted */
export function addModelToOrders(
  orders: ProductionOrder[],
  modelId: string,
  capacity: number,
  wantedUnits = Infinity
): ProductionOrder[] {
  const free = capacity - orders.reduce((sum, order) => sum + order.units, 0);
  const fairShare = Math.floor(capacity / (orders.length + 1));
  const units = Math.min(wantedUnits, Math.max(free, fairShare));
  return [...fitToCapacity(orders, capacity - units), { modelId, units }];
}

export function countUsedLines(orders: ProductionOrder[], models: VehicleModel[]): number {
  return new Set(orders.map((order) => getFamilyId(order.modelId, models))).size;
}
