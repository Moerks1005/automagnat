import {
  EXTRA_FEATURE_MAP,
  PAINT_FINISH_META,
  TUNING_FOCUS_META,
} from '../../data/extraFeatures';
import { interpolateAnchors } from '../interpolator';
import {
  computeChassisEngineering,
  computeEngineEngineering,
  computeTransmissionEngineering,
  evaluateVehicleEngineering,
  type VehicleEngineeringReport,
} from './componentEngineering';
import { estimateModelMediaReviewRange } from './mediaReview';
import { computeCompanyCapabilities } from './skillsWorkforce';
import { isVehicleEquipmentTech } from './techApplication';
import type {
  AttributeKey,
  BodyStyleDefinition,
  CommodityId,
  EraDefinition,
  StaticGameDataset,
} from '../types/dataSchemas';
import type {
  ModelFaceliftPlan,
  ChassisSpec,
  CompanyState,
  ComponentDesign,
  EngineSpec,
  ExtraFeatureConfig,
  GameState,
  MediaReviewEstimate,
  PaintFinish,
  TransmissionSpec,
  TuningFocus,
  VehicleAttributes,
  VehicleModel,
} from '../types/gameState';
import type {
  CreateModelVariantPayload,
  StartComponentRdPayload,
  StartFaceliftPayload,
  StartModelDesignPayload,
} from '../types/commands';
import {
  VARIANT_EXPERIENCE_SHARE,
  computeLearningFactor,
  computePurchasingFactor,
  computeQuarterlyOutput,
  computeRetainedExperience,
} from './scaleEffects';
import type {
  CompanyCapabilitySummary,
  ComponentPreviewResult,
  VehiclePreviewResult,
} from '../../worker/protocol';

/** Up to here a car simply gets the points it earns; beyond, every further point is harder won */
const EASY_RATING = 55;

/**
 * Buyers get used to better cars gradually, not on New Year's Day of a new era: the caps of the
 * eras apply to the middle of each era and shift evenly in between.
 */
export function getAttributeExpectations(eras: EraDefinition[], year: number): VehicleAttributes {
  const anchors = [...eras]
    .sort((a, b) => a.startYear - b.startYear)
    .map((e) => ({ year: (e.startYear + e.endYear + 1) / 2, caps: e.attributeNormalizationCaps }));
  const next = anchors.findIndex((a) => a.year >= year);
  if (next === 0) return { ...anchors[0].caps };
  if (next === -1) return { ...anchors[anchors.length - 1].caps };
  const from = anchors[next - 1];
  const to = anchors[next];
  const t = (year - from.year) / (to.year - from.year);
  const result = { ...from.caps };
  for (const key of Object.keys(result) as AttributeKey[]) {
    result[key] = from.caps[key] + (to.caps[key] - from.caps[key]) * t;
  }
  return result;
}

