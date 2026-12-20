import { randomChance } from '../prng';
import type { StaticGameDataset } from '../types/dataSchemas';
import type {
  ChassisSpec,
  ComponentDesign,
  ComponentType,
  EngineSpec,
  GameState,
  TransmissionSpec,
} from '../types/gameState';

export function createSupplierComponent(
  id: string,
  supplierId: string,
  offeringId: string,
  customName: string | undefined,
  quarterIndex: number,
  dataset: StaticGameDataset,
): ComponentDesign {
  const supplier = dataset.suppliers.find((s) => s.id === supplierId);
  if (!supplier) {
    throw new Error(`Unknown supplierId: ${supplierId}`);
  }

  const offering = supplier.catalogOfferings.find((o) => o.offeringId === offeringId);
  if (!offering) {
    throw new Error(`Unknown offeringId "${offeringId}" for supplier "${supplierId}"`);
  }

  const mappedType: ComponentType =
    offering.componentType === 'subsystem_kit' ? 'chassis' : offering.componentType;

  const perf = offering.baseStats.performance ?? 16;
  const rel = offering.baseStats.reliability ?? 16;
  const safety = offering.baseStats.safety ?? 10;

  let engineSpec: EngineSpec | undefined;
  let transmissionSpec: TransmissionSpec | undefined;
  let chassisSpec: ChassisSpec | undefined;
  let weightKg = 100;
  let racHorsepower = 0;

  if (mappedType === 'engine') {
    const cylinders: 1 | 2 | 4 | 6 | 8 = perf >= 45 ? 6 : perf >= 24 ? 4 : perf >= 15 ? 2 : 1;
    const boreMm = perf >= 35 ? 88 : perf >= 22 ? 78 : 72;
    const strokeMm = 100;
    engineSpec = {
      cylinders,
      layout: 'inline',
      boreMm,
      strokeMm,
      displacementCc: Math.round((Math.PI / 4) * Math.pow(boreMm / 10, 2) * (strokeMm / 10) * cylinders),
      valvetrain: perf >= 30 ? 'ohv' : 'sv',
      cooling: 'water',
      ignition: offering.grantedComplianceTags.includes('electric_ignition') ? 'battery_coil' : 'magneto',
      hasElectricStarter: offering.grantedComplianceTags.includes('electric_starter'),
      powerFocus: Math.min(100, Math.round(perf * 1.5)),
      durabilityFocus: Math.min(100, Math.round(rel * 1.6)),
      costFocus: 45,
    };
    weightKg = 75 + cylinders * 22;
    racHorsepower = 0.4 * Math.pow(boreMm / 25.4, 2) * cylinders;
  } else if (mappedType === 'transmission') {
    const gears: 2 | 3 | 4 = perf >= 20 ? 4 : 3;
    transmissionSpec = {
      gears,
      shiftType: offering.grantedComplianceTags.includes('synchromesh') ? 'synchromesh' : 'sliding_mesh',
      ratioFocus: 52,
      torqueRatingNm: gears === 4 ? 260 : 185,
      driveType: 'shaft_rwd',
    };
    weightKg = 45 + (gears === 4 ? 12 : 4);
  } else {
    const hasHydraulic = offering.grantedComplianceTags.includes('hydraulic_brakes');
    const hasFourWheel = hasHydraulic || offering.grantedComplianceTags.includes('four_wheel_brakes');
    chassisSpec = {
      frameType: offering.grantedComplianceTags.includes('unibody') ? 'unibody' : 'steel_ladder',
      wheelbaseMm: 2750,
      trackWidthMm: 1425,
      suspensionType: offering.grantedComplianceTags.includes('independent_suspension')
        ? 'coil_independent'
        : 'leaf_solid',
      suspensionStiffness: 50,
      brakeType: hasHydraulic
        ? 'four_wheel_hydraulic'
        : hasFourWheel
          ? 'four_wheel_mechanical'
          : 'rear_mechanical',
      ruggednessFocus: Math.min(100, Math.round(safety * 1.5 + 25)),
    };
    weightKg = offering.componentType === 'subsystem_kit' ? 35 : 230;
  }

  return {
    id,
    name: customName?.trim() || offering.name,
    type: mappedType,
    engineSpec,
    transmissionSpec,
    chassisSpec,
    isSupplierPart: true,
    supplierId: supplier.id,
    offeringId: offering.offeringId,
    status: 'ready',
    rdProgress: 0,
    rdRequired: 0,
    unitCostUsd: offering.unitPriceUsd,
    weightKg,
    racHorsepower,
    complianceTags: [...offering.grantedComplianceTags],
    stats: { ...offering.baseStats },
    designedQuarter: quarterIndex,
  };
}

export function rollSupplierDisruptions(
  state: GameState,
  dataset: StaticGameDataset,
): { disruptedSupplierIds: Set<string>; news: string[] } {
  const disruptedSupplierIds = new Set<string>();
  const news: string[] = [];

  for (const supplier of dataset.suppliers) {
    if (supplier.foundedYear > state.date.year) {
      continue;
    }

    let risk = supplier.supplyRiskBase;

    const regionalCrisisActive = state.activeEvents.some((evt) => {
      const affectsSupplierRegion =
        evt.affectedRegionIds === 'global' || evt.affectedRegionIds.includes(supplier.homeRegionId);
      if (!affectsSupplierRegion) return false;
      const demandDrop = (evt.macroModifiers.demandMultiplier ?? 1) < 0.7;
      const steelSpike = (evt.macroModifiers.steelPriceMultiplier ?? 1) > 1.25;
      const rubberSpike = (evt.macroModifiers.rubberPriceMultiplier ?? 1) > 1.25;
      return demandDrop || steelSpike || rubberSpike;
    });

    if (regionalCrisisActive) {
      risk *= 1.75;
    }

    const clampedRisk = Math.min(0.35, Math.max(0, risk));
    const roll = randomChance(state.prngState, clampedRisk);
    state.prngState = roll.nextState;

    if (roll.hit) {
      disruptedSupplierIds.add(supplier.id);
      news.push(
        `Lieferengpass bei ${supplier.defaultName}: Werke mit Teilen dieses Zulieferers laufen mit -35 % Kapazität.`,
      );
    }
  }

  return { disruptedSupplierIds, news };
}
