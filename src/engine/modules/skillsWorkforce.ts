import {
  SKILL_MAP,
  STAFF_TIER_CONFIGS,
  type StaffDepartmentId,
  type StaffTier,
} from '../../data/skills';
import type {
  EraDefinition,
  EraThemeId,
  ManufacturerDefinition,
} from '../types/dataSchemas';
import type {
  BodyMaterial,
  CompanyState,
  InteriorLevel,
  PaintFinish,
} from '../types/gameState';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function defaultPlayerStaffTiers(): Record<StaffDepartmentId, StaffTier> {
  return {
    powertrain_eng: 1,
    body_design: 1,
    production_craft: 1,
    testing_qa: 1,
  };
}

export function getNormalizedStaffTiers(
  company?: CompanyState
): Record<StaffDepartmentId, StaffTier> {
  const tiers = company?.staffTiers;
  return {
    powertrain_eng: tiers?.powertrain_eng ?? 1,
    body_design: tiers?.body_design ?? 1,
    production_craft: tiers?.production_craft ?? 1,
    testing_qa: tiers?.testing_qa ?? 1,
  };
}

export function getEraStaffExecutionFactor(
  tier: StaffTier,
  eraThemeId: EraThemeId
): number {
  const cfg = STAFF_TIER_CONFIGS[tier] ?? STAFF_TIER_CONFIGS[1];
  return cfg.eraExecutionByTheme[eraThemeId] ?? 0.85;
}

export interface CompanyCapabilities {
  maxMaterialQuality: number;
  maxWorkmanshipQuality: number;
  maxQaLevel: number;
  unlockedCylinders: Array<1 | 2 | 4 | 6 | 8>;
  unlockedLayouts: Array<'inline' | 'v' | 'boxer'>;
  unlockedValvetrains: Array<'sv' | 'ohv' | 'ohc'>;
  unlockedCoolings: Array<'air' | 'water'>;
  unlockedIgnitions: Array<'magneto' | 'battery_coil'>;
  unlockedElectricStarter: boolean;
  unlockedHighCompression: boolean;
  unlockedSupercharger: boolean;
  unlockedGears: Array<2 | 3 | 4>;
  unlockedShiftTypes: Array<'sliding_mesh' | 'planetary' | 'synchromesh'>;
  unlockedDriveTypes: Array<'chain' | 'shaft_rwd' | 'fwd'>;
  unlockedFrameTypes: Array<'wood_ladder' | 'steel_ladder' | 'backbone' | 'unibody'>;
  unlockedSuspensionTypes: Array<'leaf_solid' | 'coil_independent'>;
  unlockedBrakeTypes: Array<
    'rear_mechanical' | 'four_wheel_mechanical' | 'four_wheel_hydraulic'
  >;
  unlockedBodyMaterials: BodyMaterial[];
  unlockedInteriors: InteriorLevel[];
  unlockedPaintFinishes: PaintFinish[];
  deptExecution: Record<StaffDepartmentId, number>;
  productionCostMultiplier: number;
  flowAssemblyBonusMultiplier: number;
  recallRiskMultiplier: number;
  rdSpeedMultiplier: number;
  kpGainMultiplier: number;
  tuningEffectivenessMultiplier: number;
  styleSkillBonus: number;
  engineEfficiencySkillBonus: number;
  enginePerformanceSkillBonus: number;
  engineComfortSkillBonus: number;
  drivetrainRelComfortSkillBonus: number;
  chassisRelComfortSkillBonus: number;
  reviewRangeHalfWidth: number;
  outlierChance: number;
  positiveOutlierBias: number;
}

