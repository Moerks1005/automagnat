import { describe, expect, it } from 'vitest';
import {
  SKILLS,
  STAFF_DEPARTMENTS,
  STAFF_TIER_CONFIGS,
  STATIC_DATASET,
  type StaffTier,
} from '../../src/data/index';
import {
  FACTORY_TIERS,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  getTierUpgradeOffer,
  type FactoryShifts,
} from '../../src/engine/factoryTiers';
import { createInitialGameState } from '../../src/engine/initGame';
import {
  NO_CAR_FINANCE,
  getCarFinance,
  isFinanceModeAvailable,
} from '../../src/engine/modules/carFinance';
import { computeFairValuePriceUsd } from '../../src/engine/modules/carValue';
import { TECH_LEAD_YEARS, sanitizeSkillPlan } from '../../src/engine/modules/researchPlan';
import { isInProduction } from '../../src/engine/modules/rd';
import {
  MIN_EXPORT_PROFIT_RATIO,
  computeExportProfitRatio,
} from '../../src/engine/modules/shipping';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';

interface BotRunSummary {
  name: string;
  region: string;
  status: 'bankruptcy' | 'victory_1935' | 'incomplete';
  endQuarter: number;
  endDate: string;
  endingCashUsd: number;
  minCashUsd: number;
  peakCashUsd: number;
  lossQuarters: number;
  insolvencyQuartersHit: number;
  totalUnitsSold: number;
  totalRevenueUsd: number;
  finalMarketSharePct: number;
  totalLicenseIncomeUsd: number;
  totalPenaltiesAndRecallsUsd: number;
  recallCount: number;
  scandalCount: number;
  bannedAlertsCount: number;
  penalizedAlertsCount: number;
  debtUsd: number;
}

function summarizeRun(
  name: string,
  region: string,
  finalState: GameState,
  reports: QuarterReport[],
  insolvencyQuartersHit: number
): BotRunSummary {
  const lastReport = reports[reports.length - 1];
  const minCashUsd = Math.min(...reports.map((r) => r.financialSummary.endingCashUsd));
  const peakCashUsd = Math.max(...reports.map((r) => r.financialSummary.endingCashUsd));
  const lossQuarters = reports.filter((r) => r.financialSummary.netProfitUsd < 0).length;
  const totalLicenseIncomeUsd = reports.reduce(
    (s, r) => s + r.financialSummary.licenseNetUsd,
    0
  );
  const totalPenaltiesAndRecallsUsd = reports.reduce(
    (s, r) => s + r.financialSummary.penaltiesAndRecallsUsd,
    0
  );
  const allRiskLogs = reports.flatMap((r) => r.recallAndScandalEvents);
  const recallCount = allRiskLogs.filter((l) => l.includes('Rückrufaktion')).length;
  const scandalCount = allRiskLogs.filter((l) => l.includes('SKANDAL')).length;
  const bannedAlertsCount = reports.reduce(
    (s, r) => s + r.regulatoryAlerts.filter((a) => a.status === 'banned').length,
    0
  );
  const penalizedAlertsCount = reports.reduce(
    (s, r) => s + r.regulatoryAlerts.filter((a) => a.status === 'penalized').length,
    0
  );
  const debtUsd = finalState.playerCompany.loans.reduce((s, l) => s + l.remainingUsd, 0);

  return {
    name,
    region,
    status: finalState.gameOver?.status ?? 'incomplete',
    endQuarter: finalState.gameOver?.quarterIndex ?? reports.length,
    endDate: lastReport ? `${lastReport.date.year} Q${lastReport.date.quarter}` : '1900 Q1',
    endingCashUsd: finalState.playerCompany.cashUsd,
    minCashUsd,
    peakCashUsd,
    lossQuarters,
    insolvencyQuartersHit,
    totalUnitsSold: finalState.playerCompany.totalUnitsSold,
    totalRevenueUsd: finalState.playerCompany.totalRevenueUsd,
    finalMarketSharePct: lastReport?.globalMarketSharePct ?? 0,
    totalLicenseIncomeUsd,
    totalPenaltiesAndRecallsUsd,
    recallCount,
    scandalCount,
    bannedAlertsCount,
    penalizedAlertsCount,
    debtUsd,
  };
}

/**
 * Bot 1: Naive Clicker
 * Develops 1 starter car in Q1 and then clicks "Next Quarter" for 144 quarters
 * without price cuts, facelifts, new models, or crisis adjustments.
 */
function runNaiveClickerBot(homeRegionId: string, seed = 1001): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'Naive Clicker Motors',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let assignedModel = false;
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];

    if (q === 0) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Basis-Motor 1900',
          type: 'engine',
          engineSpec: {
            cylinders: 2,
            layout: 'inline',
            boreMm: 82,
            strokeMm: 95,
            displacementCc: 1003,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 45,
            durabilityFocus: 50,
            costFocus: 50,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Basis-Getriebe 1900',
          type: 'transmission',
          transmissionSpec: { gears: 2, shiftType: 'sliding_mesh', ratioFocus: 50 },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Basis-Chassis 1900',
          type: 'chassis',
          chassisSpec: {
            frameType: 'wood_ladder',
            wheelbaseMm: 2300,
            suspensionType: 'leaf_solid',
            brakeType: 'rear_mechanical',
            ruggednessFocus: 50,
          },
        },
      });
    }

    const eng = state.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
    const trans = state.playerCompany.components.find(
      (c) => c.type === 'transmission' && c.status === 'ready'
    );
    const chas = state.playerCompany.components.find(
      (c) => c.type === 'chassis' && c.status === 'ready'
    );

    if (eng && trans && chas && state.playerCompany.models.length === 0) {
      cmds.push({
        type: 'startModelDesign',
        payload: {
          name: 'Einheits-Phaeton 1900',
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
          initialPriceUsd: 980,
          enabledRegionIds: [homeRegionId],
        },
      });
    }

    const readyModel = state.playerCompany.models.find((m) => m.status === 'active');
    if (readyModel && !assignedModel) {
      assignedModel = true;
      const fac = state.playerCompany.factories[0];
      cmds.push({
        type: 'assignFactoryModel',
        payload: { factoryId: fac.id, modelId: readyModel.id },
      });
      cmds.push({
        type: 'setFactoryProduction',
        payload: { factoryId: fac.id, targetUnits: 60 },
      });
    }

    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('naiveClickerBot', homeRegionId, state, reports, insolvencyHits);
}

/**
 * Bot 2: Reckless Overexpander
 * Takes early loans, immediately builds an expensive batch_line in 1900 (and assembly_line
 * if still alive in 1913), and produces at maximum factory capacity ignoring demand & inventory.
 */
function runRecklessOverexpanderBot(homeRegionId: string, seed = 1002): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'Overexpander MegaWorks',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let builtAssembly = false;
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];

    if (q === 0) {
      cmds.push({
        type: 'takeLoan',
        payload: { loanType: 'bank_loan', principalUsd: 120000, termQuarters: 12 },
      });
      cmds.push({
        type: 'setBudgets',
        payload: { rdBudgetUsd: 9500, marketingBudgetUsd: 5500, marketingFocus: 'prestige' },
      });
      cmds.push({
        type: 'buildFactory',
        payload: { regionId: homeRegionId, name: 'Überkapazitäts-Werk II', tier: 'workshop' },
      });
      cmds.push({
        type: 'buildFactory',
        payload: { regionId: homeRegionId, name: 'Überkapazitäts-Werk III', tier: 'workshop' },
      });
      cmds.push({
        type: 'buySupplierComponent',
        payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: { name: 'Reckless Motor 4Z', type: 'engine' },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: { name: 'Reckless Trans 3G', type: 'transmission' },
      });
    }

    if (state.date.year >= 1913 && !builtAssembly) {
      builtAssembly = true;
      cmds.push({
        type: 'takeLoan',
        payload: { loanType: 'bank_loan', principalUsd: 180000, termQuarters: 12 },
      });
      cmds.push({
        type: 'buildFactory',
        payload: { regionId: homeRegionId, name: 'Gigafactory 1913', tier: 'assembly_line' },
      });
    }

    const eng = state.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
    const trans = state.playerCompany.components.find(
      (c) => c.type === 'transmission' && c.status === 'ready'
    );
    const chas = state.playerCompany.components.find(
      (c) => c.type === 'chassis' && c.status === 'ready'
    );

    if (eng && trans && chas && state.playerCompany.models.length === 0) {
      cmds.push({
        type: 'startModelDesign',
        payload: {
          name: 'Gigant Luxury Tourer',
          bodyStyleId: 'phaeton',
          engineId: eng.id,
          transmissionId: trans.id,
          chassisId: chas.id,
          interiorLevel: 'luxury',
          bodyMaterial: 'wood_steel',
          qaLevel: 1.0,
          cutCornersActive: false,
          subsystemTechIds: [],
          supplierKitIds: [],
          initialPriceUsd: 1550,
          enabledRegionIds: [homeRegionId],
        },
      });
    }

    const activeModel = state.playerCompany.models.find((m) => m.status === 'active');
    if (activeModel) {
      for (const fac of state.playerCompany.factories) {
        if (fac.status === 'active' && fac.assignedModelId !== activeModel.id) {
          cmds.push({
            type: 'assignFactoryModel',
            payload: { factoryId: fac.id, modelId: activeModel.id },
          });
        }
        if (fac.status === 'active' && fac.targetProductionUnits < fac.capacityPerQuarter) {
          cmds.push({
            type: 'setFactoryProduction',
            payload: { factoryId: fac.id, targetUnits: fac.capacityPerQuarter },
          });
        }
      }
    }

    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('recklessOverexpanderBot', homeRegionId, state, reports, insolvencyHits);
}

