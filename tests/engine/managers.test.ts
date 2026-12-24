import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { syncFactoryFigures } from '../../src/engine/factoryTiers';
import { createInitialGameState } from '../../src/engine/initGame';
import {
  DEMAND_MISJUDGEMENT,
  computeManagerSkill,
  computePerkFactor,
  getBuildingDiscount,
  misjudge,
} from '../../src/engine/modules/managerSkill';
import { getPlantOrders } from '../../src/engine/productionLines';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { FactoryTierId } from '../../src/engine/types/dataSchemas';
import type { GameState } from '../../src/engine/types/gameState';

const HOME = 'central_europe';
type Rules = Record<string, boolean | number | string>;

/** A company with one finished car that is known to sell well at home */
function gameWithCar(tier: FactoryTierId = 'assembly_line'): GameState {
  const state = createInitialGameState(
    { companyName: 'Leitwerke', homeRegionId: HOME, difficulty: 'realistic', seed: 11 },
    STATIC_DATASET
  );
  state.date.year = 1920;
  const player = state.playerCompany;
  player.cashUsd = 2_000_000;
  player.globalImage.prestige = 60;
  const rival = state.aiCompanies[0];
  player.components.push(...structuredClone(rival.components));
  player.models.push(
    Object.assign(structuredClone(rival.models[0]), {
      id: 'a',
      name: 'Modell a',
      status: 'active',
      regionalSalesEnabled: { [HOME]: true },
      regionalPrices: { [HOME]: 5000 },
      supplierKitIds: [],
      experienceUnits: 0,
      cumulativeUnitsSold: 0,
    })
  );
  player.factories[0].tier = tier;
  player.factories[0].assignedModelId = null;
  syncFactoryFigures(player.factories[0]);
  return state;
}

function hire(state: GameState, archetypeId: string, rules?: Rules): void {
  const archetype = STATIC_DATASET.managers.find((m) => m.id === archetypeId)!;
  state.playerCompany.managers[archetype.role] = {
    role: archetype.role,
    archetypeId,
    hiredQuarter: 0,
    enabled: true,
    rules: rules ?? { ...archetype.defaultRules },
  };
}

function step(state: GameState, commands: PlayerCommand[] = []) {
  const { nextState, report } = stepQuarter(state, commands, STATIC_DATASET);
  return { player: nextState.playerCompany, report };
}

function setDemand(state: GameState, interestedUnits: number): void {
  const model = state.playerCompany.models[0];
  model.cumulativeUnitsSold = 1000;
  model.lastQuarterUnitsSold = 500;
  model.lastQuarterRevenueUsd = 500 * model.unitCostUsd * 1.5;
  model.lastQuarterDemand = {
    [HOME]: { interestedUnits, soldUnits: 500, dealerCapacity: interestedUnits },
  };
}

describe('Prestige und Können', () => {
  it.each([
    ['mgr_sales_junior', 10, true],
    ['mgr_sales_senior', 30, false],
    ['mgr_sales_senior', 40, true],
    ['mgr_sales_veteran', 40, false],
    ['mgr_sales_veteran', 50, true],
  ])('%s joins a company with prestige %i: %s', (archetypeId, prestige, joins) => {
    const state = gameWithCar();
    state.playerCompany.globalImage.prestige = prestige;
    const { player } = step(state, [{ type: 'hireManager', payload: { archetypeId } }]);
    expect(player.managers.sales?.archetypeId === archetypeId).toBe(joins);
  });

  it('rises with prestige, rank and time in the company', () => {
    expect(computeManagerSkill('junior', 60)).toBeGreaterThan(computeManagerSkill('junior', 30));
    expect(computeManagerSkill('senior', 40)).toBeGreaterThan(computeManagerSkill('junior', 40));
    expect(computeManagerSkill('junior', 40, 12)).toBeGreaterThan(computeManagerSkill('junior', 40));
    expect(computeManagerSkill('veteran', 100, 100)).toBeLessThan(100);
  });

  it('makes skilled people misjudge less', () => {
    const worst = (skill: number) =>
      Math.max(
        ...Array.from({ length: 200 }, (_, quarter) =>
          Math.abs(misjudge(skill, DEMAND_MISJUDGEMENT, 7, 'demand:a', quarter) - 1)
        )
      );
    expect(worst(90)).toBeLessThan(0.1);
    expect(worst(30)).toBeGreaterThan(0.5);
  });

  it('changes the discount on conversions with the current prestige', () => {
    const state = gameWithCar();
    hire(state, 'mgr_prod_senior');
    const discountAt = (prestige: number) => {
      state.playerCompany.globalImage.prestige = prestige;
      return getBuildingDiscount(state.playerCompany, 0, STATIC_DATASET);
    };
    expect(discountAt(70)).toBeGreaterThan(discountAt(30));
    expect(discountAt(35)).toBeCloseTo(0.035 * computePerkFactor(50), 5);
  });
});

