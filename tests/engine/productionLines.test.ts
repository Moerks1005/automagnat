import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import {
  FACTORY_TIERS,
  computeFactoryFixedCostUsd,
  syncFactoryFigures,
} from '../../src/engine/factoryTiers';
import { createInitialGameState } from '../../src/engine/initGame';
import { forecastModelSales } from '../../src/engine/modules/forecast';
import { normalizeGameState } from '../../src/engine/normalizeState';
import {
  computeLineSetupCostUsd,
  fitToCapacity,
  getMaxLines,
  getPlannedUnits,
  getPlantOrders,
  splitUnits,
} from '../../src/engine/productionLines';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { FactoryTierId } from '../../src/engine/types/dataSchemas';
import type { FactoryState, GameState } from '../../src/engine/types/gameState';
import { addModelToOrders, planPlant } from '../../src/ui/lib/plantPlan';

const HOME = 'central_europe';

/** A rich company with finished cars a, b, c, d and a variant of a, all built from rival parts */
function gameWithModels(tier: FactoryTierId, orders: Record<string, number>): GameState {
  const state = createInitialGameState(
    { companyName: 'Linienwerke', homeRegionId: HOME, difficulty: 'realistic', seed: 11 },
    STATIC_DATASET
  );
  state.date.year = 1920;
  const player = state.playerCompany;
  player.cashUsd = 5_000_000;
  const rival = state.aiCompanies[0];
  player.components.push(...structuredClone(rival.components));
  for (const id of ['a', 'b', 'c', 'd', 'a_sport']) {
    const model = structuredClone(rival.models[0]);
    Object.assign(model, {
      id,
      name: `Modell ${id}`,
      status: 'active',
      parentModelId: id === 'a_sport' ? 'a' : undefined,
      regionalSalesEnabled: { [HOME]: true },
      supplierKitIds: [],
    });
    player.models.push(model);
  }
  const plant = player.factories[0];
  plant.tier = tier;
  syncFactoryFigures(plant);
  const [main, ...rest] = Object.entries(orders).map(([modelId, units]) => ({ modelId, units }));
  if (main) {
    plant.assignedModelId = main.modelId;
    plant.targetProductionUnits = main.units;
    if (rest.length > 0) {
      plant.additionalOrders = rest;
      if (tier !== 'workshop') plant.lineCount = Object.keys(orders).length;
      syncFactoryFigures(plant);
    }
  }
  return state;
}

function order(state: GameState, orders: Record<string, number>): PlayerCommand {
  return {
    type: 'setFactoryOrders',
    payload: {
      factoryId: state.playerCompany.factories[0].id,
      orders: Object.entries(orders).map(([modelId, units]) => ({ modelId, units })),
    },
  };
}

function step(state: GameState, ...commands: PlayerCommand[]) {
  const { nextState, report } = stepQuarter(state, commands, STATIC_DATASET);
  const built = (modelId: string) =>
    report.modelSummaries.find((m) => m.modelId === modelId)?.unitsProduced ?? 0;
  return { state: nextState, report, built, plant: nextState.playerCompany.factories[0] };
}

const unitsOf = (plant: FactoryState) =>
  Object.fromEntries(getPlantOrders(plant).map((o) => [o.modelId, o.units]));

describe('Manufaktur', () => {
  it('builds any number of models side by side without retooling or extra costs', () => {
    const start = gameWithModels('workshop', { a: 65 });
    const next = step(start, order(start, { a: 20, b: 20, c: 15, d: 10 }));
    expect(['a', 'b', 'c', 'd'].map(next.built)).toEqual([20, 20, 15, 10]);
    expect(next.plant.status).toBe('active');
    expect(next.plant.fixedCostPerQuarterUsd).toBe(FACTORY_TIERS.workshop.fixedCostPerQuarterUsd);
    expect(next.report.oneOffPayments ?? []).toEqual([]);
  });

  it('switches models from one quarter to the next', () => {
    const start = gameWithModels('workshop', { a: 40 });
    const next = step(start, order(start, { b: 40 }));
    expect(next.built('b')).toBe(40);
    expect(next.built('a')).toBe(0);
  });

  it('never builds more than its capacity', () => {
    const start = gameWithModels('workshop', { a: 65 });
    const next = step(start, order(start, { a: 65, b: 65 }));
    expect(next.built('a') + next.built('b')).toBe(65);
  });

  it('keeps the largest models when a conversion leaves too few lines', () => {
    const start = gameWithModels('workshop', { a: 10, b: 25, c: 20, d: 5 });
    let next = step(start, {
      type: 'upgradeFactory',
      payload: { factoryId: start.playerCompany.factories[0].id, targetTier: 'batch_line' },
    });
    while (next.plant.status !== 'active') next = step(next.state);
    expect(unitsOf(next.plant)).toEqual({ b: 25, c: 20 });
    expect(next.plant.lineCount).toBe(2);
    expect(next.plant.fixedCostPerQuarterUsd).toBe(computeFactoryFixedCostUsd(next.plant));
  });
});