/**
 * Bot 2b: Early Assembly Line Overexpander (waits until 1913, takes a loan to rush
 * assembly_line without matching demand, and produces at 1200/Q limit blindly).
 */
function runEarlyAssemblyOverexpanderBot(homeRegionId: string, seed = 1012): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'Assembly Overexpander AG',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let builtAssembly = false;
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];

    if (q === 0) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Motor 2Z',
          type: 'engine',
          engineSpec: {
            cylinders: 2,
            layout: 'inline',
            boreMm: 74,
            strokeMm: 102,
            displacementCc: 877,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 38,
            durabilityFocus: 62,
            costFocus: 72,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Trans 3G',
          type: 'transmission',
          transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
        },
      });
      cmds.push({
        type: 'buySupplierComponent',
        payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
      });
    }

    const eng = state.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
    const trans = state.playerCompany.components.find(
      (c) => c.type === 'transmission' && c.status === 'ready'
    );
    const chas = state.playerCompany.components.find(
      (c) => c.type === 'chassis' && c.status === 'ready'
    );

    if (eng && trans && chas && state.playerCompany.models.length === 0) {
      cmds.push({
        type: 'startModelDesign',
        payload: {
          name: 'MassCar 1900',
          bodyStyleId: 'phaeton',
          engineId: eng.id,
          transmissionId: trans.id,
          chassisId: chas.id,
          interiorLevel: 'basic',
          bodyMaterial: 'wood_steel',
          qaLevel: 1.0,
          cutCornersActive: false,
          subsystemTechIds: [],
          supplierKitIds: [],
          initialPriceUsd: 780,
          enabledRegionIds: [homeRegionId],
        },
      });
    }

    const activeModel = state.playerCompany.models.find((m) => m.status === 'active');
    if (
      activeModel &&
      activeModel.ageQuarters >= 9 &&
      !state.playerCompany.models.some((m) => m.status === 'facelift')
    ) {
      cmds.push({ type: 'startFacelift', payload: { modelId: activeModel.id } });
    }

    if (state.date.year >= 1913 && !builtAssembly) {
      builtAssembly = true;
      cmds.push({
        type: 'takeLoan',
        payload: { loanType: 'bank_loan', principalUsd: 160000, termQuarters: 12 },
      });
      cmds.push({
        type: 'buildFactory',
        payload: { regionId: homeRegionId, name: 'Early Assembly Line', tier: 'assembly_line' },
      });
    }

    if (activeModel) {
      for (const fac of state.playerCompany.factories) {
        if (fac.status !== 'active') continue;
        if (fac.assignedModelId !== activeModel.id) {
          cmds.push({
            type: 'assignFactoryModel',
            payload: { factoryId: fac.id, modelId: activeModel.id },
          });
        }
        cmds.push({
          type: 'setFactoryProduction',
          payload: { factoryId: fac.id, targetUnits: fac.capacityPerQuarter },
        });
      }
    }

    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('earlyAssemblyOverexpanderBot', homeRegionId, state, reports, insolvencyHits);
}

/**
 * Bot 3: Regulation & Quality Ignorer
 * Builds a thirsty big-bore engine (>105 mm, 4 cyl), exports to UK & US,
 * keeps ignoring 1910/1920/1922/1931 regulations (no compliance tech, no safety glass),
 * and cuts corners on quality (cutCornersActive = true, qaLevel = 0.6).
 * Refreshes chassis/body name around 1907 so it stays in market long enough to eat
 * 1910 RAC taxes AND 1920/1922 bans AND multiple recalls.
 * Buyers shun the thirsty, shoddy car from the start, so rich backers keep the company alive until
 * the laws come into force.
 */
function runRegulationIgnorerBot(homeRegionId: string, seed = 1003): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'Shortcut & BigBore Co.',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  state.playerCompany.cashUsd += 600000;
  const reports: QuarterReport[] = [];
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];
    const { year } = state.date;

    if (q === 0) {
      cmds.push({
        type: 'takeLoan',
        payload: { loanType: 'bank_loan', principalUsd: 20000, termQuarters: 20 },
      });
      cmds.push({
        type: 'unlockSkill',
        payload: { skillId: 'skill_multi_cylinder_casting' },
      });
      cmds.push({
        type: 'setBudgets',
        payload: { rdBudgetUsd: 3500, marketingBudgetUsd: 500, marketingFocus: 'sportiness' },
      });
    }
    // The big engine needs the casting competence, which takes a few quarters to learn
    const hasCasting = state.playerCompany.unlockedSkillIds?.includes('skill_multi_cylinder_casting');
    const hasBigEngine = state.playerCompany.components.some((c) => c.name.startsWith('Durst'));
    if (hasCasting && !hasBigEngine) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Durst-Großbohrung V4 112mm',
          type: 'engine',
          engineSpec: {
            cylinders: 4,
            layout: 'inline',
            boreMm: 112,
            strokeMm: 100,
            displacementCc: 3941,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 78,
            durabilityFocus: 40,
            costFocus: 68,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Billig-Getriebe',
          type: 'transmission',
          transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
        },
      });
      cmds.push({
        type: 'buySupplierComponent',
        payload: { supplierId: 'sup_continental', offeringId: 'conti_pneumatic_1900' },
      });
    }

    const eng = state.playerCompany.components.find((c) => c.type === 'engine' && c.status === 'ready');
    const trans = state.playerCompany.components.find(
      (c) => c.type === 'transmission' && c.status === 'ready'
    );
    const chas = state.playerCompany.components.find(
      (c) => c.type === 'chassis' && c.status === 'ready'
    );

    const activeModel = state.playerCompany.models.find((m) => m.status === 'active');
    const modelInRd = state.playerCompany.models.some(
      (m) => m.status === 'in_rd' || m.status === 'facelift'
    );

    if (eng && trans && chas && !modelInRd) {
      if (state.playerCompany.models.length === 0) {
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: 'Colossus CutCorner',
            bodyStyleId: 'phaeton',
            engineId: eng.id,
            transmissionId: trans.id,
            chassisId: chas.id,
            interiorLevel: 'basic',
            bodyMaterial: 'wood_steel',
            qaLevel: 0.72,
            cutCornersActive: true,
            subsystemTechIds: [],
            supplierKitIds: [],
            initialPriceUsd: 820,
            enabledRegionIds: [homeRegionId, 'uk_ireland', 'us_northeast', 'france_benelux'],
          },
        });
      } else if (activeModel && activeModel.ageQuarters >= 9) {
        // Basic cosmetic facelift keeping the same big-bore non-compliant engine & cutCorners!
        cmds.push({
          type: 'startFacelift',
          payload: {
            modelId: activeModel.id,
            qaLevel: 0.72,
            cutCornersActive: true,
            subsystemTechIds: [],
            supplierKitIds: [],
          },
        });
      }
    }

    if (activeModel) {
      if (state.playerCompany.regionalDealerships?.[homeRegionId]?.tier === 'factory_direct') {
        cmds.push({
          type: 'setRegionalDealerTier',
          payload: { regionId: homeRegionId, tier: 'capitals' },
        });
      }
      if (state.playerCompany.regionalDealerships?.uk_ireland?.tier === 'none' && (state.playerCompany.cashUsd > 26000 || year >= 1909)) {
        cmds.push({
          type: 'setRegionalDealerTier',
          payload: { regionId: 'uk_ireland', tier: 'capitals' },
        });
      }
      const fac = state.playerCompany.factories[0];
      if (fac.status === 'active' && fac.assignedModelId !== activeModel.id) {
        cmds.push({
          type: 'assignFactoryModel',
          payload: { factoryId: fac.id, modelId: activeModel.id },
        });
      }
      if (fac.status === 'active') {
        let stock = 0;
        for (const rInv of Object.values(state.playerCompany.regionalInventory)) {
          stock += rInv[activeModel.id] ?? 0;
        }
        const target = Math.max(15, Math.min(60, 55 - Math.floor(stock / 2)));
        cmds.push({
          type: 'setFactoryProduction',
          payload: { factoryId: fac.id, targetUnits: target },
        });
        const hasUkDealer = state.playerCompany.regionalDealerships?.uk_ireland?.tier !== 'none';
        cmds.push({
          type: 'setExportAllocations',
          payload: {
            factoryId: fac.id,
            allocations: hasUkDealer
              ? { [homeRegionId]: 65, uk_ireland: 35 }
              : { [homeRegionId]: 100 },
          },
        });
      }
      if (state.playerCompany.rdBudgetUsd > 500) {
        // Ignorer trims R&D once car is launched instead of researching compliance tech
        cmds.push({
          type: 'setBudgets',
          payload: { rdBudgetUsd: 500, marketingBudgetUsd: 500, marketingFocus: 'sportiness' },
        });
      }
    }

    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('regulationIgnorerBot', homeRegionId, state, reports, insolvencyHits);
}