describe('Aufgaben der Leitung', () => {
  it('runs a company from an idle plant to sales without any command', () => {
    let state = gameWithCar();
    hire(state, 'mgr_sales_veteran');
    hire(state, 'mgr_prod_veteran');
    for (let i = 0; i < 6; i++) state = stepQuarter(state, [], STATIC_DATASET).nextState;
    const [model] = state.playerCompany.models;
    expect(getPlantOrders(state.playerCompany.factories[0])[0].modelId).toBe('a');
    expect(model.cumulativeUnitsSold).toBeGreaterThan(50);
    expect(model.regionalPrices[HOME]).not.toBe(5000);
  });

  it('adds halls when more cars are wanted than can be built, and books the cost', () => {
    const state = gameWithCar();
    hire(state, 'mgr_prod_veteran');
    state.playerCompany.factories[0].assignedModelId = 'a';
    setDemand(state, state.playerCompany.factories[0].capacityPerQuarter * 3);
    const { player, report } = step(state);
    expect(player.factories[0].expansionQuartersRemaining).toBeGreaterThan(0);
    expect(report.oneOffPayments?.some((p) => p.label.includes('Produktionsleitung'))).toBe(true);
  });

  it('spends nothing when the player sets the budget to zero', () => {
    const state = gameWithCar();
    const { defaultRules } = STATIC_DATASET.managers.find((m) => m.id === 'mgr_prod_veteran')!;
    hire(state, 'mgr_prod_veteran', { ...defaultRules, investmentPct: 0 });
    state.playerCompany.factories[0].assignedModelId = 'a';
    setDemand(state, state.playerCompany.factories[0].capacityPerQuarter * 3);
    const { player, report } = step(state);
    expect(player.factories[0].expansionQuartersRemaining ?? 0).toBe(0);
    expect(report.oneOffPayments?.some((p) => p.label.includes('leitung)')) ?? false).toBe(false);
  });

  it('closes a country where no car can be sold with a profit', () => {
    const state = gameWithCar();
    hire(state, 'mgr_sales_veteran');
    const abroad = STATIC_DATASET.regions.find((r) => r.id !== HOME)!.id;
    const [model] = state.playerCompany.models;
    setDemand(state, 500);
    model.unitCostUsd = 50_000;
    model.regionalSalesEnabled[abroad] = true;
    state.playerCompany.regionalDealerships![abroad] = {
      tier: 'capitals',
      branchCount: 2,
      serviceLevel: 1,
    };
    const { player } = step(state);
    expect(player.models[0].regionalSalesEnabled[abroad]).toBe(false);
    expect(player.regionalDealerships![abroad].tier).toBe('none');
  });

  it('leaves decisions of the player alone in the same quarter', () => {
    const state = gameWithCar();
    hire(state, 'mgr_sales_veteran');
    const { player } = step(state, [
      { type: 'setModelPrice', payload: { modelId: 'a', regionId: HOME, priceUsd: 4321 } },
      {
        type: 'setBudgets',
        payload: { rdBudgetUsd: 0, marketingBudgetUsd: 7777, marketingFocus: 'prestige' },
      },
    ]);
    expect(player.models[0].regionalPrices[HOME]).toBe(4321);
    expect(player.marketingBudgetUsd).toBe(7777);
  });

  it('gives managers from older saves no new powers', () => {
    const state = gameWithCar();
    hire(state, 'mgr_sales_senior', { autoPriceEnabled: false, minTargetMarginPct: 14 });
    hire(state, 'mgr_prod_senior', { autoAdjustVolume: true, safetyBufferPct: 15 });
    const before = structuredClone(state.playerCompany);
    const { player } = step(state);
    expect(player.models[0].regionalPrices).toEqual(before.models[0].regionalPrices);
    expect(player.models[0].regionalSalesEnabled).toEqual(before.models[0].regionalSalesEnabled);
    expect(player.regionalDealerships).toEqual(before.regionalDealerships);
    expect(player.marketingBudgetUsd).toBe(before.marketingBudgetUsd);
    expect(getPlantOrders(player.factories[0])).toHaveLength(0);
  });
});
