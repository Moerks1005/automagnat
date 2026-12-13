import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';

function run144QuarterScenario(seed: number): {
  finalState: GameState;
  reports: QuarterReport[];
} {
  let state = createInitialGameState(
    {
      companyName: 'Determinismus Werke AG',
      homeRegionId: 'central_europe',
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let assignedStarterModel = false;
  let startedSecondModel = false;
  let upgradedBatch = false;
  let hiredManagers = false;

  for (let q = 0; q < 144; q++) {
    const cmds: PlayerCommand[] = [];
    const { year, quarter } = state.date;

    if (q === 0) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Det-Motor 2Z',
          type: 'engine',
          engineSpec: {
            cylinders: 2,
            layout: 'inline',
            boreMm: 80,
            strokeMm: 100,
            displacementCc: 1005,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 45,
            durabilityFocus: 60,
            costFocus: 55,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Det-Getriebe 3G',
          type: 'transmission',
          transmissionSpec: {
            gears: 3,
            shiftType: 'sliding_mesh',
            ratioFocus: 50,
          },
        },
      });
      cmds.push({
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_continental',
          offeringId: 'conti_pneumatic_1900',
          customName: 'Conti-Basis-Chassis',
        },
      });
    }

    const readyEngine = state.playerCompany.components.find(
      (c) => c.type === 'engine' && c.status === 'ready'
    );
    const readyTrans = state.playerCompany.components.find(
      (c) => c.type === 'transmission' && c.status === 'ready'
    );
    const readyChassis = state.playerCompany.components.find(
      (c) => c.type === 'chassis' && c.status === 'ready'
    );

    if (
      readyEngine &&
      readyTrans &&
      readyChassis &&
      state.playerCompany.models.length === 0
    ) {
      cmds.push({
        type: 'startModelDesign',
        payload: {
          name: 'Det Phaeton I',
          bodyStyleId: 'phaeton',
          engineId: readyEngine.id,
          transmissionId: readyTrans.id,
          chassisId: readyChassis.id,
          interiorLevel: 'standard',
          bodyMaterial: 'wood_steel',
          qaLevel: 0.85,
          cutCornersActive: true,
          subsystemTechIds: [],
          supplierKitIds: [],
          initialPriceUsd: 880,
          enabledRegionIds: ['central_europe', 'france_benelux', 'uk_ireland'],
        },
      });
    }

    const firstActiveModel = state.playerCompany.models.find(
      (m) => m.status === 'active'
    );
    const firstFactory = state.playerCompany.factories[0];

    if (firstActiveModel && firstFactory && !assignedStarterModel) {
      assignedStarterModel = true;
      cmds.push({
        type: 'assignFactoryModel',
        payload: { factoryId: firstFactory.id, modelId: firstActiveModel.id },
      });
      cmds.push({
        type: 'setFactoryProduction',
        payload: { factoryId: firstFactory.id, targetUnits: 55 },
      });
      cmds.push({
        type: 'setExportAllocations',
        payload: {
          factoryId: firstFactory.id,
          allocations: { central_europe: 70, france_benelux: 20, uk_ireland: 10 },
        },
      });
    }

    if (year === 1902 && quarter === 1 && !hiredManagers) {
      hiredManagers = true;
      cmds.push({ type: 'hireManager', payload: { archetypeId: 'mgr_cto_junior' } });
      cmds.push({ type: 'hireManager', payload: { archetypeId: 'mgr_prod_senior' } });
    }

    if (year === 1906 && quarter === 1 && !upgradedBatch && firstFactory && state.playerCompany.cashUsd > 50000) {
      upgradedBatch = true;
      cmds.push({
        type: 'upgradeFactory',
        payload: { factoryId: firstFactory.id, targetTier: 'batch_line' },
      });
    }

    if (
      year === 1911 &&
      quarter === 1 &&
      readyEngine &&
      readyTrans &&
      readyChassis &&
      !startedSecondModel
    ) {
      startedSecondModel = true;
      cmds.push({
        type: 'startModelDesign',
        payload: {
          name: 'Det Touring II',
          bodyStyleId: 'touring',
          engineId: readyEngine.id,
          transmissionId: readyTrans.id,
          chassisId: readyChassis.id,
          interiorLevel: 'comfort',
          bodyMaterial: 'wood_steel',
          qaLevel: 0.78,
          cutCornersActive: true,
          subsystemTechIds: [],
          supplierKitIds: [],
          initialPriceUsd: 1050,
          enabledRegionIds: ['central_europe', 'france_benelux', 'uk_ireland'],
        },
      });
      cmds.push({
        type: 'toggleGrayAreaBypass',
        payload: {
          modelId: state.playerCompany.models[0].id,
          regionId: 'uk_ireland',
          regulationId: 'reg_uk_rac_hp_tax_1910',
          enabled: true,
        },
      });
    }

    // Resolve any pending board events deterministically using the first choice
    for (const evt of state.pendingBoardEvents) {
      if (evt.choices.length > 0) {
        cmds.push({
          type: 'resolveBoardEvent',
          payload: { eventId: evt.id, choiceId: evt.choices[0].id },
        });
      }
    }

    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    reports.push(res.report);
  }

  return { finalState: state, reports };
}