export function computeCompanyCapabilities(
  company: CompanyState | undefined,
  era: EraDefinition,
  currentYear: number
): CompanyCapabilities {
  const skills = new Set<string>(company?.unlockedSkillIds ?? []);
  const techs = new Set<string>(company?.unlockedTechIds ?? []);
  const staff = getNormalizedStaffTiers(company);

  const hasSkill = (id: string) => skills.has(id);
  const hasTech = (id: string) => techs.has(id);

  // Quality ceilings (start constrained on Day 1, grow with skills + staff tiers)
  let maxMaterialQuality = 50 + (staff.body_design - 1) * 8;
  if (hasSkill('skill_coachbuilding_craft')) maxMaterialQuality += 12;
  if (hasSkill('skill_stamping_presses')) maxMaterialQuality += 10;
  if (hasSkill('skill_bespoke_luxury')) maxMaterialQuality += 18;
  if (hasSkill('skill_wind_tunnel_unibody')) maxMaterialQuality += 20;
  maxMaterialQuality = clamp(maxMaterialQuality, 45, 100);

  let maxWorkmanshipQuality = 48 + (staff.production_craft - 1) * 8;
  if (hasSkill('skill_handcraft_jigs')) maxWorkmanshipQuality += 12;
  if (hasSkill('skill_interchangeable_parts')) maxWorkmanshipQuality += 13;
  if (hasSkill('skill_flow_assembly')) maxWorkmanshipQuality += 12;
  if (hasSkill('skill_modern_tolerance_control')) maxWorkmanshipQuality += 20;
  maxWorkmanshipQuality = clamp(maxWorkmanshipQuality, 45, 100);

  let maxQaLevel = 1.05 + (staff.testing_qa - 1) * 0.1;
  if (hasSkill('skill_modern_tolerance_control')) maxQaLevel += 0.15;
  if (hasSkill('skill_quality_assurance_lab')) maxQaLevel += 0.2;
  maxQaLevel = clamp(Number(maxQaLevel.toFixed(2)), 0.9, 1.5);

  // Unlocked component specs — historically grounded 1900 pioneer baseline
  const unlockedCylinders: Array<1 | 2 | 4 | 6 | 8> = [1, 2];
  if (hasSkill('skill_multi_cylinder_casting')) unlockedCylinders.push(4);
  if (hasSkill('skill_six_cylinder_balancing')) unlockedCylinders.push(6);
  if (hasSkill('skill_high_rev_metallurgy')) unlockedCylinders.push(8);

  const unlockedLayouts: Array<'inline' | 'v' | 'boxer'> = ['inline'];
  if (hasTech('tech_boxer_engine') || hasSkill('skill_six_cylinder_balancing')) {
    unlockedLayouts.push('boxer');
  }
  if (hasTech('tech_v_engine') || hasSkill('skill_six_cylinder_balancing')) {
    unlockedLayouts.push('v');
  }

  const unlockedValvetrains: Array<'sv' | 'ohv' | 'ohc'> = ['sv'];
  if (hasSkill('skill_precision_valvetrain') || hasTech('tech_ohv_valvetrain')) {
    unlockedValvetrains.push('ohv');
  }
  if (hasSkill('skill_high_rev_metallurgy') || hasTech('tech_ohc_valvetrain')) {
    unlockedValvetrains.push('ohc');
  }

  const unlockedCoolings: Array<'air' | 'water'> = ['air'];
  if (hasTech('tech_water_cooling')) {
    unlockedCoolings.push('water');
  }

  const unlockedIgnitions: Array<'magneto' | 'battery_coil'> = ['magneto'];
  if (hasTech('tech_electric_starter') || hasSkill('skill_precision_valvetrain')) {
    unlockedIgnitions.push('battery_coil');
  }
  const unlockedElectricStarter = hasTech('tech_electric_starter');
  const unlockedHighCompression = hasTech('tech_high_compression_head');
  const unlockedSupercharger = hasTech('tech_supercharger');

  const unlockedGears: Array<2 | 3 | 4> = [2];
  if (hasTech('tech_sliding_mesh_3spd') || hasSkill('skill_synchro_drivetrain')) {
    unlockedGears.push(3);
  }
  if (hasSkill('skill_high_rev_metallurgy') || hasTech('tech_overdrive_4spd')) {
    unlockedGears.push(4);
  }

  const unlockedShiftTypes: Array<'sliding_mesh' | 'planetary' | 'synchromesh'> = [
    'sliding_mesh',
  ];
  if (hasTech('tech_planetary_gearbox') || hasSkill('skill_flow_assembly')) {
    unlockedShiftTypes.push('planetary');
  }
  if (hasSkill('skill_synchro_drivetrain') || hasTech('tech_synchromesh_gearbox')) {
    unlockedShiftTypes.push('synchromesh');
  }

  const unlockedDriveTypes: Array<'chain' | 'shaft_rwd' | 'fwd'> = ['chain'];
  if (hasTech('tech_shaft_drive') || hasSkill('skill_synchro_drivetrain')) {
    unlockedDriveTypes.push('shaft_rwd');
  }
  if (hasTech('tech_front_wheel_drive')) {
    unlockedDriveTypes.push('fwd');
  }

  const unlockedFrameTypes: Array<'wood_ladder' | 'steel_ladder' | 'backbone' | 'unibody'> = [
    'wood_ladder',
  ];
  if (hasTech('tech_pressed_steel_frame') || hasSkill('skill_chassis_metallurgy')) {
    unlockedFrameTypes.push('steel_ladder');
  }
  if (hasSkill('skill_chassis_metallurgy')) unlockedFrameTypes.push('backbone');
  if (hasSkill('skill_wind_tunnel_unibody') || hasTech('tech_unibody_construction')) {
    unlockedFrameTypes.push('unibody');
  }

  const unlockedSuspensionTypes: Array<'leaf_solid' | 'coil_independent'> = ['leaf_solid'];
  if (hasSkill('skill_wind_tunnel_unibody') || hasTech('tech_independent_suspension')) {
    unlockedSuspensionTypes.push('coil_independent');
  }

  const unlockedBrakeTypes: Array<
    'rear_mechanical' | 'four_wheel_mechanical' | 'four_wheel_hydraulic'
  > = ['rear_mechanical'];
  if (hasSkill('skill_four_wheel_dynamics') || hasTech('tech_four_wheel_brakes')) {
    unlockedBrakeTypes.push('four_wheel_mechanical');
  }
  if (
    hasTech('tech_hydraulic_brakes') ||
    (hasSkill('skill_four_wheel_dynamics') && currentYear >= 1925)
  ) {
    unlockedBrakeTypes.push('four_wheel_hydraulic');
  }

  // Unlocked vehicle options
  const unlockedBodyMaterials: BodyMaterial[] = ['wood_steel'];
  if (hasSkill('skill_stamping_presses') || hasTech('tech_all_steel_body')) {
    unlockedBodyMaterials.push('all_steel');
  }

  const unlockedInteriors: InteriorLevel[] = ['basic', 'standard'];
  if (hasSkill('skill_coachbuilding_craft')) unlockedInteriors.push('comfort');
  if (hasSkill('skill_bespoke_luxury')) unlockedInteriors.push('luxury');

  const unlockedPaintFinishes: PaintFinish[] = ['basic_black', 'standard_color'];
  if (
    hasSkill('skill_chassis_metallurgy') ||
    hasSkill('skill_precision_lacquer') ||
    hasTech('tech_cellulose_lacquer')
  ) {
    unlockedPaintFinishes.push('two_tone_lacquer');
  }
  if (hasSkill('skill_bespoke_luxury') || hasSkill('skill_precision_lacquer')) {
    unlockedPaintFinishes.push('coachbuilt_gloss');
  }

  // Era-adapted department execution factors
  const deptExecution: Record<StaffDepartmentId, number> = {
    powertrain_eng: getEraStaffExecutionFactor(staff.powertrain_eng, era.themeId),
    body_design: getEraStaffExecutionFactor(staff.body_design, era.themeId),
    production_craft: getEraStaffExecutionFactor(staff.production_craft, era.themeId),
    testing_qa: getEraStaffExecutionFactor(staff.testing_qa, era.themeId),
  };

  let productionCostMultiplier = 1.0;
  if (hasSkill('skill_handcraft_jigs')) productionCostMultiplier *= 0.97;
  if (hasSkill('skill_interchangeable_parts')) productionCostMultiplier *= 0.96;
  if (hasTech('tech_assembly_line_methods')) productionCostMultiplier *= 0.92;

  const flowAssemblyBonusMultiplier = hasSkill('skill_flow_assembly') ? 0.93 : 1.0;

  let recallRiskMultiplier = 1.0 - (staff.production_craft - 1) * 0.08;
  if (hasSkill('skill_interchangeable_parts')) recallRiskMultiplier *= 0.85;
  if (hasSkill('skill_modern_tolerance_control')) recallRiskMultiplier *= 0.75;
  recallRiskMultiplier = clamp(recallRiskMultiplier, 0.35, 1.0);

  let rdSpeedMultiplier = 1.0;
  if (hasSkill('skill_engineering_bureau')) rdSpeedMultiplier += 0.1;
  if (hasSkill('skill_industrial_academy')) rdSpeedMultiplier += 0.15;

  const kpGainMultiplier = hasSkill('skill_industrial_academy') ? 1.15 : 1.0;
  const tuningEffectivenessMultiplier = hasSkill('skill_four_wheel_dynamics') ? 1.2 : 1.0;

  // Test score estimation range & outlier tuning
  let reviewRangeHalfWidth = 0.62 - (staff.testing_qa - 1) * 0.06;
  if (hasSkill('skill_test_track_proving')) reviewRangeHalfWidth -= 0.14;
  if (hasSkill('skill_quality_assurance_lab')) reviewRangeHalfWidth -= 0.12;
  reviewRangeHalfWidth = clamp(Number(reviewRangeHalfWidth.toFixed(2)), 0.22, 0.72);

  let outlierChance = 0.17 - (staff.testing_qa - 1) * 0.015;
  if (hasSkill('skill_test_track_proving')) outlierChance -= 0.025;
  if (hasSkill('skill_quality_assurance_lab')) outlierChance -= 0.025;
  outlierChance = clamp(Number(outlierChance.toFixed(3)), 0.06, 0.22);

  let positiveOutlierBias = 0.4 + (staff.testing_qa - 1) * 0.05;
  if (hasSkill('skill_test_track_proving')) positiveOutlierBias += 0.04;
  if (hasSkill('skill_quality_assurance_lab')) positiveOutlierBias += 0.05;
  positiveOutlierBias = clamp(Number(positiveOutlierBias.toFixed(2)), 0.25, 0.62);

  return {
    maxMaterialQuality,
    maxWorkmanshipQuality,
    maxQaLevel,
    unlockedCylinders,
    unlockedLayouts,
    unlockedValvetrains,
    unlockedCoolings,
    unlockedIgnitions,
    unlockedElectricStarter,
    unlockedHighCompression,
    unlockedSupercharger,
    unlockedGears,
    unlockedShiftTypes,
    unlockedDriveTypes,
    unlockedFrameTypes,
    unlockedSuspensionTypes,
    unlockedBrakeTypes,
    unlockedBodyMaterials,
    unlockedInteriors,
    unlockedPaintFinishes,
    deptExecution,
    productionCostMultiplier,
    flowAssemblyBonusMultiplier,
    recallRiskMultiplier,
    rdSpeedMultiplier,
    kpGainMultiplier,
    tuningEffectivenessMultiplier,
    styleSkillBonus: hasSkill('skill_precision_lacquer') ? 4 : 0,
    engineEfficiencySkillBonus: hasSkill('skill_precision_valvetrain') ? 0.05 : 0,
    enginePerformanceSkillBonus: hasSkill('skill_high_rev_metallurgy') ? 0.06 : 0,
    engineComfortSkillBonus: hasSkill('skill_six_cylinder_balancing') ? 4 : 0,
    drivetrainRelComfortSkillBonus: hasSkill('skill_synchro_drivetrain') ? 0.05 : 0,
    chassisRelComfortSkillBonus: hasSkill('skill_chassis_metallurgy') ? 4 : 0,
    reviewRangeHalfWidth,
    outlierChance,
    positiveOutlierBias,
  };
}

