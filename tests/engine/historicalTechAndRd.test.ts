import { describe, expect, it } from 'vitest';
import { STATIC_DATASET, TECH_MAP, getEraForYear } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { previewComponentDesign } from '../../src/engine/modules/rd';
import { computeCompanyCapabilities } from '../../src/engine/modules/skillsWorkforce';
import { stepQuarter } from '../../src/engine/turnPipeline';

describe('Historical Accuracy (1900), 3-Year Early Research & Competitor Invention', () => {
  it('enforces historically accurate 1900 pioneer restrictions at game start', () => {
    const state = createInitialGameState(
      {
        companyName: 'Pionier Motorenwerk',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4201,
      },
      STATIC_DATASET
    );

    const era1900 = getEraForYear(1900);
    const caps = computeCompanyCapabilities(state.playerCompany, era1900, 1900);
    expect(caps.unlockedCylinders).toEqual([1, 2]);
    expect(caps.unlockedLayouts).toEqual(['inline']);
    expect(caps.unlockedValvetrains).toEqual(['sv']);
    expect(caps.unlockedCoolings).toEqual(['air']);
    expect(caps.unlockedIgnitions).toEqual(['magneto']);
    expect(caps.unlockedElectricStarter).toBe(false);
    expect(caps.unlockedHighCompression).toBe(false);
    expect(caps.unlockedSupercharger).toBe(false);
    expect(caps.unlockedGears).toEqual([2]);
    expect(caps.unlockedShiftTypes).toEqual(['sliding_mesh']);
    expect(caps.unlockedDriveTypes).toEqual(['chain']);
    expect(caps.unlockedFrameTypes).toEqual(['wood_ladder']);
    expect(caps.unlockedSuspensionTypes).toEqual(['leaf_solid']);
    expect(caps.unlockedBrakeTypes).toEqual(['rear_mechanical']);
  });

  it('allows researching technologies starting 3 years before their historical introduction year, but not 4 years before', () => {
    const baseState = createInitialGameState(
      {
        companyName: 'Forschungs-Pionier AG',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4202,
      },
      STATIC_DATASET
    );

    // tech_electric_starter has historicalYear = 1911 and prerequisite tech_magneto_ignition
    const starterDef = TECH_MAP.get('tech_electric_starter');
    expect(starterDef?.historicalYear).toBe(1911);

    // Year 1907 (4 years early): MUST be blocked
    const state1907 = structuredClone(baseState);
    state1907.date.year = 1907;
    state1907.date.quarter = 1;
    state1907.playerCompany.unlockedTechIds.push('tech_magneto_ignition');

    const res1907 = stepQuarter(
      state1907,
      [{ type: 'startTechResearch', payload: { techId: 'tech_electric_starter' } }],
      STATIC_DATASET
    );
    expect(res1907.nextState.playerCompany.activeTechProject).toBeNull();

    // Year 1908 (3 years early): MUST be allowed
    const state1908 = structuredClone(baseState);
    state1908.date.year = 1908;
    state1908.date.quarter = 1;
    state1908.playerCompany.unlockedTechIds.push('tech_magneto_ignition');

    const res1908 = stepQuarter(
      state1908,
      [{ type: 'startTechResearch', payload: { techId: 'tech_electric_starter' } }],
      STATIC_DATASET
    );
    expect(res1908.nextState.playerCompany.activeTechProject?.techId).toBe(
      'tech_electric_starter'
    );
  });

  it('automatically lets a competitor invent & patent an unresearched technology at its historical introduction year', () => {
    const state = createInitialGameState(
      {
        companyName: 'Beobachter Werke',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4203,
      },
      STATIC_DATASET
    );

    // Jump to 1904 Q4 (historicalYear of tech_boxer_engine = 1904)
    state.date.year = 1904;
    state.date.quarter = 4;
    state.date.totalQuartersElapsed = 19;

    // Ensure nobody starts with tech_boxer_engine
    expect(state.playerCompany.unlockedTechIds).not.toContain('tech_boxer_engine');
    for (const ai of state.aiCompanies) {
      ai.unlockedTechIds = ai.unlockedTechIds.filter((id) => id !== 'tech_boxer_engine');
    }
    state.patents = state.patents.filter((p) => p.techId !== 'tech_boxer_engine');

    const res = stepQuarter(state, [], STATIC_DATASET);
    const next = res.nextState;

    const inventorAi = next.aiCompanies.find((ai) =>
      ai.unlockedTechIds.includes('tech_boxer_engine')
    );
    expect(inventorAi).toBeDefined();

    const patent = next.patents.find((p) => p.techId === 'tech_boxer_engine');
    expect(patent).toBeDefined();
    expect(patent?.ownerCompanyId).toBe(inventorAi?.id);
  });

  it('requires realistic multi-quarter R&D investment for complex engines compared to basic 1900 engines', () => {
    const state = createInitialGameState(
      {
        companyName: 'Ingenieurbau GmbH',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4204,
      },
      STATIC_DATASET
    );

    const era1900 = getEraForYear(1900);
    const basicEngine = previewComponentDesign(
      {
        name: '1900 2-Zyl.',
        type: 'engine',
        engineSpec: {
          cylinders: 2,
          layout: 'inline',
          boreMm: 82,
          strokeMm: 100,
          displacementCc: 1056,
          valvetrain: 'sv',
          cooling: 'water',
          ignition: 'magneto',
          hasElectricStarter: false,
          powerFocus: 45,
          durabilityFocus: 55,
          costFocus: 50,
        },
      },
      era1900,
      state.playerCompany.unlockedTechIds,
      state.playerCompany,
      1900
    );

    // Unlock advanced engine tech & skills to compare complexity scaling
    const advancedCompany = structuredClone(state.playerCompany);
    advancedCompany.unlockedTechIds.push(
      'tech_magneto_ignition',
      'tech_water_cooling',
      'tech_v_engine',
      'tech_ohc_valvetrain',
      'tech_electric_starter'
    );
    advancedCompany.unlockedSkillIds = [
      ...(advancedCompany.unlockedSkillIds ?? []),
      'eng_multi_cylinder',
      'eng_high_performance',
    ];

    const era1920 = getEraForYear(1920);
    const v8OhcEngine = previewComponentDesign(
      {
        name: '1920 V8 OHC',
        type: 'engine',
        engineSpec: {
          cylinders: 8,
          layout: 'v',
          boreMm: 85,
          strokeMm: 110,
          displacementCc: 4994,
          valvetrain: 'ohc',
          cooling: 'water',
          ignition: 'battery_coil',
          hasElectricStarter: true,
          powerFocus: 75,
          durabilityFocus: 65,
          costFocus: 25,
        },
      },
      era1920,
      advancedCompany.unlockedTechIds,
      advancedCompany,
      1920
    );

    // Basic engine requires meaningful multi-quarter R&D (>= 110 pts), V8 OHC significantly more (>= 2x basic)
    expect(basicEngine.rdRequiredPoints).toBeGreaterThanOrEqual(110);
    expect(v8OhcEngine.rdRequiredPoints).toBeGreaterThanOrEqual(
      basicEngine.rdRequiredPoints * 2
    );
  });

  it('routes technologies to their realistic layer (component builder, company production, or vehicle equipment)', async () => {
    const { isVehicleEquipmentTech, getTechApplicationInfo } = await import(
      '../../src/engine/modules/techApplication'
    );

    // Component/body/company techs MUST NOT appear as vehicle equipment checkboxes
    expect(isVehicleEquipmentTech('tech_sliding_mesh_3spd')).toBe(false);
    expect(isVehicleEquipmentTech('tech_water_cooling')).toBe(false);
    expect(isVehicleEquipmentTech('tech_all_steel_body')).toBe(false);
    expect(isVehicleEquipmentTech('tech_assembly_line_methods')).toBe(false);
    expect(isVehicleEquipmentTech('tech_supercharger')).toBe(false);
    expect(isVehicleEquipmentTech('tech_high_compression_head')).toBe(false);
    expect(getTechApplicationInfo('tech_sliding_mesh_3spd').scope).toBe('transmission_component');
    expect(getTechApplicationInfo('tech_water_cooling').scope).toBe('engine_component');

    // Genuine vehicle equipment techs MUST be selectable in Step 3
    expect(isVehicleEquipmentTech('tech_electric_headlights')).toBe(true);
    expect(isVehicleEquipmentTech('tech_safety_glass')).toBe(true);
    expect(isVehicleEquipmentTech('tech_pneumatic_cord_tires')).toBe(true);

    // Verify water cooling, high compression, supercharger, and assembly line effects
    const state = createInitialGameState(
      {
        companyName: 'Kompressor Motoren AG',
        homeRegionId: 'central_europe',
        difficulty: 'realistic',
        seed: 4205,
      },
      STATIC_DATASET
    );
    const era1925 = getEraForYear(1925);
    const baseCompany = structuredClone(state.playerCompany);
    const baseCaps = computeCompanyCapabilities(baseCompany, era1925, 1925);

    const unlockedCompany = structuredClone(state.playerCompany);
    unlockedCompany.unlockedTechIds.push(
      'tech_water_cooling',
      'tech_high_compression_head',
      'tech_supercharger',
      'tech_assembly_line_methods'
    );
    const unlockedCaps = computeCompanyCapabilities(unlockedCompany, era1925, 1925);
    expect(unlockedCaps.unlockedCoolings).toContain('water');
    expect(unlockedCaps.unlockedHighCompression).toBe(true);
    expect(unlockedCaps.unlockedSupercharger).toBe(true);
    expect(unlockedCaps.productionCostMultiplier).toBeLessThan(baseCaps.productionCostMultiplier);

    const naEngine = previewComponentDesign(
      {
        name: 'Saugmotor',
        type: 'engine',
        engineSpec: {
          cylinders: 2,
          layout: 'inline',
          boreMm: 82,
          strokeMm: 100,
          displacementCc: 1056,
          valvetrain: 'sv',
          cooling: 'water',
          ignition: 'magneto',
          hasElectricStarter: false,
          hasHighCompression: false,
          hasSupercharger: false,
          powerFocus: 50,
          durabilityFocus: 50,
          costFocus: 50,
        },
      },
      era1925,
      unlockedCompany.unlockedTechIds,
      unlockedCompany,
      1925
    );

    const boostedEngine = previewComponentDesign(
      {
        name: 'Kompressor + Hochverdichtung',
        type: 'engine',
        engineSpec: {
          cylinders: 2,
          layout: 'inline',
          boreMm: 82,
          strokeMm: 100,
          displacementCc: 1056,
          valvetrain: 'sv',
          cooling: 'water',
          ignition: 'magneto',
          hasElectricStarter: false,
          hasHighCompression: true,
          hasSupercharger: true,
          powerFocus: 50,
          durabilityFocus: 50,
          costFocus: 50,
        },
      },
      era1925,
      unlockedCompany.unlockedTechIds,
      unlockedCompany,
      1925
    );

    expect(boostedEngine.engineMetrics!.horsepowerPs).toBeGreaterThan(
      naEngine.engineMetrics!.horsepowerPs * 1.3
    );
    expect(boostedEngine.complianceTags).toContain('high_compression');
    expect(boostedEngine.complianceTags).toContain('supercharger');
    expect(boostedEngine.unitCostUsd).toBeGreaterThan(naEngine.unitCostUsd);
    expect(boostedEngine.weightKg).toBeGreaterThan(naEngine.weightKg);
  });
});
