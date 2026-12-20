import { describe, expect, it } from 'vitest';
import { STATIC_DATASET, getEraForYear } from '../../src/data/index';
import {
  computeChassisEngineering,
  computeEngineEngineering,
  computeTransmissionEngineering,
  evaluateVehicleEngineering,
} from '../../src/engine/modules/componentEngineering';
import {
  createComponentFromPayload,
  previewComponentDesign,
  previewVehicleModel,
} from '../../src/engine/modules/rd';
import type { EngineSpec } from '../../src/engine/types/gameState';

const ERA_1920 = getEraForYear(1922);
const BASE_COMMODITIES = {
  steel: 100,
  rubber: 100,
  wood_textile: 100,
  oil_fuel: 100,
  aluminum: 100,
  semiconductors: 100,
  lithium: 100,
};

describe('Deep Component Engineering & Vehicle Integration', () => {
  it('changes displacement, PS, Nm, and stroke character when modifying either bore or stroke', () => {
    const baseSpec: EngineSpec = {
      cylinders: 4,
      layout: 'inline',
      boreMm: 80,
      strokeMm: 80,
      displacementCc: 1608,
      valvetrain: 'ohv',
      cooling: 'water',
      ignition: 'battery_coil',
      hasElectricStarter: true,
      powerFocus: 55,
      durabilityFocus: 55,
      costFocus: 40,
    };

    const square = computeEngineEngineering(baseSpec, ERA_1920, ['tech_ohv_valvetrain']);
    const longStroke = computeEngineEngineering(
      { ...baseSpec, strokeMm: 120 },
      ERA_1920,
      ['tech_ohv_valvetrain'],
    );
    const widerBore = computeEngineEngineering(
      { ...baseSpec, boreMm: 95 },
      ERA_1920,
      ['tech_ohv_valvetrain'],
    );

    expect(longStroke.displacementCc).toBeGreaterThan(square.displacementCc);
    expect(widerBore.displacementCc).toBeGreaterThan(square.displacementCc);
    expect(longStroke.strokeCharacter).toBe('long_stroke');
    expect(longStroke.torqueNm).toBeGreaterThan(square.torqueNm);
    expect(widerBore.strokeCharacter).toBe('short_stroke');
    expect(widerBore.maxRpm).toBeGreaterThan(longStroke.maxRpm);
  });

  it('differentiates Inline, V, and Boxer engines in block dimensions, weight, cost, and layout profiles', () => {
    const common: Omit<EngineSpec, 'layout'> = {
      cylinders: 8,
      boreMm: 88,
      strokeMm: 100,
      displacementCc: 4866,
      valvetrain: 'ohv',
      cooling: 'water',
      ignition: 'battery_coil',
      hasElectricStarter: true,
      powerFocus: 60,
      durabilityFocus: 60,
      costFocus: 35,
    };

    const inlinePreview = previewComponentDesign(
      { name: 'I8', type: 'engine', engineSpec: { ...common, layout: 'inline' } },
      ERA_1920,
      ['tech_ohv_valvetrain'],
    );
    const vPreview = previewComponentDesign(
      { name: 'V8', type: 'engine', engineSpec: { ...common, layout: 'v' } },
      ERA_1920,
      ['tech_ohv_valvetrain'],
    );
    const boxerPreview = previewComponentDesign(
      { name: 'B8', type: 'engine', engineSpec: { ...common, layout: 'boxer' } },
      ERA_1920,
      ['tech_ohv_valvetrain'],
    );

    expect(vPreview.engineMetrics!.blockLengthCm).toBeLessThan(
      inlinePreview.engineMetrics!.blockLengthCm - 25,
    );
    expect(boxerPreview.engineMetrics!.blockWidthCm).toBeGreaterThan(
      inlinePreview.engineMetrics!.blockWidthCm + 20,
    );
    expect(vPreview.unitCostUsd).toBeGreaterThan(inlinePreview.unitCostUsd);
    expect(vPreview.weightKg).toBeLessThan(inlinePreview.weightKg);
    expect(boxerPreview.stats.safety!).toBeGreaterThan(inlinePreview.stats.safety!);
    expect(inlinePreview.eraRatingImpactPct?.performance).toBeGreaterThan(0);
  });

  it('enforces chassis engine-bay limits: rejects long Inline-8 in compact chassis while fitting compact V8', () => {
    const inline8 = createComponentFromPayload(
      'eng_i8',
      {
        name: 'Reihen-8',
        type: 'engine',
        engineSpec: {
          cylinders: 8,
          layout: 'inline',
          boreMm: 88,
          strokeMm: 100,
          displacementCc: 4866,
          valvetrain: 'ohv',
          cooling: 'water',
          ignition: 'battery_coil',
          hasElectricStarter: true,
          powerFocus: 55,
          durabilityFocus: 55,
          costFocus: 40,
        },
      },
      ERA_1920,
      ['tech_ohv_valvetrain'],
      0,
    );

    const v8 = createComponentFromPayload(
      'eng_v8',
      {
        name: 'V8 Kompakt',
        type: 'engine',
        engineSpec: {
          cylinders: 8,
          layout: 'v',
          boreMm: 88,
          strokeMm: 100,
          displacementCc: 4866,
          valvetrain: 'ohv',
          cooling: 'water',
          ignition: 'battery_coil',
          hasElectricStarter: true,
          powerFocus: 55,
          durabilityFocus: 55,
          costFocus: 40,
        },
      },
      ERA_1920,
      ['tech_ohv_valvetrain'],
      0,
    );

    const mediumChassis = createComponentFromPayload(
      'ch_med',
      {
        name: 'Mittelklasse-Chassis',
        type: 'chassis',
        chassisSpec: {
          frameType: 'steel_ladder',
          wheelbaseMm: 2750,
          trackWidthMm: 1500,
          suspensionType: 'leaf_solid',
          suspensionStiffness: 55,
          brakeType: 'four_wheel_hydraulic',
          ruggednessFocus: 80,
        },
      },
      ERA_1920,
      ['tech_hydraulic_brakes'],
      0,
    );

    const strongTrans = createComponentFromPayload(
      'tr_hd',
      {
        name: 'Schwerlast 4-Gang',
        type: 'transmission',
        transmissionSpec: {
          gears: 4,
          shiftType: 'synchromesh',
          ratioFocus: 55,
          torqueRatingNm: 320,
          driveType: 'shaft_rwd',
        },
      },
      ERA_1920,
      ['tech_synchromesh_gearbox'],
      0,
    );

    const coupeBody = STATIC_DATASET.bodyStyles.find((b) => b.id === 'coupe');
    const repI8 = evaluateVehicleEngineering({
      engine: inline8,
      transmission: strongTrans,
      chassis: mediumChassis,
      bodyStyle: coupeBody,
      totalWeightKg: 1450,
      era: ERA_1920,
    });
    const repV8 = evaluateVehicleEngineering({
      engine: v8,
      transmission: strongTrans,
      chassis: mediumChassis,
      bodyStyle: coupeBody,
      totalWeightKg: 1420,
      era: ERA_1920,
    });

    expect(repI8.engineFitment.lengthOk).toBe(false);
    expect(repI8.engineFitment.fits).toBe(false);
    expect(repV8.engineFitment.fits).toBe(true);
  });

  it('penalizes overloaded transmissions when engine torque exceeds gearbox torque rating', () => {
    const bigEngine = createComponentFromPayload(
      'eng_big',
      {
        name: 'Groß-6er',
        type: 'engine',
        engineSpec: {
          cylinders: 6,
          layout: 'v',
          boreMm: 96,
          strokeMm: 120,
          displacementCc: 5212,
          valvetrain: 'ohv',
          cooling: 'water',
          ignition: 'battery_coil',
          hasElectricStarter: true,
          powerFocus: 60,
          durabilityFocus: 60,
          costFocus: 35,
        },
      },
      ERA_1920,
      ['tech_ohv_valvetrain'],
      0,
    );

    const weakTrans = createComponentFromPayload(
      'tr_weak',
      {
        name: 'Kleinwagen-Getriebe',
        type: 'transmission',
        transmissionSpec: {
          gears: 3,
          shiftType: 'sliding_mesh',
          ratioFocus: 50,
          torqueRatingNm: 90,
          driveType: 'shaft_rwd',
        },
      },
      ERA_1920,
      [],
      0,
    );

    const matchedTrans = createComponentFromPayload(
      'tr_ok',
      {
        name: 'Starkes Getriebe',
        type: 'transmission',
        transmissionSpec: {
          gears: 3,
          shiftType: 'sliding_mesh',
          ratioFocus: 50,
          torqueRatingNm: 360,
          driveType: 'shaft_rwd',
        },
      },
      ERA_1920,
      [],
      0,
    );

    const chassis = createComponentFromPayload(
      'ch_large',
      {
        name: 'Luxus-Chassis',
        type: 'chassis',
        chassisSpec: {
          frameType: 'steel_ladder',
          wheelbaseMm: 3200,
          trackWidthMm: 1550,
          suspensionType: 'leaf_solid',
          suspensionStiffness: 45,
          brakeType: 'four_wheel_hydraulic',
          ruggednessFocus: 85,
        },
      },
      ERA_1920,
      ['tech_hydraulic_brakes'],
      0,
    );

    const components = [bigEngine, weakTrans, matchedTrans, chassis];
    const baseDraft = {
      name: 'Testwagen',
      bodyStyleId: 'touring',
      engineId: bigEngine.id,
      chassisId: chassis.id,
      interiorLevel: 'comfort' as const,
      bodyMaterial: 'wood_steel' as const,
      qaLevel: 1.0,
      cutCornersActive: false,
      subsystemTechIds: [],
      supplierKitIds: [],
      initialPriceUsd: 1600,
      enabledRegionIds: ['central_europe'],
    };

    const previewWeak = previewVehicleModel(
      { ...baseDraft, transmissionId: weakTrans.id },
      components,
      ERA_1920,
      STATIC_DATASET,
      BASE_COMMODITIES,
    );
    const previewMatched = previewVehicleModel(
      { ...baseDraft, transmissionId: matchedTrans.id },
      components,
      ERA_1920,
      STATIC_DATASET,
      BASE_COMMODITIES,
    );

    expect(previewWeak.engineeringReport!.transmissionMatch.status).toBe('critical');
    expect(previewMatched.engineeringReport!.transmissionMatch.status).toBe('optimal');
    expect(previewMatched.attributes.reliability).toBeGreaterThan(
      previewWeak.attributes.reliability,
    );
    expect(previewMatched.attributes.performance).toBeGreaterThan(
      previewWeak.attributes.performance,
    );
  });

  it('computes chassis track width, suspension stiffness, and transmission drive types deterministically', () => {
    const chSoft = computeChassisEngineering({
      frameType: 'unibody',
      wheelbaseMm: 2600,
      trackWidthMm: 1450,
      suspensionType: 'coil_independent',
      suspensionStiffness: 15,
      brakeType: 'four_wheel_hydraulic',
      ruggednessFocus: 50,
    });
    const tmChain = computeTransmissionEngineering({
      gears: 3,
      shiftType: 'sliding_mesh',
      ratioFocus: 30,
      torqueRatingNm: 200,
      driveType: 'chain',
    });

    expect(chSoft.maxEngineWidthCm).toBeGreaterThan(60);
    expect(chSoft.maxSafeVehicleWeightKg).toBeGreaterThan(2500);
    expect(tmChain.effectiveMaxTorqueNm).toBeGreaterThan(tmChain.maxTorqueNm);
  });
});