export function computeStaffQuarterlyWagesUsd(
  company: CompanyState,
  homeWageIndex = 1.0
): number {
  const tiers = getNormalizedStaffTiers(company);
  const rawTotal =
    STAFF_TIER_CONFIGS[tiers.powertrain_eng].quarterlyWageUsd +
    STAFF_TIER_CONFIGS[tiers.body_design].quarterlyWageUsd +
    STAFF_TIER_CONFIGS[tiers.production_craft].quarterlyWageUsd +
    STAFF_TIER_CONFIGS[tiers.testing_qa].quarterlyWageUsd;
  const clampedWageIdx = clamp(homeWageIndex, 0.65, 1.55);
  return Math.round(rawTotal * clampedWageIdx);
}

export interface QuarterlySkillPointStats {
  unitsProduced: number;
  unitsSold: number;
  completedRdProjects: number;
  goodReviewCount: number;
}

export function awardQuarterlySkillPoints(
  company: CompanyState,
  stats: QuarterlySkillPointStats,
  era: EraDefinition,
  currentYear: number
): number {
  const caps = computeCompanyCapabilities(company, era, currentYear);
  const base = 5;
  const fromRd = Math.min(12, Math.floor(Math.max(0, company.rdBudgetUsd) / 900));
  const fromProd = Math.min(16, Math.floor(Math.sqrt(Math.max(0, stats.unitsProduced)) * 0.85));
  const fromSales = Math.min(12, Math.floor(Math.sqrt(Math.max(0, stats.unitsSold)) * 0.7));
  const fromCompleted = Math.max(0, stats.completedRdProjects) * 8;
  const fromReviews = Math.max(0, stats.goodReviewCount) * 10;

  const earned = Math.round(
    (base + fromRd + fromProd + fromSales + fromCompleted + fromReviews) * caps.kpGainMultiplier
  );
  company.skillPoints = (company.skillPoints ?? 0) + earned;
  return earned;
}

