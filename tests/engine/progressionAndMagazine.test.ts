import { describe, expect, it } from 'vitest';
import {
  SKILLS,
  SKILL_MAP,
  STAFF_DEPARTMENTS,
  STAFF_TIER_CONFIGS,
  STATIC_DATASET,
  getEraForYear,
} from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import {
  estimateModelMediaReviewRange,
  evaluateModelMediaReviewWithRng,
} from '../../src/engine/modules/mediaReview';
import { previewComponentDesign } from '../../src/engine/modules/rd';
import {
  canUnlockSkill,
  computeCompanyCapabilities,
  computeStaffQuarterlyWagesUsd,
  getEraStaffExecutionFactor,
} from '../../src/engine/modules/skillsWorkforce';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';

describe('Skill-Tree, Fachkräfte, Testnoten-Schätzung & Auto Foto Magazin', () => {
  it('verifies Skill-Tree DAG has valid prerequisites, no cycles, and positive costs', () => {
    expect(SKILLS.length).toBeGreaterThanOrEqual(18);
    const ids = new Set<string>();
    for (const sk of SKILLS) {
      expect(ids.has(sk.id)).toBe(false);
      ids.add(sk.id);
      expect(sk.availableFromYear).toBeGreaterThanOrEqual(1900);
      expect(sk.kpCost).toBeGreaterThan(0);
      expect(sk.cashCostUsd).toBeGreaterThan(0);
      expect(sk.effectsSummary.length).toBeGreaterThan(0);
    }

    for (const sk of SKILLS) {
      for (const pre of sk.prerequisites) {
        expect(SKILL_MAP.has(pre)).toBe(true);
      }
    }

    // DFS cycle check
    const state = new Map<string, 'visiting' | 'done'>();
    const visit = (id: string) => {
      const s = state.get(id);
      if (s === 'done') return;
      expect(s).not.toBe('visiting');
      state.set(id, 'visiting');
      const def = SKILL_MAP.get(id)!;
      for (const pre of def.prerequisites) {
        visit(pre);
      }
      state.set(id, 'done');
    };
    for (const sk of SKILLS) {
      visit(sk.id);
    }
  });

  it('constrains Day-1 player capabilities and prevents instant domination over rivals', () => {
    const start = createInitialGameState(
      {
        companyName: 'Pionier Motoren',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 2026,
      },
      STATIC_DATASET
    );

    const era1900 = getEraForYear(1900);
    const caps = computeCompanyCapabilities(start.playerCompany, era1900, 1900);

    // Day-1 restrictions (historically accurate 1900 pioneer baseline)
    expect(caps.unlockedCylinders).toEqual([1, 2]);
    expect(caps.unlockedLayouts).toEqual(['inline']);
    expect(caps.unlockedValvetrains).toEqual(['sv']);
    expect(caps.unlockedIgnitions).toEqual(['magneto']);
    expect(caps.unlockedElectricStarter).toBe(false);
    expect(caps.unlockedGears).toEqual([2]);
    expect(caps.unlockedShiftTypes).toEqual(['sliding_mesh']);
    expect(caps.unlockedDriveTypes).toEqual(['chain']);
    expect(caps.unlockedFrameTypes).toEqual(['wood_ladder']);
    expect(caps.unlockedBodyMaterials).toEqual(['wood_steel']);
    expect(caps.unlockedInteriors).toEqual(['basic', 'standard']);
    expect(caps.unlockedPaintFinishes).toEqual(['basic_black', 'standard_color']);
    expect(caps.maxMaterialQuality).toBeLessThanOrEqual(55);
    expect(caps.maxWorkmanshipQuality).toBeLessThanOrEqual(55);
    expect(caps.maxQaLevel).toBeLessThanOrEqual(1.1);

    // Attempting to build a 4-cyl engine on Day 1 without skill is clamped to <= 2 cylinders
    const engPreview = previewComponentDesign(
      {
        name: 'Versuchs-4Z',
        type: 'engine',
        engineSpec: {
          cylinders: 4,
          layout: 'v',
          boreMm: 86,
          strokeMm: 100,
          displacementCc: 2324,
          valvetrain: 'ohv',
          cooling: 'water',
          ignition: 'magneto',
          hasElectricStarter: false,
          powerFocus: 60,
          durabilityFocus: 50,
          costFocus: 40,
        },
      },
      era1900,
      start.playerCompany.unlockedTechIds,
      start.playerCompany,
      1900
    );
    expect(engPreview.rdRequiredPoints).toBeGreaterThan(0);

    // Actually queue a 4-cyl engine and verify engine clamps it without skill
    const q1 = stepQuarter(
      start,
      [
        {
          type: 'startComponentRd',
          payload: {
            name: 'Gesperrter 4Z',
            type: 'engine',
            engineSpec: {
              cylinders: 4,
              layout: 'v',
              boreMm: 86,
              strokeMm: 100,
              displacementCc: 2324,
              valvetrain: 'ohv',
              cooling: 'water',
              ignition: 'magneto',
              hasElectricStarter: false,
              powerFocus: 60,
              durabilityFocus: 50,
              costFocus: 40,
            },
          },
        },
      ],
      STATIC_DATASET
    ).nextState;

    const queuedEng = q1.playerCompany.components.find((c) => c.name === 'Gesperrter 4Z')!;
    expect(queuedEng.engineSpec?.cylinders).toBeLessThanOrEqual(2);
    expect(queuedEng.engineSpec?.layout).toBe('inline');
    expect(queuedEng.engineSpec?.valvetrain).toBe('sv');

    // Run 4 quarters with an aggressive high-margin starter car and verify player cannot trivially 3x rivals
    let s = start;
    let modelCreated = false;
    let assigned = false;
    for (let q = 0; q < 6; q++) {
      const cmds: PlayerCommand[] = [];
      if (q === 0) {
        cmds.push({
          type: 'startComponentRd',
          payload: {
            name: 'Starter 2Z',
            type: 'engine',
            engineSpec: {
              cylinders: 2,
              layout: 'inline',
              boreMm: 84,
              strokeMm: 100,
              displacementCc: 1108,
              valvetrain: 'sv',
              cooling: 'water',
              ignition: 'magneto',
              hasElectricStarter: false,
              powerFocus: 55,
              durabilityFocus: 55,
              costFocus: 50,
            },
          },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: {
            name: 'Starter Getriebe',
            type: 'transmission',
            transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
          },
        });
        cmds.push({
          type: 'startComponentRd',
          payload: {
            name: 'Starter Chassis',
            type: 'chassis',
            chassisSpec: {
              frameType: 'steel_ladder',
              wheelbaseMm: 2450,
              suspensionType: 'leaf_solid',
              brakeType: 'rear_mechanical',
              ruggednessFocus: 55,
            },
          },
        });
      }

      const eng = s.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
      const tr = s.playerCompany.components.find(
        (c) => c.type === 'transmission' && c.status === 'ready'
      );
      const ch = s.playerCompany.components.find((c) => c.type === 'chassis' && c.status === 'ready');
      if (!modelCreated && eng && tr && ch) {
        modelCreated = true;
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'Volks-Phaeton 1900',
            bodyStyleId: 'phaeton',
            engineId: eng.id,
            transmissionId: tr.id,
            chassisId: ch.id,
            interiorLevel: 'luxury',
            bodyMaterial: 'all_steel',
            qaLevel: 1.5,
            cutCornersActive: false,
            materialQuality: 95,
            workmanshipQuality: 95,
            paintFinish: 'coachbuilt_gloss',
            visualVariantIndex: 5,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 1600,
            enabledRegionIds: ['central_europe'],
          },
        });
      }
      const activeModel = s.playerCompany.models.find((m) => m.status === 'active');
      if (activeModel && !assigned) {
        assigned = true;
        expect(activeModel.interiorLevel).not.toBe('luxury');
        expect(activeModel.bodyMaterial).toBe('wood_steel');
        expect(activeModel.materialQuality).toBeLessThanOrEqual(50);
        expect(activeModel.workmanshipQuality).toBeLessThanOrEqual(48);
        expect(activeModel.qaLevel).toBeLessThanOrEqual(1.05);
        expect(activeModel.visualVariantIndex).toBe(5);
        cmds.push({
          type: 'assignFactoryModel',
          payload: { factoryId: s.playerCompany.factories[0].id, modelId: activeModel.id },
        });
        cmds.push({
          type: 'setFactoryProduction',
          payload: { factoryId: s.playerCompany.factories[0].id, targetUnits: 120 },
        });
      }
      s = stepQuarter(s, cmds, STATIC_DATASET).nextState;
    }

    const bestAiUnits = Math.max(...s.aiCompanies.map((c) => c.totalUnitsSold), 1);
    expect(s.playerCompany.totalUnitsSold).toBeLessThan(bestAiUnits * 3);
  });

  it('unlocking skills and upgrading staff increases wages, caps, attributes, and narrows review ranges', () => {
    const start = createInitialGameState(
      {
        companyName: 'Meisterwerke AG',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 77,
      },
      STATIC_DATASET
    );

    const baseWages = computeStaffQuarterlyWagesUsd(start.playerCompany);
    expect(baseWages).toBe(
      STAFF_DEPARTMENTS.length * STAFF_TIER_CONFIGS[1].quarterlyWageUsd
    );

    // Ensure enough KP & cash to test unlocking skills + hiring Tier 2 staff
    start.playerCompany.skillPoints = 200;
    start.playerCompany.cashUsd = 200000;

    expect(canUnlockSkill(start.playerCompany, 'skill_apprenticeship_program', 1900).ok).toBe(true);
    expect(canUnlockSkill(start.playerCompany, 'skill_engineering_bureau', 1900).ok).toBe(false);

    const res = stepQuarter(
      start,
      [
        { type: 'unlockSkill', payload: { skillId: 'skill_apprenticeship_program' } },
        { type: 'unlockSkill', payload: { skillId: 'skill_coachbuilding_craft' } },
        { type: 'unlockSkill', payload: { skillId: 'skill_handcraft_jigs' } },
        { type: 'unlockSkill', payload: { skillId: 'skill_test_track_proving' } },
        {
          type: 'setDepartmentStaffTier',
          payload: { departmentId: 'powertrain_eng', tier: 2 },
        },
        {
          type: 'setDepartmentStaffTier',
          payload: { departmentId: 'testing_qa', tier: 2 },
        },
      ],
      STATIC_DATASET
    );

    const upgraded = res.nextState.playerCompany;
    expect(upgraded.unlockedSkillIds).toContain('skill_apprenticeship_program');
    expect(upgraded.unlockedSkillIds).toContain('skill_coachbuilding_craft');
    expect(upgraded.staffTiers?.powertrain_eng).toBe(2);
    expect(upgraded.staffTiers?.testing_qa).toBe(2);
    expect(res.report.financialSummary.staffWagesUsd).toBeGreaterThan(baseWages);

    const era1900 = getEraForYear(1900);
    const baseCaps = computeCompanyCapabilities(start.playerCompany, era1900, 1900);
    const upCaps = computeCompanyCapabilities(upgraded, era1900, 1900);

    expect(upCaps.maxMaterialQuality).toBeGreaterThan(baseCaps.maxMaterialQuality);
    expect(upCaps.maxWorkmanshipQuality).toBeGreaterThan(baseCaps.maxWorkmanshipQuality);
    expect(upCaps.maxQaLevel).toBeGreaterThan(baseCaps.maxQaLevel);
    expect(upCaps.unlockedInteriors).toContain('comfort');
    expect(upCaps.reviewRangeHalfWidth).toBeLessThan(baseCaps.reviewRangeHalfWidth);
  });

  it('adapts staff effectiveness across eras (Tier 1 becomes outdated over time)', () => {
    const t1_1900 = getEraStaffExecutionFactor(1, '1900s');
    const t1_1920 = getEraStaffExecutionFactor(1, '1920s');
    const t1_1930 = getEraStaffExecutionFactor(1, '1930s');
    expect(t1_1900).toBeGreaterThan(t1_1920);
    expect(t1_1920).toBeGreaterThan(t1_1930);

    expect(getEraStaffExecutionFactor(4, '1930s')).toBeGreaterThan(t1_1930);
  });

  it('produces estimated criterion ranges and rare deterministic outliers outside the range', () => {
    const state = createInitialGameState(
      {
        companyName: 'Teststrecke GmbH',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 555,
      },
      STATIC_DATASET
    );
    const era = getEraForYear(1900);
    const sampleAi = state.aiCompanies[0];
    const sampleModel = sampleAi.models[0];

    const ctx = {
      year: 1900,
      quarter: 1 as const,
      era,
      homeMacro: state.regionStates[sampleAi.homeRegionId]?.macro,
      dataset: STATIC_DATASET,
    };

    const estimate = estimateModelMediaReviewRange(sampleModel, sampleAi, ctx);

    expect(estimate.overallRange.min).toBeGreaterThanOrEqual(1.0);
    expect(estimate.overallRange.max).toBeLessThanOrEqual(5.8);
    expect(estimate.overallRange.min).toBeLessThan(estimate.overallRange.max);

    for (const key of [
      'powertrain',
      'comfortStyle',
      'quality',
      'safetyTech',
      'valueForMoney',
    ] as const) {
      expect(estimate.subGradeRanges[key].min).toBeLessThanOrEqual(
        estimate.subGradeRanges[key].max
      );
    }

    let inRangeCount = 0;
    let outlierCount = 0;
    let prng = 123456;
    const total = 200;
    for (let i = 0; i < total; i++) {
      const evaluated = evaluateModelMediaReviewWithRng(
        sampleModel,
        sampleAi,
        ctx,
        prng
      );
      prng = evaluated.nextPrngState;
      const g = evaluated.review.overallGrade;
      const outside =
        g < estimate.overallRange.min - 0.001 || g > estimate.overallRange.max + 0.001;
      if (outside) {
        outlierCount += 1;
        expect(evaluated.review.outlierHighlight).toBeDefined();
      } else {
        inRangeCount += 1;
      }
    }

    expect(inRangeCount).toBeGreaterThan(total * 0.55);
    expect(outlierCount).toBeGreaterThan(0);
    expect(outlierCount).toBeLessThan(total * 0.45);
  });

  it('populates Auto Foto magazine articles, comparison tests, Q4 awards, and stays deterministic', () => {
    const runFiveQuarters = (seed: number): GameState => {
      let s = createInitialGameState(
        {
          companyName: 'Auto Foto Test AG',
          homeRegionId: 'central_europe',
          difficulty: 'realistic',
          seed,
        },
        STATIC_DATASET
      );
      for (let q = 0; q < 5; q++) {
        s = stepQuarter(s, [], STATIC_DATASET).nextState;
      }
      return s;
    };

    const runA = runFiveQuarters(9001);
    const runB = runFiveQuarters(9001);

    expect(runA.magazine).toBeDefined();
    expect(runA.magazine!.articles.length).toBeGreaterThan(0);
    expect(runA.magazine!.comparisonTests.length).toBeGreaterThan(0);
    expect(runA.magazine!.annualAwards.length).toBeGreaterThanOrEqual(1);

    const awards1900 = runA.magazine!.annualAwards.find((a) => a.year === 1900);
    expect(awards1900).toBeDefined();
    expect(awards1900!.winners.some((w) => w.categoryId === 'car_of_the_year')).toBe(true);

    // Byte-for-byte determinism for magazine state
    expect(JSON.stringify(runA.magazine)).toBe(JSON.stringify(runB.magazine));
  });
});
