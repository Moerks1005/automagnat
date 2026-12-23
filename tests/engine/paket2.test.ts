import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import {
  computeFactoryCapacity,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  getTierUpgradeOffer,
} from '../../src/engine/factoryTiers';
import { createInitialGameState } from '../../src/engine/initGame';
import { computeFairValuePriceUsd } from '../../src/engine/modules/carValue';
import { computeAdvertisingUtility } from '../../src/engine/modules/distribution';
import { getAttributeExpectations, rateAttribute } from '../../src/engine/modules/rd';
import { startPriceWarIfThreatened } from '../../src/engine/modules/rivalMoves';
import { getRivalStrategy } from '../../src/engine/modules/rivalStrategy';
import {
  computeLearningFactor,
  computePurchasingFactor,
} from '../../src/engine/modules/scaleEffects';
import { computeDeliveryCostUsd, getImportTariffPct } from '../../src/engine/modules/shipping';
import { normalizeGameState } from '../../src/engine/normalizeState';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';

function newGame(homeRegionId = 'central_europe'): GameState {
  return createInitialGameState(
    { companyName: 'Prüfwerke', homeRegionId, difficulty: 'realistic', seed: 7 },
    STATIC_DATASET
  );
}

function step(
  state: GameState,
  commands: PlayerCommand[] = []
): { state: GameState; report: QuarterReport } {
  const { nextState, report } = stepQuarter(state, commands, STATIC_DATASET);
  return { state: nextState, report };
}

/** A well-funded game in which the plant builds the player's first car */
function gameWithCar(): { state: GameState; modelId: string } {
  let state = newGame();
  state.playerCompany.cashUsd = 2_000_000;
  // Any ready rival car serves as a template, so the test does not depend on development times
  const rival = state.aiCompanies[0];
  const model = structuredClone(rival.models[0]);
  model.id = 'player_car';
  model.status = 'active';
  model.ageQuarters = 0;
  state.playerCompany.components.push(...structuredClone(rival.components));
  state.playerCompany.models.push(model);
  model.regionalSalesEnabled = { central_europe: true };
  state = step(state, [
    {
      type: 'setRegionalDealerTier',
      payload: { regionId: 'central_europe', tier: 'capitals' },
    },
    {
      type: 'assignFactoryModel',
      payload: { factoryId: state.playerCompany.factories[0].id, modelId: model.id },
    },
    {
      type: 'setFactoryProduction',
      payload: { factoryId: state.playerCompany.factories[0].id, targetUnits: 40 },
    },
  ]).state;
  return { state, modelId: model.id };
}

describe('Kosten sinken mit Übung und Menge', () => {
  it('makes every further car cheaper, but never below the floor', () => {
    expect(computeLearningFactor(0)).toBe(1);
    expect(computeLearningFactor(2000)).toBeLessThan(computeLearningFactor(500));
    expect(computeLearningFactor(1e9)).toBeGreaterThan(0.67);
  });

  it('grants purchasing discounts to large makers only', () => {
    expect(computePurchasingFactor(100)).toBe(1);
    expect(computePurchasingFactor(10_000)).toBeLessThan(computePurchasingFactor(1000));
    expect(computePurchasingFactor(1e9)).toBeCloseTo(0.82, 5);
  });

  it('collects experience while a car is being built', () => {
    const { state, modelId } = gameWithCar();
    const before = state.playerCompany.models.find((m) => m.id === modelId)!;
    const after = step(state).state.playerCompany.models.find((m) => m.id === modelId)!;
    expect(after.experienceUnits!).toBeGreaterThan(before.experienceUnits ?? 0);
  });
});