export function canUnlockSkill(
  company: CompanyState,
  skillId: string,
  currentYear: number
): { ok: boolean; reason?: string } {
  const skill = SKILL_MAP.get(skillId);
  if (!skill) return { ok: false, reason: 'Unbekannte Fähigkeit.' };

  const unlocked = new Set(company.unlockedSkillIds ?? []);
  if (unlocked.has(skillId)) return { ok: false, reason: 'Bereits freigeschaltet.' };
  if (skill.availableFromYear > currentYear) {
    return { ok: false, reason: `Verfügbar ab ${skill.availableFromYear}.` };
  }
  const missingPrereqs = skill.prerequisites.filter((p) => !unlocked.has(p));
  if (missingPrereqs.length > 0) {
    return { ok: false, reason: 'Voraussetzung fehlt.' };
  }
  if ((company.skillPoints ?? 0) < skill.kpCost) {
    return { ok: false, reason: `Benötigt ${skill.kpCost} KP.` };
  }
  if (company.cashUsd < skill.cashCostUsd) {
    return { ok: false, reason: `Benötigt $${skill.cashCostUsd.toLocaleString('en-US')}.` };
  }
  return { ok: true };
}

export function unlockCompanySkill(
  company: CompanyState,
  skillId: string,
  currentYear: number
): { success: boolean; cashCostUsd: number; skillName?: string } {
  const check = canUnlockSkill(company, skillId, currentYear);
  if (!check.ok) return { success: false, cashCostUsd: 0 };

  const skill = SKILL_MAP.get(skillId)!;
  company.unlockedSkillIds = [...(company.unlockedSkillIds ?? []), skillId];
  company.skillPoints = Math.max(0, (company.skillPoints ?? 0) - skill.kpCost);
  company.cashUsd -= skill.cashCostUsd;
  return { success: true, cashCostUsd: skill.cashCostUsd, skillName: skill.name };
}