/** Points from 0 to just below 100; meeting the expectation of the time gives about 78 */
export function rateAttribute(raw: number, expected: number): number {
  const ratio = (raw / Math.max(1, expected)) * 100;
  if (ratio <= EASY_RATING) return ratio;
  const headroom = 100 - EASY_RATING;
  return EASY_RATING + headroom * (1 - Math.exp(-(ratio - EASY_RATING) / (headroom * 1.45)));
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function computeEraRatingImpactPct(
  stats: Partial<VehicleAttributes>,
  era: EraDefinition,
): Partial<VehicleAttributes> {
  const impact: Partial<VehicleAttributes> = {};
  const keys: Array<keyof VehicleAttributes> = [
    'performance',
    'comfort',
    'reliability',
    'safety',
    'efficiency',
    'style',
  ];
  for (const key of keys) {
    const val = stats[key];
    if (val !== undefined && val > 0) {
      const cap = Math.max(1, era.attributeNormalizationCaps[key]);
      impact[key] = Math.round((val / cap) * 100);
    }
  }
  return impact;
}

export function computeRacHorsepower(cylinders: number, boreMm: number): number {
  return 0.4 * Math.pow(boreMm / 25.4, 2) * cylinders;
}

function defaultEngineSpec(): EngineSpec {
  return {
    cylinders: 2,
    layout: 'inline',
    boreMm: 82,
    strokeMm: 95,
    displacementCc: 1003,
    valvetrain: 'sv',
    cooling: 'air',
    ignition: 'magneto',
    hasElectricStarter: false,
    hasHighCompression: false,
    hasSupercharger: false,
    powerFocus: 45,
    durabilityFocus: 55,
    costFocus: 45,
  };
}

function defaultTransmissionSpec(): TransmissionSpec {
  return {
    gears: 2,
    shiftType: 'sliding_mesh',
    ratioFocus: 50,
    torqueRatingNm: 150,
    driveType: 'chain',
  };
}

function defaultChassisSpec(): ChassisSpec {
  return {
    frameType: 'wood_ladder',
    wheelbaseMm: 2350,
    trackWidthMm: 1320,
    suspensionType: 'leaf_solid',
    suspensionStiffness: 50,
    brakeType: 'rear_mechanical',
    ruggednessFocus: 50,
  };
}

function hasTechPattern(unlockedTechIds: string[], patterns: string[]): boolean {
  return unlockedTechIds.some((id) => patterns.some((p) => id.includes(p)));
}

export function previewComponentDesign(
  draft: StartComponentRdPayload,
  era: EraDefinition,
  unlockedTechIds: string[],
  company?: CompanyState,
  currentYear?: number,
): ComponentPreviewResult {
  const caps = company
    ? computeCompanyCapabilities(company, era, currentYear ?? era.startYear)
    : undefined;
  const techMaturity = Math.min(18, unlockedTechIds.length * 1.4);
  const eraProgressYears = Math.max(0, era.startYear - 1900);
  const eraBonus = eraProgressYears * 0.14;

  if (draft.type === 'engine') {
    const rawInput = draft.engineSpec ?? defaultEngineSpec();
    const rawSpec: EngineSpec = caps
      ? {
          ...rawInput,
          cylinders: caps.unlockedCylinders.includes(rawInput.cylinders)
            ? rawInput.cylinders
            : caps.unlockedCylinders[caps.unlockedCylinders.length - 1],
          layout: caps.unlockedLayouts.includes(rawInput.layout)
            ? rawInput.layout
            : 'inline',
          valvetrain: caps.unlockedValvetrains.includes(rawInput.valvetrain)
            ? rawInput.valvetrain
            : 'sv',
          cooling: caps.unlockedCoolings.includes(rawInput.cooling)
            ? rawInput.cooling
            : 'air',
          ignition: caps.unlockedIgnitions.includes(rawInput.ignition)
            ? rawInput.ignition
            : 'magneto',
          hasElectricStarter: caps.unlockedElectricStarter ? rawInput.hasElectricStarter : false,
          hasHighCompression: caps.unlockedHighCompression ? Boolean(rawInput.hasHighCompression) : false,
          hasSupercharger: caps.unlockedSupercharger ? Boolean(rawInput.hasSupercharger) : false,
        }
      : rawInput;
    const boreMm = clamp(rawSpec.boreMm, 45, 150);
    const strokeMm = clamp(rawSpec.strokeMm, 50, 160);
    const cylinders = rawSpec.cylinders;
    const engineMetrics = computeEngineEngineering(
      { ...rawSpec, boreMm, strokeMm },
      era,
      unlockedTechIds,
    );
    const displacementCc = engineMetrics.displacementCc;
    const dispLiters = displacementCc / 1000;
    const powerFocus = clamp(rawSpec.powerFocus, 0, 100);
    const durabilityFocus = clamp(rawSpec.durabilityFocus, 0, 100);
    const costFocus = clamp(rawSpec.costFocus, 0, 100);

    const hasOhv = hasTechPattern(unlockedTechIds, ['ohv']);
    const hasOhc = hasTechPattern(unlockedTechIds, ['ohc']);
    const hasWater = hasTechPattern(unlockedTechIds, ['water_cool']);
    const hasMagneto = hasTechPattern(unlockedTechIds, ['magneto']);
    const hasStarter = hasTechPattern(unlockedTechIds, ['starter']);
    const hasLongStrokeTech =
      hasTechPattern(unlockedTechIds, ['small_bore_long_stroke']) &&
      engineMetrics.strokeToBoreRatio >= 1.2;
    const hasHighCompression = Boolean(rawSpec.hasHighCompression);
    const hasSupercharger = Boolean(rawSpec.hasSupercharger);

    const valvetrainPerfMult =
      rawSpec.valvetrain === 'ohc'
        ? hasOhc
          ? 1.4
          : 1.22
        : rawSpec.valvetrain === 'ohv'
          ? hasOhv
            ? 1.24
            : 1.14
          : 1.0;
    const valvetrainCost =
      rawSpec.valvetrain === 'ohc'
        ? hasOhc
          ? 46
          : 68
        : rawSpec.valvetrain === 'ohv'
          ? hasOhv
            ? 22
            : 34
          : 0;
    const valvetrainRel =
      rawSpec.valvetrain === 'ohc'
        ? hasOhc
          ? 2
          : -8
        : rawSpec.valvetrain === 'ohv'
          ? hasOhv
            ? 3
            : -4
          : 2;

    // Distinct layout engineering profiles (Inline vs V vs Boxer)
    const layoutCostMult =
      rawSpec.layout === 'v' ? 1.16 : rawSpec.layout === 'boxer' ? 1.12 : 1.0;
    const layoutWeightMult =
      rawSpec.layout === 'v' ? 0.92 : rawSpec.layout === 'boxer' ? 0.94 : 1.0;
    const layoutComfort =
      rawSpec.layout === 'boxer' ? 4.2 : rawSpec.layout === 'v' ? 3.0 : cylinders === 6 ? 1.0 : 0;
    const layoutPerf =
      rawSpec.layout === 'v' ? 3.6 : rawSpec.layout === 'boxer' ? 2.6 : 0;
    const layoutRel =
      rawSpec.layout === 'inline' ? 1.5 : rawSpec.layout === 'boxer' ? 0.5 : -0.5;
    const layoutSafety = rawSpec.layout === 'boxer' ? 3.0 : 0;
    const layoutStyle = rawSpec.layout === 'v' ? 2.2 : rawSpec.layout === 'boxer' ? 1.0 : 0;

    // Stroke-to-bore character (Kurzhuber vs Langhuber)
    const strokePerfDelta =
      engineMetrics.strokeCharacter === 'short_stroke'
        ? 1.8
        : engineMetrics.strokeCharacter === 'long_stroke'
          ? -0.4
          : 0.4;
    const strokeEffDelta =
      engineMetrics.strokeCharacter === 'long_stroke'
        ? 1.6
        : engineMetrics.strokeCharacter === 'short_stroke'
          ? -0.8
          : 0.5;
    const strokeRelDelta =
      engineMetrics.strokeCharacter === 'long_stroke'
        ? 1.2
        : engineMetrics.strokeCharacter === 'short_stroke'
          ? -0.9
          : 0.4;

    const coolingCost =
      rawSpec.cooling === 'water' ? (hasWater ? 18 : 26) : 0;
    const coolingWeight = rawSpec.cooling === 'water' ? 24 : 0;
    const airCoolingMaxLiters = rawSpec.layout === 'boxer' ? 3.2 : 2.2;
    const coolingRel =
      rawSpec.cooling === 'water'
        ? hasWater
          ? 7
          : 2
        : dispLiters > airCoolingMaxLiters
          ? -6
          : 2;

    const ignitionCost = rawSpec.ignition === 'battery_coil' ? 12 : 0;
    const ignitionRel =
      rawSpec.ignition === 'battery_coil' ? 3 : hasMagneto ? 4 : 1;
    const ignitionPerf = rawSpec.ignition === 'battery_coil' ? 3 : 1;
    const ignitionComfort = rawSpec.ignition === 'battery_coil' ? 2 : 0;

    const starterCost = rawSpec.hasElectricStarter ? (hasStarter ? 22 : 34) : 0;
    const starterWeight = rawSpec.hasElectricStarter ? 14 : 0;
    const starterComfort = rawSpec.hasElectricStarter ? 7 : 0;
    const starterSafety = rawSpec.hasElectricStarter ? 5 : 0;
    const starterRel = rawSpec.hasElectricStarter ? (hasStarter ? 3 : -2) : 0;

    const highCompPerf = hasHighCompression ? 10 : 0;
    const highCompEff = hasHighCompression ? 7 : 0;
    const highCompCost = hasHighCompression ? 22 : 0;
    const highCompRd = hasHighCompression ? 35 : 0;

    const superchargerPerf = hasSupercharger ? 16 : 0;
    const superchargerStyle = hasSupercharger ? 5 : 0;
    const superchargerRel = hasSupercharger ? -3 : 0;
    const superchargerEff = hasSupercharger ? -2.5 : 0;
    const superchargerWeight = hasSupercharger ? 18 : 0;
    const superchargerCost = hasSupercharger ? 75 : 0;
    const superchargerRd = hasSupercharger ? 65 : 0;

    const longStrokeBonusEff = hasLongStrokeTech ? 5 : 0;
    const longStrokeBonusRel = hasLongStrokeTech ? 3 : 0;

    // Realistic heavier block weight scaling with displacement & cylinders
    const weightKg = Math.round(
      (52 +
        cylinders * 17 +
        dispLiters * 22 +
        durabilityFocus * 0.32 -
        costFocus * 0.12 +
        coolingWeight +
        starterWeight +
        superchargerWeight) *
        layoutWeightMult,
    );

    const performance =
      ((5.5 + cylinders * 1.45 + Math.sqrt(dispLiters) * 4.2) *
        valvetrainPerfMult *
        (0.75 + 0.48 * (powerFocus / 100)) +
        highCompPerf +
        superchargerPerf +
        layoutPerf +
        strokePerfDelta +
        ignitionPerf +
        techMaturity * 0.28 +
        eraBonus * 0.35 -
        costFocus * 0.03) *
      (1 + (caps?.enginePerformanceSkillBonus ?? 0));

    const efficiency =
      (26 -
        dispLiters * 3.1 -
        (powerFocus / 100) * 8.5 +
        (rawSpec.valvetrain === 'ohv' ? 3 : rawSpec.valvetrain === 'ohc' ? 2 : 0) +
        highCompEff +
        superchargerEff +
        longStrokeBonusEff +
        strokeEffDelta +
        costFocus * 0.03 +
        techMaturity * 0.25) *
      (1 + (caps?.engineEfficiencySkillBonus ?? 0));

    const reliability =
      11 +
      (durabilityFocus / 100) * 14 -
      Math.max(0, powerFocus - 50) * 0.14 -
      (costFocus / 100) * 6.5 +
      valvetrainRel +
      layoutRel +
      strokeRelDelta +
      coolingRel +
      ignitionRel +
      starterRel +
      superchargerRel +
      longStrokeBonusRel +
      techMaturity * 0.4;

    const comfort =
      1 +
      cylinders * 1.4 +
      durabilityFocus * 0.03 +
      layoutComfort +
      ignitionComfort +
      starterComfort +
      (caps?.engineComfortSkillBonus ?? 0) -
      Math.max(0, powerFocus - 70) * 0.08;

    const safety = 1 + starterSafety + layoutSafety + durabilityFocus * 0.03;

    const rawUnitCost =
      (48 +
        cylinders * 17 +
        dispLiters * 13 +
        valvetrainCost +
        coolingCost +
        ignitionCost +
        starterCost +
        highCompCost +
        superchargerCost +
        powerFocus * 0.35 +
        durabilityFocus * 0.32) *
      layoutCostMult *
      (1 - 0.26 * (costFocus / 100));

    const racHorsepower = Number(computeRacHorsepower(cylinders, boreMm).toFixed(2));
    const complianceTags: string[] = [];
    if (rawSpec.cooling === 'water') {
      complianceTags.push('water_cooling');
    }
    if (rawSpec.layout === 'boxer') {
      complianceTags.push('boxer_engine');
    } else if (rawSpec.layout === 'v') {
      complianceTags.push('v_engine');
    }
    if (rawSpec.valvetrain === 'ohv') {
      complianceTags.push('ohv_engine');
    } else if (rawSpec.valvetrain === 'ohc') {
      complianceTags.push('ohc_engine');
    }
    if (rawSpec.hasElectricStarter) {
      complianceTags.push('electric_starter');
    }
    if (rawSpec.ignition === 'battery_coil' || hasMagneto) {
      complianceTags.push('electric_ignition');
    }
    if (hasHighCompression) {
      complianceTags.push('high_compression');
    }
    if (hasSupercharger) {
      complianceTags.push('supercharger');
    }
    if (hasLongStrokeTech) {
      complianceTags.push('rac_tax_optimized');
    }

    const rdRequiredPoints = Math.round(
      (95 +
        cylinders * 22 +
        (rawSpec.layout === 'v' ? 45 : rawSpec.layout === 'boxer' ? 35 : 0) +
        (rawSpec.valvetrain === 'ohc' ? 95 : rawSpec.valvetrain === 'ohv' ? 50 : 0) +
        (rawSpec.hasElectricStarter ? 32 : 0) +
        highCompRd +
        superchargerRd +
        powerFocus * 0.3 +
        durabilityFocus * 0.25) *
        1.25,
    );

    const totalStyle = layoutStyle + superchargerStyle;
    const stats: Partial<VehicleAttributes> = {
      performance: Math.max(1, Number(performance.toFixed(1))),
      efficiency: Math.max(1, Number(efficiency.toFixed(1))),
      reliability: Math.max(1, Number(reliability.toFixed(1))),
      comfort: Math.max(0, Number(comfort.toFixed(1))),
      safety: Math.max(0, Number(safety.toFixed(1))),
      ...(totalStyle > 0 ? { style: Number(totalStyle.toFixed(1)) } : {}),
    };

    return {
      unitCostUsd: Math.max(40, Math.round(rawUnitCost)),
      weightKg: Math.max(45, weightKg),
      racHorsepower,
      rdRequiredPoints,
      complianceTags,
      stats,
      eraRatingImpactPct: computeEraRatingImpactPct(stats, era),
      engineMetrics,
    };
  }

  if (draft.type === 'transmission') {
    const rawTrans = draft.transmissionSpec ?? defaultTransmissionSpec();
    const spec: TransmissionSpec = caps
      ? {
          ...rawTrans,
          gears: caps.unlockedGears.includes(rawTrans.gears)
            ? rawTrans.gears
            : caps.unlockedGears[caps.unlockedGears.length - 1],
          shiftType: caps.unlockedShiftTypes.includes(rawTrans.shiftType)
            ? rawTrans.shiftType
            : 'sliding_mesh',
          driveType:
            rawTrans.driveType && caps.unlockedDriveTypes.includes(rawTrans.driveType)
              ? rawTrans.driveType
              : caps.unlockedDriveTypes[caps.unlockedDriveTypes.length - 1],
        }
      : rawTrans;
    const gears = spec.gears;
    const ratioFocus = clamp(spec.ratioFocus, 0, 100);
    const hasSynchromesh = hasTechPattern(unlockedTechIds, ['synchromesh']);
    const transMetrics = computeTransmissionEngineering(spec);
    const torqueDelta = transMetrics.maxTorqueNm - 155;

    const drivePerf = transMetrics.driveType === 'fwd' ? 1.5 : transMetrics.driveType === 'shaft_rwd' ? 0.5 : 0;
    const driveEff = transMetrics.driveType === 'fwd' ? 2.5 : transMetrics.driveType === 'shaft_rwd' ? 1.0 : 0;
    const driveRel = transMetrics.driveType === 'shaft_rwd' ? 2.5 : transMetrics.driveType === 'fwd' ? 0.5 : 0;
    const driveComf = transMetrics.driveType === 'fwd' ? 2.5 : transMetrics.driveType === 'shaft_rwd' ? 2.5 : 0;
    const driveSafety = transMetrics.driveType === 'fwd' ? 4.0 : 0;
    const driveCost = transMetrics.driveType === 'fwd' ? 24 : transMetrics.driveType === 'chain' ? -10 : 0;
    const driveWeight = transMetrics.driveType === 'fwd' ? -8 : transMetrics.driveType === 'chain' ? -4 : 0;
    const driveRd = transMetrics.driveType === 'fwd' ? 26 : 0;

    const performance =
      3 +
      gears * 1.8 +
      (spec.shiftType === 'synchromesh' ? 3 : 0) +
      (ratioFocus / 100) * 3.5 +
      drivePerf +
      techMaturity * 0.28 +
      eraBonus * 0.15;

    const efficiency =
      4 +
      gears * 2.0 +
      (spec.shiftType === 'synchromesh' ? 2 : spec.shiftType === 'planetary' ? 1 : 0) +
      (ratioFocus / 100) * 3.0 -
      Math.max(0, 30 - ratioFocus) * 0.05 -
      Math.max(0, torqueDelta) * 0.008 +
      driveEff +
      techMaturity * 0.25;

    const reliability =
      (5 +
        (spec.shiftType === 'planetary'
          ? 5
          : spec.shiftType === 'synchromesh'
            ? hasSynchromesh
              ? 5
              : -2
            : 2) -
        Math.max(0, ratioFocus - 75) * 0.1 +
        Math.max(0, torqueDelta) * 0.006 +
        driveRel +
        techMaturity * 0.28) *
      (1 + (caps?.drivetrainRelComfortSkillBonus ?? 0));

    const comfort =
      (1 +
        gears * 1.2 +
        (spec.shiftType === 'synchromesh' ? 6 : spec.shiftType === 'planetary' ? 4 : -1) +
        driveComf +
        techMaturity * 0.22) *
      (1 + (caps?.drivetrainRelComfortSkillBonus ?? 0));

    const unitCostUsd = Math.max(
      24,
      Math.round(
        34 +
          gears * 14 +
          (spec.shiftType === 'synchromesh'
            ? hasSynchromesh
              ? 26
              : 42
            : spec.shiftType === 'planetary'
              ? 14
              : 0) +
          torqueDelta * 0.16 +
          driveCost,
      ),
    );

    const weightKg = Math.max(
      22,
      Math.round(
        32 +
          gears * 6 +
          (spec.shiftType === 'planetary' ? 8 : 0) +
          torqueDelta * 0.13 +
          driveWeight,
      ),
    );
    const rdRequiredPoints = Math.round(
      (85 +
        gears * 22 +
        (spec.shiftType === 'synchromesh' ? 75 : spec.shiftType === 'planetary' ? 32 : 0) +
        Math.max(0, torqueDelta * 0.14) +
        driveRd) *
        1.25,
    );

    const complianceTags: string[] = [];
    if (gears >= 3) {
      complianceTags.push('three_speed_gearbox');
    }
    if (gears >= 4) {
      complianceTags.push('overdrive');
    }
    if (spec.shiftType === 'planetary') {
      complianceTags.push('planetary_gearbox');
    }
    if (spec.shiftType === 'synchromesh') {
      complianceTags.push('synchromesh');
    }
    if (transMetrics.driveType === 'shaft_rwd') {
      complianceTags.push('shaft_drive');
    } else if (transMetrics.driveType === 'fwd') {
      complianceTags.push('front_wheel_drive');
    }

    const stats: Partial<VehicleAttributes> = {
      performance: Math.max(1, Number(performance.toFixed(1))),
      efficiency: Math.max(1, Number(efficiency.toFixed(1))),
      reliability: Math.max(1, Number(reliability.toFixed(1))),
      comfort: Math.max(0, Number(comfort.toFixed(1))),
      ...(driveSafety > 0 ? { safety: Number(driveSafety.toFixed(1)) } : {}),
    };

    return {
      unitCostUsd,
      weightKg,
      racHorsepower: 0,
      rdRequiredPoints,
      complianceTags,
      stats,
      eraRatingImpactPct: computeEraRatingImpactPct(stats, era),
      transmissionMetrics: transMetrics,
    };
  }

  // Chassis
  const rawChassis = draft.chassisSpec ?? defaultChassisSpec();
  const spec: ChassisSpec = caps
    ? {
        ...rawChassis,
        frameType: caps.unlockedFrameTypes.includes(rawChassis.frameType)
          ? rawChassis.frameType
          : caps.unlockedFrameTypes[0] ?? 'wood_ladder',
        suspensionType: caps.unlockedSuspensionTypes.includes(rawChassis.suspensionType)
          ? rawChassis.suspensionType
          : 'leaf_solid',
        brakeType: caps.unlockedBrakeTypes.includes(rawChassis.brakeType)
          ? rawChassis.brakeType
          : 'rear_mechanical',
      }
    : rawChassis;
  const chassisMetrics = computeChassisEngineering(spec);
  const wheelbaseMm = chassisMetrics.wheelbaseMm;
  const trackWidthMm = chassisMetrics.trackWidthMm;
  const suspensionStiffness = chassisMetrics.suspensionStiffness;
  const ruggedness = clamp(spec.ruggednessFocus, 0, 100);
  const wbFactor = (wheelbaseMm - 2000) / 1000;
  const trackFactor = (trackWidthMm - 1300) / 300; // -0.5 .. +1.0
  const stiffDelta = (suspensionStiffness - 50) / 50; // -1.0 .. +1.0

  const hasFourWheel = hasTechPattern(unlockedTechIds, ['four_wheel']);
  const hasHydraulic = hasTechPattern(unlockedTechIds, ['hydraulic']);
  const hasIndependent = hasTechPattern(unlockedTechIds, ['independent']);
  const hasUnibody = hasTechPattern(unlockedTechIds, ['unibody']);

  const frameMap = {
    wood_ladder: { cost: 52, weight: 165, safety: 5, rel: 6, comf: 3, perf: 1, eff: 2 },
    steel_ladder: { cost: 78, weight: 205, safety: 11, rel: 11, comf: 4, perf: 2, eff: 0 },
    backbone: { cost: 108, weight: 185, safety: 15, rel: 12, comf: 6, perf: 4, eff: 2 },
    unibody: {
      cost: hasUnibody ? 132 : 168,
      weight: 155,
      safety: 24,
      rel: hasUnibody ? 15 : 8,
      comf: 10,
      perf: 5,
      eff: 6,
    },
  }[spec.frameType];

  const suspCost =
    spec.suspensionType === 'coil_independent' ? (hasIndependent ? 36 : 56) : 0;
  const suspComf = spec.suspensionType === 'coil_independent' ? 14 : 4;
  const suspSafety = spec.suspensionType === 'coil_independent' ? 5 : 0;
  const suspPerf = spec.suspensionType === 'coil_independent' ? 4 : 0;
  const suspRel =
    spec.suspensionType === 'coil_independent' ? (hasIndependent ? 2 : -4) : 2;

  const brakeCost =
    spec.brakeType === 'four_wheel_hydraulic'
      ? hasHydraulic
        ? 40
        : 62
      : spec.brakeType === 'four_wheel_mechanical'
        ? hasFourWheel
          ? 22
          : 34
        : 0;
  const brakeSafety =
    spec.brakeType === 'four_wheel_hydraulic'
      ? 22
      : spec.brakeType === 'four_wheel_mechanical'
        ? 14
        : 3;
  const brakePerf =
    spec.brakeType === 'four_wheel_hydraulic'
      ? 4
      : spec.brakeType === 'four_wheel_mechanical'
        ? 2
        : 0;
  const brakeRel =
    spec.brakeType === 'four_wheel_hydraulic' ? (hasHydraulic ? 3 : -4) : 1;

  const safety =
    frameMap.safety +
    suspSafety +
    brakeSafety +
    wbFactor * 3 +
    trackFactor * 4.2 +
    stiffDelta * 1.2 +
    ruggedness * 0.05 +
    techMaturity * 0.35;
  const reliability =
    frameMap.rel +
    suspRel +
    brakeRel +
    ruggedness * 0.1 +
    techMaturity * 0.3 +
    (caps?.chassisRelComfortSkillBonus ?? 0);
  const comfort =
    frameMap.comf +
    suspComf +
    wbFactor * 6 +
    trackFactor * 1.4 -
    stiffDelta * 3.5 +
    techMaturity * 0.25 +
    (caps?.chassisRelComfortSkillBonus ?? 0);
  const performance =
    frameMap.perf +
    suspPerf +
    brakePerf -
    wbFactor * 1.2 +
    trackFactor * 1.5 +
    stiffDelta * 3.2 +
    eraBonus * 0.15;
  const efficiency =
    frameMap.eff +
    3 -
    wbFactor * 2.5 -
    trackFactor * 1.4 -
    ruggedness * 0.04;

  const unitCostUsd = Math.round(
    frameMap.cost +
      suspCost +
      brakeCost +
      wbFactor * 28 +
      trackFactor * 16 +
      ruggedness * 0.28,
  );
  const weightKg = Math.round(
    frameMap.weight + wbFactor * 55 + trackFactor * 28 + ruggedness * 0.65,
  );

  const complianceTags: string[] = [];
  if (spec.frameType === 'steel_ladder' || spec.frameType === 'backbone') {
    complianceTags.push('steel_ladder_frame');
  }
  if (
    spec.brakeType === 'four_wheel_mechanical' ||
    spec.brakeType === 'four_wheel_hydraulic'
  ) {
    complianceTags.push('four_wheel_brakes');
  }
  if (spec.brakeType === 'four_wheel_hydraulic') {
    complianceTags.push('hydraulic_brakes');
  }
  if (spec.frameType === 'unibody') {
    complianceTags.push('unibody');
  }
  if (spec.suspensionType === 'coil_independent') {
    complianceTags.push('independent_suspension');
  }

  const rdRequiredPoints = Math.round(
    (90 +
      (spec.frameType === 'unibody' ? 110 : spec.frameType === 'backbone' ? 55 : spec.frameType === 'steel_ladder' ? 25 : 8) +
      (spec.suspensionType === 'coil_independent' ? 55 : 0) +
      (spec.brakeType === 'four_wheel_hydraulic'
        ? 65
        : spec.brakeType === 'four_wheel_mechanical'
          ? 32
          : 0)) *
      1.25,
  );

  const stats: Partial<VehicleAttributes> = {
    safety: Math.max(1, Number(safety.toFixed(1))),
    reliability: Math.max(1, Number(reliability.toFixed(1))),
    comfort: Math.max(1, Number(comfort.toFixed(1))),
    performance: Math.max(1, Number(performance.toFixed(1))),
    efficiency: Math.max(1, Number(efficiency.toFixed(1))),
  };

  return {
    unitCostUsd: Math.max(45, unitCostUsd),
    weightKg: Math.max(110, weightKg),
    racHorsepower: 0,
    rdRequiredPoints,
    complianceTags,
    stats,
    eraRatingImpactPct: computeEraRatingImpactPct(stats, era),
    chassisMetrics,
  };
}

export function createComponentFromPayload(
  id: string,
  draft: StartComponentRdPayload,
  era: EraDefinition,
  unlockedTechIds: string[],
  quarterIndex: number,
  company?: CompanyState,
  currentYear?: number,
): ComponentDesign {
  const preview = previewComponentDesign(draft, era, unlockedTechIds, company, currentYear);
  const caps = company
    ? computeCompanyCapabilities(company, era, currentYear ?? era.startYear)
    : undefined;

  let engineSpec = draft.engineSpec ? { ...draft.engineSpec } : undefined;
  if (draft.type === 'engine') {
    const base = engineSpec ?? defaultEngineSpec();
    if (caps) {
      base.cylinders = caps.unlockedCylinders.includes(base.cylinders)
        ? base.cylinders
        : caps.unlockedCylinders[caps.unlockedCylinders.length - 1];
      base.layout = caps.unlockedLayouts.includes(base.layout) ? base.layout : 'inline';
      base.valvetrain = caps.unlockedValvetrains.includes(base.valvetrain)
        ? base.valvetrain
        : 'sv';
      base.cooling = caps.unlockedCoolings.includes(base.cooling)
        ? base.cooling
        : 'air';
      base.ignition = caps.unlockedIgnitions.includes(base.ignition)
        ? base.ignition
        : 'magneto';
      base.hasElectricStarter = caps.unlockedElectricStarter ? base.hasElectricStarter : false;
      base.hasHighCompression = caps.unlockedHighCompression ? Boolean(base.hasHighCompression) : false;
      base.hasSupercharger = caps.unlockedSupercharger ? Boolean(base.hasSupercharger) : false;
    }
    base.displacementCc = Math.round(
      (Math.PI / 4) *
        Math.pow(clamp(base.boreMm, 45, 150) / 10, 2) *
        (clamp(base.strokeMm, 50, 160) / 10) *
        base.cylinders,
    );
    engineSpec = base;
  }

  let transmissionSpec =
    draft.type === 'transmission'
      ? { ...(draft.transmissionSpec ?? defaultTransmissionSpec()) }
      : undefined;
  if (transmissionSpec) {
    if (caps) {
      transmissionSpec.gears = caps.unlockedGears.includes(transmissionSpec.gears)
        ? transmissionSpec.gears
        : caps.unlockedGears[caps.unlockedGears.length - 1];
      transmissionSpec.shiftType = caps.unlockedShiftTypes.includes(transmissionSpec.shiftType)
        ? transmissionSpec.shiftType
        : 'sliding_mesh';
      transmissionSpec.driveType =
        transmissionSpec.driveType && caps.unlockedDriveTypes.includes(transmissionSpec.driveType)
          ? transmissionSpec.driveType
          : caps.unlockedDriveTypes[caps.unlockedDriveTypes.length - 1];
    }
    const transMetrics = computeTransmissionEngineering(transmissionSpec);
    transmissionSpec.torqueRatingNm = transMetrics.maxTorqueNm;
    transmissionSpec.driveType = transMetrics.driveType;
  }

  let chassisSpec =
    draft.type === 'chassis'
      ? { ...(draft.chassisSpec ?? defaultChassisSpec()) }
      : undefined;
  if (chassisSpec) {
    if (caps) {
      chassisSpec.frameType = caps.unlockedFrameTypes.includes(chassisSpec.frameType)
        ? chassisSpec.frameType
        : caps.unlockedFrameTypes[0] ?? 'wood_ladder';
      chassisSpec.suspensionType = caps.unlockedSuspensionTypes.includes(chassisSpec.suspensionType)
        ? chassisSpec.suspensionType
        : 'leaf_solid';
      chassisSpec.brakeType = caps.unlockedBrakeTypes.includes(chassisSpec.brakeType)
        ? chassisSpec.brakeType
        : 'rear_mechanical';
    }
    const chMetrics = computeChassisEngineering(chassisSpec);
    chassisSpec.trackWidthMm = chMetrics.trackWidthMm;
    chassisSpec.suspensionStiffness = chMetrics.suspensionStiffness;
  }

  return {
    id,
    name: draft.name.trim() || `${draft.type}-${id}`,
    type: draft.type,
    engineSpec,
    transmissionSpec,
    chassisSpec,
    isSupplierPart: false,
    status: 'in_rd',
    rdProgress: 0,
    rdRequired: preview.rdRequiredPoints,
    unitCostUsd: preview.unitCostUsd,
    weightKg: preview.weightKg,
    racHorsepower: preview.racHorsepower,
    complianceTags: [...preview.complianceTags],
    stats: { ...preview.stats },
    designedQuarter: quarterIndex,
  };
}

function computePlatformSharingDiscountPct(
  engineId: string,
  transmissionId: string,
  chassisId: string,
  existingModels: VehicleModel[],
  excludeModelId?: string,
): number {
  const others = excludeModelId
    ? existingModels.filter((m) => m.id !== excludeModelId)
    : existingModels;
  if (others.length === 0) {
    return 0;
  }

  let discount = 0;
  if (others.some((m) => m.chassisId === chassisId)) {
    discount += 25;
  }
  if (others.some((m) => m.engineId === engineId)) {
    discount += 20;
  }
  if (others.some((m) => m.transmissionId === transmissionId)) {
    discount += 15;
  }

  return clamp(discount, 0, 60);
}

function computeVehicleInternal(
  params: {
    bodyStyleId: string;
    engineId: string;
    transmissionId: string;
    chassisId: string;
    interiorLevel: VehicleModel['interiorLevel'];
    bodyMaterial: VehicleModel['bodyMaterial'];
    qaLevel: number;
    cutCornersActive: boolean;
    materialQuality?: number;
    workmanshipQuality?: number;
    tuningFocus?: TuningFocus;
    paintFinish?: PaintFinish;
    extraFeatures?: ExtraFeatureConfig[];
    subsystemTechIds: string[];
    supplierKitIds: string[];
    platformSharingDiscountPct: number;
    experienceUnits?: number;
  },
  components: ComponentDesign[],
  era: EraDefinition,
  dataset: StaticGameDataset,
  commodityPrices: Record<CommodityId, number>,
  company?: CompanyState,
  currentYear?: number,
): {
  attributes: VehicleAttributes;
  safetyStars: number;
  unitCostUsd: number;
  weightKg: number;
  racHorsepower: number;
  optionalExtraRevenuePerUnitUsd: number;
  optionalExtraCostPerUnitUsd: number;
  bodyStyle: BodyStyleDefinition | undefined;
  appliedInteriorLevel: VehicleModel['interiorLevel'];
  appliedBodyMaterial: VehicleModel['bodyMaterial'];
  appliedPaintFinish: PaintFinish;
  appliedMaterialQuality: number;
  appliedWorkmanshipQuality: number;
  appliedQaLevel: number;
  engineeringReport: VehicleEngineeringReport;
} {
  const caps = company
    ? computeCompanyCapabilities(company, era, currentYear ?? era.startYear)
    : undefined;

  const bodyStyle =
    dataset.bodyStyles.find((b) => b.id === params.bodyStyleId) ?? dataset.bodyStyles[0];
  const engine = components.find((c) => c.id === params.engineId);
  const transmission = components.find((c) => c.id === params.transmissionId);
  const chassis = components.find((c) => c.id === params.chassisId);

  // Enforce capability gates when company is provided
  let appliedInteriorLevel = params.interiorLevel;
  if (caps && !caps.unlockedInteriors.includes(appliedInteriorLevel)) {
    appliedInteriorLevel = caps.unlockedInteriors[caps.unlockedInteriors.length - 1];
  }

  let appliedBodyMaterial = params.bodyMaterial;
  if (caps && !caps.unlockedBodyMaterials.includes(appliedBodyMaterial)) {
    appliedBodyMaterial = 'wood_steel';
  }

  let appliedPaintFinish = params.paintFinish ?? 'standard_color';
  if (caps && !caps.unlockedPaintFinishes.includes(appliedPaintFinish)) {
    appliedPaintFinish = 'standard_color';
  }

  const interiorMap = {
    basic: { cost: 25, weight: 25, comfort: 3, style: 4, safety: 0, reliability: 2 },
    standard: { cost: 65, weight: 55, comfort: 9, style: 9, safety: 1, reliability: 1 },
    comfort: { cost: 145, weight: 95, comfort: 19, style: 16, safety: 3, reliability: 0 },
    luxury: { cost: 310, weight: 150, comfort: 34, style: 28, safety: 6, reliability: -2 },
  }[appliedInteriorLevel];

  const isAllSteel = appliedBodyMaterial === 'all_steel';
  const materialWeight = isAllSteel ? 20 : 0;
  const materialBaseCost = isAllSteel ? 45 : 0;
  const materialSafety = isAllSteel ? 12 : 2;
  const materialRel = isAllSteel ? 7 : 2;
  const materialStyle = isAllSteel ? 6 : 3;

  const appliedQaLevel = clamp(params.qaLevel, 0.5, caps ? caps.maxQaLevel : 1.5);
  const qaCostMult = 1 + (appliedQaLevel - 1.0) * 0.14;
  const qaRelDelta = (appliedQaLevel - 1.0) * 18;
  const qaSafetyDelta = (appliedQaLevel - 1.0) * 8;

  const shortcutCostMult = params.cutCornersActive ? 0.86 : 1.0;
  const shortcutRelDelta = params.cutCornersActive ? -10 : 0;
  const shortcutSafetyDelta = params.cutCornersActive ? -6 : 0;

  const appliedMaterialQuality = clamp(
    params.materialQuality ?? 50,
    0,
    caps ? caps.maxMaterialQuality : 100,
  );
  const appliedWorkmanshipQuality = clamp(
    params.workmanshipQuality ?? 50,
    0,
    caps ? caps.maxWorkmanshipQuality : 100,
  );
  const tuningFocus = params.tuningFocus ?? 'balanced';
  const extraFeatures = params.extraFeatures ?? [];

  const mDelta = (appliedMaterialQuality - 50) / 50;
  const wDelta = (appliedWorkmanshipQuality - 50) / 50;
  const materialQualityCostMult = 1 + mDelta * 0.14;
  const workmanshipCostMult = 1 + wDelta * 0.13;

  const steelIdx = (commodityPrices.steel ?? 100) / 100;
  const rubberIdx = (commodityPrices.rubber ?? 100) / 100;
  const woodIdx = (commodityPrices.wood_textile ?? 100) / 100;

  const bodyMaterialCommodityFactor = isAllSteel
    ? 0.65 * steelIdx + 0.15 * rubberIdx + 0.2 * woodIdx
    : 0.4 * steelIdx + 0.15 * rubberIdx + 0.45 * woodIdx;
  const componentCommodityFactor = 0.72 * steelIdx + 0.14 * rubberIdx + 0.14 * 1.0;

  const totalWeightKg = Math.round(
    (bodyStyle?.weightKgBase ?? 680) +
      (engine?.weightKg ?? 120) +
      (transmission?.weightKg ?? 45) +
      (chassis?.weightKg ?? 200) +
      interiorMap.weight +
      materialWeight,
  );

  // Sum raw attributes
  const raw: VehicleAttributes = {
    performance: 2,
    comfort: 2,
    reliability: 2,
    safety: 2,
    efficiency: 3,
    style: 14,
  };

  for (const comp of [engine, transmission, chassis]) {
    if (!comp) continue;
    raw.performance += comp.stats.performance ?? 0;
    raw.comfort += comp.stats.comfort ?? 0;
    raw.reliability += comp.stats.reliability ?? 0;
    raw.safety += comp.stats.safety ?? 0;
    raw.efficiency += comp.stats.efficiency ?? 0;
    raw.style += comp.stats.style ?? 0;
  }

  raw.comfort += interiorMap.comfort + (bodyStyle?.svgGeometry.hasOpenCabin ? 0 : 7) + mDelta * 7 + wDelta * 5;
  raw.style += interiorMap.style + materialStyle + mDelta * 6 + (caps?.styleSkillBonus ?? 0);
  raw.safety +=
    interiorMap.safety +
    materialSafety +
    qaSafetyDelta +
    shortcutSafetyDelta +
    mDelta * 4 +
    wDelta * 3 +
    (bodyStyle?.svgGeometry.hasOpenCabin ? 0 : 3);
  raw.reliability +=
    interiorMap.reliability +
    materialRel +
    qaRelDelta +
    shortcutRelDelta +
    mDelta * 6 +
    wDelta * 9;

  // Tuning character focus (neutral when 'balanced', amplified by four_wheel_dynamics skill)
  const tuningDeltas = TUNING_FOCUS_META[tuningFocus]?.deltas ?? {};
  const tuningMult = caps?.tuningEffectivenessMultiplier ?? 1.0;
  raw.performance += (tuningDeltas.performance ?? 0) * tuningMult;
  raw.comfort += (tuningDeltas.comfort ?? 0) * tuningMult;
  raw.reliability += (tuningDeltas.reliability ?? 0) * tuningMult;
  raw.safety += (tuningDeltas.safety ?? 0) * tuningMult;
  raw.efficiency += (tuningDeltas.efficiency ?? 0) * tuningMult;
  raw.style += (tuningDeltas.style ?? 0) * tuningMult;

  // Paint finish (neutral when 'standard_color')
  const paintMeta = PAINT_FINISH_META[appliedPaintFinish] ?? PAINT_FINISH_META.standard_color;
  const hasCelluloseLacquer =
    (company?.unlockedTechIds.includes('tech_cellulose_lacquer') ?? false) &&
    (appliedPaintFinish === 'two_tone_lacquer' || appliedPaintFinish === 'coachbuilt_gloss');
  const paintCostUsd = Math.max(0, paintMeta.costUsd + (hasCelluloseLacquer ? -8 : 0));
  raw.style += paintMeta.styleDelta + (hasCelluloseLacquer ? 4 : 0);
  raw.reliability += paintMeta.reliabilityDelta;

  // Body style aerodynamics & era relevance
  const dragCd = bodyStyle?.dragCdBase ?? 0.72;
  raw.efficiency += Math.max(-6, (0.78 - dragCd) * 28) - Math.max(0, totalWeightKg - 750) / 155;
  raw.performance += Math.max(-4, (950 - totalWeightKg) / 140);

  if (bodyStyle && bodyStyle.popularityAnchors.length > 0) {
    const eraMidYear = Math.round((era.startYear + era.endYear) / 2);
    const popAtEra = interpolateAnchors(bodyStyle.popularityAnchors, eraMidYear, 2).weight;
    raw.style += popAtEra * 16 + (isAllSteel ? 3 : 0);
  }

  // Installed vehicle equipment technologies (component/body/company techs apply at their own layer)
  let techCostDelta = 0;
  for (const techId of params.subsystemTechIds) {
    if (!isVehicleEquipmentTech(techId)) continue;
    const tech = dataset.technologies.find((t) => t.id === techId);
    if (!tech) continue;
    techCostDelta += tech.unitCostDeltaUsd;
    raw.performance += tech.attributeEffects.performance ?? 0;
    raw.comfort += tech.attributeEffects.comfort ?? 0;
    raw.reliability += tech.attributeEffects.reliability ?? 0;
    raw.safety += tech.attributeEffects.safety ?? 0;
    raw.efficiency += tech.attributeEffects.efficiency ?? 0;
    raw.style += tech.attributeEffects.style ?? 0;
  }

  // Installed supplier kits
  let kitCostDelta = 0;
  for (const kitId of params.supplierKitIds) {
    for (const supplier of dataset.suppliers) {
      const offering = supplier.catalogOfferings.find((o) => o.offeringId === kitId);
      if (!offering) continue;
      kitCostDelta += offering.unitPriceUsd;
      raw.performance += offering.baseStats.performance ?? 0;
      raw.comfort += offering.baseStats.comfort ?? 0;
      raw.reliability += offering.baseStats.reliability ?? 0;
      raw.safety += offering.baseStats.safety ?? 0;
      raw.efficiency += offering.baseStats.efficiency ?? 0;
      raw.style += offering.baseStats.style ?? 0;
      break;
    }
  }

  // Extra features (standard = included free in base cost, optional = paid option add-on)
  let extraStandardCostDelta = 0;
  let optionalExtraRevenuePerUnitUsd = 0;
  let optionalExtraCostPerUnitUsd = 0;
  const isLuxBody =
    bodyStyle?.targetSegments.includes('luxury') ||
    bodyStyle?.targetSegments.includes('executive');

  for (const cfg of extraFeatures) {
    const feat = EXTRA_FEATURE_MAP.get(cfg.featureId);
    if (!feat) continue;
    if (cfg.mode === 'standard') {
      extraStandardCostDelta += feat.unitCostUsd;
      raw.performance += feat.attributeEffects.performance ?? 0;
      raw.comfort += feat.attributeEffects.comfort ?? 0;
      raw.reliability += feat.attributeEffects.reliability ?? 0;
      raw.safety += feat.attributeEffects.safety ?? 0;
      raw.efficiency += feat.attributeEffects.efficiency ?? 0;
      raw.style += feat.attributeEffects.style ?? 0;
    } else {
      raw.performance += (feat.attributeEffects.performance ?? 0) * 0.35;
      raw.comfort += (feat.attributeEffects.comfort ?? 0) * 0.35;
      raw.reliability += (feat.attributeEffects.reliability ?? 0) * 0.35;
      raw.safety += (feat.attributeEffects.safety ?? 0) * 0.35;
      raw.efficiency += (feat.attributeEffects.efficiency ?? 0) * 0.35;
      raw.style += (feat.attributeEffects.style ?? 0) * 0.35;
      const takeRate = clamp(feat.optionTakeRate + (isLuxBody ? 0.08 : 0), 0.1, 0.85);
      optionalExtraRevenuePerUnitUsd += Math.round(feat.optionPriceUsd * takeRate);
      optionalExtraCostPerUnitUsd += Math.round(feat.unitCostUsd * takeRate);
    }
  }

  // Evaluate interconnected vehicle engineering (power-to-weight, bay fitment, gearbox Nm, brakes, layout synergy)
  const bodyAndTrimRaw: Partial<VehicleAttributes> = {
    performance: Number(
      (
        raw.performance -
        ((engine?.stats.performance ?? 0) +
          (transmission?.stats.performance ?? 0) +
          (chassis?.stats.performance ?? 0))
      ).toFixed(1),
    ),
    comfort: Number(
      (
        raw.comfort -
        ((engine?.stats.comfort ?? 0) +
          (transmission?.stats.comfort ?? 0) +
          (chassis?.stats.comfort ?? 0))
      ).toFixed(1),
    ),
    reliability: Number(
      (
        raw.reliability -
        ((engine?.stats.reliability ?? 0) +
          (transmission?.stats.reliability ?? 0) +
          (chassis?.stats.reliability ?? 0))
      ).toFixed(1),
    ),
    safety: Number(
      (
        raw.safety -
        ((engine?.stats.safety ?? 0) +
          (transmission?.stats.safety ?? 0) +
          (chassis?.stats.safety ?? 0))
      ).toFixed(1),
    ),
    efficiency: Number(
      (
        raw.efficiency -
        ((engine?.stats.efficiency ?? 0) +
          (transmission?.stats.efficiency ?? 0) +
          (chassis?.stats.efficiency ?? 0))
      ).toFixed(1),
    ),
    style: Number(
      (
        raw.style -
        ((engine?.stats.style ?? 0) +
          (transmission?.stats.style ?? 0) +
          (chassis?.stats.style ?? 0))
      ).toFixed(1),
    ),
  };

  const engineeringReport = evaluateVehicleEngineering({
    engine,
    transmission,
    chassis,
    bodyStyle,
    totalWeightKg,
    era,
    unlockedTechIds: company?.unlockedTechIds ?? [],
    bodyAndTrimRaw,
  });

  raw.performance += engineeringReport.attributeDeltas.performance;
  raw.comfort += engineeringReport.attributeDeltas.comfort;
  raw.reliability += engineeringReport.attributeDeltas.reliability;
  raw.safety += engineeringReport.attributeDeltas.safety;
  raw.efficiency += engineeringReport.attributeDeltas.efficiency;
  raw.style += engineeringReport.attributeDeltas.style;

  // Apply era-adapted department staff execution factors when company is provided
  if (caps) {
    raw.performance *= caps.deptExecution.powertrain_eng;
    raw.efficiency *= caps.deptExecution.powertrain_eng;
    raw.comfort *= caps.deptExecution.body_design;
    raw.style *= caps.deptExecution.body_design;
    raw.reliability *= caps.deptExecution.production_craft;
    raw.safety *= caps.deptExecution.testing_qa;
  }

  // Rated against what buyers of the year expect -> 0..100
  const expectations = getAttributeExpectations(dataset.eras, currentYear ?? era.startYear);
  const rate = (key: AttributeKey): number =>
    clamp(Math.round(rateAttribute(raw[key], expectations[key])), 1, 100);
  const attributes: VehicleAttributes = {
    performance: rate('performance'),
    comfort: rate('comfort'),
    reliability: rate('reliability'),
    safety: rate('safety'),
    efficiency: rate('efficiency'),
    style: rate('style'),
  };

  const safetyStars = clamp(Number((1.0 + (attributes.safety / 100) * 4.0).toFixed(1)), 1.0, 5.0);

  const componentCostSum =
    ((engine?.unitCostUsd ?? 90) +
      (transmission?.unitCostUsd ?? 55) +
      (chassis?.unitCostUsd ?? 80)) *
    componentCommodityFactor;
  const bodyAssemblyCost =
    110 * (bodyStyle?.costMultiplier ?? 1.0) * bodyMaterialCommodityFactor;
  const sharingProductionDiscount = 1 - params.platformSharingDiscountPct * 0.001;

  const rawUnitCost =
    (componentCostSum +
      bodyAssemblyCost +
      materialBaseCost +
      interiorMap.cost +
      paintCostUsd +
      extraStandardCostDelta +
      techCostDelta +
      kitCostDelta) *
    qaCostMult *
    shortcutCostMult *
    materialQualityCostMult *
    workmanshipCostMult *
    sharingProductionDiscount *
    computeLearningFactor(params.experienceUnits ?? 0) *
    (company ? computePurchasingFactor(computeQuarterlyOutput(company)) : 1);

  return {
    attributes,
    safetyStars,
    unitCostUsd: Math.max(90, Math.round(rawUnitCost)),
    weightKg: Math.max(300, totalWeightKg),
    racHorsepower: engine?.racHorsepower ?? 8,
    optionalExtraRevenuePerUnitUsd,
    optionalExtraCostPerUnitUsd,
    bodyStyle,
    appliedInteriorLevel,
    appliedBodyMaterial,
    appliedPaintFinish,
    appliedMaterialQuality,
    appliedWorkmanshipQuality,
    appliedQaLevel,
    engineeringReport,
  };
}

export interface VehiclePreviewContext {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  homeRegionId: string;
  regionStates: GameState['regionStates'];
  company: CompanyState;
}

export function previewVehicleModel(
  draft: StartModelDesignPayload,
  components: ComponentDesign[],
  era: EraDefinition,
  dataset: StaticGameDataset,
  commodityPrices: Record<CommodityId, number>,
  existingModels: VehicleModel[] = [],
  context?: VehiclePreviewContext,
): VehiclePreviewResult {
  const platformSharingDiscountPct = computePlatformSharingDiscountPct(
    draft.engineId,
    draft.transmissionId,
    draft.chassisId,
    existingModels,
  );

  const company = context?.company;
  const currentYear = context?.year;
  const caps = company
    ? computeCompanyCapabilities(company, era, currentYear ?? era.startYear)
    : undefined;

  const materialQuality = clamp(draft.materialQuality ?? 50, 0, 100);
  const workmanshipQuality = clamp(draft.workmanshipQuality ?? 50, 0, 100);
  const tuningFocus = draft.tuningFocus ?? 'balanced';
  const paintFinish = draft.paintFinish ?? 'standard_color';
  const extraFeatures = draft.extraFeatures ? [...draft.extraFeatures] : [];

  const computed = computeVehicleInternal(
    {
      bodyStyleId: draft.bodyStyleId,
      engineId: draft.engineId,
      transmissionId: draft.transmissionId,
      chassisId: draft.chassisId,
      interiorLevel: draft.interiorLevel,
      bodyMaterial: draft.bodyMaterial,
      qaLevel: draft.qaLevel,
      cutCornersActive: draft.cutCornersActive,
      materialQuality,
      workmanshipQuality,
      tuningFocus,
      paintFinish,
      extraFeatures,
      subsystemTechIds: draft.subsystemTechIds.filter(isVehicleEquipmentTech),
      supplierKitIds: draft.supplierKitIds,
      platformSharingDiscountPct,
    },
    components,
    era,
    dataset,
    commodityPrices,
    company,
    currentYear,
  );

  const filteredEquipmentTechIds = draft.subsystemTechIds.filter(isVehicleEquipmentTech);
  const qualityRdExtra = Math.round(
    Math.max(0, computed.appliedMaterialQuality - 65) * 0.3 +
      Math.max(0, computed.appliedWorkmanshipQuality - 65) * 0.3,
  );
  const baseModelRd =
    210 +
    ((computed.bodyStyle?.costMultiplier ?? 1) > 1.1 ? 55 : 25) +
    (computed.appliedInteriorLevel === 'luxury'
      ? 65
      : computed.appliedInteriorLevel === 'comfort'
        ? 32
        : 0) +
    (computed.appliedBodyMaterial === 'all_steel' ? 40 : 0) +
    filteredEquipmentTechIds.length * 18 +
    extraFeatures.length * 6 +
    qualityRdExtra;

  const rdRequiredPoints = Math.max(
    110,
    Math.round(baseModelRd * (1 - platformSharingDiscountPct / 100)),
  );

  let estimatedMediaReviewRange: MediaReviewEstimate | undefined;
  let capabilitySummary: CompanyCapabilitySummary | undefined;

  if (context && caps) {
    const regionalPrices: Record<string, number> = {
      [context.homeRegionId]: Math.max(100, Math.round(draft.initialPriceUsd)),
    };
    const regionalSalesEnabled: Record<string, boolean> = {};
    for (const rId of draft.enabledRegionIds) {
      regionalSalesEnabled[rId] = true;
      regionalPrices[rId] = Math.max(100, Math.round(draft.initialPriceUsd));
    }
    const previewModel: VehicleModel = {
      id: 'preview_model',
      name: draft.name.trim() || 'Entwurf',
      bodyStyleId: draft.bodyStyleId,
      engineId: draft.engineId,
      transmissionId: draft.transmissionId,
      chassisId: draft.chassisId,
      interiorLevel: computed.appliedInteriorLevel,
      bodyMaterial: computed.appliedBodyMaterial,
      qaLevel: computed.appliedQaLevel,
      cutCornersActive: draft.cutCornersActive,
      materialQuality: computed.appliedMaterialQuality,
      workmanshipQuality: computed.appliedWorkmanshipQuality,
      tuningFocus,
      paintFinish: computed.appliedPaintFinish,
      visualVariantIndex: clamp(Math.round(draft.visualVariantIndex ?? 1), 1, 10),
      extraFeatures,
      optionalExtraRevenuePerUnitUsd: computed.optionalExtraRevenuePerUnitUsd,
      optionalExtraCostPerUnitUsd: computed.optionalExtraCostPerUnitUsd,
      subsystemTechIds: [...filteredEquipmentTechIds],
      supplierKitIds: [...draft.supplierKitIds],
      status: 'in_rd',
      rdProgress: 0,
      rdRequired: rdRequiredPoints,
      ageQuarters: 0,
      faceliftCount: 0,
      attributes: computed.attributes,
      safetyStars: computed.safetyStars,
      unitCostUsd: computed.unitCostUsd,
      weightKg: computed.weightKg,
      racHorsepower: computed.racHorsepower,
      fleetOnRoad: 0,
      regionalPrices,
      regionalSalesEnabled,
      grayAreaBypasses: {},
      complianceByRegion: {},
      platformSharingDiscountPct,
      lastQuarterUnitsSold: 0,
      lastQuarterRevenueUsd: 0,
      lastQuarterProfitUsd: 0,
      cumulativeUnitsSold: 0,
    };
    estimatedMediaReviewRange = estimateModelMediaReviewRange(previewModel, context.company, {
      year: context.year,
      quarter: context.quarter,
      era,
      homeMacro: context.regionStates[context.homeRegionId]?.macro,
      dataset,
      isPreview: true,
    });
    capabilitySummary = {
      maxMaterialQuality: caps.maxMaterialQuality,
      maxWorkmanshipQuality: caps.maxWorkmanshipQuality,
      maxQaLevel: caps.maxQaLevel,
      deptExecution: { ...caps.deptExecution },
      reviewRangeHalfWidth: caps.reviewRangeHalfWidth,
      outlierChancePct: Math.round(caps.outlierChance * 100),
    };
  }

  return {
    attributes: computed.attributes,
    safetyStars: computed.safetyStars,
    unitCostUsd: computed.unitCostUsd,
    weightKg: computed.weightKg,
    racHorsepower: computed.racHorsepower,
    rdRequiredPoints,
    platformSharingDiscountPct,
    optionalExtraRevenuePerUnitUsd: computed.optionalExtraRevenuePerUnitUsd,
    optionalExtraCostPerUnitUsd: computed.optionalExtraCostPerUnitUsd,
    estimatedMediaReviewRange,
    capabilitySummary,
    engineeringReport: computed.engineeringReport,
  };
}

export function recomputeModelAttributesAndCosts(
  model: VehicleModel,
  components: ComponentDesign[],
  era: EraDefinition,
  dataset: StaticGameDataset,
  commodityPrices: Record<CommodityId, number>,
  company?: CompanyState,
  currentYear?: number,
): void {
  const computed = computeVehicleInternal(
    {
      bodyStyleId: model.bodyStyleId,
      engineId: model.engineId,
      transmissionId: model.transmissionId,
      chassisId: model.chassisId,
      interiorLevel: model.interiorLevel,
      bodyMaterial: model.bodyMaterial,
      qaLevel: model.qaLevel,
      cutCornersActive: model.cutCornersActive,
      materialQuality: model.materialQuality ?? 50,
      workmanshipQuality: model.workmanshipQuality ?? 50,
      tuningFocus: model.tuningFocus ?? 'balanced',
      paintFinish: model.paintFinish ?? 'standard_color',
      extraFeatures: model.extraFeatures ?? [],
      subsystemTechIds: model.subsystemTechIds,
      supplierKitIds: model.supplierKitIds,
      platformSharingDiscountPct: model.platformSharingDiscountPct,
      experienceUnits: model.experienceUnits,
    },
    components,
    era,
    dataset,
    commodityPrices,
    company,
    currentYear,
  );

  model.attributes = computed.attributes;
  model.safetyStars = computed.safetyStars;
  model.unitCostUsd = computed.unitCostUsd;
  model.weightKg = computed.weightKg;
  model.racHorsepower = computed.racHorsepower;
  model.optionalExtraRevenuePerUnitUsd = computed.optionalExtraRevenuePerUnitUsd;
  model.optionalExtraCostPerUnitUsd = computed.optionalExtraCostPerUnitUsd;
}

export function createVehicleModelFromPayload(
  id: string,
  draft: StartModelDesignPayload,
  company: CompanyState,
  era: EraDefinition,
  dataset: StaticGameDataset,
  commodityPrices: Record<CommodityId, number>,
  currentYear?: number,
): VehicleModel {
  const platformSharingDiscountPct = computePlatformSharingDiscountPct(
    draft.engineId,
    draft.transmissionId,
    draft.chassisId,
    company.models,
  );
  const computed = computeVehicleInternal(
    {
      bodyStyleId: draft.bodyStyleId,
      engineId: draft.engineId,
      transmissionId: draft.transmissionId,
      chassisId: draft.chassisId,
      interiorLevel: draft.interiorLevel,
      bodyMaterial: draft.bodyMaterial,
      qaLevel: draft.qaLevel,
      cutCornersActive: draft.cutCornersActive,
      materialQuality: draft.materialQuality ?? 50,
      workmanshipQuality: draft.workmanshipQuality ?? 50,
      tuningFocus: draft.tuningFocus ?? 'balanced',
      paintFinish: draft.paintFinish ?? 'standard_color',
      extraFeatures: draft.extraFeatures ? [...draft.extraFeatures] : [],
      subsystemTechIds: draft.subsystemTechIds.filter(isVehicleEquipmentTech),
      supplierKitIds: draft.supplierKitIds,
      platformSharingDiscountPct,
    },
    company.components,
    era,
    dataset,
    commodityPrices,
    company,
    currentYear,
  );

  const filteredEquipmentTechIds = draft.subsystemTechIds.filter(isVehicleEquipmentTech);
  const extraFeatures = draft.extraFeatures ? [...draft.extraFeatures] : [];
  const qualityRdExtra = Math.round(
    Math.max(0, computed.appliedMaterialQuality - 65) * 0.3 +
      Math.max(0, computed.appliedWorkmanshipQuality - 65) * 0.3,
  );
  const baseModelRd =
    210 +
    ((computed.bodyStyle?.costMultiplier ?? 1) > 1.1 ? 55 : 25) +
    (computed.appliedInteriorLevel === 'luxury'
      ? 65
      : computed.appliedInteriorLevel === 'comfort'
        ? 32
        : 0) +
    (computed.appliedBodyMaterial === 'all_steel' ? 40 : 0) +
    filteredEquipmentTechIds.length * 18 +
    extraFeatures.length * 6 +
    qualityRdExtra;
  const rdRequiredPoints = Math.max(
    110,
    Math.round(baseModelRd * (1 - platformSharingDiscountPct / 100)),
  );

  const regionalPrices: Record<string, number> = {};
  const regionalSalesEnabled: Record<string, boolean> = {};
  const enabledSet = new Set(draft.enabledRegionIds);

  for (const region of dataset.regions) {
    regionalPrices[region.id] = Math.max(100, Math.round(draft.initialPriceUsd));
    regionalSalesEnabled[region.id] = enabledSet.has(region.id);
  }

  return {
    id,
    name: draft.name.trim() || `Modell ${id}`,
    bodyStyleId: draft.bodyStyleId,
    engineId: draft.engineId,
    transmissionId: draft.transmissionId,
    chassisId: draft.chassisId,
    interiorLevel: computed.appliedInteriorLevel,
    bodyMaterial: computed.appliedBodyMaterial,
    qaLevel: computed.appliedQaLevel,
    cutCornersActive: draft.cutCornersActive,
    materialQuality: computed.appliedMaterialQuality,
    workmanshipQuality: computed.appliedWorkmanshipQuality,
    tuningFocus: draft.tuningFocus ?? 'balanced',
    paintFinish: computed.appliedPaintFinish,
    visualVariantIndex: clamp(Math.round(draft.visualVariantIndex ?? 1), 1, 10),
    extraFeatures,
    optionalExtraRevenuePerUnitUsd: computed.optionalExtraRevenuePerUnitUsd,
    optionalExtraCostPerUnitUsd: computed.optionalExtraCostPerUnitUsd,
    subsystemTechIds: [...filteredEquipmentTechIds],
    supplierKitIds: [...draft.supplierKitIds],
    status: 'in_rd',
    rdProgress: 0,
    rdRequired: rdRequiredPoints,
    ageQuarters: 0,
    faceliftCount: 0,
    attributes: computed.attributes,
    safetyStars: computed.safetyStars,
    unitCostUsd: computed.unitCostUsd,
    weightKg: computed.weightKg,
    racHorsepower: computed.racHorsepower,
    fleetOnRoad: 0,
    regionalPrices,
    regionalSalesEnabled,
    grayAreaBypasses: {},
    complianceByRegion: {},
    platformSharingDiscountPct,
    lastQuarterUnitsSold: 0,
    lastQuarterRevenueUsd: 0,
    lastQuarterProfitUsd: 0,
    cumulativeUnitsSold: 0,
    currentYearUnitsSold: 0,
    lastYearUnitsSold: 0,
  };
}

export function createModelVariantFromPayload(
  id: string,
  payload: CreateModelVariantPayload,
  parentModel: VehicleModel,
  company: CompanyState,
  era: EraDefinition,
  dataset: StaticGameDataset,
  commodityPrices: Record<CommodityId, number>,
  currentYear: number,
): VehicleModel {
  const rootParentId = parentModel.parentModelId ?? parentModel.id;
  const variantLabel = payload.variantLabel.trim() || 'Variante';
  const resolvedName =
    payload.name?.trim() || `${parentModel.name} ${variantLabel}`;

  const draft: StartModelDesignPayload = {
    name: resolvedName,
    bodyStyleId: parentModel.bodyStyleId,
    engineId: payload.engineId,
    transmissionId: payload.transmissionId,
    chassisId: parentModel.chassisId,
    interiorLevel: payload.interiorLevel,
    bodyMaterial: payload.bodyMaterial ?? parentModel.bodyMaterial,
    qaLevel: clamp(payload.qaLevel, 0.5, 1.5),
    cutCornersActive: payload.cutCornersActive,
    materialQuality: payload.materialQuality ?? parentModel.materialQuality ?? 50,
    workmanshipQuality: payload.workmanshipQuality ?? parentModel.workmanshipQuality ?? 50,
    tuningFocus: payload.tuningFocus ?? parentModel.tuningFocus ?? 'balanced',
    paintFinish: payload.paintFinish ?? parentModel.paintFinish ?? 'standard_color',
    visualVariantIndex: payload.visualVariantIndex ?? parentModel.visualVariantIndex ?? 1,
    extraFeatures: payload.extraFeatures
      ? [...payload.extraFeatures]
      : [...(parentModel.extraFeatures ?? [])],
    subsystemTechIds: [...payload.subsystemTechIds],
    supplierKitIds: [...payload.supplierKitIds],
    initialPriceUsd: payload.initialPriceUsd,
    enabledRegionIds: payload.enabledRegionIds,
  };

  const model = createVehicleModelFromPayload(
    id,
    draft,
    company,
    era,
    dataset,
    commodityPrices,
    currentYear,
  );
  model.parentModelId = rootParentId;
  model.variantLabel = variantLabel;
  model.launchedYear = currentYear;
  model.experienceUnits = Math.round(
    (parentModel.experienceUnits ?? 0) * VARIANT_EXPERIENCE_SHARE,
  );
  model.platformSharingDiscountPct = Math.max(
    50,
    computePlatformSharingDiscountPct(
      model.engineId,
      model.transmissionId,
      model.chassisId,
      company.models,
    ),
  );
  model.rdRequired = Math.max(45, Math.round(model.rdRequired * 0.45));
  return model;
}

/** Cars being facelifted are still built and sold in their present form */
export function isInProduction(model: Pick<VehicleModel, 'status'>): boolean {
  return model.status === 'active' || model.status === 'facelift';
}

/** Starts work on an improved version. The present car stays as it is until that is ready. */
export function applyFaceliftToModel(
  model: VehicleModel,
  payload: StartFaceliftPayload,
  company: CompanyState,
  era: EraDefinition,
  currentYear?: number,
): VehicleModel {
  const caps = computeCompanyCapabilities(company, era, currentYear ?? era.startYear);
  const nextInterior = payload.interiorLevel ?? model.interiorLevel;
  const nextBodyMaterial = payload.bodyMaterial ?? model.bodyMaterial;
  const nextPaint = payload.paintFinish ?? model.paintFinish ?? 'standard_color';

  const plan: ModelFaceliftPlan = {
    engineId: payload.engineId ?? model.engineId,
    transmissionId: payload.transmissionId ?? model.transmissionId,
    chassisId: payload.chassisId ?? model.chassisId,
    interiorLevel: caps.unlockedInteriors.includes(nextInterior)
      ? nextInterior
      : model.interiorLevel,
    bodyMaterial: caps.unlockedBodyMaterials.includes(nextBodyMaterial)
      ? nextBodyMaterial
      : model.bodyMaterial,
    qaLevel: clamp(payload.qaLevel ?? model.qaLevel, 0.5, caps.maxQaLevel),
    cutCornersActive: payload.cutCornersActive ?? model.cutCornersActive,
    materialQuality: clamp(
      payload.materialQuality ?? model.materialQuality ?? 50,
      0,
      caps.maxMaterialQuality,
    ),
    workmanshipQuality: clamp(
      payload.workmanshipQuality ?? model.workmanshipQuality ?? 50,
      0,
      caps.maxWorkmanshipQuality,
    ),
    tuningFocus: payload.tuningFocus ?? model.tuningFocus ?? 'balanced',
    paintFinish: caps.unlockedPaintFinishes.includes(nextPaint)
      ? nextPaint
      : model.paintFinish ?? 'standard_color',
    visualVariantIndex: clamp(
      Math.round(payload.visualVariantIndex ?? model.visualVariantIndex ?? 1),
      1,
      10,
    ),
    extraFeatures: payload.extraFeatures
      ? [...payload.extraFeatures]
      : [...(model.extraFeatures ?? [])],
    subsystemTechIds: (payload.subsystemTechIds
      ? [...payload.subsystemTechIds]
      : [...model.subsystemTechIds]
    ).filter(isVehicleEquipmentTech),
    supplierKitIds: payload.supplierKitIds ? [...payload.supplierKitIds] : [...model.supplierKitIds],
    platformSharingDiscountPct: model.platformSharingDiscountPct,
  };

  let extraPoints = 0;
  if (payload.engineId && payload.engineId !== model.engineId) extraPoints += 25;
  if (payload.chassisId && payload.chassisId !== model.chassisId) extraPoints += 25;
  if (payload.transmissionId && payload.transmissionId !== model.transmissionId) extraPoints += 15;

  plan.platformSharingDiscountPct = Math.max(
    model.platformSharingDiscountPct,
    computePlatformSharingDiscountPct(
      plan.engineId,
      plan.transmissionId,
      plan.chassisId,
      company.models,
      model.id,
    ),
  );

  return {
    ...model,
    status: 'facelift',
    rdProgress: 0,
    rdRequired: Math.max(55, Math.round(model.rdRequired * 0.25 + extraPoints)),
    pendingFacelift: plan,
  };
}

export function getPlayerRdSpeedMultiplier(
  company: CompanyState,
  dataset: StaticGameDataset,
  currentQ: number,
  era: EraDefinition,
  year: number
): number {
  let mult = computeCompanyCapabilities(company, era, year).rdSpeedMultiplier;
  for (const mod of company.activePlayerModifiers) {
    if (mod.expiresQuarter > currentQ && mod.rdSpeedMultiplier !== undefined) {
      mult *= mod.rdSpeedMultiplier;
    }
  }
  const rdMgr = company.managers.rd;
  if (rdMgr && rdMgr.enabled) {
    const arch = dataset.managers.find((m) => m.id === rdMgr.archetypeId);
    if (arch && arch.perkEffect.metric === 'rd_speed') {
      mult *= 1 + arch.perkEffect.value;
    }
  }
  return mult;
}

/** Development points per quarter for each of several projects sharing one budget */
export function computeRdPointsPerProject(
  rdBudgetUsd: number,
  rdSpeedMultiplier: number,
  projectCount: number,
): number {
  if (rdBudgetUsd <= 0 || projectCount <= 0) return 0;
  const basePoints =
    145 * Math.pow(rdBudgetUsd / 3500, 0.85) * Math.max(0.1, rdSpeedMultiplier);
  return (basePoints * Math.pow(projectCount, 0.25)) / projectCount;
}

export function advanceCompanyRd(
  company: CompanyState,
  dataset: StaticGameDataset,
  era: EraDefinition,
  currentQuarter: number,
  rdSpeedMultiplier: number,
  commodityPrices: Record<CommodityId, number>,
  currentYear?: number,
): {
  newlyUnlockedTechIds: string[];
  completedModelNames: string[];
  completedModels: Array<{ modelId: string; isFacelift: boolean }>;
  logs: string[];
} {
  const newlyUnlockedTechIds: string[] = [];
  const completedModelNames: string[] = [];
  const completedModels: Array<{ modelId: string; isFacelift: boolean }> = [];
  const logs: string[] = [];

  // Age already-active models by 1 quarter before new completions occur
  for (const model of company.models) {
    if (isInProduction(model)) {
      model.ageQuarters += 1;
    }
  }

  const inRdComponents = company.components.filter((c) => c.status === 'in_rd');
  const inRdModels = company.models.filter(
    (m) => m.status === 'in_rd' || m.status === 'facelift',
  );
  const activeQueueCount =
    (company.activeTechProject ? 1 : 0) + inRdComponents.length + inRdModels.length;

  if (activeQueueCount === 0 || company.rdBudgetUsd <= 0) {
    return { newlyUnlockedTechIds, completedModelNames, completedModels, logs };
  }

  let pointsPerQueue = computeRdPointsPerProject(
    company.rdBudgetUsd,
    rdSpeedMultiplier,
    activeQueueCount,
  );

  // 1. Advance active technology project
  if (company.activeTechProject) {
    const { requiredPoints, minQuarters } = company.activeTechProject;
    const techPoints = minQuarters
      ? Math.min(pointsPerQueue, Math.ceil(requiredPoints / minQuarters))
      : pointsPerQueue;
    company.activeTechProject.progressPoints += techPoints;
    // What research cannot use any faster goes to the parts and cars in development
    if (activeQueueCount > 1) {
      pointsPerQueue += (pointsPerQueue - techPoints) / (activeQueueCount - 1);
    }
    if (company.activeTechProject.progressPoints >= company.activeTechProject.requiredPoints) {
      const techId = company.activeTechProject.techId;
      if (!company.unlockedTechIds.includes(techId)) {
        company.unlockedTechIds.push(techId);
      }
      newlyUnlockedTechIds.push(techId);
      const techDef = dataset.technologies.find((t) => t.id === techId);
      logs.push(`Forschung abgeschlossen: ${techDef?.name ?? techId}`);
      company.activeTechProject = null;
    }
  }

  // 2. Advance components in R&D
  for (const comp of inRdComponents) {
    comp.rdProgress += pointsPerQueue;
    if (comp.rdProgress >= comp.rdRequired) {
      comp.rdProgress = comp.rdRequired;
      comp.status = 'ready';
      comp.designedQuarter = currentQuarter;
      logs.push(`Bauteil serienreif: ${comp.name}`);
    }
  }

  // 3. Advance models in R&D or facelift
  for (const model of inRdModels) {
    const target = model.pendingFacelift ?? model;
    const componentsReady = [target.engineId, target.transmissionId, target.chassisId].every(
      (compId) => company.components.find((c) => c.id === compId)?.status === 'ready',
    );

    if (componentsReady) {
      model.rdProgress += pointsPerQueue;
    } else {
      // Allow pre-integration work up to 85% while waiting on core components
      model.rdProgress = Math.min(model.rdRequired * 0.85, model.rdProgress + pointsPerQueue * 0.7);
    }

    if (componentsReady && model.rdProgress >= model.rdRequired) {
      const wasFacelift = model.status === 'facelift';
      model.rdProgress = model.rdRequired;
      model.status = 'active';
      if (wasFacelift) {
        if (model.pendingFacelift) {
          model.experienceUnits = computeRetainedExperience(model, model.pendingFacelift);
          Object.assign(model, model.pendingFacelift);
          model.pendingFacelift = undefined;
          recomputeModelAttributesAndCosts(
            model,
            company.components,
            era,
            dataset,
            commodityPrices,
            company,
            currentYear,
          );
        }
        model.ageQuarters = 0;
        model.faceliftCount += 1;
        logs.push(`Überarbeitung fertig: ${model.name}`);
      } else {
        if (currentYear !== undefined && model.launchedYear === undefined) {
          model.launchedYear = currentYear;
        }
        logs.push(`Neues Modell serienreif: ${model.name}`);
      }
      completedModelNames.push(model.name);
      completedModels.push({ modelId: model.id, isFacelift: wasFacelift });
    }
  }

  return { newlyUnlockedTechIds, completedModelNames, completedModels, logs };
}