describe('Werke wachsen', () => {
  it('builds new halls without stopping production', () => {
    let { state } = gameWithCar();
    const plant = state.playerCompany.factories[0];
    const offer = getExpansionOffer(plant)!;
    expect(offer.capacityPerQuarter).toBe(plant.capacityPerQuarter * 2);

    const cashWithoutHalls = step(state).state.playerCompany.cashUsd;
    state = step(state, [{ type: 'expandFactory', payload: { factoryId: plant.id } }]).state;
    expect(cashWithoutHalls - state.playerCompany.cashUsd).toBe(offer.costUsd);
    expect(state.playerCompany.factories[0].lastQuarterProducedUnits).toBeGreaterThan(0);

    for (let q = 1; q < offer.quarters; q += 1) state = step(state).state;
    expect(state.playerCompany.factories[0].capacityPerQuarter).toBe(offer.capacityPerQuarter);
    expect(state.playerCompany.factories[0].expansionQuartersRemaining).toBeUndefined();
  });

  it('adds shifts for money and refuses more than the plant allows', () => {
    const state = newGame();
    state.playerCompany.cashUsd = 500_000;
    const plant = state.playerCompany.factories[0];
    const refused = step(state, [
      { type: 'setFactoryShifts', payload: { factoryId: plant.id, shifts: 2 } },
    ]).state;
    expect(refused.playerCompany.factories[0].shifts ?? 1).toBe(1);

    plant.tier = 'batch_line';
    plant.capacityPerQuarter = computeFactoryCapacity(plant);
    expect(computeShiftChangeCostUsd(plant, 2)).toBeGreaterThan(0);
    const grown = step(state, [
      { type: 'setFactoryShifts', payload: { factoryId: plant.id, shifts: 2 } },
    ]).state.playerCompany.factories[0];
    expect(grown.shifts).toBe(2);
    expect(grown.capacityPerQuarter).toBeGreaterThan(plant.capacityPerQuarter);
    expect(grown.fixedCostPerQuarterUsd).toBeGreaterThan(plant.fixedCostPerQuarterUsd);
  });

  it('never makes a plant smaller when it changes to a new kind of production', () => {
    const plant = { ...newGame().playerCompany.factories[0], tier: 'batch_line' as const, expansionLevel: 3 };
    const offer = getTierUpgradeOffer(plant, 'assembly_line');
    expect(offer.capacityPerQuarter).toBeGreaterThanOrEqual(computeFactoryCapacity(plant));
  });
});

describe('Überarbeitung', () => {
  it('keeps building and selling the present car until the new version is ready', () => {
    let { state, modelId } = gameWithCar();
    const findModel = () => state.playerCompany.models.find((m) => m.id === modelId)!;
    const before = structuredClone(findModel().attributes);
    state = step(state, [
      {
        type: 'setBudgets',
        payload: { rdBudgetUsd: 500, marketingBudgetUsd: 0, marketingFocus: 'reliability' },
      },
      { type: 'startFacelift', payload: { modelId, materialQuality: 30, workmanshipQuality: 30 } },
    ]).state;
    expect(findModel().status).toBe('facelift');
    expect(findModel().attributes).toEqual(before);
    expect(state.playerCompany.factories[0].lastQuarterProducedUnits).toBeGreaterThan(0);

    for (let q = 0; q < 20 && findModel().status === 'facelift'; q += 1) {
      state = step(state, [
        {
          type: 'setBudgets',
          payload: { rdBudgetUsd: 20_000, marketingBudgetUsd: 0, marketingFocus: 'reliability' },
        },
      ]).state;
    }
    expect(findModel().status).toBe('active');
    expect(findModel().pendingFacelift).toBeUndefined();
    expect(findModel().materialQuality).toBe(30);
  });
});

describe('Was ein Auto den Kunden wert ist', () => {
  it('depends on the car, not on what it cost to build', () => {
    const state = newGame();
    const rival = state.aiCompanies[0];
    const car = rival.models[0];
    const value = (model: typeof car) =>
      computeFairValuePriceUsd(rival, model, rival.homeRegionId, state, STATIC_DATASET);
    expect(value({ ...car, unitCostUsd: car.unitCostUsd * 3 })).toBe(value(car));

    const attributes = { ...car.attributes };
    for (const key of Object.keys(attributes) as Array<keyof typeof attributes>) {
      attributes[key] = Math.min(100, attributes[key] + 10);
    }
    expect(value({ ...car, attributes })).toBeGreaterThan(value(car) * 1.1);
  });

  it('raises expectations gradually instead of at the turn of an era', () => {
    const at = (year: number) => getAttributeExpectations(STATIC_DATASET.eras, year).performance;
    const largestStep = Math.max(
      ...Array.from({ length: 35 }, (_, i) => at(1901 + i) / at(1900 + i) - 1)
    );
    expect(largestStep).toBeLessThan(0.15);
    expect(at(1935)).toBeGreaterThan(at(1905));
  });

  it('makes the last points hard to earn', () => {
    const gain = (from: number) => rateAttribute(from + 20, 100) - rateAttribute(from, 100);
    expect(gain(100)).toBeLessThan(gain(30) * 0.6);
    expect(rateAttribute(300, 100)).toBeLessThan(100);
  });
});