describe('Linien', () => {
  it('equips a new line for money while the rest of the plant keeps building', () => {
    const start = gameWithModels('assembly_line', { a: 1200 });
    const fixedBefore = start.playerCompany.factories[0].fixedCostPerQuarterUsd;
    const setupCostUsd = computeLineSetupCostUsd(start.playerCompany.factories[0]);
    let next = step(start, order(start, { a: 800, b: 400 }));
    expect(next.report.oneOffPayments?.map((p) => p.amountUsd)).toEqual([-setupCostUsd]);
    expect(next.plant.fixedCostPerQuarterUsd).toBe(Math.round(fixedBefore * 1.05));
    for (let q = 0; q < FACTORY_TIERS.assembly_line.retoolQuarters; q += 1) {
      expect(next.plant.status).toBe('active');
      expect([next.built('a'), next.built('b')]).toEqual([800, 0]);
      next = step(next.state);
    }
    expect([next.built('a'), next.built('b')]).toEqual([800, 400]);
  });

  it('retools only the line whose model changes', () => {
    const start = gameWithModels('assembly_line', { a: 700, b: 500 });
    const next = step(start, order(start, { a: 700, c: 500 }));
    expect(next.report.oneOffPayments ?? []).toEqual([]);
    expect([next.built('a'), next.built('b'), next.built('c')]).toEqual([700, 0, 0]);
    expect(getPlantOrders(next.plant)[1].setupQuarters).toBe(2);
  });

  it('stops the whole plant when its only line gets another model', () => {
    const start = gameWithModels('batch_line', { a: 200 });
    let next = step(start, order(start, { b: 200 }));
    expect(next.plant.status).toBe('retooling');
    next = step(next.state);
    expect(next.built('b')).toBe(0);
    expect(step(next.state).built('b')).toBe(200);
  });

  it('waits for the line in setup when the running model is taken off', () => {
    const start = gameWithModels('assembly_line', { a: 1200 });
    const equipping = step(start, order(start, { a: 800, b: 400 }));
    const next = step(equipping.state, order(equipping.state, { b: 1000 }));
    expect(next.plant.status).toBe('retooling');
    expect(next.plant.quartersRemaining).toBe(1);
    expect(step(step(next.state).state).built('b')).toBe(1000);
  });

  it('moves cars between equipped lines at once and lets variants share a line', () => {
    const start = gameWithModels('batch_line', { a: 130, b: 130 });
    const next = step(start, order(start, { a: 40, a_sport: 60, b: 160 }));
    expect([next.built('a'), next.built('a_sport'), next.built('b')]).toEqual([40, 60, 160]);
    expect(next.plant.lineCount).toBe(2);
  });

  it('limits the number of lines by type and size', () => {
    expect(getMaxLines({ tier: 'workshop' })).toBe(Infinity);
    expect(getMaxLines({ tier: 'assembly_line', expansionLevel: 2 })).toBe(5);
    const start = gameWithModels('batch_line', { a: 130, b: 130 });
    const next = step(start, order(start, { a: 100, b: 100, c: 60 }));
    expect(unitsOf(next.plant)).toEqual({ a: 100, b: 100 });
    expect(next.report.rejectedCommands?.join()).toContain('Keine Linie frei');
  });

  it('keeps the old orders running when the money for a line is missing', () => {
    const start = gameWithModels('assembly_line', { a: 1200 });
    start.playerCompany.cashUsd = 100;
    const next = step(start, order(start, { a: 800, b: 400 }));
    expect(unitsOf(next.plant)).toEqual({ a: 800 });
    expect(next.report.rejectedCommands?.length).toBeGreaterThan(0);
  });

  it('keeps the other models when one is discontinued', () => {
    const start = gameWithModels('assembly_line', { a: 700, b: 500 });
    const next = step(start, { type: 'discontinueModel', payload: { modelId: 'a' } });
    expect(unitsOf(next.plant)).toEqual({ b: 500 });
    expect(next.built('b')).toBe(500);
    expect(next.plant.lineCount).toBeUndefined();
  });

  it('delivers each model only to countries where it is on sale', () => {
    const start = gameWithModels('assembly_line', { a: 600, b: 600 });
    const { factories, models } = start.playerCompany;
    const abroad = STATIC_DATASET.regions.find((r) => r.id !== HOME)!.id;
    factories[0].exportAllocations = { [HOME]: 50, [abroad]: 50 };
    models.find((m) => m.id === 'a')!.regionalSalesEnabled = { [HOME]: true, [abroad]: true };
    models.find((m) => m.id === 'b')!.regionalSalesEnabled = { [HOME]: true, [abroad]: false };
    const inventory = step(start).state.playerCompany.regionalInventory[abroad];
    expect(inventory.a).toBeGreaterThan(0);
    expect(inventory.b ?? 0).toBe(0);
  });

  it('lets the production manager plan every model within the capacity', () => {
    const start = gameWithModels('assembly_line', { a: 600, b: 600 });
    const archetype = STATIC_DATASET.managers.find((m) => m.role === 'production')!;
    start.playerCompany.managers.production = {
      archetypeId: archetype.id,
      enabled: true,
      rules: {},
    } as unknown as GameState['playerCompany']['managers']['production'];
    start.playerCompany.globalImage.prestige = 100;
    for (const model of start.playerCompany.models) {
      model.lastQuarterUnitsSold = 100;
      model.cumulativeUnitsSold = 100;
    }
    const { plant } = step(start);
    // 100 cars plus the reserve of 15 %, give or take the manager's misjudgement
    for (const units of Object.values(unitsOf(plant))) {
      expect(units).toBeGreaterThan(100);
      expect(units).toBeLessThan(130);
    }
  });

  it('gives a forecast for each model of a plant', () => {
    const start = gameWithModels('assembly_line', { a: 600, b: 600 });
    for (const modelId of ['a', 'b']) {
      const { points } = forecastModelSales(
        { state: start, commands: [], modelId, priceFactors: [1] },
        STATIC_DATASET
      );
      expect(points[0].interestedUnits.high).toBeGreaterThan(0);
    }
  });
});

