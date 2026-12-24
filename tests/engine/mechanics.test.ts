import { describe, expect, it } from 'vitest';
import { STATIC_DATASET, getEraForYear } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { previewVehicleModel } from '../../src/engine/modules/rd';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';

function advanceQuarters(
  initialState: GameState,
  quarters: number,
  commandsPerQuarter?: (state: GameState, stepIndex: number) => PlayerCommand[]
): { state: GameState; reports: QuarterReport[] } {
  let state = initialState;
  const reports: QuarterReport[] = [];
  for (let i = 0; i < quarters; i++) {
    const cmds = commandsPerQuarter ? commandsPerQuarter(state, i) : [];
    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    reports.push(res.report);
  }
  return { state, reports };
}

describe('Automagnat Core Engine Mechanics', () => {
  it('applies >= 40% platform sharing discount and sharply lowers rdRequired when reusing engine and chassis', () => {
    let state = createInitialGameState(
      {
        companyName: 'Plattform AG',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 42,
      },
      STATIC_DATASET
    );

    // Acquire two sets of ready components via suppliers for instant readiness
    const setupRes = stepQuarter(
      state,
      [
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_continental',
            offeringId: 'conti_pneumatic_1900',
            customName: 'Chassis Alpha',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_michelin',
            offeringId: 'michelin_touring_chassis_1901',
            customName: 'Chassis Beta',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_delco',
            offeringId: 'delco_v8_ignition_engine_1915',
            customName: 'Engine Alpha',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_borgwarner',
            offeringId: 'bw_inline6_crate_1929',
            customName: 'Engine Beta',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_zf',
            offeringId: 'zf_soden_4spd_1920',
            customName: 'Trans Alpha',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_borgwarner',
            offeringId: 'bw_t82_3spd_1928',
            customName: 'Trans Beta',
          },
        },
      ],
      STATIC_DATASET
    );
    state = setupRes.nextState;

    const comps = state.playerCompany.components;
    const engA = comps.find((c) => c.name === 'Engine Alpha')!;
    const engB = comps.find((c) => c.name === 'Engine Beta')!;
    const transA = comps.find((c) => c.name === 'Trans Alpha')!;
    const transB = comps.find((c) => c.name === 'Trans Beta')!;
    const chasA = comps.find((c) => c.name === 'Chassis Alpha')!;
    const chasB = comps.find((c) => c.name === 'Chassis Beta')!;

    // Launch Model 1 on Alpha platform
    const m1Res = stepQuarter(
      state,
      [
        {
          type: 'startModelDesign',
          payload: {
            name: 'Alpha Phaeton',
            bodyStyleId: 'phaeton',
            engineId: engA.id,
            transmissionId: transA.id,
            chassisId: chasA.id,
            interiorLevel: 'standard',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 950,
            enabledRegionIds: ['central_europe'],
          },
        },
      ],
      STATIC_DATASET
    );
    state = m1Res.nextState;

    const era = getEraForYear(state.date.year);

    // Preview / launch Model 2 sharing Alpha Engine + Alpha Chassis (different transmission & body)
    const sharedDraft = {
      name: 'Alpha Touring',
      bodyStyleId: 'phaeton',
      engineId: engA.id,
      transmissionId: transB.id,
      chassisId: chasA.id,
      interiorLevel: 'standard' as const,
      bodyMaterial: 'wood_steel' as const,
      qaLevel: 1.0,
      cutCornersActive: false,
      subsystemTechIds: [],
      supplierKitIds: [],
      initialPriceUsd: 950,
      enabledRegionIds: ['central_europe'],
    };

    // Preview completely fresh platform (Beta Engine + Beta Trans + Beta Chassis)
    const cleanSheetDraft = {
      ...sharedDraft,
      name: 'Beta Phaeton',
      engineId: engB.id,
      transmissionId: transB.id,
      chassisId: chasB.id,
    };

    const sharedPreview = previewVehicleModel(
      sharedDraft,
      state.playerCompany.components,
      era,
      STATIC_DATASET,
      state.commodityPrices,
      state.playerCompany.models
    );
    const cleanSheetPreview = previewVehicleModel(
      cleanSheetDraft,
      state.playerCompany.components,
      era,
      STATIC_DATASET,
      state.commodityPrices,
      state.playerCompany.models
    );

    expect(sharedPreview.platformSharingDiscountPct).toBeGreaterThanOrEqual(40);
    expect(cleanSheetPreview.platformSharingDiscountPct).toBe(0);
    expect(sharedPreview.rdRequiredPoints).toBeLessThan(cleanSheetPreview.rdRequiredPoints);

    // Also test full command creation on GameState
    const m2Res = stepQuarter(
      state,
      [
        { type: 'startModelDesign', payload: sharedDraft },
        { type: 'startModelDesign', payload: cleanSheetDraft },
      ],
      STATIC_DATASET
    );
    const sharedModel = m2Res.nextState.playerCompany.models.find((m) => m.name === 'Alpha Touring')!;
    const cleanSheetModel = m2Res.nextState.playerCompany.models.find(
      (m) => m.name === 'Beta Phaeton'
    )!;

    expect(sharedModel.platformSharingDiscountPct).toBeGreaterThanOrEqual(40);
    expect(sharedModel.rdRequired).toBeLessThan(cleanSheetModel.rdRequired * 0.65);
  });

  it('penalizes big-bore 4-cyl engines (>95 mm) in uk_ireland from 1910 Q1 under RAC tax while moderate long-stroke remains compliant', () => {
    let state = createInitialGameState(
      {
        companyName: 'British Motor Co',
        homeRegionId: 'uk_ireland',
        difficulty: 'realistic',
        seed: 1910,
      },
      STATIC_DATASET
    );

    state.playerCompany.unlockedSkillIds = ['skill_multi_cylinder_casting'];
    // Advance budgets high so components/models finish quickly before 1910
    const prepRes = stepQuarter(
      state,
      [
        {
          type: 'setBudgets',
          payload: { rdBudgetUsd: 15000, marketingBudgetUsd: 1500, marketingFocus: 'reliability' },
        },
        {
          type: 'startComponentRd',
          payload: {
            name: 'Big Bore 4-Cyl 102mm',
            type: 'engine',
            engineSpec: {
              cylinders: 4,
              layout: 'inline',
              boreMm: 102,
              strokeMm: 100,
              displacementCc: 3269,
              valvetrain: 'sv',
              cooling: 'water',
              ignition: 'magneto',
              hasElectricStarter: false,
              powerFocus: 60,
              durabilityFocus: 50,
              costFocus: 40,
            },
          },
        },
        {
          type: 'startComponentRd',
          payload: {
            name: 'Langhuber 4-Cyl 68mm',
            type: 'engine',
            engineSpec: {
              cylinders: 4,
              layout: 'inline',
              boreMm: 68,
              strokeMm: 120,
              displacementCc: 1743,
              valvetrain: 'sv',
              cooling: 'water',
              ignition: 'magneto',
              hasElectricStarter: false,
              powerFocus: 45,
              durabilityFocus: 60,
              costFocus: 50,
            },
          },
        },
        {
          type: 'buySupplierComponent',
          payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
        },
        {
          type: 'startComponentRd',
          payload: {
            name: 'UK Standard 3-Speed',
            type: 'transmission',
            transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
          },
        },
      ],
      STATIC_DATASET
    );
    state = prepRes.nextState;

    // Step until components ready, then create both models
    const untilModelsReady = advanceQuarters(state, 5, (st) => {
      const cmds: PlayerCommand[] = [];
      const bigEng = st.playerCompany.components.find(
        (c) => c.name === 'Big Bore 4-Cyl 102mm' && c.status === 'ready'
      );
      const longEng = st.playerCompany.components.find(
        (c) => c.name === 'Langhuber 4-Cyl 68mm' && c.status === 'ready'
      );
      const trans = st.playerCompany.components.find(
        (c) => c.type === 'transmission' && c.status === 'ready'
      );
      const chas = st.playerCompany.components.find(
        (c) => c.type === 'chassis' && c.status === 'ready'
      );
      if (bigEng && longEng && trans && chas && st.playerCompany.models.length === 0) {
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'BigBore Tourer',
            bodyStyleId: 'phaeton',
            engineId: bigEng.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'standard',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 1100,
            enabledRegionIds: ['uk_ireland'],
          },
        });
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'Langhuber Tourer',
            bodyStyleId: 'phaeton',
            engineId: longEng.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'standard',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 950,
            enabledRegionIds: ['uk_ireland'],
          },
        });
      }
      return cmds;
    });
    state = untilModelsReady.state;

    // Advance cleanly to end of 1909 Q4 (so next step is 1910 Q1)
    // Total quarters for 1900 Q1..1909 Q4 = 40 quarters
    const remainingTo1909Q4 = 40 - state.date.totalQuartersElapsed;
    expect(remainingTo1909Q4).toBeGreaterThan(0);
    state = advanceQuarters(state, remainingTo1909Q4).state;

    expect(state.date.year).toBe(1910);
    expect(state.date.quarter).toBe(1);

    // Before 1910 Q1 executes, reg_uk_rac_hp_tax_1910 was only 'announced' in 1909 Q4
    const bigBefore = state.playerCompany.models.find((m) => m.name === 'BigBore Tourer')!;
    const longBefore = state.playerCompany.models.find((m) => m.name === 'Langhuber Tourer')!;
    expect(bigBefore.racHorsepower).toBeGreaterThan(20);
    expect(longBefore.racHorsepower).toBeLessThanOrEqual(12);
    expect(bigBefore.complianceByRegion['uk_ireland'].status).toBe('compliant');

    // Execute 1910 Q1
    const q1910Res = stepQuarter(state, [], STATIC_DATASET);
    const state1910 = q1910Res.nextState;

    const bigAfter = state1910.playerCompany.models.find((m) => m.name === 'BigBore Tourer')!;
    const longAfter = state1910.playerCompany.models.find((m) => m.name === 'Langhuber Tourer')!;

    expect(bigAfter.complianceByRegion['uk_ireland'].status).toBe('penalized');
    expect(bigAfter.complianceByRegion['uk_ireland'].penaltyPerUnitUsd).toBeGreaterThan(150);
    expect(longAfter.complianceByRegion['uk_ireland'].status).toBe('compliant');
    expect(longAfter.complianceByRegion['uk_ireland'].penaltyPerUnitUsd).toBe(0);
  });

  it('bans models without safety_glass in us_northeast from 1934 Q1 and restores compliance after facelift with tech_safety_glass', () => {
    let state = createInitialGameState(
      {
        companyName: 'East Coast Motors',
        homeRegionId: 'us_northeast',
        difficulty: 'pioneer',
        seed: 1934,
      },
      STATIC_DATASET
    );

    // Give enough budget & advance to 1933 Q4 (34 * 4 = 136 quarters -> 1934 Q1 starts at elapsed=136)
    // Along the way unlock tech_magneto_ignition -> tech_electric_headlights (required for 1920 US headlights mandate)
    // and unlock tech_safety_glass (available from 1926), while deliberately omitting safety_glass from the model initially.
    const adv = advanceQuarters(state, 136, (st, idx) => {
      const cmds: PlayerCommand[] = [];
      if (idx === 0) {
        cmds.push({
          type: 'setBudgets',
          payload: { rdBudgetUsd: 12000, marketingBudgetUsd: 1000, marketingFocus: 'reliability' },
        });
        cmds.push({
          type: 'buySupplierComponent',
          payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: { name: 'US Engine 4Z', type: 'engine' },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: { name: 'US Gearbox 3G', type: 'transmission' },
        });
      }

      // Research headlights prereq and safety glass
      if (
        st.date.year >= 1901 &&
        !st.playerCompany.activeTechProject &&
        !st.playerCompany.unlockedTechIds.includes('tech_magneto_ignition')
      ) {
        cmds.push({ type: 'startTechResearch', payload: { techId: 'tech_magneto_ignition' } });
      } else if (
        st.date.year >= 1913 &&
        st.playerCompany.unlockedTechIds.includes('tech_magneto_ignition') &&
        !st.playerCompany.activeTechProject &&
        !st.playerCompany.unlockedTechIds.includes('tech_electric_headlights')
      ) {
        cmds.push({ type: 'startTechResearch', payload: { techId: 'tech_electric_headlights' } });
      } else if (
        st.date.year >= 1926 &&
        !st.playerCompany.activeTechProject &&
        !st.playerCompany.unlockedTechIds.includes('tech_safety_glass')
      ) {
        cmds.push({ type: 'startTechResearch', payload: { techId: 'tech_safety_glass' } });
      }

      // Build model in 1932 with electric headlights but WITHOUT safety_glass
      if (
        st.date.year === 1932 &&
        st.date.quarter === 1 &&
        st.playerCompany.models.length === 0
      ) {
        const eng = st.playerCompany.components.find(
          (c) => c.type === 'engine' && c.status === 'ready'
        )!;
        const trans = st.playerCompany.components.find(
          (c) => c.type === 'transmission' && c.status === 'ready'
        )!;
        const chas = st.playerCompany.components.find(
          (c) => c.type === 'chassis' && c.status === 'ready'
        )!;
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'Empire Sedan',
            bodyStyleId: 'sedan',
            engineId: eng.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'comfort',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: ['tech_electric_headlights'],
            supplierKitIds: [],
            initialPriceUsd: 1350,
            enabledRegionIds: ['us_northeast'],
          },
        });
      }

      for (const evt of st.pendingBoardEvents) {
        if (evt.choices.length > 0) {
          cmds.push({
            type: 'resolveBoardEvent',
            payload: { eventId: evt.id, choiceId: evt.choices[0].id },
          });
        }
      }
      return cmds;
    });

    state = adv.state;
    expect(state.date.year).toBe(1934);
    expect(state.date.quarter).toBe(1);
    expect(state.playerCompany.unlockedTechIds).toContain('tech_safety_glass');

    const modelBefore1934 = state.playerCompany.models.find((m) => m.name === 'Empire Sedan')!;
    expect(modelBefore1934.status).toBe('active');
    expect(modelBefore1934.complianceByRegion['us_northeast'].status).toBe('compliant');

    // Step 1934 Q1: mandate reg_us_safety_glass_1934 takes effect -> banned!
    const q1934 = stepQuarter(state, [], STATIC_DATASET);
    state = q1934.nextState;

    const bannedModel = state.playerCompany.models.find((m) => m.name === 'Empire Sedan')!;
    expect(bannedModel.complianceByRegion['us_northeast'].status).toBe('banned');
    expect(
      q1934.report.regulatoryAlerts.some(
        (a) =>
          a.regionId === 'us_northeast' &&
          a.regulationId === 'reg_us_safety_glass_1934' &&
          a.status === 'banned'
      )
    ).toBe(true);

    // Apply facelift adding tech_safety_glass and advance until facelift finishes
    const faceliftRes = advanceQuarters(state, 3, (st, idx) => {
      if (idx === 0) {
        return [
          {
            type: 'startFacelift',
            payload: {
              modelId: bannedModel.id,
              subsystemTechIds: ['tech_electric_headlights', 'tech_safety_glass'],
            },
          },
        ];
      }
      for (const evt of st.pendingBoardEvents) {
        return [
          {
            type: 'resolveBoardEvent',
            payload: { eventId: evt.id, choiceId: evt.choices[0].id },
          },
        ];
      }
      return [];
    });

    const restoredModel = faceliftRes.state.playerCompany.models.find(
      (m) => m.name === 'Empire Sedan'
    )!;
    expect(restoredModel.status).toBe('active');
    expect(restoredModel.faceliftCount).toBe(1);
    expect(restoredModel.complianceByRegion['us_northeast'].status).toBe('compliant');
  });

  it('makes supplier components immediately ready without R&D delay via buySupplierComponent', () => {
    const initial = createInitialGameState(
      {
        companyName: 'MakeOrBuy GmbH',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 77,
      },
      STATIC_DATASET
    );

    const res = stepQuarter(
      initial,
      [
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_continental',
            offeringId: 'conti_pneumatic_1900',
            customName: 'Conti Sofort-Chassis',
          },
        },
        {
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_zf',
            offeringId: 'zf_soden_4spd_1920',
          },
        },
      ],
      STATIC_DATASET
    );

    const comps = res.nextState.playerCompany.components;
    expect(comps).toHaveLength(2);
    for (const comp of comps) {
      expect(comp.isSupplierPart).toBe(true);
      expect(comp.status).toBe('ready');
      expect(comp.rdProgress).toBe(0);
      expect(comp.rdRequired).toBe(0);
    }
    expect(comps[0].name).toBe('Conti Sofort-Chassis');
    expect(comps[0].supplierId).toBe('sup_continental');
  });

  it('grants patent to first developer of tech_electric_starter and generates positive licenseNetUsd under open_license when AI adopts it', () => {
    let state = createInitialGameState(
      {
        companyName: 'Starter Patent AG',
        homeRegionId: 'central_europe',
        difficulty: 'pioneer',
        seed: 1911,
      },
      STATIC_DATASET
    );

    // Step 1900..1907: unlock tech_magneto_ignition first with high R&D budget
    state = advanceQuarters(state, 32, (_st, idx) => {
      const cmds: PlayerCommand[] = [];
      if (idx === 0) {
        cmds.push({
          type: 'setBudgets',
          payload: { rdBudgetUsd: 16000, marketingBudgetUsd: 500, marketingFocus: 'innovation' },
        });
      }
      if (idx === 4) {
        // 1901 Q1
        cmds.push({ type: 'startTechResearch', payload: { techId: 'tech_magneto_ignition' } });
      }
      for (const evt of _st.pendingBoardEvents) {
        if (evt.choices.length > 0) {
          cmds.push({
            type: 'resolveBoardEvent',
            payload: { eventId: evt.id, choiceId: evt.choices[0].id },
          });
        }
      }
      return cmds;
    }).state;

    expect(state.date.year).toBe(1908);
    expect(state.date.quarter).toBe(1);
    expect(state.playerCompany.unlockedTechIds).toContain('tech_magneto_ignition');

    // Rivals start in 1911; research takes several quarters, so the race is won by starting in 1908
    let patentPolicySet = false;
    const raceRes = advanceQuarters(state, 20, (st) => {
      const cmds: PlayerCommand[] = [];
      if (
        !st.playerCompany.unlockedTechIds.includes('tech_electric_starter') &&
        !st.playerCompany.activeTechProject
      ) {
        cmds.push({ type: 'startTechResearch', payload: { techId: 'tech_electric_starter' } });
      }

      const starterPatent = st.patents.find(
        (p) => p.techId === 'tech_electric_starter' && p.ownerCompanyId === st.playerCompany.id
      );
      if (starterPatent && !patentPolicySet) {
        patentPolicySet = true;
        cmds.push({
          type: 'setPatentPolicy',
          payload: {
            techId: 'tech_electric_starter',
            policy: 'open_license',
            royaltyPerUnitUsd: 20,
          },
        });
      }

      for (const evt of st.pendingBoardEvents) {
        if (evt.choices.length > 0) {
          cmds.push({
            type: 'resolveBoardEvent',
            payload: { eventId: evt.id, choiceId: evt.choices[0].id },
          });
        }
      }
      return cmds;
    });

    const patent = raceRes.state.patents.find((p) => p.techId === 'tech_electric_starter');
    const totalLicenseIncome = raceRes.reports.reduce(
      (sum, rep) => sum + rep.financialSummary.licenseNetUsd,
      0
    );
    const maxSingleQuarterLicense = Math.max(
      ...raceRes.reports.map((rep) => rep.financialSummary.licenseNetUsd)
    );

    // Patent may have expired after 16 quarters if unlocked in Q1/Q2 1911, so check reports!
    expect(patentPolicySet).toBe(true);
    expect(maxSingleQuarterLicense).toBeGreaterThan(0);
    expect(totalLicenseIncome).toBeGreaterThan(0);
    void patent;
  });

  it('triggers measurable recalls with cutCornersActive=true and scandals with toggleGrayAreaBypass across seeded runs', () => {
    let totalRecalls = 0;
    let totalScandals = 0;

    for (const seed of [11, 22, 33, 44]) {
      let state = createInitialGameState(
        {
          companyName: 'Shortcut Motors',
          homeRegionId: 'central_europe',
          difficulty: 'pioneer',
          seed,
        },
        STATIC_DATASET
      );

      let configuredModel = false;
      const runRes = advanceQuarters(state, 36, (st, idx) => {
        const cmds: PlayerCommand[] = [];
        if (idx === 0) {
          cmds.push({
            type: 'setBudgets',
            payload: { rdBudgetUsd: 12000, marketingBudgetUsd: 2500, marketingFocus: 'reliability' },
          });
          cmds.push({
            type: 'buySupplierComponent',
            payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
          });
          cmds.push({
            type: 'startComponentRd',
            payload: { name: 'Cheap Engine', type: 'engine' },
          });
          cmds.push({
            type: 'startComponentRd',
            payload: { name: 'Cheap Trans', type: 'transmission' },
          });
        }

        const eng = st.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
        const trans = st.playerCompany.components.find(
          (c) => c.type === 'transmission' && c.status === 'ready'
        );
        const chas = st.playerCompany.components.find(
          (c) => c.type === 'chassis' && c.status === 'ready'
        );

        if (eng && trans && chas && st.playerCompany.models.length === 0) {
          cmds.push({
            type: 'startModelDesign',
            payload: {
              name: 'CutCorner Special',
              bodyStyleId: 'phaeton',
              engineId: eng.id,
              transmissionId: trans.id,
              chassisId: chas.id,
              interiorLevel: 'basic',
              bodyMaterial: 'wood_steel',
              qaLevel: 0.6,
              cutCornersActive: true,
              subsystemTechIds: [],
              supplierKitIds: [],
              initialPriceUsd: 650,
              enabledRegionIds: ['central_europe', 'uk_ireland'],
            },
          });
        }

        const activeModel = st.playerCompany.models.find((m) => m.status === 'active');
        if (activeModel && !configuredModel) {
          configuredModel = true;
          cmds.push({
            type: 'assignFactoryModel',
            payload: { factoryId: st.playerCompany.factories[0].id, modelId: activeModel.id },
          });
          cmds.push({
            type: 'setFactoryProduction',
            payload: { factoryId: st.playerCompany.factories[0].id, targetUnits: 60 },
          });
          cmds.push({
            type: 'toggleGrayAreaBypass',
            payload: {
              modelId: activeModel.id,
              regionId: 'uk_ireland',
              regulationId: 'reg_uk_rac_hp_tax_1910',
              enabled: true,
            },
          });
          cmds.push({
            type: 'toggleGrayAreaBypass',
            payload: {
              modelId: activeModel.id,
              regionId: 'us_northeast',
              regulationId: 'reg_us_safety_glass_1934',
              enabled: true,
            },
          });
        }

        for (const evt of st.pendingBoardEvents) {
          if (evt.choices.length > 0) {
            cmds.push({
              type: 'resolveBoardEvent',
              payload: { eventId: evt.id, choiceId: evt.choices[0].id },
            });
          }
        }
        return cmds;
      });

      const logs = runRes.reports.flatMap((r) => r.recallAndScandalEvents);
      totalRecalls += logs.filter((l) => l.includes('Rückrufaktion')).length;
      totalScandals += logs.filter((l) => l.includes('SKANDAL')).length;
    }

    expect(totalRecalls).toBeGreaterThan(0);
    expect(totalScandals).toBeGreaterThan(0);
  });

  it('logs actions from all 4 department managers and preserves manual setModelPrice override in the same quarter', () => {
    let state = createInitialGameState(
      {
        companyName: 'Manager Test AG',
        homeRegionId: 'central_europe',
        difficulty: 'pioneer',
        seed: 555,
      },
      STATIC_DATASET
    );

    // Advance 4 quarters to 1901 Q1 so tech research is available for CTO, with a ready model + loan
    state = advanceQuarters(state, 4, (st, idx) => {
      const cmds: PlayerCommand[] = [];
      if (idx === 0) {
        cmds.push({
          type: 'setBudgets',
          payload: { rdBudgetUsd: 15000, marketingBudgetUsd: 1000, marketingFocus: 'reliability' },
        });
        cmds.push({
          type: 'buySupplierComponent',
          payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: { name: 'Mgr Engine', type: 'engine' },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: { name: 'Mgr Trans', type: 'transmission' },
        });
      }
      const eng = st.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
      const trans = st.playerCompany.components.find(
        (c) => c.type === 'transmission' && c.status === 'ready'
      );
      const chas = st.playerCompany.components.find(
        (c) => c.type === 'chassis' && c.status === 'ready'
      );
      if (eng && trans && chas && st.playerCompany.models.length === 0) {
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'Mgr Phaeton',
            bodyStyleId: 'phaeton',
            engineId: eng.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'standard',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 1800, // Deliberately far from sweet spot so sales manager wants to adjust
            enabledRegionIds: ['central_europe', 'france_benelux'],
          },
        });
      }
      return cmds;
    }).state;

    // Step 1 more quarter if model isn't active yet
    while (!state.playerCompany.models.some((m) => m.status === 'active')) {
      state = stepQuarter(state, [], STATIC_DATASET).nextState;
    }

    const activeModel = state.playerCompany.models.find((m) => m.status === 'active')!;
    const factory = state.playerCompany.factories[0];

    state.playerCompany.globalImage.prestige = 60; // experienced managers only join respected brands
    // Hire all 4 managers, enable sales autoPrice, take a loan so CFO repays excess cash,
    // assign model to factory (COO adjusts volume), and send manual setModelPrice for central_europe
    const manualPriceCentralEurope = 1425;
    const mgrTurn = stepQuarter(
      state,
      [
        { type: 'hireManager', payload: { archetypeId: 'mgr_sales_senior' } },
        {
          type: 'updateManagerRules',
          payload: {
            role: 'sales',
            enabled: true,
            // Keep France open, otherwise sales would close it as unprofitable
            rules: { autoPriceEnabled: true, minTargetMarginPct: 14, autoMarkets: false },
          },
        },
        { type: 'hireManager', payload: { archetypeId: 'mgr_prod_senior' } },
        { type: 'hireManager', payload: { archetypeId: 'mgr_cto_senior' } },
        { type: 'hireManager', payload: { archetypeId: 'mgr_cfo_senior' } },
        {
          type: 'takeLoan',
          payload: { loanType: 'bank_loan', principalUsd: 20000, termQuarters: 8 },
        },
        {
          type: 'assignFactoryModel',
          payload: { factoryId: factory.id, modelId: activeModel.id },
        },
        {
          type: 'setModelPrice',
          payload: {
            modelId: activeModel.id,
            regionId: 'central_europe',
            priceUsd: manualPriceCentralEurope,
          },
        },
      ],
      STATIC_DATASET
    );

    const rolesLogged = new Set(mgrTurn.report.managerActionLogs.map((l) => l.role));
    expect(rolesLogged).toEqual(new Set(['sales', 'production', 'rd', 'finance']));

    const updatedModel = mgrTurn.nextState.playerCompany.models.find(
      (m) => m.id === activeModel.id
    )!;
    // Manual override for central_europe must NOT be overwritten by Sales Manager
    expect(updatedModel.regionalPrices['central_europe']).toBe(manualPriceCentralEurope);
    // Non-overridden region france_benelux WAS auto-adjusted by Sales Manager
    expect(updatedModel.regionalPrices['france_benelux']).not.toBe(1800);
  });

  it('executes the historical 1926 Dahlheimer-Behrend merger by 1926 Q3', () => {
    let state = createInitialGameState(
      {
        companyName: 'Observer Motors',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 1926,
      },
      STATIC_DATASET
    );

    expect(state.aiCompanies.some((c) => c.id === 'mfr_benz')).toBe(true);
    expect(state.aiCompanies.some((c) => c.id === 'mfr_daimler')).toBe(true);

    // 1900 Q1 .. 1926 Q2 = 26 * 4 + 2 = 106 quarters (after 106 steps, date is 1926 Q3)
    const run = advanceQuarters(state, 106);
    state = run.state;

    expect(state.date.year).toBe(1926);
    expect(state.date.quarter).toBe(3);

    expect(state.aiCompanies.some((c) => c.id === 'mfr_daimler')).toBe(false);
    const daimlerBenz = state.aiCompanies.find((c) => c.id === 'mfr_benz');
    expect(daimlerBenz).toBeDefined();
    expect(daimlerBenz?.name).toBe('Dahlheimer-Behrend AG');
    expect(state.triggeredEventIds).toContain('merged_mfr_daimler');

    const mergerHighlight = run.reports
      .flatMap((r) => r.aiHighlights)
      .find((h) => h.includes('Dahlheimer-Behrend AG'));
    expect(mergerHighlight).toBeDefined();
  });
});