describe('Fracht und Zoll', () => {
  it('charges no customs duty between regions of the United States', () => {
    const state = newGame('us_midwest');
    expect(getImportTariffPct('us_midwest', 'us_northeast', state)).toBe(0);
    expect(getImportTariffPct('uk_ireland', 'us_northeast', state)).toBeGreaterThan(0);
    expect(
      computeDeliveryCostUsd(500, 'uk_ireland', 'us_northeast', state, STATIC_DATASET)
    ).toBeGreaterThan(computeDeliveryCostUsd(500, 'us_midwest', 'us_northeast', state, STATIC_DATASET));
  });
});

describe('Werbung', () => {
  it('attracts buyers with diminishing returns', () => {
    const state = newGame();
    const effect = (marketingBudgetUsd: number) =>
      computeAdvertisingUtility({ ...state.playerCompany, marketingBudgetUsd }, state, STATIC_DATASET);
    expect(effect(0)).toBe(0);
    expect(effect(4000)).toBeGreaterThan(effect(2000));
    expect(effect(4000)).toBeLessThan(effect(2000) * 2);
  });
});

describe('Rivalen', () => {
  it('follow all four strategies', () => {
    const used = new Set(STATIC_DATASET.manufacturers.map((m) => getRivalStrategy(m.personality)));
    expect([...used].sort()).toEqual(['luxury', 'mass', 'range', 'sport']);
  });

  it('start a price war only when the player takes a large part of their market', () => {
    const state = newGame();
    const rival = state.aiCompanies.find((c) => c.homeRegionId === 'central_europe')!;
    rival.cashUsd = 500_000;
    const defend = (playerShare: number) => {
      rival.priceWar = undefined;
      state.regionStates.central_europe.companyMarketShares = {
        [state.playerCompany.id]: playerShare,
        [rival.id]: 0.1,
      };
      const logs: string[] = [];
      startPriceWarIfThreatened(rival, {
        personality: STATIC_DATASET.manufacturers.find((m) => m.id === rival.id)!.personality,
        state,
        dataset: STATIC_DATASET,
        isGlobalCrisis: false,
        aiLabel: rival.name ?? rival.id,
        logs,
      });
      return logs;
    };
    const personality = STATIC_DATASET.manufacturers.find((m) => m.id === rival.id)!.personality;
    personality.aggressiveness = Math.max(personality.aggressiveness, 0.6);
    expect(defend(0.01)).toHaveLength(0);
    expect(defend(0.4)[0]).toContain('Preiskampf');
    expect(rival.priceWar?.priceFactor).toBeLessThan(1);
  });
});

describe('Alte Spielstände', () => {
  it('load without the new figures and keep running', () => {
    const { state } = gameWithCar();
    const old = structuredClone(state);
    delete old.marketPriceLevel;
    for (const company of [old.playerCompany, ...old.aiCompanies]) {
      for (const model of company.models) delete model.experienceUnits;
      for (const plant of company.factories) {
        delete plant.expansionLevel;
        delete plant.shifts;
      }
    }
    // Saves from before kept the improved car in the model itself while the facelift was running
    old.playerCompany.models[0].status = 'facelift';
    let loaded = normalizeGameState(old, STATIC_DATASET);
    for (let q = 0; q < 6; q += 1) loaded = step(loaded).state;
    expect(loaded.playerCompany.models[0].status).toBe('active');
    expect(Number.isFinite(loaded.playerCompany.cashUsd)).toBe(true);
  });
});
