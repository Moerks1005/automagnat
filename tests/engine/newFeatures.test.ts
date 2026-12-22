import { describe, expect, it } from 'vitest';
import { EXTRA_FEATURES, STATIC_DATASET, getEraForYear } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { evaluateModelMediaReview } from '../../src/engine/modules/mediaReview';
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

function setupBasicReadyComponents(state: GameState): GameState {
  const res = stepQuarter(
    state,
    [
      {
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_continental',
          offeringId: 'conti_pneumatic_1900',
          customName: 'Test Chassis',
        },
      },
      {
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_delco',
          offeringId: 'delco_v8_ignition_engine_1915',
          customName: 'Test Engine A',
        },
      },
      {
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_borgwarner',
          offeringId: 'bw_inline6_crate_1929',
          customName: 'Test Engine B',
        },
      },
      {
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_zf',
          offeringId: 'zf_soden_4spd_1920',
          customName: 'Test Trans',
        },
      },
    ],
    STATIC_DATASET
  );
  return res.nextState;
}

describe('Automagnat Expanded Features', () => {
  it('keeps neutral vehicle options bit-identical to omitted defaults', () => {
    const baseState = createInitialGameState(
      {
        companyName: 'Neutral Motors',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 101,
      },
      STATIC_DATASET
    );
    const state = setupBasicReadyComponents(baseState);
    const comps = state.playerCompany.components;
    const eng = comps.find((c) => c.type === 'engine')!;
    const trans = comps.find((c) => c.type === 'transmission')!;
    const chas = comps.find((c) => c.type === 'chassis')!;
    const era = getEraForYear(state.date.year);

    const omittedPreview = previewVehicleModel(
      {
        name: 'Basis',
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
        initialPriceUsd: 900,
        enabledRegionIds: ['central_europe'],
      },
      comps,
      era,
      STATIC_DATASET,
      state.commodityPrices,
      []
    );

    const neutralPreview = previewVehicleModel(
      {
        name: 'Basis',
        bodyStyleId: 'phaeton',
        engineId: eng.id,
        transmissionId: trans.id,
        chassisId: chas.id,
        interiorLevel: 'standard',
        bodyMaterial: 'wood_steel',
        qaLevel: 1.0,
        cutCornersActive: false,
        materialQuality: 50,
        workmanshipQuality: 50,
        tuningFocus: 'balanced',
        paintFinish: 'standard_color',
        extraFeatures: [],
        subsystemTechIds: [],
        supplierKitIds: [],
        initialPriceUsd: 900,
        enabledRegionIds: ['central_europe'],
      },
      comps,
      era,
      STATIC_DATASET,
      state.commodityPrices,
      []
    );

    expect(neutralPreview.attributes).toEqual(omittedPreview.attributes);
    expect(neutralPreview.unitCostUsd).toBe(omittedPreview.unitCostUsd);
    expect(neutralPreview.safetyStars).toBe(omittedPreview.safetyStars);
    expect(neutralPreview.weightKg).toBe(omittedPreview.weightKg);
    expect(neutralPreview.optionalExtraCostPerUnitUsd).toBe(0);
    expect(neutralPreview.optionalExtraRevenuePerUnitUsd).toBe(0);
  });

  it('scores higher material/workmanship/extras with better press grade and measurable sales lift', () => {
    const startState = setupBasicReadyComponents(
      createInitialGameState(
        {
          companyName: 'Testwerke',
          homeRegionId: 'central_europe',
          difficulty: 'realistic',
          seed: 77,
        },
        STATIC_DATASET
      )
    );
    const comps = startState.playerCompany.components;
    const eng = comps.find((c) => c.type === 'engine')!;
    const trans = comps.find((c) => c.type === 'transmission')!;
    const chas = comps.find((c) => c.type === 'chassis')!;
    const era = getEraForYear(startState.date.year);

    const lowPreview = previewVehicleModel(
      {
        name: 'Sparkarre',
        bodyStyleId: 'phaeton',
        engineId: eng.id,
        transmissionId: trans.id,
        chassisId: chas.id,
        interiorLevel: 'basic',
        bodyMaterial: 'wood_steel',
        qaLevel: 0.7,
        cutCornersActive: false,
        materialQuality: 20,
        workmanshipQuality: 20,
        tuningFocus: 'utility',
        paintFinish: 'basic_black',
        extraFeatures: [],
        subsystemTechIds: [],
        supplierKitIds: [],
        initialPriceUsd: 900,
        enabledRegionIds: ['central_europe'],
      },
      comps,
      era,
      STATIC_DATASET,
      startState.commodityPrices,
      [],
      {
        year: startState.date.year,
        quarter: startState.date.quarter,
        homeRegionId: startState.playerCompany.homeRegionId,
        regionStates: startState.regionStates,
        company: startState.playerCompany,
      }
    );

    const skilledCompany = structuredClone(startState.playerCompany);
    skilledCompany.unlockedSkillIds = [
      'skill_handcraft_jigs',
      'skill_interchangeable_parts',
      'skill_coachbuilding_craft',
      'skill_bespoke_luxury',
      'skill_precision_lacquer',
      'skill_apprenticeship_program',
      'skill_test_track_proving',
      'skill_engineering_bureau',
      'skill_quality_assurance_lab',
      'skill_modern_tolerance_control',
    ];
    skilledCompany.staffTiers = {
      powertrain_eng: 3,
      body_design: 3,
      production_craft: 3,
      testing_qa: 3,
    };

    const premPreview = previewVehicleModel(
      {
        name: 'Meisterwagen',
        bodyStyleId: 'phaeton',
        engineId: eng.id,
        transmissionId: trans.id,
        chassisId: chas.id,
        interiorLevel: 'luxury',
        bodyMaterial: 'wood_steel',
        qaLevel: 1.25,
        cutCornersActive: false,
        materialQuality: 85,
        workmanshipQuality: 85,
        tuningFocus: 'comfort',
        paintFinish: 'coachbuilt_gloss',
        extraFeatures: [
          { featureId: EXTRA_FEATURES[0].id, mode: 'standard' },
          { featureId: EXTRA_FEATURES[1].id, mode: 'optional' },
        ],
        subsystemTechIds: [],
        supplierKitIds: [],
        initialPriceUsd: 1100,
        enabledRegionIds: ['central_europe'],
      },
      comps,
      era,
      STATIC_DATASET,
      startState.commodityPrices,
      [],
      {
        year: startState.date.year,
        quarter: startState.date.quarter,
        homeRegionId: startState.playerCompany.homeRegionId,
        regionStates: startState.regionStates,
        company: skilledCompany,
      }
    );

    expect(premPreview.unitCostUsd).toBeGreaterThan(lowPreview.unitCostUsd);
    expect(premPreview.optionalExtraRevenuePerUnitUsd).toBeGreaterThan(0);
    expect(premPreview.optionalExtraCostPerUnitUsd).toBeGreaterThan(0);
    const premEst = premPreview.estimatedMediaReviewRange;
    const lowEst = lowPreview.estimatedMediaReviewRange;
    expect(premEst).toBeDefined();
    expect(lowEst).toBeDefined();
    expect(premEst!.overallRange.min).toBeLessThanOrEqual(premEst!.overallRange.max);
    expect(lowEst!.overallRange.min).toBeLessThanOrEqual(lowEst!.overallRange.max);
    for (const key of [
      'powertrain',
      'comfortStyle',
      'quality',
      'safetyTech',
      'valueForMoney',
    ] as const) {
      expect(premEst!.subGradeRanges[key].min).toBeLessThanOrEqual(
        premEst!.subGradeRanges[key].max
      );
      expect(lowEst!.subGradeRanges[key].min).toBeLessThanOrEqual(
        lowEst!.subGradeRanges[key].max
      );
    }
    const premMid = (premEst!.overallRange.min + premEst!.overallRange.max) / 2;
    const lowMid = (lowEst!.overallRange.min + lowEst!.overallRange.max) / 2;
    expect(premMid).toBeLessThan(lowMid);

    // Verify better mediaReview grade translates to higher sales when specs & prices match
    const runWithGrade = (targetGrade: number): number => {
      let s = structuredClone(startState);
      s = stepQuarter(
        s,
        [
          {
            type: 'startModelDesign',
            payload: {
              name: 'Referenz',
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
              // Rivals ask fair prices, so an overpriced car would sell nothing at any grade
              initialPriceUsd: 850,
              enabledRegionIds: ['central_europe'],
            },
          },
        ],
        STATIC_DATASET
      ).nextState;
      const model = s.playerCompany.models[0];
      model.status = 'active';
      model.rdProgress = model.rdRequired;
      const baseRev = evaluateModelMediaReview(model, s.playerCompany, {
        year: s.date.year,
        quarter: s.date.quarter,
        era,
        homeMacro: s.regionStates.central_europe?.macro,
        dataset: STATIC_DATASET,
      });
      model.mediaReview = { ...baseRev, overallGrade: targetGrade };
      const fac = s.playerCompany.factories[0];
      fac.capacityPerQuarter = 250;
      const out = stepQuarter(
        s,
        [
          { type: 'assignFactoryModel', payload: { factoryId: fac.id, modelId: model.id } },
          { type: 'setFactoryProduction', payload: { factoryId: fac.id, targetUnits: 250 } },
        ],
        STATIC_DATASET
      );
      const after = stepQuarter(out.nextState, [], STATIC_DATASET);
      return after.report.unitsSold + out.report.unitsSold;
    };

    expect(runWithGrade(1.2)).toBeGreaterThan(runWithGrade(5.4));
  });

  it('unlocks variants via tech_modular_variants, shares line without retooling, and splits production', () => {
    let state = setupBasicReadyComponents(
      createInitialGameState(
        {
          companyName: 'Varianten GmbH',
          homeRegionId: 'central_europe',
          difficulty: 'realistic',
          seed: 33,
        },
        STATIC_DATASET
      )
    );
    const comps = state.playerCompany.components;
    const engA = comps.find((c) => c.name === 'Test Engine A')!;
    const engB = comps.find((c) => c.name === 'Test Engine B')!;
    const trans = comps.find((c) => c.type === 'transmission')!;
    const chas = comps.find((c) => c.type === 'chassis')!;

    state = stepQuarter(
      state,
      [
        {
          type: 'startModelDesign',
          payload: {
            name: 'Standard Typ',
            bodyStyleId: 'phaeton',
            engineId: engA.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'standard',
            bodyMaterial: 'wood_steel',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 900,
            enabledRegionIds: ['central_europe'],
          },
        },
      ],
      STATIC_DATASET
    ).nextState;

    const baseModel = state.playerCompany.models[0];
    baseModel.status = 'active';
    baseModel.rdProgress = baseModel.rdRequired;

    // Attempting variant without tech_modular_variants must do nothing
    state = stepQuarter(
      state,
      [
        {
          type: 'createModelVariant',
          payload: {
            parentModelId: baseModel.id,
            variantLabel: 'Sport',
            name: 'Standard Typ Sport',
            engineId: engB.id,
            transmissionId: trans.id,
            interiorLevel: 'comfort',
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 1050,
            enabledRegionIds: ['central_europe'],
          },
        },
      ],
      STATIC_DATASET
    ).nextState;
    expect(state.playerCompany.models.length).toBe(1);

    // Unlock tech and create variant
    state.playerCompany.unlockedTechIds.push('tech_modular_variants');
    state = stepQuarter(
      state,
      [
        {
          type: 'createModelVariant',
          payload: {
            parentModelId: baseModel.id,
            variantLabel: 'Sport',
            name: 'Standard Typ Sport',
            engineId: engB.id,
            transmissionId: trans.id,
            interiorLevel: 'comfort',
            tuningFocus: 'sport',
            qaLevel: 1.05,
            cutCornersActive: false,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 1050,
            enabledRegionIds: ['central_europe'],
          },
        },
      ],
      STATIC_DATASET
    ).nextState;

    expect(state.playerCompany.models.length).toBe(2);
    const variantModel = state.playerCompany.models[1];
    expect(variantModel.parentModelId).toBe(baseModel.id);
    expect(variantModel.bodyStyleId).toBe(baseModel.bodyStyleId);
    expect(variantModel.chassisId).toBe(baseModel.chassisId);
    expect(variantModel.rdRequired).toBeLessThan(baseModel.rdRequired);

    // Force variant active and assign base first, then switch to variant -> zero retooling!
    variantModel.status = 'active';
    variantModel.rdProgress = variantModel.rdRequired;
    const facId = state.playerCompany.factories[0].id;
    state = stepQuarter(
      state,
      [
        { type: 'assignFactoryModel', payload: { factoryId: facId, modelId: baseModel.id } },
        { type: 'setFactoryProduction', payload: { factoryId: facId, targetUnits: 40 } },
      ],
      STATIC_DATASET
    ).nextState;
    expect(state.playerCompany.factories[0].status).toBe('active');

    const switchRes = stepQuarter(
      state,
      [
        { type: 'assignFactoryModel', payload: { factoryId: facId, modelId: variantModel.id } },
        {
          type: 'setFactoryVariantSplit',
          payload: {
            factoryId: facId,
            splits: { [baseModel.id]: 60, [variantModel.id]: 40 },
          },
        },
      ],
      STATIC_DATASET
    );
    state = switchRes.nextState;
    expect(state.playerCompany.factories[0].status).toBe('active');

    const baseProd = switchRes.report.modelSummaries.find((m) => m.modelId === baseModel.id);
    const varProd = switchRes.report.modelSummaries.find((m) => m.modelId === variantModel.id);
    expect(baseProd?.unitsProduced).toBeGreaterThan(10);
    expect(varProd?.unitsProduced).toBeGreaterThan(10);
    expect((baseProd?.unitsProduced ?? 0) + (varProd?.unitsProduced ?? 0)).toBe(40);
  });

  it('applies post-launch global pricing, runs and expires marketing campaigns, and emits Q4 AnnualTop10Report', () => {
    let state = setupBasicReadyComponents(
      createInitialGameState(
        {
          companyName: 'Marketing & Ranking AG',
          homeRegionId: 'central_europe',
          difficulty: 'realistic',
          seed: 91,
        },
        STATIC_DATASET
      )
    );
    const comps = state.playerCompany.components;
    const eng = comps.find((c) => c.type === 'engine')!;
    const trans = comps.find((c) => c.type === 'transmission')!;
    const chas = comps.find((c) => c.type === 'chassis')!;

    state = stepQuarter(
      state,
      [
        {
          type: 'startModelDesign',
          payload: {
            name: 'Volksmobil',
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
            initialPriceUsd: 780,
            enabledRegionIds: STATIC_DATASET.regions.map((r) => r.id),
          },
        },
      ],
      STATIC_DATASET
    ).nextState;

    const model = state.playerCompany.models[0];
    model.status = 'active';
    model.rdProgress = model.rdRequired;
    const facId = state.playerCompany.factories[0].id;

    // 1. Test setModelGlobalPrice & campaign spend + auto-expiration
    const qCamp1 = stepQuarter(
      state,
      [
        { type: 'assignFactoryModel', payload: { factoryId: facId, modelId: model.id } },
        { type: 'setFactoryProduction', payload: { factoryId: facId, targetUnits: 45 } },
        { type: 'setModelGlobalPrice', payload: { modelId: model.id, priceUsd: 820 } },
        {
          type: 'startModelCampaign',
          payload: {
            modelId: model.id,
            type: 'auto_show',
            scope: 'region',
            targetRegionId: 'central_europe',
            quarterlyBudgetUsd: 2400,
            durationQuarters: 2,
          },
        },
      ],
      STATIC_DATASET
    );

    const noCampRes = stepQuarter(
      structuredClone(state),
      [
        { type: 'assignFactoryModel', payload: { factoryId: facId, modelId: model.id } },
        { type: 'setFactoryProduction', payload: { factoryId: facId, targetUnits: 45 } },
        { type: 'setModelGlobalPrice', payload: { modelId: model.id, priceUsd: 820 } },
      ],
      STATIC_DATASET
    );

    expect(qCamp1.nextState.playerCompany.models[0].regionalPrices.us_midwest).toBe(820);
    expect(qCamp1.report.financialSummary.marketingExpenseUsd).toBe(
      qCamp1.nextState.playerCompany.marketingBudgetUsd + 2400
    );
    expect(qCamp1.nextState.playerCompany.marketingCampaigns?.length).toBe(1);
    expect(qCamp1.nextState.playerCompany.marketingCampaigns?.[0].quartersRemaining).toBe(1);
    expect(
      qCamp1.nextState.playerCompany.dealerPresence.central_europe
    ).toBeGreaterThanOrEqual(
      noCampRes.nextState.playerCompany.dealerPresence.central_europe
    );

    // Check cancelModelCampaign stops an active campaign cleanly
    const campId = qCamp1.nextState.playerCompany.marketingCampaigns![0].id;
    const cancelledRes = stepQuarter(
      structuredClone(qCamp1.nextState),
      [{ type: 'cancelModelCampaign', payload: { campaignId: campId } }],
      STATIC_DATASET
    );
    expect(cancelledRes.nextState.playerCompany.marketingCampaigns?.length ?? 0).toBe(0);
    expect(cancelledRes.report.financialSummary.marketingExpenseUsd).toBe(
      cancelledRes.nextState.playerCompany.marketingBudgetUsd
    );

    // 2. Step through remaining quarters of 1900 up to Q4 -> verify campaign expires and Top10 builds
    let sim = qCamp1.nextState;
    let q4Report: QuarterReport | undefined;
    while (sim.date.year === 1900) {
      const step = stepQuarter(sim, [], STATIC_DATASET);
      sim = step.nextState;
      if (step.report.date.quarter === 4) {
        q4Report = step.report;
      }
    }

    expect(sim.playerCompany.marketingCampaigns?.length ?? 0).toBe(0);
    expect(q4Report?.annualTop10).toBeDefined();
    expect(q4Report!.annualTop10!.year).toBe(1900);
    expect(q4Report!.annualTop10!.entries.length).toBeGreaterThan(0);
    expect(q4Report!.annualTop10!.entries.length).toBeLessThanOrEqual(10);
    expect(sim.annualTop10History?.some((h) => h.year === 1900)).toBe(true);

    // Verify descending yearUnitsSold sorting
    const entries = q4Report!.annualTop10!.entries;
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i - 1].yearUnitsSold).toBeGreaterThanOrEqual(entries[i].yearUnitsSold);
    }

    // Step Q1 1901 -> currentYearUnitsSold resets and tracks only Q1
    const q1Next = stepQuarter(sim, [], STATIC_DATASET);
    const updatedModel = q1Next.nextState.playerCompany.models[0];
    expect(updatedModel.currentYearUnitsSold).toBe(updatedModel.lastQuarterUnitsSold);
  });

  it('produces bit-identical results across deterministic 6-quarter runs with new commands', () => {
    const runSim = () => {
      const initial = setupBasicReadyComponents(
        createInitialGameState(
          {
            companyName: 'Det Werke',
            homeRegionId: 'central_europe',
            difficulty: 'realistic',
            seed: 555,
          },
          STATIC_DATASET
        )
      );
      initial.playerCompany.unlockedTechIds.push('tech_modular_variants');

      return advanceQuarters(initial, 6, (s, idx) => {
        const comps = s.playerCompany.components;
        const engA = comps.find((c) => c.name === 'Test Engine A')!;
        const engB = comps.find((c) => c.name === 'Test Engine B')!;
        const trans = comps.find((c) => c.type === 'transmission')!;
        const chas = comps.find((c) => c.type === 'chassis')!;
        if (idx === 0) {
          return [
            {
              type: 'startModelDesign',
              payload: {
                name: 'Det A',
                bodyStyleId: 'phaeton',
                engineId: engA.id,
                transmissionId: trans.id,
                chassisId: chas.id,
                interiorLevel: 'comfort',
                bodyMaterial: 'wood_steel',
                qaLevel: 1.1,
                cutCornersActive: false,
                materialQuality: 65,
                workmanshipQuality: 65,
                tuningFocus: 'comfort',
                paintFinish: 'two_tone_lacquer',
                extraFeatures: [{ featureId: EXTRA_FEATURES[0].id, mode: 'optional' }],
                subsystemTechIds: [],
                supplierKitIds: [],
                initialPriceUsd: 980,
                enabledRegionIds: ['central_europe', 'uk_ireland'],
              },
            },
          ];
        }
        const m = s.playerCompany.models[0];
        if (m && m.status === 'active' && s.playerCompany.models.length === 1) {
          return [
            {
              type: 'assignFactoryModel',
              payload: { factoryId: s.playerCompany.factories[0].id, modelId: m.id },
            },
            {
              type: 'setFactoryProduction',
              payload: { factoryId: s.playerCompany.factories[0].id, targetUnits: 35 },
            },
            { type: 'setModelGlobalPrice', payload: { modelId: m.id, priceUsd: 940 } },
            {
              type: 'startModelCampaign',
              payload: {
                modelId: m.id,
                type: 'print_posters',
                scope: 'global',
                quarterlyBudgetUsd: 1500,
                durationQuarters: 2,
              },
            },
            {
              type: 'createModelVariant',
              payload: {
                parentModelId: m.id,
                variantLabel: 'Sport',
                name: 'Det A Sport',
                engineId: engB.id,
                transmissionId: trans.id,
                interiorLevel: 'comfort',
                qaLevel: 1.0,
                cutCornersActive: false,
                tuningFocus: 'sport',
                subsystemTechIds: [],
                supplierKitIds: [],
                initialPriceUsd: 1080,
                enabledRegionIds: ['central_europe'],
              },
            },
          ];
        }
        return [];
      });
    };

    const runA = runSim();
    const runB = runSim();
    expect(runA.state).toEqual(runB.state);
    expect(runA.reports).toEqual(runB.reports);
  });
});
