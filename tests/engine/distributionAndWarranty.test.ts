import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import {
  computeCompanyDealerNetworkQuarterlyCost,
  computeCompanyWarrantyCosts,
  computeEffectiveDealerReach,
  computeRegionBranchCount,
  getStatutoryWarrantyInfo,
} from '../../src/engine/modules/distribution';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';

function bootstrapActivePlayerModel(
  homeRegionId = 'central_europe',
  seed = 4201,
  reliabilityBoost = false
): GameState {
  let state = createInitialGameState(
    {
      companyName: 'Testwerk AG',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  // Q0: Start engine, trans, and buy chassis
  let res = stepQuarter(
    state,
    [
      {
        type: 'startComponentRd',
        payload: {
          name: 'Test-Motor 2Z',
          type: 'engine',
          engineSpec: {
            cylinders: 2,
            layout: 'inline',
            boreMm: 78,
            strokeMm: 100,
            displacementCc: 955,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 45,
            durabilityFocus: reliabilityBoost ? 88 : 30,
            costFocus: 55,
          },
        },
      },
      {
        type: 'startComponentRd',
        payload: {
          name: 'Test-Getriebe',
          type: 'transmission',
          transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
        },
      },
      {
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_continental',
          offeringId: 'conti_pneumatic_1900',
        },
      },
      {
        type: 'setBudgets',
        payload: { rdBudgetUsd: 8000, marketingBudgetUsd: 500, marketingFocus: 'reliability' },
      },
    ],
    STATIC_DATASET
  );
  state = res.nextState;

  // Advance until components are ready
  for (let i = 0; i < 8; i++) {
    const eng = state.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
    const trans = state.playerCompany.components.find((c) => c.type === 'transmission' && c.status === 'ready');
    const chas = state.playerCompany.components.find((c) => c.type === 'chassis' && c.status === 'ready');
    if (eng && trans && chas) {
      res = stepQuarter(
        state,
        [
          {
            type: 'startModelDesign',
            payload: {
              name: 'Pionier Typ A',
              bodyStyleId: 'phaeton',
              engineId: eng.id,
              transmissionId: trans.id,
              chassisId: chas.id,
              interiorLevel: 'standard',
              bodyMaterial: 'wood_steel',
              qaLevel: reliabilityBoost ? 1.25 : 0.75,
              cutCornersActive: !reliabilityBoost,
              subsystemTechIds: [],
              supplierKitIds: [],
              initialPriceUsd: 820,
              enabledRegionIds: [homeRegionId, 'france_benelux', 'uk_ireland'],
            },
          },
        ],
        STATIC_DATASET
      );
      state = res.nextState;
      break;
    }
    res = stepQuarter(state, [], STATIC_DATASET);
    state = res.nextState;
  }

  // Advance until model is active
  for (let i = 0; i < 10; i++) {
    const active = state.playerCompany.models.find((m) => m.status === 'active');
    if (active) break;
    res = stepQuarter(state, [], STATIC_DATASET);
    state = res.nextState;
  }

  return state;
}

describe('Dealership Network, Warranty & Regional Awareness Mechanics', () => {
  it('starts player with factory_direct in home region, none elsewhere, and low brand awareness', () => {
    const state = createInitialGameState(
      {
        companyName: 'Pionier GmbH',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 101,
      },
      STATIC_DATASET
    );

    const player = state.playerCompany;
    expect(player.regionalDealerships?.central_europe?.tier).toBe('factory_direct');
    expect(player.regionalDealerships?.us_northeast?.tier).toBe('none');
    expect(player.dealerPresence.us_northeast).toBe(0);
    expect(player.regionalBrandAwareness?.central_europe).toBeLessThanOrEqual(15);
    expect(player.regionalBrandAwareness?.us_northeast).toBe(0);
    // Foreign image starts lower than home image
    expect(player.regionalImages.us_northeast.reliability).toBeLessThan(
      player.regionalImages.central_europe.reliability
    );
  });

  it('prevents sales in regions without a dealership network and scales branch costs with tier', () => {
    let state = bootstrapActivePlayerModel('central_europe', 4202, true);
    const model = state.playerCompany.models.find((m) => m.status === 'active')!;
    const fac = state.playerCompany.factories[0];

    // Stock cars directly in france_benelux where player has NO dealership (tier === 'none')
    state.playerCompany.regionalInventory.france_benelux[model.id] = 40;
    model.regionalSalesEnabled.france_benelux = true;

    // Also stock cars in home region (factory_direct)
    state.playerCompany.regionalInventory.central_europe[model.id] = 40;
    model.regionalSalesEnabled.central_europe = true;

    const beforeFranceStock = state.playerCompany.regionalInventory.france_benelux[model.id];
    const res1 = stepQuarter(
      state,
      [
        { type: 'assignFactoryModel', payload: { factoryId: fac.id, modelId: model.id } },
        { type: 'setFactoryProduction', payload: { factoryId: fac.id, targetUnits: 0 } },
      ],
      STATIC_DATASET
    );
    state = res1.nextState;

    // Zero cars sold in france_benelux because there is no dealership!
    expect(state.playerCompany.regionalInventory.france_benelux[model.id]).toBe(beforeFranceStock);
    // Meanwhile factory_direct in home region can sell a limited number of cars (<= 24 cap)
    expect(state.playerCompany.regionalInventory.central_europe[model.id]).toBeLessThan(40);
    expect(40 - state.playerCompany.regionalInventory.central_europe[model.id]).toBeLessThanOrEqual(24);

    // Now compare costs & reach across dealership tiers
    const capBranches = computeRegionBranchCount('central_europe', 'capitals', STATIC_DATASET);
    const majorBranches = computeRegionBranchCount('central_europe', 'major_cities', STATIC_DATASET);
    const smallBranches = computeRegionBranchCount('central_europe', 'small_towns', STATIC_DATASET);
    expect(smallBranches).toBeGreaterThan(majorBranches);
    expect(majorBranches).toBeGreaterThan(capBranches);

    // Upgrade to capitals -> major_cities -> small_towns and verify dealer network costs scale up
    const resCap = stepQuarter(
      state,
      [{ type: 'setRegionalDealerTier', payload: { regionId: 'central_europe', tier: 'capitals' } }],
      STATIC_DATASET
    );
    const costCap = resCap.report.financialSummary.dealerNetworkCostsUsd ?? 0;

    const resMajor = stepQuarter(
      resCap.nextState,
      [{ type: 'setRegionalDealerTier', payload: { regionId: 'central_europe', tier: 'major_cities' } }],
      STATIC_DATASET
    );
    const costMajor = resMajor.report.financialSummary.dealerNetworkCostsUsd ?? 0;

    const resSmall = stepQuarter(
      resMajor.nextState,
      [{ type: 'setRegionalDealerTier', payload: { regionId: 'central_europe', tier: 'small_towns' } }],
      STATIC_DATASET
    );
    const costSmall = resSmall.report.financialSummary.dealerNetworkCostsUsd ?? 0;

    expect(costCap).toBeGreaterThan(0);
    expect(costMajor).toBeGreaterThan(costCap);
    expect(costSmall).toBeGreaterThan(costMajor);

    // Factory direct reach degrades in later years
    const reach1902 = computeEffectiveDealerReach({ tier: 'factory_direct', branchCount: 1, serviceLevel: 0 }, 1902, true);
    const reach1928 = computeEffectiveDealerReach({ tier: 'factory_direct', branchCount: 1, serviceLevel: 0 }, 1928, true);
    expect(reach1928).toBeLessThan(reach1902);
  });

  it('applies historical statutory warranty from 1908+ and scales repair costs with reliability & voluntary warranty policy while pushing reliability image', () => {
    expect(getStatutoryWarrantyInfo(1904).quarters).toBe(0);
    expect(getStatutoryWarrantyInfo(1908).quarters).toBe(1);
    expect(getStatutoryWarrantyInfo(1922).quarters).toBe(2);
    expect(getStatutoryWarrantyInfo(1932).quarters).toBe(4);

    const lowRelState = bootstrapActivePlayerModel('central_europe', 4203, false);
    const highRelState = bootstrapActivePlayerModel('central_europe', 4204, true);

    const lowModel = lowRelState.playerCompany.models.find((m) => m.status === 'active')!;
    const highModel = highRelState.playerCompany.models.find((m) => m.status === 'active')!;
    lowModel.fleetOnRoad = 500;
    highModel.fleetOnRoad = 500;

    // Before 1908 under statutory policy -> $0 warranty cost
    expect(computeCompanyWarrantyCosts(lowRelState.playerCompany, 1904, STATIC_DATASET).totalCostUsd).toBe(0);

    // From 1908 onward under statutory policy -> positive warranty cost, much higher for unreliable car
    const lowCost1910 = computeCompanyWarrantyCosts(lowRelState.playerCompany, 1910, STATIC_DATASET).totalCostUsd;
    const highCost1910 = computeCompanyWarrantyCosts(highRelState.playerCompany, 1910, STATIC_DATASET).totalCostUsd;
    expect(lowCost1910).toBeGreaterThan(0);
    expect(highCost1910).toBeGreaterThan(0);
    expect(lowCost1910).toBeGreaterThan(highCost1910 * 1.5);

    // Voluntary extended warranty increases repair costs AND massively pushes reliability image!
    let baseRun = structuredClone(highRelState);
    let extRun = structuredClone(highRelState);

    // Both have capitals dealership and some sales
    const setupCmds: PlayerCommand[] = [
      { type: 'setRegionalDealerTier', payload: { regionId: 'central_europe', tier: 'capitals' } },
    ];
    baseRun.playerCompany.regionalInventory.central_europe[highModel.id] = 50;
    extRun.playerCompany.regionalInventory.central_europe[highModel.id] = 50;

    baseRun = stepQuarter(baseRun, setupCmds, STATIC_DATASET).nextState;
    extRun = stepQuarter(
      extRun,
      [...setupCmds, { type: 'setWarrantyPolicy', payload: { policy: 'lifetime_powertrain' } }],
      STATIC_DATASET
    ).nextState;

    for (let q = 0; q < 3; q++) {
      baseRun.playerCompany.regionalInventory.central_europe[highModel.id] = 40;
      extRun.playerCompany.regionalInventory.central_europe[highModel.id] = 40;
      baseRun = stepQuarter(baseRun, [], STATIC_DATASET).nextState;
      extRun = stepQuarter(extRun, [], STATIC_DATASET).nextState;
    }

    expect(extRun.playerCompany.lastQuarterWarrantyCostUsd ?? 0).toBeGreaterThan(
      baseRun.playerCompany.lastQuarterWarrantyCostUsd ?? 0
    );
    expect(extRun.playerCompany.regionalImages.central_europe.reliability).toBeGreaterThan(
      baseRun.playerCompany.regionalImages.central_europe.reliability + 8
    );

    // Service workshop level 2 reduces warranty repair costs by 30%
    const costNoService = computeCompanyWarrantyCosts(extRun.playerCompany, 1925, STATIC_DATASET).totalCostUsd;
    extRun.playerCompany.regionalDealerships!.central_europe.serviceLevel = 2;
    const costWithService = computeCompanyWarrantyCosts(extRun.playerCompany, 1925, STATIC_DATASET).totalCostUsd;
    expect(costWithService).toBeLessThan(costNoService);
    expect(computeCompanyDealerNetworkQuarterlyCost(extRun.playerCompany, extRun, STATIC_DATASET)).toBeGreaterThan(0);
  });

  it('builds brand awareness and image per region via targeted regional brand campaigns', () => {
    let state = createInitialGameState(
      {
        companyName: 'RegionalMarke AG',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4205,
      },
      STATIC_DATASET
    );

    const startUkAwareness = state.playerCompany.regionalBrandAwareness?.uk_ireland ?? 0;
    const startUsAwareness = state.playerCompany.regionalBrandAwareness?.us_northeast ?? 0;
    const startUkPrestige = state.playerCompany.regionalImages.uk_ireland.prestige;
    const startUsPrestige = state.playerCompany.regionalImages.us_northeast.prestige;

    // Launch awareness + prestige campaigns ONLY in uk_ireland
    state = stepQuarter(
      state,
      [
        {
          type: 'startRegionalBrandCampaign',
          payload: {
            regionId: 'uk_ireland',
            focus: 'awareness',
            quarterlyBudgetUsd: 3000,
            durationQuarters: 2,
          },
        },
        {
          type: 'startRegionalBrandCampaign',
          payload: {
            regionId: 'uk_ireland',
            focus: 'prestige',
            quarterlyBudgetUsd: 3000,
            durationQuarters: 2,
          },
        },
      ],
      STATIC_DATASET
    ).nextState;

    state = stepQuarter(state, [], STATIC_DATASET).nextState;

    const endUkAwareness = state.playerCompany.regionalBrandAwareness?.uk_ireland ?? 0;
    const endUsAwareness = state.playerCompany.regionalBrandAwareness?.us_northeast ?? 0;
    const endUkPrestige = state.playerCompany.regionalImages.uk_ireland.prestige;
    const endUsPrestige = state.playerCompany.regionalImages.us_northeast.prestige;

    expect(endUkAwareness).toBeGreaterThan(startUkAwareness + 12);
    expect(endUsAwareness).toBeLessThanOrEqual(startUsAwareness + 1);
    expect(endUkPrestige).toBeGreaterThan(startUkPrestige + 5);
    expect(endUsPrestige).toBeLessThanOrEqual(startUsPrestige + 1);
  });
});