/**
 * Bot 4: Strategic Mass Market
 * Starts lean (1 small component + supplier chassis), uses platform sharing,
 * adjusts pricing to regional GDP & costs, facelifts before aging/regulations,
 * upgrades to batch_line/assembly_line only with healthy utilization & cash buffer,
 * and throttles production/budgets during WW1 (1914) and Great Depression (1929).
 */
function queueStrategicSkillAndStaffCommands(
  player: GameState['playerCompany'],
  year: number,
  cmds: PlayerCommand[],
  cashReserveUsd: number,
  inCrisis: boolean,
  strategy: 'mass' | 'luxury' = 'mass'
): void {
  const currentTiers = player.staffTiers ?? {
    powertrain_eng: 1,
    body_design: 1,
    production_craft: 1,
    testing_qa: 1,
  };

  // In a severe crisis with limited cash, trim one Tier-4 department back to Tier 3
  if (inCrisis && player.cashUsd < 120000) {
    for (const dept of STAFF_DEPARTMENTS) {
      if ((currentTiers[dept.id] ?? 1) === 4) {
        cmds.push({
          type: 'setDepartmentStaffTier',
          payload: { departmentId: dept.id, tier: 3 },
        });
        break;
      }
    }
    return;
  }

  if (inCrisis || player.cashUsd < cashReserveUsd) return;

  // Unlock up to 1 affordable skill per quarter, tailored to company strategy
  const massPriorityOrder = [
    'skill_apprenticeship_program',
    'skill_handcraft_jigs',
    'skill_multi_cylinder_casting',
    'skill_coachbuilding_craft',
    'skill_test_track_proving',
    'skill_interchangeable_parts',
    'skill_engineering_bureau',
    'skill_precision_valvetrain',
    'skill_stamping_presses',
    'skill_flow_assembly',
    'skill_quality_assurance_lab',
    'skill_industrial_academy',
    'skill_modern_tolerance_control',
    'skill_chassis_metallurgy',
    'skill_bespoke_luxury',
    'skill_precision_lacquer',
    'skill_six_cylinder_balancing',
    'skill_high_rev_metallurgy',
    'skill_four_wheel_dynamics',
    'skill_synchro_drivetrain',
    'skill_wind_tunnel_unibody',
  ];

  const luxuryPriorityOrder = [
    'skill_coachbuilding_craft',
    'skill_apprenticeship_program',
    'skill_multi_cylinder_casting',
    'skill_bespoke_luxury',
    'skill_six_cylinder_balancing',
    'skill_chassis_metallurgy',
    'skill_handcraft_jigs',
    'skill_engineering_bureau',
    'skill_precision_lacquer',
    'skill_test_track_proving',
    'skill_precision_valvetrain',
    'skill_high_rev_metallurgy',
    'skill_four_wheel_dynamics',
    'skill_quality_assurance_lab',
    'skill_industrial_academy',
    'skill_synchro_drivetrain',
    'skill_wind_tunnel_unibody',
  ];

  const priorityOrder = strategy === 'luxury' ? luxuryPriorityOrder : massPriorityOrder;

  const queued = player.skillQueue ?? [];
  const candidates = SKILLS.filter((s) => {
    if (queued.includes(s.id)) return false;
    if (strategy === 'luxury' && s.id === 'skill_flow_assembly') return false;
    if (sanitizeSkillPlan([s.id], player.unlockedSkillIds ?? [], year).length === 0) return false;
    // Paid in instalments, but the savings for a bigger plant come first
    return player.cashUsd >= Math.max(cashReserveUsd, s.tier === 1 ? 40000 : 75000);
  }).sort((a, b) => {
    const ia = priorityOrder.indexOf(a.id);
    const ib = priorityOrder.indexOf(b.id);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  // Keeps the learning plan filled, so that training never stands still in a crisis
  for (const skill of candidates.slice(0, Math.max(0, 3 - queued.length))) {
    cmds.push({ type: 'unlockSkill', payload: { skillId: skill.id } });
  }

  // Upgrade staff tier gradually when cash, profit & era comfortably support higher recurring wages
  for (const dept of STAFF_DEPARTMENTS) {
    const cur = (currentTiers[dept.id] ?? 1) as StaffTier;
    const next = (cur + 1) as StaffTier;
    if (next > 4) continue;
    const cfg = STAFF_TIER_CONFIGS[next];
    if (cfg.requiredSkillId && !(player.unlockedSkillIds ?? []).includes(cfg.requiredSkillId)) continue;
    const tierEligible =
      next === 2
        ? player.cashUsd >= Math.max(cashReserveUsd, 48000)
        : next === 3
          ? year >= 1912 && player.cashUsd >= 175000 && player.lastQuarterProfitUsd > 0
          : year >= 1924 && player.cashUsd >= 450000 && player.lastQuarterProfitUsd > 8000;
    if (tierEligible) {
      cmds.push({
        type: 'setDepartmentStaffTier',
        payload: { departmentId: dept.id, tier: next },
      });
      break;
    }
  }
}

/** A sensible owner settles with the workers and lets a bank finance the buyers */
function queueWorkforceAndCreditCommands(state: GameState, cmds: PlayerCommand[]): void {
  const player = state.playerCompany;
  if (player.wageDemand) {
    cmds.push({ type: 'answerWageDemand', payload: { answer: 'accept' } });
  }
  if (getCarFinance(player).mode === 'none' && isFinanceModeAvailable('bank', state.date.year)) {
    cmds.push({ type: 'setCarFinance', payload: { ...NO_CAR_FINANCE, mode: 'bank' } });
  }
}

function queueStrategicDealerCommands(
  player: GameState['playerCompany'],
  homeRegionId: string,
  year: number,
  cmds: PlayerCommand[],
  inCrisis: boolean,
  strategy: 'mass' | 'luxury'
): void {
  const homeNet = player.regionalDealerships?.[homeRegionId];
  const hasAssembly = player.factories.some((f) => f.tier === 'assembly_line' && f.status === 'active');
  const hasBatch = player.factories.some((f) => f.tier === 'batch_line' && f.status === 'active');

  if (!inCrisis) {
    const hasActiveModel = player.models.some((m) => m.status === 'active');
    if (hasActiveModel && (!homeNet || homeNet.tier === 'factory_direct' || homeNet.tier === 'none') && player.cashUsd > 15000) {
      cmds.push({
        type: 'setRegionalDealerTier',
        payload: { regionId: homeRegionId, tier: 'capitals' },
      });
    } else if (
      homeNet?.tier === 'capitals' &&
      (hasBatch || hasAssembly) &&
      player.cashUsd > 110000
    ) {
      cmds.push({
        type: 'setRegionalDealerTier',
        payload: { regionId: homeRegionId, tier: 'major_cities' },
      });
    } else if (
      strategy === 'mass' &&
      homeNet?.tier === 'major_cities' &&
      hasAssembly &&
      year >= 1916 &&
      player.cashUsd > 360000
    ) {
      cmds.push({
        type: 'setRegionalDealerTier',
        payload: { regionId: homeRegionId, tier: 'small_towns' },
      });
    }

    // Build awareness in home region once model is active
    const homeAwareness = player.regionalBrandAwareness?.[homeRegionId] ?? 0;
    const hasHomeCamp = (player.regionalBrandCampaigns ?? []).some(
      (c) => c.regionId === homeRegionId && c.quartersRemaining > 0
    );
    if (hasActiveModel && homeAwareness < 55 && !hasHomeCamp && player.cashUsd > 45000) {
      cmds.push({
        type: 'startRegionalBrandCampaign',
        payload: {
          regionId: homeRegionId,
          focus: 'awareness',
          quarterlyBudgetUsd: 1400,
          durationQuarters: 2,
        },
      });
    }

    // Upgrade home service workshops to reduce warranty repair costs and boost reliability image
    const maxServiceLevel = strategy === 'luxury' ? 2 : 1;
    if (
      homeNet &&
      homeNet.tier !== 'none' &&
      homeNet.tier !== 'factory_direct' &&
      homeNet.serviceLevel < maxServiceLevel &&
      player.cashUsd > (homeNet.serviceLevel === 0 ? 150000 : 280000)
    ) {
      cmds.push({
        type: 'setRegionalServiceLevel',
        payload: {
          regionId: homeRegionId,
          serviceLevel: (homeNet.serviceLevel + 1) as 1 | 2,
        },
      });
    }

    // Expand into key export markets once profitable
    const exportTargets =
      strategy === 'luxury'
        ? ['us_northeast', 'uk_ireland', 'central_europe', 'france_benelux']
        : homeRegionId.startsWith('us_')
          ? ['us_northeast', 'us_west_south', 'uk_ireland']
          : ['france_benelux', 'uk_ireland', 'us_northeast'];
    for (const rId of exportTargets) {
      if (rId === homeRegionId) continue;
      const net = player.regionalDealerships?.[rId];
      if ((!net || net.tier === 'none') && player.cashUsd > (strategy === 'mass' ? 60000 : 180000)) {
        cmds.push({
          type: 'setRegionalDealerTier',
          payload: { regionId: rId, tier: 'capitals' },
        });
        break;
      } else if (
        strategy === 'mass' &&
        net?.tier === 'capitals' &&
        hasAssembly &&
        player.cashUsd > 450000
      ) {
        cmds.push({
          type: 'setRegionalDealerTier',
          payload: { regionId: rId, tier: 'major_cities' },
        });
        break;
      }
    }
  } else if (player.cashUsd < 140000) {
    // During severe macro crises, trim oversized dealerships to preserve cash
    let trimmed = false;
    for (const [rId, net] of Object.entries(player.regionalDealerships ?? {})) {
      if (rId === homeRegionId) continue;
      if (net.tier === 'major_cities' || net.tier === 'small_towns') {
        cmds.push({
          type: 'setRegionalDealerTier',
          payload: { regionId: rId, tier: 'capitals' },
        });
        trimmed = true;
        break;
      }
    }
    if (!trimmed && homeNet?.tier === 'small_towns' && player.cashUsd < 75000) {
      cmds.push({
        type: 'setRegionalDealerTier',
        payload: { regionId: homeRegionId, tier: 'major_cities' },
      });
    }
  }

  // Luxury strategy uses +1 year voluntary warranty when cash healthy
  if (strategy === 'luxury') {
    const desiredPol = !inCrisis && player.cashUsd > 90000 ? 'extended_1y' : 'statutory';
    if ((player.warrantyPolicy ?? 'statutory') !== desiredPol) {
      cmds.push({ type: 'setWarrantyPolicy', payload: { policy: desiredPol } });
    }
  }
}

function runStrategicMassMarketBot(homeRegionId: string, seed = 1004): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'VolksMobil Strategie AG',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let modelSerial = 0;
  let componentRefreshYear = 1900;
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];
    const { year } = state.date;
    const player = state.playerCompany;
    const homeMacro = state.regionStates[homeRegionId].macro;

    const avgDemandMult =
      Object.values(state.regionStates).reduce((s, r) => s + r.effectiveDemandMultiplier, 0) /
      Math.max(1, Object.keys(state.regionStates).length);
    const homeDemandMult = state.regionStates[homeRegionId].effectiveDemandMultiplier;
    const inCrisis = homeDemandMult < 0.78 || avgDemandMult < 0.78;

    // 1. Resolve Board Events prudently (never spend cash we don't comfortably hold)
    for (const evt of state.pendingBoardEvents) {
      const nonRisky = evt.choices
        .filter((c) => !c.isRisky)
        .sort((a, b) => (b.immediateCashDeltaUsd ?? 0) - (a.immediateCashDeltaUsd ?? 0));
      const affordable = evt.choices.find(
        (c) => !c.isRisky && player.cashUsd + (c.immediateCashDeltaUsd ?? 0) >= 35000
      );
      const safeChoice = affordable ?? nonRisky[0] ?? evt.choices[0];
      if (safeChoice) {
        cmds.push({
          type: 'resolveBoardEvent',
          payload: { eventId: evt.id, choiceId: safeChoice.id },
        });
      }
    }

    queueStrategicSkillAndStaffCommands(player, year, cmds, 38000, inCrisis);
    queueStrategicDealerCommands(player, homeRegionId, year, cmds, inCrisis, 'mass');

    // Prudent working-capital credit line during deep macro crises to avoid punitive overdrafts
    if (((inCrisis && player.cashUsd < 95000) || player.cashUsd < 32000) && player.loans.length < 2 && year >= 1903) {
      cmds.push({
        type: 'takeLoan',
        payload: { loanType: 'bank_loan', principalUsd: 120000, termQuarters: 16 },
      });
    }

    // 2. Dynamic R&D and Marketing budget management (boost R&D during facelift so downtime is 1-2 Q)
    const hasFacelift = player.models.some((m) => m.status === 'facelift');
    const hasDevelopment =
      player.components.some((c) => c.status === 'in_rd') ||
      player.models.some((m) => m.status === 'in_rd' || m.status === 'facelift');
    // Research runs for years, so a small company keeps it on a low flame
    const activeTechOrRd = Boolean(player.activeTechProject) || hasDevelopment;

    let targetRd = hasFacelift
      ? player.cashUsd > 90000
        ? 14000
        : 6500
      : hasDevelopment
        ? player.cashUsd > 140000
          ? 9500
          : 4800
        : player.activeTechProject
          ? 2200
          : 1200;
    const lastRevenueUsd = player.models.reduce((sum, m) => sum + m.lastQuarterRevenueUsd, 0);
    let targetMkt = Math.max(1500, Math.round(lastRevenueUsd * 0.03));
    if (inCrisis || player.cashUsd < 35000) {
      targetRd = hasFacelift ? 4000 : activeTechOrRd ? 2200 : 0;
      targetMkt = player.cashUsd < 25000 ? 400 : 900;
    }
    if (targetRd !== player.rdBudgetUsd || targetMkt !== player.marketingBudgetUsd) {
      cmds.push({
        type: 'setBudgets',
        payload: {
          rdBudgetUsd: targetRd,
          marketingBudgetUsd: targetMkt,
          marketingFocus: 'reliability',
        },
      });
    }

    // 3. Initial lean setup: 1 small engine + 1 cheap 3-spd trans + supplier chassis
    if (q === 0) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Spar-Motor 2Z',
          type: 'engine',
          engineSpec: {
            cylinders: 2,
            layout: 'inline',
            boreMm: 74,
            strokeMm: 102,
            displacementCc: 877,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 38,
            durabilityFocus: 62,
            costFocus: 72,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Volks-Getriebe 3G',
          type: 'transmission',
          transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 50 },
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

    // 4. Key compliance & mass-market tech research priority
    // The facelift comes first, so research pauses (progress is kept)
    if (hasFacelift && player.activeTechProject) {
      cmds.push({ type: 'setTechQueue', payload: { techIds: [] } });
    }
    if (year >= 1901 && !player.activeTechProject && !hasFacelift) {
      const priorityTechs = [
        'tech_magneto_ignition',
        'tech_water_cooling',
        'tech_electric_headlights',
        'tech_safety_glass',
        'tech_all_steel_body',
        'tech_four_wheel_brakes',
        'tech_assembly_line_methods',
        'tech_ohv_valvetrain',
        'tech_electric_starter',
      ];
      for (const tId of priorityTechs) {
        const def = STATIC_DATASET.technologies.find((t) => t.id === tId);
        if (
          def &&
          def.historicalYear - 3 <= year &&
          !player.unlockedTechIds.includes(tId) &&
          def.prerequisites.every((p) => player.unlockedTechIds.includes(p))
        ) {
          const blocked = state.patents.some(
            (p) =>
              p.techId === tId &&
              p.ownerCompanyId !== player.id &&
              p.expiresQuarter > state.date.totalQuartersElapsed &&
              p.policy === 'exclusive'
          );
          if (!blocked) {
            cmds.push({ type: 'startTechResearch', payload: { techId: tId } });
            break;
          }
        }
      }
    }

    // License compliance techs if patented openly by AI
    for (const reqTech of ['tech_electric_headlights', 'tech_safety_glass', 'tech_four_wheel_brakes']) {
      if (!player.unlockedTechIds.includes(reqTech)) {
        const openPat = state.patents.find(
          (p) =>
            p.techId === reqTech &&
            p.ownerCompanyId !== player.id &&
            p.expiresQuarter > state.date.totalQuartersElapsed &&
            p.policy !== 'exclusive' &&
            p.royaltyPerUnitUsd <= 45
        );
        if (openPat && player.cashUsd > 45000) {
          cmds.push({ type: 'licensePatent', payload: { techId: reqTech } });
        }
      }
    }

    // 5. Periodic component modernization (every ~8 years when cash healthy)
    const inRdComp = player.components.some((c) => c.status === 'in_rd');
    if (!inRdComp && year - componentRefreshYear >= 8 && player.cashUsd > 65000 && !inCrisis) {
      componentRefreshYear = year;
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: `Spar-Motor ${year}`,
          type: 'engine',
          engineSpec: {
            cylinders: year >= 1910 ? 4 : 2,
            layout: 'inline',
            boreMm: 70,
            strokeMm: 108,
            displacementCc: year >= 1910 ? 1662 : 831,
            valvetrain: player.unlockedTechIds.includes('tech_ohv_valvetrain') ? 'ohv' : 'sv',
            cooling: 'water',
            ignition: year >= 1915 ? 'battery_coil' : 'magneto',
            hasElectricStarter: player.unlockedTechIds.includes('tech_electric_starter') || year >= 1916,
            powerFocus: 44,
            durabilityFocus: 68,
            costFocus: 70,
          },
        },
      });
      if (player.unlockedTechIds.includes('tech_sliding_mesh_3spd') && year <= 1915) {
        cmds.push({
          type: 'startComponentRd',
          payload: {
            name: `Volks-Getriebe 3G ${year}`,
            type: 'transmission',
            transmissionSpec: {
              gears: 3,
              shiftType: 'sliding_mesh',
              ratioFocus: 52,
              torqueRatingNm: 155,
              driveType: player.unlockedTechIds.includes('tech_shaft_drive') ? 'shaft_rwd' : 'chain',
            },
          },
        });
      }
      if (year >= 1924) {
        cmds.push({
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_continental',
            offeringId: 'conti_balloon_chassis_1924',
            customName: `Conti Ballon ${year}`,
          },
        });
      }
    }

    if (
      year >= 1906 &&
      player.cashUsd > 25000 &&
      !player.components.some((c) => c.type === 'transmission' && (c.transmissionSpec?.gears ?? 2) >= 3)
    ) {
      const modernTransSup = STATIC_DATASET.suppliers.find(
        (s) =>
          s.foundedYear <= year &&
          s.catalogOfferings.some(
            (o) => o.componentType === 'transmission' && o.availableFromYear <= year
          )
      );
      const modernTransOff = modernTransSup?.catalogOfferings.find(
        (o) => o.componentType === 'transmission' && o.availableFromYear <= year
      );
      if (modernTransSup && modernTransOff) {
        cmds.push({
          type: 'buySupplierComponent',
          payload: {
            supplierId: modernTransSup.id,
            offeringId: modernTransOff.offeringId,
            customName: `Modern-Getriebe ${year}`,
          },
        });
      }
    }

    const readyEngines = player.components
      .filter((c) => c.type === 'engine' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter);
    const readyTrans = player.components
      .filter((c) => c.type === 'transmission' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter);
    const readyChassis = player.components
      .filter((c) => c.type === 'chassis' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter);

    const latestEng = readyEngines[0];
    const latestTrans = readyTrans[0];
    const latestChas = readyChassis[0];

    const availableTechSubsystems = player.unlockedTechIds.filter((tId) =>
      [
        'tech_pneumatic_cord_tires',
        'tech_electric_headlights',
        'tech_bumpers_wipers',
        'tech_balloon_tires',
        'tech_safety_glass',
        'tech_streamline_aero',
      ].includes(tId)
    );
    const bodyMaterial = player.unlockedTechIds.includes('tech_all_steel_body')
      ? 'all_steel'
      : 'wood_steel';

    const activeModels = player.models.filter(isInProduction);
    const modelInRd = player.models.some((m) => m.status === 'in_rd' || m.status === 'facelift');

    // Launch Model 1 & Model 2 (using platform sharing!)
    const enabledRegions = STATIC_DATASET.regions
      .filter((r) => r.id === homeRegionId || (player.dealerPresence[r.id] ?? 0) >= 0.08)
      .map((r) => r.id);

    if (latestEng && latestTrans && latestChas && !modelInRd) {
      if (player.models.length === 0) {
        modelSerial += 1;
        const bodyId = year >= 1912 ? 'sedan' : 'phaeton';
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: `VolksWagen M${modelSerial}`,
            bodyStyleId: bodyId,
            engineId: latestEng.id,
            transmissionId: latestTrans.id,
            chassisId: latestChas.id,
            interiorLevel: 'basic',
            bodyMaterial,
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: availableTechSubsystems,
            supplierKitIds: [],
            initialPriceUsd: Math.round(homeMacro.gdpPerCapitaUsd * 0.24),
            enabledRegionIds: enabledRegions,
          },
        });
      } else if (
        activeModels.length === 1 &&
        year >= 1906 &&
        player.cashUsd > 75000 &&
        !inCrisis
      ) {
        // Platform-shared second model so factory never goes completely dark during facelift
        const base = activeModels[0];
        modelSerial += 1;
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: `VolksTransporter M${modelSerial}`,
            bodyStyleId: year >= 1914 ? 'sedan' : 'light_truck',
            engineId: base.engineId,
            transmissionId: base.transmissionId,
            chassisId: base.chassisId,
            interiorLevel: 'standard',
            bodyMaterial,
            qaLevel: 1.0,
            cutCornersActive: false,
            subsystemTechIds: availableTechSubsystems,
            supplierKitIds: [],
            initialPriceUsd: Math.round(homeMacro.gdpPerCapitaUsd * 0.28),
            enabledRegionIds: enabledRegions,
          },
        });
      } else {
        const hasActiveSedan = activeModels.some((m) => m.bodyStyleId === 'sedan');
        const legacyModel = hasActiveSedan
          ? activeModels.find((m) => m.bodyStyleId !== 'sedan')
          : undefined;
        if (legacyModel) {
          cmds.push({ type: 'discontinueModel', payload: { modelId: legacyModel.id } });
        }
        const needsFacelift = activeModels.find((m) => {
          if (m.id === legacyModel?.id) return false;
          const hasUnmet = Object.entries(m.complianceByRegion).some(
            ([rId, c]) => m.regionalSalesEnabled[rId] && c.status !== 'compliant'
          );
          const missingUnlockedSafety = availableTechSubsystems.some(
            (tId) => !m.subsystemTechIds.includes(tId)
          );
          const upcomingNeed = state.activeRegulations.some((r) => {
            if (r.status === 'announced' && r.quartersUntilEffective <= 4) {
              const def = STATIC_DATASET.regulations.find((d) => d.id === r.regulationId);
              return def?.regionIds.some((rid) => m.regionalSalesEnabled[rid]);
            }
            return false;
          });
          return m.ageQuarters >= 8 || hasUnmet || (upcomingNeed && missingUnlockedSafety);
        });

        if (needsFacelift) {
          const bodyDef = STATIC_DATASET.bodyStyles.find((b) => b.id === needsFacelift.bodyStyleId);
          const isObsolete =
            bodyDef?.obsoleteAfterYear !== undefined && year > bodyDef.obsoleteAfterYear;

          if (isObsolete || (year >= 1922 && needsFacelift.bodyStyleId === 'phaeton')) {
            // The old car keeps selling until its successor is ready
            modelSerial += 1;
            cmds.push({
              type: 'startModelDesign',
              payload: {
                name: `VolksSedan M${modelSerial}`,
                bodyStyleId: 'sedan',
                engineId: latestEng.id,
                transmissionId: latestTrans.id,
                chassisId: latestChas.id,
                interiorLevel: 'standard',
                bodyMaterial,
                qaLevel: 1.02,
                cutCornersActive: false,
                subsystemTechIds: availableTechSubsystems,
                supplierKitIds: [],
                initialPriceUsd: Math.round(homeMacro.gdpPerCapitaUsd * 0.26),
                enabledRegionIds: enabledRegions,
              },
            });
          } else {
            const extraKits: string[] = [];
            if (!player.unlockedTechIds.includes('tech_electric_headlights') && year >= 1914) {
              extraKits.push('bosch_headlights_1913');
            }
            if (!player.unlockedTechIds.includes('tech_safety_glass') && year >= 1929) {
              extraKits.push('lucas_triplex_safety_kit_1929');
            }
            cmds.push({
              type: 'startFacelift',
              payload: {
                modelId: needsFacelift.id,
                engineId: latestEng.id,
                transmissionId: latestTrans.id,
                chassisId: latestChas.id,
                bodyMaterial,
                subsystemTechIds: availableTechSubsystems,
                supplierKitIds: extraKits,
              },
            });
          }
        }
      }
    }

    // 6. Competitive pricing & export enabling per region
    for (const model of activeModels) {
      for (const region of STATIC_DATASET.regions) {
        const regState = state.regionStates[region.id];
        if (!regState) continue;
        const pres = player.dealerPresence[region.id] ?? 0;
        const isBanned = model.complianceByRegion[region.id]?.status === 'banned';
        const shouldSell =
          !isBanned &&
          (region.id === homeRegionId ||
            (pres >= 0.08 &&
              regState.totalMarketSizeUnits >= 80 &&
              // A crisis at home is no reason to leave a healthy export market
              regState.effectiveDemandMultiplier >= 0.78));

        if (model.regionalSalesEnabled[region.id] !== shouldSell) {
          cmds.push({
            type: 'toggleModelRegion',
            payload: { modelId: model.id, regionId: region.id, enabled: shouldSell },
          });
        }

        if (shouldSell) {
          const worthUsd = computeFairValuePriceUsd(
            player,
            model,
            region.id,
            state,
            STATIC_DATASET
          );
          const invAge = player.inventoryAgeQuarters[region.id]?.[model.id] ?? 0;
          let targetPrice = Math.max(
            Math.round(model.unitCostUsd * 1.15),
            Math.round(worthUsd)
          );
          if (invAge >= 2) {
            targetPrice = Math.max(Math.round(model.unitCostUsd * 1.1), Math.round(targetPrice * 0.88));
          }
          if (Math.abs((model.regionalPrices[region.id] ?? 0) - targetPrice) >= 15) {
            cmds.push({
              type: 'setModelPrice',
              payload: { modelId: model.id, regionId: region.id, priceUsd: targetPrice },
            });
          }
        }
      }
    }

    // 7. Prudent Factory Expansion
    const allFactoriesActive = player.factories.every((f) => f.status === 'active');
    const totalCapacity = player.factories.reduce((s, f) => s + f.capacityPerQuarter, 0);
    const totalLastProduced = player.factories.reduce((s, f) => s + f.lastQuarterProducedUnits, 0);
    const totalLastSold = activeModels.reduce((s, m) => s + m.lastQuarterUnitsSold, 0);
    const utilization = totalCapacity > 0 ? totalLastProduced / totalCapacity : 0;
    const hasBatch = player.factories.some((f) => f.tier === 'batch_line');
    const hasAssembly = player.factories.some((f) => f.tier === 'assembly_line');

    if (allFactoriesActive && !inCrisis && activeModels.length > 0) {
      if (
        year >= 1914 &&
        !hasAssembly &&
        totalLastSold >= 220 &&
        utilization >= 0.72 &&
        player.cashUsd >=
          getTierUpgradeOffer(player.factories[0], 'assembly_line').costUsd * 1.2 + 60000
      ) {
        cmds.push({
          type: 'upgradeFactory',
          payload: { factoryId: player.factories[0].id, targetTier: 'assembly_line' },
        });
      } else if (
        year >= 1906 &&
        !hasBatch &&
        !hasAssembly &&
        totalLastSold >= 42 &&
        utilization >= 0.65 &&
        // Never on credit: the next crisis would find an empty till
        player.loans.length === 0 &&
        player.cashUsd >= FACTORY_TIERS.batch_line.buildCostUsd + 20000
      ) {
        cmds.push({
          type: 'upgradeFactory',
          payload: { factoryId: player.factories[0].id, targetTier: 'batch_line' },
        });
      } else if (totalLastSold >= totalCapacity * 0.9) {
        // Sold out: first new halls, then another shift
        const plant = player.factories[0];
        const offer = getExpansionOffer(plant);
        const nextShifts = ((plant.shifts ?? 1) + 1) as FactoryShifts;
        if (offer && player.cashUsd >= offer.costUsd * 1.3 + 15000) {
          cmds.push({ type: 'expandFactory', payload: { factoryId: plant.id } });
        } else if (
          nextShifts <= FACTORY_TIERS[plant.tier].maxShifts &&
          player.cashUsd >= computeShiftChangeCostUsd(plant, nextShifts) + 40000
        ) {
          cmds.push({
            type: 'setFactoryShifts',
            payload: { factoryId: plant.id, shifts: nextShifts },
          });
        }
      }
    }

    // 8. Production volume & export routing (fallback to an active model if primary is facelifting)
    if (activeModels.length > 0) {
      for (let idx = 0; idx < player.factories.length; idx++) {
        const fac = player.factories[idx];
        if (fac.status !== 'active') continue;
        const currentlyAssignedActive = activeModels.find((m) => m.id === fac.assignedModelId);
        const preferredPassenger = activeModels.find(
          (m) => m.bodyStyleId !== 'light_truck' && m.id !== currentlyAssignedActive?.id
        );
        const assigned =
          currentlyAssignedActive &&
          !(
            currentlyAssignedActive.bodyStyleId === 'light_truck' &&
            currentlyAssignedActive.lastQuarterUnitsSold < 15 &&
            preferredPassenger
          )
            ? currentlyAssignedActive
            : preferredPassenger ?? activeModels[idx % activeModels.length];
        if (fac.assignedModelId !== assigned.id) {
          cmds.push({
            type: 'assignFactoryModel',
            payload: { factoryId: fac.id, modelId: assigned.id },
          });
        }

        let stock = 0;
        for (const [rId, rInv] of Object.entries(player.regionalInventory)) {
          // Cars left in a market the company has pulled out of do not serve anyone
          if (assigned.regionalSalesEnabled[rId]) stock += rInv[assigned.id] ?? 0;
        }

        let targetUnits: number;
        if (assigned.lastQuarterUnitsSold === 0 && stock === 0) {
          targetUnits = Math.min(fac.capacityPerQuarter, Math.round(fac.capacityPerQuarter * 0.45));
        } else {
          const safetyMult = stock === 0 ? 1.3 : inCrisis ? 0.75 : 1.1;
          const desiredStock = Math.round(assigned.lastQuarterUnitsSold * safetyMult);
          targetUnits = Math.max(0, Math.min(fac.capacityPerQuarter, desiredStock - stock));
        }
        if (Math.abs(targetUnits - fac.targetProductionUnits) >= 2) {
          cmds.push({
            type: 'setFactoryProduction',
            payload: { factoryId: fac.id, targetUnits },
          });
        }

        const allocs: Record<string, number> = {};
        let wSum = 0;
        for (const reg of STATIC_DATASET.regions) {
          if (!assigned.regionalSalesEnabled[reg.id]) continue;
          if (assigned.complianceByRegion[reg.id]?.status === 'banned') continue;
          const pres = player.dealerPresence[reg.id] ?? 0;
          if (pres <= 0.01) continue;
          const profitRatio = computeExportProfitRatio(
            assigned,
            fac.regionId,
            reg.id,
            state,
            STATIC_DATASET
          );
          if (profitRatio < MIN_EXPORT_PROFIT_RATIO) continue;
          const mkt = state.regionStates[reg.id]?.totalMarketSizeUnits ?? 50;
          const w = (reg.id === homeRegionId ? 2.0 : 0.7) * pres * mkt;
          allocs[reg.id] = w;
          wSum += w;
        }
        if (wSum > 0) {
          const norm: Record<string, number> = {};
          for (const [rId, w] of Object.entries(allocs)) {
            const pct = Math.round((w / wSum) * 100);
            if (pct > 0) norm[rId] = pct;
          }
          if (Object.keys(norm).length > 0) {
            cmds.push({
              type: 'setExportAllocations',
              payload: { factoryId: fac.id, allocations: norm },
            });
          }
        }
      }
    }

    queueWorkforceAndCreditCommands(state, cmds);
    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('strategicMassMarketBot', homeRegionId, state, reports, insolvencyHits);
}

