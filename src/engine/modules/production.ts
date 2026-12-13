import { FACTORY_TIERS } from '../initGame';
import type { StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, VehicleModel } from '../types/gameState';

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

export function advanceFactoriesAndProduce(
  state: GameState,
  dataset: StaticGameDataset,
  disruptedSupplierIds: Set<string>,
): {
  producedByCompanyModel: Record<string, Record<string, number>>;
  logisticsAndTariffsByCompany: Record<string, number>;
  factoryFixedCostsByCompany: Record<string, number>;
  cogsByCompany: Record<string, number>;
  factoryLogsByCompany: Record<string, string[]>;
} {
  const producedByCompanyModel: Record<string, Record<string, number>> = {};
  const logisticsAndTariffsByCompany: Record<string, number> = {};
  const factoryFixedCostsByCompany: Record<string, number> = {};
  const cogsByCompany: Record<string, number> = {};
  const factoryLogsByCompany: Record<string, string[]> = {};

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

    let productionCostMultiplier = 1.0;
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
          if (factory.pendingTier) {
            const newTierCfg = FACTORY_TIERS[factory.pendingTier];
            factory.tier = factory.pendingTier;
            factory.capacityPerQuarter = newTierCfg.capacityPerQuarter;
            factory.fixedCostPerQuarterUsd = newTierCfg.fixedCostPerQuarterUsd;
            factory.pendingTier = undefined;
          }
          factory.status = 'active';
          factoryLogsByCompany[company.id].push(
            `Neubau abgeschlossen: ${factory.name} (${FACTORY_TIERS[factory.tier].name}) ist betriebsbereit.`,
          );
        }
        continue;
      }

      if (factory.status === 'retooling') {
        factoryFixedCostsByCompany[company.id] += tierCfg.fixedCostPerQuarterUsd;
        factory.lastQuarterProducedUnits = 0;
        factory.quartersRemaining = Math.max(0, factory.quartersRemaining - 1);
        if (factory.quartersRemaining === 0) {
          if (factory.pendingTier) {
            const newTierCfg = FACTORY_TIERS[factory.pendingTier];
            factory.tier = factory.pendingTier;
            factory.capacityPerQuarter = newTierCfg.capacityPerQuarter;
            factory.fixedCostPerQuarterUsd = newTierCfg.fixedCostPerQuarterUsd;
            factory.pendingTier = undefined;
          }
          factory.status = 'active';
          factoryLogsByCompany[company.id].push(
            `Umrüstung beendet: ${factory.name} (${FACTORY_TIERS[factory.tier].name}) nimmt Produktion auf.`,
          );
        }
        continue;
      }

      // Active factory
      factoryFixedCostsByCompany[company.id] += tierCfg.fixedCostPerQuarterUsd;

      const assignedModel = factory.assignedModelId
        ? company.models.find((m) => m.id === factory.assignedModelId)
        : undefined;

      if (
        !assignedModel ||
        assignedModel.status !== 'active' ||
        factory.targetProductionUnits <= 0
      ) {
        factory.lastQuarterProducedUnits = 0;
        continue;
      }

      // Supplier disruption check (-35% capacity)
      const modelSuppliers = getModelSupplierIds(assignedModel, company, dataset);
      const hasDisruptedSupplier = Array.from(modelSuppliers).some((sId) =>
        disruptedSupplierIds.has(sId),
      );

      const effectiveCapacity = hasDisruptedSupplier
        ? Math.floor(tierCfg.capacityPerQuarter * 0.65)
        : tierCfg.capacityPerQuarter;

      if (hasDisruptedSupplier) {
        factoryLogsByCompany[company.id].push(
          `${factory.name}: Zulieferer-Engpass drosselt Kapazität auf ${effectiveCapacity} Einheiten (-35 %).`,
        );
      }

      const producedUnits = Math.min(
        Math.max(0, Math.floor(factory.targetProductionUnits)),
        effectiveCapacity,
      );
      factory.lastQuarterProducedUnits = producedUnits;

      if (producedUnits <= 0) {
        continue;
      }

      producedByCompanyModel[company.id][assignedModel.id] =
        (producedByCompanyModel[company.id][assignedModel.id] ?? 0) + producedUnits;

      // Unit production COGS factoring materials, factory labor multiplier, regional wageIndex, and modifiers
      const factoryWageIndex = state.regionStates[factory.regionId]?.macro.wageIndex ?? 1.0;
      const effectiveUnitCost =
        assignedModel.unitCostUsd *
        (0.65 + 0.35 * tierCfg.laborMultiplier * Math.max(0.5, factoryWageIndex)) *
        productionCostMultiplier;

      cogsByCompany[company.id] += Math.round(producedUnits * effectiveUnitCost);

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

      const allocations = distributeIntegerUnits(producedUnits, validWeights);
      const factoryRegionDef = regionDefMap.get(factory.regionId);

      for (const [targetRegionId, qty] of Object.entries(allocations)) {
        if (qty <= 0) continue;

        if (!company.regionalInventory[targetRegionId]) {
          company.regionalInventory[targetRegionId] = {};
        }
        if (!company.inventoryAgeQuarters[targetRegionId]) {
          company.inventoryAgeQuarters[targetRegionId] = {};
        }

        const prevStock = company.regionalInventory[targetRegionId][assignedModel.id] ?? 0;
        company.regionalInventory[targetRegionId][assignedModel.id] = prevStock + qty;

        // Weighted reset of inventory age when fresh production arrives
        const prevAge = company.inventoryAgeQuarters[targetRegionId][assignedModel.id] ?? 0;
        if (prevStock + qty > 0) {
          company.inventoryAgeQuarters[targetRegionId][assignedModel.id] = Number(
            ((prevStock * prevAge) / (prevStock + qty)).toFixed(2),
          );
        }

        const shippingPerUnit =
          factoryRegionDef?.shippingCostPerUnit[targetRegionId] ??
          (targetRegionId === factory.regionId ? 10 : 95);

        let tariffPerUnit = 0;
        if (targetRegionId !== factory.regionId) {
          const importTariffPct =
            state.regionStates[targetRegionId]?.macro.importTariffPct ?? 15;
          tariffPerUnit = assignedModel.unitCostUsd * (importTariffPct / 100);
        }

        logisticsAndTariffsByCompany[company.id] += Math.round(
          qty * (shippingPerUnit + tariffPerUnit),
        );
      }
    }
  }

  return {
    producedByCompanyModel,
    logisticsAndTariffsByCompany,
    factoryFixedCostsByCompany,
    cogsByCompany,
    factoryLogsByCompany,
  };
}
