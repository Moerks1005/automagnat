import { computeDeliveryCostUsd } from './shipping';
import { FACTORY_TIERS, SHIFT_CONFIG, getTierUpgradeOffer, syncFactoryFigures } from '../factoryTiers';
import { computeCompanyCapabilities } from './skillsWorkforce';
import { isInProduction } from './rd';
import {
  advanceCrew,
  computeCrewCostFactors,
  computeStrikeOutputShare,
  createNewcomerCrew,
  getWorkforcePolicy,
} from './workforce';
import type { EraDefinition, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, FactoryState, GameState, VehicleModel } from '../types/gameState';

function resolveEraFromDataset(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

function getModelSupplierIds(
  model: VehicleModel,
  company: CompanyState,
  dataset: StaticGameDataset,
): Set<string> {
  const supplierIds = new Set<string>();

  for (const compId of [model.engineId, model.transmissionId, model.chassisId]) {
    const comp = company.components.find((c) => c.id === compId);
    if (comp?.isSupplierPart && comp.supplierId) {
      supplierIds.add(comp.supplierId);
    }
  }

  if (model.supplierKitIds.length > 0) {
    for (const supplier of dataset.suppliers) {
      if (
        supplier.catalogOfferings.some((o) =>
          model.supplierKitIds.includes(o.offeringId),
        )
      ) {
        supplierIds.add(supplier.id);
      }
    }
  }

  return supplierIds;
}

function distributeIntegerUnits(
  totalUnits: number,
  weights: Array<{ regionId: string; weight: number }>,
): Record<string, number> {
  const result: Record<string, number> = {};
  if (totalUnits <= 0 || weights.length === 0) {
    return result;
  }

  const weightSum = weights.reduce((sum, entry) => sum + entry.weight, 0);
  if (weightSum <= 0) {
    return result;
  }

  const shares = weights.map((entry) => {
    const exact = (totalUnits * entry.weight) / weightSum;
    const floorVal = Math.floor(exact);
    return {
      regionId: entry.regionId,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  let allocated = 0;
  for (const s of shares) {
    result[s.regionId] = s.floorVal;
    allocated += s.floorVal;
  }

  const remaining = totalUnits - allocated;
  if (remaining > 0) {
    shares.sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < remaining; i += 1) {
      const target = shares[i % shares.length];
      result[target.regionId] = (result[target.regionId] ?? 0) + 1;
    }
  }

  return result;
}

function completePendingTier(factory: FactoryState): void {
  if (!factory.pendingTier) return;
  factory.expansionLevel = getTierUpgradeOffer(factory, factory.pendingTier).expansionLevel;
  factory.tier = factory.pendingTier;
  factory.shifts = 1;
  factory.pendingTier = undefined;
  syncFactoryFigures(factory);
}

/** New halls are built beside the running plant and go into service all at once */
function advanceExpansion(factory: FactoryState): boolean {
  if (!factory.expansionQuartersRemaining) return false;
  factory.expansionQuartersRemaining -= 1;
  if (factory.expansionQuartersRemaining > 0) return false;
  factory.expansionQuartersRemaining = undefined;
  factory.expansionLevel = (factory.expansionLevel ?? 0) + 1;
  syncFactoryFigures(factory);
  return true;
}

export function advanceFactoriesAndProduce(
  state: GameState,
  dataset: StaticGameDataset,
  disruptedSupplierIds: Set<string>,
): {
  producedByCompanyModel: Record<string, Record<string, number>>;
  logisticsAndTariffsByCompany: Record<string, number>;
  factoryFixedCostsByCompany: Record<string, number>;
  cogsByCompany: Record<string, number>;
  /** Recruiting, training and welfare in the player's plants */
  workforceCostsUsd: number;
  factoryLogsByCompany: Record<string, string[]>;
} {
  const producedByCompanyModel: Record<string, Record<string, number>> = {};
  const logisticsAndTariffsByCompany: Record<string, number> = {};
  const factoryFixedCostsByCompany: Record<string, number> = {};
  const cogsByCompany: Record<string, number> = {};
  const factoryLogsByCompany: Record<string, string[]> = {};
  let workforceCostsUsd = 0;

  const regionDefMap = new Map(dataset.regions.map((r) => [r.id, r]));
  const currentQ = state.date.totalQuartersElapsed;
  const allCompanies = [state.playerCompany, ...state.aiCompanies];

  for (const company of allCompanies) {
    producedByCompanyModel[company.id] = {};
    logisticsAndTariffsByCompany[company.id] = 0;
    factoryFixedCostsByCompany[company.id] = 0;
    cogsByCompany[company.id] = 0;
    factoryLogsByCompany[company.id] = [];

    if (!company.isPlayer && company.insolvencyQuarters >= 3) {
      continue;
    }

    const companyEra = resolveEraFromDataset(dataset, state.date.year);
    const companyCaps = computeCompanyCapabilities(company, companyEra, state.date.year);
    let productionCostMultiplier = companyCaps.productionCostMultiplier;
    const restrictedExportRegions = new Set<string>();

    for (const mod of company.activePlayerModifiers) {
      if (mod.expiresQuarter < currentQ) continue;
      if (mod.productionCostMultiplier !== undefined) {
        productionCostMultiplier *= mod.productionCostMultiplier;
      }
      if (mod.restrictedExportRegions) {
        for (const rId of mod.restrictedExportRegions) {
          restrictedExportRegions.add(rId);
        }
      }
    }

    const coo = company.managers.production;
    if (coo && coo.enabled) {
      const cooArchetype = dataset.managers.find((m) => m.id === coo.archetypeId);
      if (cooArchetype && cooArchetype.perkEffect.metric === 'retooling_discount') {
        productionCostMultiplier *= Math.max(0.85, 1 - cooArchetype.perkEffect.value * 0.6);
      }
    }

    for (const factory of company.factories) {
      const tierCfg = FACTORY_TIERS[factory.tier];

      if (factory.status === 'building') {
        factory.lastQuarterProducedUnits = 0;
        factory.quartersRemaining = Math.max(0, factory.quartersRemaining - 1);
        if (factory.quartersRemaining === 0) {
          completePendingTier(factory);
          factory.status = 'active';
          if (company.isPlayer) factory.workforce ??= createNewcomerCrew();
          factoryLogsByCompany[company.id].push(
            `Neubau abgeschlossen: ${factory.name} (${FACTORY_TIERS[factory.tier].name}) ist betriebsbereit.`,
          );
        }
        continue;
      }

      if (factory.status === 'retooling') {
        factoryFixedCostsByCompany[company.id] += factory.fixedCostPerQuarterUsd;
        factory.lastQuarterProducedUnits = 0;
        factory.quartersRemaining = Math.max(0, factory.quartersRemaining - 1);
        if (factory.quartersRemaining === 0) {
          completePendingTier(factory);
          factory.status = 'active';
          factoryLogsByCompany[company.id].push(
            `Umrüstung beendet: ${factory.name} (${FACTORY_TIERS[factory.tier].name}) nimmt Produktion auf.`,
          );
        }
        continue;
      }

      // Active factory
      if (advanceExpansion(factory)) {
        factoryLogsByCompany[company.id].push(
          `Ausbau fertig: ${factory.name} schafft jetzt ${factory.capacityPerQuarter.toLocaleString('de-DE')} Autos pro Quartal.`,
        );
      }
      factoryFixedCostsByCompany[company.id] += factory.fixedCostPerQuarterUsd;

      const assignedModel = factory.assignedModelId
        ? company.models.find((m) => m.id === factory.assignedModelId)
        : undefined;

      if (!assignedModel || factory.targetProductionUnits <= 0) {
        if (factory.workforce) {
          workforceCostsUsd += advanceCrew(factory, getWorkforcePolicy(company), 0, state);
        }
        factory.lastQuarterProducedUnits = 0;
        continue;
      }

      const rootId = assignedModel.parentModelId ?? assignedModel.id;
      const activeFamilyModels = company.models.filter(
        (m) => isInProduction(m) && (m.id === rootId || m.parentModelId === rootId),
      );

      let selectedSplits: Array<{ model: VehicleModel; weight: number }> = [];
      if (factory.variantProductionSplit && activeFamilyModels.length > 0) {
        selectedSplits = activeFamilyModels
          .map((m) => ({
            model: m,
            weight: Math.max(0, factory.variantProductionSplit?.[m.id] ?? 0),
          }))
          .filter((entry) => entry.weight > 0);
      }
      if (selectedSplits.length === 0) {
        if (!isInProduction(assignedModel)) {
          factory.lastQuarterProducedUnits = 0;
          continue;
        }
        selectedSplits = [{ model: assignedModel, weight: 100 }];
      }

      // Supplier disruption check (-35% capacity)
      let hasDisruptedSupplier = false;
      for (const { model: famModel } of selectedSplits) {
        const modelSuppliers = getModelSupplierIds(famModel, company, dataset);
        if (Array.from(modelSuppliers).some((sId) => disruptedSupplierIds.has(sId))) {
          hasDisruptedSupplier = true;
          break;
        }
      }

      const effectiveCapacity = hasDisruptedSupplier
        ? Math.floor(factory.capacityPerQuarter * 0.65)
        : factory.capacityPerQuarter;

      if (hasDisruptedSupplier) {
        factoryLogsByCompany[company.id].push(
          `${factory.name}: Zulieferer-Engpass drosselt Kapazität auf ${effectiveCapacity} Einheiten (-35 %).`,
        );
      }

      const plannedUnits = Math.min(
        Math.max(0, Math.floor(factory.targetProductionUnits)),
        effectiveCapacity,
      );
      const producedUnits = Math.floor(plannedUnits * computeStrikeOutputShare(factory));
      factory.lastQuarterProducedUnits = producedUnits;

      let crewCost = { labor: 1, material: 1 };
      if (company.isPlayer) {
        const policy = getWorkforcePolicy(company);
        workforceCostsUsd += advanceCrew(factory, policy, plannedUnits, state);
        if (factory.workforce) crewCost = computeCrewCostFactors(factory.workforce, policy);
      }

      if (producedUnits <= 0) {
        continue;
      }

      const unitsByModelId =
        selectedSplits.length === 1
          ? { [selectedSplits[0].model.id]: producedUnits }
          : distributeIntegerUnits(
              producedUnits,
              selectedSplits.map((s) => ({ regionId: s.model.id, weight: s.weight })),
            );

      // Export allocations
      const validWeights: Array<{ regionId: string; weight: number }> = [];
      for (const [regionId, rawWeight] of Object.entries(factory.exportAllocations)) {
        if (
          rawWeight > 0 &&
          regionDefMap.has(regionId) &&
          !restrictedExportRegions.has(regionId)
        ) {
          validWeights.push({ regionId, weight: rawWeight });
        }
      }

      if (validWeights.length === 0) {
        validWeights.push({ regionId: factory.regionId, weight: 100 });
      }

      const factoryWageIndex = state.regionStates[factory.regionId]?.macro.wageIndex ?? 1.0;

      for (const { model: targetModel } of selectedSplits) {
        const modelUnits = unitsByModelId[targetModel.id] ?? 0;
        if (modelUnits <= 0) continue;

        producedByCompanyModel[company.id][targetModel.id] =
          (producedByCompanyModel[company.id][targetModel.id] ?? 0) + modelUnits;

        // Unit production COGS factoring materials, factory labor multiplier, regional wageIndex, skills, and modifiers
        const tierSkillMult =
          factory.tier === 'workshop' ? 1.0 : companyCaps.flowAssemblyBonusMultiplier;
        const baseUnitCost = targetModel.unitCostUsd * productionCostMultiplier * tierSkillMult;
        const laborUnitCost =
          baseUnitCost *
          0.35 *
          tierCfg.laborMultiplier *
          SHIFT_CONFIG[factory.shifts ?? 1].laborFactor *
          Math.max(0.5, factoryWageIndex) *
          crewCost.labor;
        const effectiveUnitCost = baseUnitCost * 0.65 * crewCost.material + laborUnitCost;
        if (factory.workforce) {
          factory.workforce.lastWagesUsd += Math.round(modelUnits * laborUnitCost);
        }

        targetModel.experienceUnits = (targetModel.experienceUnits ?? 0) + modelUnits;

        cogsByCompany[company.id] += Math.round(modelUnits * effectiveUnitCost);

        const allocations = distributeIntegerUnits(modelUnits, validWeights);

        for (const [targetRegionId, qty] of Object.entries(allocations)) {
          if (qty <= 0) continue;

          if (!company.regionalInventory[targetRegionId]) {
            company.regionalInventory[targetRegionId] = {};
          }
          if (!company.inventoryAgeQuarters[targetRegionId]) {
            company.inventoryAgeQuarters[targetRegionId] = {};
          }

          const prevStock = company.regionalInventory[targetRegionId][targetModel.id] ?? 0;
          company.regionalInventory[targetRegionId][targetModel.id] = prevStock + qty;

          // Weighted reset of inventory age when fresh production arrives
          const prevAge = company.inventoryAgeQuarters[targetRegionId][targetModel.id] ?? 0;
          if (prevStock + qty > 0) {
            company.inventoryAgeQuarters[targetRegionId][targetModel.id] = Number(
              ((prevStock * prevAge) / (prevStock + qty)).toFixed(2),
            );
          }

          const deliveryPerUnit = computeDeliveryCostUsd(
            targetModel.unitCostUsd,
            factory.regionId,
            targetRegionId,
            state,
            dataset
          );

          logisticsAndTariffsByCompany[company.id] += Math.round(
            qty * deliveryPerUnit,
          );
        }
      }
    }
  }

  return {
    producedByCompanyModel,
    logisticsAndTariffsByCompany,
    factoryFixedCostsByCompany,
    cogsByCompany,
    workforceCostsUsd,
    factoryLogsByCompany,
  };
}