/**
 * Bot 5: Strategic Patent & Luxury Specialist
 * Focuses on technology research & open-license patents, high-quality 6-cyl comfort/luxury
 * models, and selective high-GDP exports without building a giant assembly line.
 */
function runStrategicPatentLuxuryBot(homeRegionId: string, seed = 1005): BotRunSummary {
  let state = createInitialGameState(
    {
      companyName: 'EdelPatente Automobilbau AG',
      homeRegionId,
      difficulty: 'realistic',
      seed,
    },
    STATIC_DATASET
  );

  const reports: QuarterReport[] = [];
  let modelSeq = 0;
  let lastEngineYear = 1900;
  const licensedSet = new Set<string>();
  let insolvencyHits = 0;

  for (let q = 0; q < 144; q++) {
    if (state.gameOver) break;
    const cmds: PlayerCommand[] = [];
    const { year } = state.date;
    const player = state.playerCompany;

    const homeDemandMult = state.regionStates[homeRegionId].effectiveDemandMultiplier;
    const inCrisis = homeDemandMult < 0.75;

    for (const evt of state.pendingBoardEvents) {
      const choice =
        evt.choices.find(
          (c) =>
            !c.isRisky &&
            player.cashUsd + (c.immediateCashDeltaUsd ?? 0) >= 28000 &&
            (c.id.includes('tech') || c.id.includes('coachbuilt') || c.id.includes('wind_tunnel'))
        ) ??
        evt.choices.find(
          (c) => !c.isRisky && player.cashUsd + (c.immediateCashDeltaUsd ?? 0) >= 28000
        ) ??
        evt.choices.find((c) => !c.isRisky && (c.immediateCashDeltaUsd ?? 0) >= 0) ??
        evt.choices.find((c) => !c.isRisky) ??
        evt.choices[0];
      if (choice) {
        cmds.push({
          type: 'resolveBoardEvent',
          payload: { eventId: evt.id, choiceId: choice.id },
        });
      }
    }

    if (q === 0) {
      cmds.push({
        type: 'unlockSkill',
        payload: { skillId: 'skill_multi_cylinder_casting' },
      });
    } else {
      queueStrategicSkillAndStaffCommands(player, year, cmds, 32000, inCrisis, 'luxury');
    }
    queueStrategicDealerCommands(player, homeRegionId, year, cmds, inCrisis, 'luxury');

    const hasFacelift = player.models.some((m) => m.status === 'facelift');
    const targetRd =
      player.cashUsd < 35000
        ? 2500
        : inCrisis && player.cashUsd < 90000
          ? hasFacelift
            ? 5000
            : 2500
          : hasFacelift
            ? 10000
            : player.cashUsd > 130000
              ? 9500
              : 6200;
    const targetMkt =
      player.cashUsd < 35000 ? 800 : inCrisis && player.cashUsd < 90000 ? 1000 : 2200;
    if (targetRd !== player.rdBudgetUsd || targetMkt !== player.marketingBudgetUsd) {
      cmds.push({
        type: 'setBudgets',
        payload: {
          rdBudgetUsd: targetRd,
          marketingBudgetUsd: targetMkt,
          marketingFocus: 'prestige',
        },
      });
    }

    if (q === 0) {
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Grand Tourer 4Z',
          type: 'engine',
          engineSpec: {
            cylinders: 4,
            layout: 'inline',
            boreMm: 72,
            strokeMm: 106,
            displacementCc: 1726,
            valvetrain: 'sv',
            cooling: 'water',
            ignition: 'magneto',
            hasElectricStarter: false,
            powerFocus: 58,
            durabilityFocus: 68,
            costFocus: 30,
          },
        },
      });
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: 'Komfort-Getriebe 3G',
          type: 'transmission',
          transmissionSpec: { gears: 3, shiftType: 'sliding_mesh', ratioFocus: 58 },
        },
      });
      cmds.push({
        type: 'buySupplierComponent',
        payload: {
          supplierId: 'sup_continental',
          offeringId: 'conti_pneumatic_1900',
          customName: 'Conti Touren-Chassis',
        },
      });
    }

    for (const pat of state.patents) {
      if (pat.ownerCompanyId === player.id && !licensedSet.has(pat.techId)) {
        licensedSet.add(pat.techId);
        const techDef = STATIC_DATASET.technologies.find((t) => t.id === pat.techId);
        const attrSum = techDef
          ? Object.values(techDef.attributeEffects).reduce((s, v) => s + (v ?? 0), 0)
          : 12;
        const attractiveRoyalty = Math.max(15, Math.min(35, Math.round(attrSum * 1.4)));
        cmds.push({
          type: 'setPatentPolicy',
          payload: {
            techId: pat.techId,
            policy: 'open_license',
            royaltyPerUnitUsd: attractiveRoyalty,
          },
        });
      }
    }

    if (year >= 1901 && !player.activeTechProject) {
      const currentQ = state.date.totalQuartersElapsed;
      const candidates = STATIC_DATASET.technologies.filter((t) => {
        if (t.historicalYear - TECH_LEAD_YEARS > year) return false;
        if (player.unlockedTechIds.includes(t.id)) return false;
        if (!t.prerequisites.every((p) => player.unlockedTechIds.includes(p))) return false;
        const exclusiveOther = state.patents.some(
          (p) =>
            p.techId === t.id &&
            p.ownerCompanyId !== player.id &&
            p.expiresQuarter > currentQ &&
            p.policy === 'exclusive'
        );
        return !exclusiveOther;
      });
      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          let sa = 0;
          let sb = 0;
          const aUnclaimed = a.patentable && !state.patents.some((p) => p.techId === a.id);
          const bUnclaimed = b.patentable && !state.patents.some((p) => p.techId === b.id);
          if (aUnclaimed) sa += 100;
          if (bUnclaimed) sb += 100;
          if (a.complianceTags.includes('electric_headlights') || a.complianceTags.includes('safety_glass'))
            sa += 60;
          if (b.complianceTags.includes('electric_headlights') || b.complianceTags.includes('safety_glass'))
            sb += 60;
          sa += (a.attributeEffects.comfort ?? 0) + (a.attributeEffects.safety ?? 0);
          sb += (b.attributeEffects.comfort ?? 0) + (b.attributeEffects.safety ?? 0);
          return sb - sa;
        });
        cmds.push({ type: 'startTechResearch', payload: { techId: candidates[0].id } });
      }
    }

    const inRdComp = player.components.some((c) => c.status === 'in_rd');
    if (!inRdComp && year >= 1908 && year - lastEngineYear >= 7 && player.cashUsd > 55000) {
      lastEngineYear = year;
      cmds.push({
        type: 'startComponentRd',
        payload: {
          name: `Prestige Six ${year}`,
          type: 'engine',
          engineSpec: {
            cylinders: 6,
            layout: 'inline',
            boreMm: 88,
            strokeMm: 120,
            displacementCc: 4379,
            valvetrain: player.unlockedTechIds.includes('tech_ohc_valvetrain')
              ? 'ohc'
              : player.unlockedTechIds.includes('tech_ohv_valvetrain')
                ? 'ohv'
                : 'sv',
            cooling: 'water',
            ignition: 'battery_coil',
            hasElectricStarter: player.unlockedTechIds.includes('tech_electric_starter') || year >= 1915,
            powerFocus: 62,
            durabilityFocus: 74,
            costFocus: 24,
          },
        },
      });
      if (year >= 1924) {
        cmds.push({
          type: 'buySupplierComponent',
          payload: {
            supplierId: 'sup_bendix',
            offeringId: year >= 1932 ? 'bendix_servo_chassis_1932' : 'bendix_4w_brake_chassis_1924',
            customName: `Bendix Luxury Chassis ${year}`,
          },
        });
      }
    }

    const readyEng = player.components
      .filter((c) => c.type === 'engine' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter)[0];
    const readyTrans = player.components
      .filter((c) => c.type === 'transmission' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter)[0];
    const readyChas = player.components
      .filter((c) => c.type === 'chassis' && c.status === 'ready')
      .sort((a, b) => b.designedQuarter - a.designedQuarter)[0];

    const subTechs = player.unlockedTechIds.filter((tId) => {
      const t = STATIC_DATASET.technologies.find((d) => d.id === tId);
      return t && (t.subsystemSlot === 'safety' || t.subsystemSlot === 'body' || t.complianceTags.length > 0);
    });
    const bodyMaterial = player.unlockedTechIds.includes('tech_all_steel_body')
      ? 'all_steel'
      : 'wood_steel';

    // The newest car first: it replaces the older one as soon as it is ready
    const activeModels = player.models.filter(isInProduction).reverse();
    for (const replaced of activeModels.slice(1)) {
      cmds.push({ type: 'discontinueModel', payload: { modelId: replaced.id } });
    }
    const modelInRd = player.models.some((m) => m.status === 'in_rd' || m.status === 'facelift');

    const luxuryRegions = ['us_northeast', 'us_midwest', 'uk_ireland', 'central_europe', 'france_benelux'];
    const enabledRegions = luxuryRegions.filter(
      (rId) => rId === homeRegionId || (player.dealerPresence[rId] ?? 0) >= 0.08
    );

    if (readyEng && readyTrans && readyChas && !modelInRd) {
      if (player.models.length === 0) {
        modelSeq += 1;
        cmds.push({
          type: 'startModelDesign',
          payload: {
            name: `EdelTourer ${modelSeq}`,
            bodyStyleId: 'touring',
            engineId: readyEng.id,
            transmissionId: readyTrans.id,
            chassisId: readyChas.id,
            interiorLevel: 'comfort',
            bodyMaterial,
            qaLevel: 1.15,
            cutCornersActive: false,
            subsystemTechIds: subTechs,
            supplierKitIds: [],
            initialPriceUsd: 1350,
            enabledRegionIds: enabledRegions,
          },
        });
      } else {
        const curModel = activeModels[0];
        const needsRefresh =
          curModel &&
          (curModel.ageQuarters >= 8 ||
            Object.entries(curModel.complianceByRegion).some(
              ([rId, c]) => curModel.regionalSalesEnabled[rId] && c.status === 'banned'
            ) ||
            (readyEng.id !== curModel.engineId && year >= 1910));

        if (curModel && needsRefresh) {
          if (year >= 1914 && curModel.bodyStyleId === 'touring') {
            modelSeq += 1;
            cmds.push({
              type: 'startModelDesign',
              payload: {
                name: `Imperator Sedan ${modelSeq}`,
                bodyStyleId: 'sedan',
                engineId: readyEng.id,
                transmissionId: readyTrans.id,
                chassisId: readyChas.id,
                interiorLevel: 'luxury',
                bodyMaterial,
                qaLevel: 1.15,
                cutCornersActive: false,
                materialQuality: 78,
                workmanshipQuality: 74,
                paintFinish: 'basic_black',
                subsystemTechIds: subTechs,
                supplierKitIds: [],
                initialPriceUsd: 1750,
                enabledRegionIds: enabledRegions,
              },
            });
          } else {
            cmds.push({
              type: 'startFacelift',
              payload: {
                modelId: curModel.id,
                engineId: readyEng.id,
                chassisId: readyChas.id,
                interiorLevel: 'luxury',
                bodyMaterial,
                materialQuality: 78,
                workmanshipQuality: 74,
                paintFinish: 'basic_black',
                subsystemTechIds: subTechs,
              },
            });
          }
        }
      }
    }

    // At most 1 batch_line when profitable (never an assembly_line)
    if (
      year >= 1912 &&
      player.factories.length === 1 &&
      player.factories[0].tier === 'workshop' &&
      player.factories[0].status === 'active' &&
      player.cashUsd > 130000 &&
      (activeModels[0]?.lastQuarterUnitsSold ?? 0) >= 42 &&
      !inCrisis
    ) {
      cmds.push({
        type: 'upgradeFactory',
        payload: { factoryId: player.factories[0].id, targetTier: 'batch_line' },
      });
    } else if (!inCrisis) {
      // Sold out: add halls to the small plant instead of turning buyers away
      const plant = player.factories[0];
      const offer = getExpansionOffer(plant);
      if (
        offer &&
        (activeModels[0]?.lastQuarterUnitsSold ?? 0) >= plant.capacityPerQuarter * 0.9 &&
        player.cashUsd >= offer.costUsd * 1.3 + 15000
      ) {
        cmds.push({ type: 'expandFactory', payload: { factoryId: plant.id } });
      }
    }

    for (const model of activeModels) {
      for (const region of STATIC_DATASET.regions) {
        const rId = region.id;
        const regState = state.regionStates[rId];
        if (!regState) continue;
        const isLuxTarget = luxuryRegions.includes(rId);
        const isBanned = model.complianceByRegion[rId]?.status === 'banned';
        const pres = player.dealerPresence[rId] ?? 0;
        const shouldSell = !isBanned && isLuxTarget && (rId === homeRegionId || pres >= 0.06);
        if (model.regionalSalesEnabled[rId] !== shouldSell) {
          cmds.push({
            type: 'toggleModelRegion',
            payload: { modelId: model.id, regionId: rId, enabled: shouldSell },
          });
        }
        if (shouldSell) {
          const worthUsd = computeFairValuePriceUsd(player, model, rId, state, STATIC_DATASET);
          const invAge = player.inventoryAgeQuarters[rId]?.[model.id] ?? 0;
          let price = Math.max(Math.round(model.unitCostUsd * 1.15), Math.round(worthUsd));
          if (invAge >= 2) {
            price = Math.max(Math.round(model.unitCostUsd * 1.15), Math.round(price * 0.9));
          }
          if (Math.abs((model.regionalPrices[rId] ?? 0) - price) >= 20) {
            cmds.push({
              type: 'setModelPrice',
              payload: { modelId: model.id, regionId: rId, priceUsd: price },
            });
          }
        }
      }
    }

    const activeModel = activeModels[0];
    const fac = player.factories[0];
    if (activeModel && fac && fac.status === 'active') {
      if (fac.assignedModelId !== activeModel.id) {
        cmds.push({
          type: 'assignFactoryModel',
          payload: { factoryId: fac.id, modelId: activeModel.id },
        });
      }
      let stock = 0;
      for (const inv of Object.values(player.regionalInventory)) {
        stock += inv[activeModel.id] ?? 0;
      }
      const rampTarget =
        stock === 0 && !inCrisis
          ? Math.max(
              activeModel.lastQuarterUnitsSold + 6,
              Math.round(activeModel.lastQuarterUnitsSold * 1.15)
            )
          : Math.round(activeModel.lastQuarterUnitsSold * (inCrisis ? 0.8 : 1.1));
      const target =
        activeModel.lastQuarterUnitsSold === 0 && stock === 0
          ? 35
          : Math.max(0, Math.min(fac.capacityPerQuarter, rampTarget - stock));
      if (Math.abs(target - fac.targetProductionUnits) >= 2) {
        cmds.push({
          type: 'setFactoryProduction',
          payload: { factoryId: fac.id, targetUnits: target },
        });
      }

      const allocs: Record<string, number> = {};
      let wSum = 0;
      for (const rId of luxuryRegions) {
        if (!activeModel.regionalSalesEnabled[rId]) continue;
        if (activeModel.complianceByRegion[rId]?.status === 'banned') continue;
        const profitRatio = computeExportProfitRatio(
          activeModel,
          fac.regionId,
          rId,
          state,
          STATIC_DATASET
        );
        if (profitRatio < MIN_EXPORT_PROFIT_RATIO) continue;
        const pres = player.dealerPresence[rId] ?? 0;
        const mkt = state.regionStates[rId]?.totalMarketSizeUnits ?? 50;
        const w = (rId === homeRegionId ? 1.8 : 0.8) * Math.max(0.08, pres) * Math.sqrt(mkt);
        allocs[rId] = w;
        wSum += w;
      }
      if (wSum > 0) {
        const norm: Record<string, number> = {};
        for (const [rId, w] of Object.entries(allocs)) {
          const pct = Math.round((w / wSum) * 100);
          if (pct > 0) norm[rId] = pct;
        }
        if (Object.keys(norm).length > 0) {
          cmds.push({
            type: 'setExportAllocations',
            payload: { factoryId: fac.id, allocations: norm },
          });
        }
      }
    }

    queueWorkforceAndCreditCommands(state, cmds);
    const res = stepQuarter(state, cmds, STATIC_DATASET);
    state = res.nextState;
    if (state.playerCompany.insolvencyQuarters > 0) insolvencyHits += 1;
    reports.push(res.report);
  }

  return summarizeRun('strategicPatentLuxuryBot', homeRegionId, state, reports, insolvencyHits);
}