describe('Alte Spielstände', () => {
  it('turns a split between variants into orders without changing the output', () => {
    const start = gameWithModels('batch_line', { a: 200 });
    Object.assign(start.playerCompany.factories[0], {
      variantProductionSplit: { a: 60, a_sport: 40 },
    });
    const state = normalizeGameState(start, STATIC_DATASET);
    const plant = state.playerCompany.factories[0];
    expect(unitsOf(plant)).toEqual({ a: 120, a_sport: 80 });
    expect(plant.lineCount).toBeUndefined();
    expect('variantProductionSplit' in plant).toBe(false);
  });

  it('still understands the orders of older saves', () => {
    const start = gameWithModels('workshop', { a: 40 });
    const { id: factoryId } = start.playerCompany.factories[0];
    const next = step(
      start,
      { type: 'assignFactoryModel', payload: { factoryId, modelId: 'b' } },
      { type: 'setFactoryProduction', payload: { factoryId, targetUnits: 30 } }
    );
    expect(unitsOf(next.plant)).toEqual({ b: 30 });
  });
});

describe('Planung in der Oberfläche', () => {
  it('shows exactly what the next quarter will do', () => {
    const start = gameWithModels('assembly_line', { a: 1200 });
    const command = order(start, { a: 700, b: 500 });
    const { factories, models } = start.playerCompany;
    const planned = planPlant(factories[0], [command], models, 0);
    const { plant, report } = step(start, command);
    expect(planned.orders.map(({ modelId, units }) => [modelId, units])).toEqual(
      getPlantOrders(plant).map(({ modelId, units }) => [modelId, units])
    );
    expect(planned.base.fixedCostPerQuarterUsd).toBe(plant.fixedCostPerQuarterUsd);
    expect(report.oneOffPayments?.[0].amountUsd).toBe(-planned.setupCostUsd);
    expect(getPlannedUnits(factories[0])).toBe(1200);
  });

  it('makes room for an added model and loses no car while splitting', () => {
    expect(addModelToOrders([{ modelId: 'a', units: 65 }], 'b', 65)).toEqual([
      { modelId: 'a', units: 33 },
      { modelId: 'b', units: 32 },
    ]);
    expect(addModelToOrders([{ modelId: 'a', units: 65 }], 'b', 65, 10)).toEqual([
      { modelId: 'a', units: 55 },
      { modelId: 'b', units: 10 },
    ]);
    expect(splitUnits(10, [1, 1, 1]).reduce((sum, u) => sum + u, 0)).toBe(10);
    expect(fitToCapacity([{ units: 5 }, { units: 5 }], 10)).toEqual([{ units: 5 }, { units: 5 }]);
  });
});