describe('Engine Determinism across 144 Quarters (1900 Q1 - 1935 Q4)', () => {
  it('produces bit-exact identical GameState for two runs with the same seed and commands', () => {
    const runA = run144QuarterScenario(19001935);
    const runB = run144QuarterScenario(19001935);

    expect(runA.reports).toHaveLength(144);
    expect(runB.reports).toHaveLength(144);

    // Core scalar and nested checks explicitly requested
    expect(runA.finalState.playerCompany.cashUsd).toBe(runB.finalState.playerCompany.cashUsd);
    expect(runA.finalState.prngState).toBe(runB.finalState.prngState);
    expect(runA.finalState.playerCompany.totalUnitsSold).toBe(
      runB.finalState.playerCompany.totalUnitsSold
    );
    expect(runA.finalState.playerCompany.globalImage).toEqual(
      runB.finalState.playerCompany.globalImage
    );
    expect(runA.finalState.aiCompanies).toEqual(runB.finalState.aiCompanies);

    // Full GameState & QuarterReport equality
    expect(runA.finalState).toEqual(runB.finalState);
    expect(runA.reports).toEqual(runB.reports);
  });

  it('produces distinguishable AI / risk trajectories for different seeds', () => {
    const seeds = [101, 202, 303, 404, 505];
    const results = seeds.map((s) => run144QuarterScenario(s));

    const prngStates = new Set(results.map((r) => r.finalState.prngState));
    expect(prngStates.size).toBe(seeds.length);

    // Compare supplier disruption & recall/scandal logs & AI/player outcomes across seeds
    const riskSignatures = new Set(
      results.map((r) => {
        const supplierEvents = r.reports.flatMap((rep) => rep.supplierNews).join('|');
        const recallEvents = r.reports.flatMap((rep) => rep.recallAndScandalEvents).join('|');
        return `${r.finalState.playerCompany.cashUsd}::${r.finalState.playerCompany.globalImage.reliability}::${supplierEvents}::${recallEvents}`;
      })
    );
    expect(riskSignatures.size).toBeGreaterThan(1);

    // Check that AI companies' trajectories or export expansions/bankruptcies vary across seeds
    const aiSignatures = new Set(
      results.map((r) =>
        r.finalState.aiCompanies
          .map(
            (ai) =>
              `${ai.id}:${ai.cashUsd}:${ai.totalUnitsSold}:${Object.keys(ai.models[0]?.regionalSalesEnabled ?? {}).filter((k) => ai.models[0]?.regionalSalesEnabled[k]).length}`
          )
          .join(';')
      )
    );
    expect(aiSignatures.size).toBeGreaterThan(1);
  });
});