describe('Automagnat Difficulty Balance Proof (realistic, 1900 Q1 - 1935 Q4)', () => {
  it('forces naiveClickerBot into bankruptcy before 1935', () => {
    const resCE = runNaiveClickerBot('central_europe');
    const resUS = runNaiveClickerBot('us_midwest');
    console.info('[BOT 1 naiveClickerBot]', JSON.stringify({ resCE, resUS }));

    expect(resCE.status).toBe('bankruptcy');
    expect(resCE.endQuarter).toBeLessThan(144);
    expect(resUS.status).toBe('bankruptcy');
    expect(resUS.endQuarter).toBeLessThan(144);
  });

  it('forces recklessOverexpanderBot into bankruptcy', () => {
    const resCE = runRecklessOverexpanderBot('central_europe');
    const resUS = runRecklessOverexpanderBot('us_midwest');
    const asmCE = runEarlyAssemblyOverexpanderBot('central_europe');
    const asmUS = runEarlyAssemblyOverexpanderBot('us_midwest');
    console.info(
      '[BOT 2 recklessOverexpanderBot]',
      JSON.stringify({ resCE, resUS, asmCE, asmUS })
    );

    expect(resCE.status).toBe('bankruptcy');
    expect(resUS.status).toBe('bankruptcy');
    expect(asmCE.status).toBe('bankruptcy');
    expect(asmUS.status).toBe('bankruptcy');
  });

  it('punishes regulationIgnorerBot with bans/penalties/recalls and leaves it bankrupt or far behind strategicMassMarketBot', () => {
    const ignorerCE = runRegulationIgnorerBot('central_europe');
    const ignorerUS = runRegulationIgnorerBot('us_midwest');
    console.info('[BOT 3 regulationIgnorerBot]', JSON.stringify({ ignorerCE, ignorerUS }));

    expect(ignorerCE.totalPenaltiesAndRecallsUsd).toBeGreaterThan(0);
    // In Europe hardly anyone buys the shoddy car, so there is nothing to recall; recalls are
    // covered by the US run below
    expect(ignorerCE.totalUnitsSold).toBeLessThan(1000);
    expect(ignorerCE.status).toBe('bankruptcy');

    expect(ignorerUS.totalPenaltiesAndRecallsUsd).toBeGreaterThan(0);
    expect(ignorerUS.recallCount).toBeGreaterThan(0);
    expect(ignorerUS.penalizedAlertsCount + ignorerUS.bannedAlertsCount).toBeGreaterThan(0);
    expect(ignorerUS.status).toBe('bankruptcy');
  });

  it('allows strategicMassMarketBot to survive through 1935 Q4 with profit & market share, while experiencing crisis loss quarters', () => {
    // Single games swing a lot with the seed, so six of them are judged together
    const runsCE = [1004, 1005, 1006, 1007, 1008, 1009].map((seed) =>
      runStrategicMassMarketBot('central_europe', seed)
    );
    const resUS = runStrategicMassMarketBot('us_midwest');
    console.info('[BOT 4 strategicMassMarketBot]', JSON.stringify({ runsCE, resUS }));

    // The small home market with customs borders all around makes Central Europe the harder start:
    // the plan works there in most games, not in every one
    const survivorsCE = runsCE.filter((run) => run.status === 'victory_1935');
    expect(survivorsCE.length).toBeGreaterThanOrEqual(4);
    for (const run of survivorsCE) {
      expect(run.endingCashUsd).toBeGreaterThan(0);
      expect(run.insolvencyQuartersHit).toBe(0);
      expect(run.lossQuarters).toBeGreaterThan(0);
    }
    // One game in seven ends below 0.3 % by chance, before and after the workforce rules (30 seeds
    // each), so the average has to clear that bar and no single game may collapse
    const sharesCE = survivorsCE.map((run) => run.finalMarketSharePct);
    expect(sharesCE.reduce((sum, share) => sum + share, 0) / sharesCE.length).toBeGreaterThan(0.3);
    expect(Math.min(...sharesCE)).toBeGreaterThan(0.2);

    expect(resUS.status).toBe('victory_1935');
    expect(resUS.endingCashUsd).toBeGreaterThan(0);
    expect(resUS.insolvencyQuartersHit).toBe(0);
    expect(resUS.finalMarketSharePct).toBeGreaterThan(1);
    expect(resUS.lossQuarters).toBeGreaterThan(0);
  }, 120_000);

  it('allows strategicPatentLuxuryBot to survive profitably through 1935 Q4 with demonstrable patent royalty income', () => {
    const resCE = runStrategicPatentLuxuryBot('central_europe');
    const resUS = runStrategicPatentLuxuryBot('us_midwest');
    console.info('[BOT 5 strategicPatentLuxuryBot]', JSON.stringify({ resCE, resUS }));

    expect(resCE.status).toBe('victory_1935');
    expect(resCE.endingCashUsd).toBeGreaterThan(0);
    expect(resCE.totalLicenseIncomeUsd).toBeGreaterThan(0);
    expect(resCE.totalUnitsSold).toBeGreaterThan(2000);

    expect(resUS.status).toBe('victory_1935');
    expect(resUS.endingCashUsd).toBeGreaterThan(0);
    expect(resUS.totalLicenseIncomeUsd).toBeGreaterThan(0);
    expect(resUS.totalUnitsSold).toBeGreaterThan(5000);
  });
});