export function setCompanyStaffTier(
  company: CompanyState,
  departmentId: StaffDepartmentId,
  targetTier: StaffTier
): { success: boolean; hiringFeeUsd: number } {
  const cfg = STAFF_TIER_CONFIGS[targetTier];
  if (!cfg) return { success: false, hiringFeeUsd: 0 };

  const currentTiers = getNormalizedStaffTiers(company);
  const currentTier = currentTiers[departmentId];
  if (currentTier === targetTier) return { success: false, hiringFeeUsd: 0 };

  if (cfg.requiredSkillId && !(company.unlockedSkillIds ?? []).includes(cfg.requiredSkillId)) {
    return { success: false, hiringFeeUsd: 0 };
  }

  let hiringFeeUsd = 0;
  if (targetTier > currentTier) {
    hiringFeeUsd = Math.max(0, cfg.hiringFeeUsd - STAFF_TIER_CONFIGS[currentTier].hiringFeeUsd);
    if (company.cashUsd < hiringFeeUsd) {
      return { success: false, hiringFeeUsd: 0 };
    }
    company.cashUsd -= hiringFeeUsd;
  }

  company.staffTiers = {
    ...currentTiers,
    [departmentId]: targetTier,
  };
  return { success: true, hiringFeeUsd };
}

export function buildStartingAiSkillsAndStaff(
  mfr: ManufacturerDefinition,
  year: number
): {
  unlockedSkillIds: string[];
  skillPoints: number;
  staffTiers: Record<StaffDepartmentId, StaffTier>;
} {
  const skills = new Set<string>(['skill_apprenticeship_program']);
  const staffTiers: Record<StaffDepartmentId, StaffTier> = {
    powertrain_eng: 1,
    body_design: 1,
    production_craft: 1,
    testing_qa: 1,
  };

  if (mfr.personality.luxuryFocus >= 0.62) {
    skills.add('skill_coachbuilding_craft');
    skills.add('skill_multi_cylinder_casting');
    staffTiers.body_design = 2;
    staffTiers.powertrain_eng = 2;
    if (mfr.personality.innovation >= 0.8) {
      staffTiers.testing_qa = 2;
    }
  } else if (mfr.personality.massMarket >= 0.65) {
    skills.add('skill_handcraft_jigs');
    staffTiers.production_craft = 2;
  } else {
    skills.add('skill_handcraft_jigs');
    skills.add('skill_multi_cylinder_casting');
    staffTiers.powertrain_eng = 2;
  }

  if (year >= 1906) {
    skills.add('skill_interchangeable_parts');
    skills.add('skill_precision_valvetrain');
    skills.add('skill_test_track_proving');
  }
  if (year >= 1910) {
    skills.add('skill_engineering_bureau');
    skills.add('skill_stamping_presses');
    skills.add('skill_chassis_metallurgy');
    if (mfr.personality.luxuryFocus >= 0.62) {
      skills.add('skill_bespoke_luxury');
      skills.add('skill_six_cylinder_balancing');
      staffTiers.body_design = 3;
      staffTiers.powertrain_eng = 3;
    } else {
      staffTiers.production_craft = 3;
    }
  }
  if (year >= 1915) {
    skills.add('skill_flow_assembly');
    skills.add('skill_quality_assurance_lab');
  }
  if (year >= 1920) {
    skills.add('skill_high_rev_metallurgy');
    skills.add('skill_four_wheel_dynamics');
    skills.add('skill_precision_lacquer');
  }
  if (year >= 1926) {
    skills.add('skill_industrial_academy');
    skills.add('skill_modern_tolerance_control');
    skills.add('skill_synchro_drivetrain');
  }
  if (year >= 1930) {
    skills.add('skill_wind_tunnel_unibody');
  }

  return {
    unlockedSkillIds: Array.from(skills),
    skillPoints: 18,
    staffTiers,
  };
}
