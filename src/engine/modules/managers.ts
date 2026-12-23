import type { BuyerSegment, EraDefinition, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, VehicleModel } from '../types/gameState';
import type { ManagerActionLog } from '../types/report';
import { applyFaceliftToModel } from './rd';
import { createTechProject } from './researchPlan';
import { isVehicleEquipmentTech } from './techApplication';

function resolveEraFromDataset(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

const SEGMENT_PRICE_MULT: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

function getMissingComplianceTagsForModel(
  model: VehicleModel,
  company: CompanyState,
  dataset: StaticGameDataset
): Set<string> {
  const tags = new Set<string>();
  if (model.bodyMaterial === 'all_steel') tags.add('all_steel_body');
  if (model.paintFinish === 'two_tone_lacquer' || model.paintFinish === 'coachbuilt_gloss') {
    tags.add('modern_paint');
  }
  for (const cId of [model.engineId, model.transmissionId, model.chassisId]) {
    const comp = company.components.find((c) => c.id === cId);
    if (!comp) continue;
    for (const t of comp.complianceTags) tags.add(t);
  }
  for (const tId of model.subsystemTechIds) {
    const tech = dataset.technologies.find((t) => t.id === tId);
    if (!tech) continue;
    for (const t of tech.complianceTags) tags.add(t);
  }
  for (const kitId of model.supplierKitIds) {
    for (const sup of dataset.suppliers) {
      const off = sup.catalogOfferings.find((o) => o.offeringId === kitId);
      if (off) {
        for (const t of off.grantedComplianceTags) tags.add(t);
      }
    }
  }
  return tags;
}

function estimateModelSegmentRefPrice(
  model: VehicleModel,
  regionId: string,
  state: GameState,
  dataset: StaticGameDataset
): number {
  const regionState = state.regionStates[regionId];
  const gdp = regionState?.macro.gdpPerCapitaUsd ?? 3000;
  const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
  const segments = body?.targetSegments ?? ['family'];
  const avgMult =
    segments.reduce((sum, seg) => sum + (SEGMENT_PRICE_MULT[seg] ?? 0.35), 0) /
    Math.max(1, segments.length);
  return Math.max(420, Math.round(gdp * avgMult));
}

export function executeManagers(
  state: GameState,
  manualOverrideKeys: Set<string>,
  dataset: StaticGameDataset
): ManagerActionLog[] {
  const logs: ManagerActionLog[] = [];
  const company = state.playerCompany;
  const currentQ = state.date.totalQuartersElapsed;
  const era = resolveEraFromDataset(dataset, state.date.year);

  // 1. Sales Manager (Vertriebsleiter)
  const salesMgr = company.managers.sales;
  if (salesMgr && salesMgr.enabled) {
    const autoPriceEnabled = Boolean(salesMgr.rules.autoPriceEnabled);
    const minTargetMarginPct = Number(salesMgr.rules.minTargetMarginPct ?? 14);
    const clearanceThreshold = Number(salesMgr.rules.clearanceDiscountThresholdQuarters ?? 2);

    for (const model of company.models) {
      if (model.status !== 'active') continue;
      if (manualOverrideKeys.has(`price:${model.id}:*`)) continue;

      for (const region of dataset.regions) {
        const regionId = region.id;
        if (!model.regionalSalesEnabled[regionId]) continue;
        if (manualOverrideKeys.has(`price:${model.id}:${regionId}`)) continue;

        const currentPrice =
          model.regionalPrices[regionId] ?? Math.round(model.unitCostUsd * 1.25);
        const stock = company.regionalInventory[regionId]?.[model.id] ?? 0;
        const invAge = company.inventoryAgeQuarters[regionId]?.[model.id] ?? 0;

        if (stock > 0 && invAge >= clearanceThreshold) {
          const minClearancePrice = Math.round(model.unitCostUsd * 1.02);
          const discounted = Math.max(minClearancePrice, Math.round(currentPrice * 0.93));
          if (discounted < currentPrice) {
            model.regionalPrices[regionId] = discounted;
            logs.push({
              role: 'sales',
              message: `Lager-Räumungsrabatt für „${model.name}“ in ${region.defaultName}: $${currentPrice} → $${discounted} (Bestand ${invAge} Q alt).`,
            });
          }
        } else if (autoPriceEnabled) {
          const penalty = model.complianceByRegion[regionId]?.penaltyPerUnitUsd ?? 0;
          const minPrice = Math.round(
            model.unitCostUsd * (1 + minTargetMarginPct / 100) + penalty * 0.5
          );
          const refPrice = estimateModelSegmentRefPrice(model, regionId, state, dataset);
          const competitiveCeil = Math.round(refPrice * 0.96);
          const marginSweetSpot = Math.round(model.unitCostUsd * (1 + (minTargetMarginPct + 22) / 100));
          const targetPrice = Math.max(
            minPrice,
            Math.min(competitiveCeil, marginSweetSpot)
          );

          if (Math.abs(targetPrice - currentPrice) >= 20) {
            model.regionalPrices[regionId] = targetPrice;
            logs.push({
              role: 'sales',
              message: `Preis für „${model.name}“ in ${region.defaultName} an Zielmarge/Kaufkraft angepasst ($${currentPrice} → $${targetPrice}).`,
            });
          }
        }
      }
    }
  }

  // 2. Production Manager (Produktionsleiter / COO)
  const prodMgr = company.managers.production;
  if (prodMgr && prodMgr.enabled) {
    const autoAdjustVolume = prodMgr.rules.autoAdjustVolume !== false;
    const safetyBufferPct = Number(prodMgr.rules.safetyBufferPct ?? 15);
    const autoOptimizeExports = prodMgr.rules.autoOptimizeExportRouting !== false;

    const factoriesPerModel = new Map<string, number>();
    for (const f of company.factories) {
      if (f.status === 'active' && f.assignedModelId) {
        factoriesPerModel.set(
          f.assignedModelId,
          (factoriesPerModel.get(f.assignedModelId) ?? 0) + 1
        );
      }
    }

    for (const factory of company.factories) {
      if (factory.status !== 'active' || !factory.assignedModelId) continue;
      const model = company.models.find((m) => m.id === factory.assignedModelId);
      if (!model || (model.status !== 'active' && model.status !== 'facelift')) continue;

      if (autoAdjustVolume && !manualOverrideKeys.has(`factory_prod:${factory.id}`)) {
        let totalInventory = 0;
        for (const rInv of Object.values(company.regionalInventory)) {
          totalInventory += rInv[model.id] ?? 0;
        }

        const factoryCount = Math.max(1, factoriesPerModel.get(model.id) ?? 1);
        let desiredProduction: number;

        if (model.lastQuarterUnitsSold === 0 && totalInventory === 0) {
          desiredProduction = Math.max(5, Math.round(factory.capacityPerQuarter * 0.45));
        } else {
          const desiredStock = Math.round(
            model.lastQuarterUnitsSold * (1 + safetyBufferPct / 100)
          );
          const totalNeeded = Math.max(0, desiredStock - totalInventory);
          desiredProduction = Math.min(
            factory.capacityPerQuarter,
            Math.round(totalNeeded / factoryCount)
          );
        }

        if (Math.abs(desiredProduction - factory.targetProductionUnits) >= 4) {
          const prev = factory.targetProductionUnits;
          factory.targetProductionUnits = desiredProduction;
          logs.push({
            role: 'production',
            message: `Produktionsziel in „${factory.name}“ (${model.name}) angepasst: ${prev} → ${desiredProduction} pro Quartal.`,
          });
        }
      }

      if (autoOptimizeExports && !manualOverrideKeys.has(`factory_alloc:${factory.id}`)) {
        const scores: Record<string, number> = {};
        let scoreSum = 0;
        const factoryRegion = dataset.regions.find((r) => r.id === factory.regionId);

        for (const region of dataset.regions) {
          if (!model.regionalSalesEnabled[region.id]) continue;
          if (model.complianceByRegion[region.id]?.status === 'banned') continue;
          const presence = company.dealerPresence[region.id] ?? 0;
          if (presence < 0.05 && region.id !== factory.regionId) continue;

          const freight = factoryRegion?.shippingCostPerUnit[region.id] ?? 120;
          const tariff = state.regionStates[region.id]?.macro.importTariffPct ?? 20;
          const costPenalty = 1 + (region.id === factory.regionId ? 0 : freight / 120 + tariff / 80);
          const marketPull =
            (state.regionStates[region.id]?.totalMarketSizeUnits ?? 100) *
            Math.max(0.08, presence);

          const score = (marketPull / costPenalty) * (region.id === factory.regionId ? 1.6 : 1.0);
          if (score > 0) {
            scores[region.id] = score;
            scoreSum += score;
          }
        }

        if (scoreSum > 0) {
          const nextAllocs: Record<string, number> = {};
          for (const [rId, sc] of Object.entries(scores)) {
            const pct = Math.round((sc / scoreSum) * 100);
            if (pct > 0) nextAllocs[rId] = pct;
          }
          if (Object.keys(nextAllocs).length > 0) {
            factory.exportAllocations = nextAllocs;
          }
        }
      }
    }
  }

  // 3. R&D Manager (Technischer Direktor / CTO)
  const rdMgr = company.managers.rd;
  if (rdMgr && rdMgr.enabled) {
    const rdFocus = String(rdMgr.rules.rdFocus ?? 'balanced');
    const warnQuarters = Number(rdMgr.rules.warnUpcomingRegulationsQuarters ?? 6);
    const autoComplianceFacelift = Boolean(rdMgr.rules.autoDraftComplianceFacelift);

    // Collect needed compliance tags from upcoming/active regulations
    const neededTags = new Set<string>();
    for (const regState of state.activeRegulations) {
      const regDef = dataset.regulations.find((r) => r.id === regState.regulationId);
      if (!regDef) continue;
      if (
        regState.status === 'active' ||
        (regState.status === 'announced' && regState.quartersUntilEffective <= warnQuarters)
      ) {
        for (const tag of regDef.requirement.requiredComplianceTags ?? []) {
          neededTags.add(tag);
        }
        // Check active player models for compliance gaps in affected regions
        for (const model of company.models) {
          if (model.status !== 'active') continue;
          const affectsEnabled = regDef.regionIds.some(
            (rId) => model.regionalSalesEnabled[rId] || rId === company.homeRegionId
          );
          if (!affectsEnabled) continue;

          const modelTags = getMissingComplianceTagsForModel(model, company, dataset);
          const missing = (regDef.requirement.requiredComplianceTags ?? []).filter(
            (t) => !modelTags.has(t)
          );
          if (missing.length > 0) {
            if (regState.status === 'announced') {
              logs.push({
                role: 'rd',
                message: `Vorwarnung (${regState.quartersUntilEffective} Q): „${regDef.name}“ erfordert ${missing.join(', ')} für „${model.name}“.`,
              });
            }

            if (autoComplianceFacelift && !manualOverrideKeys.has(`facelift:${model.id}`)) {
              const unlockedHelperTech = dataset.technologies.find(
                (t) =>
                  isVehicleEquipmentTech(t.id) &&
                  company.unlockedTechIds.includes(t.id) &&
                  t.complianceTags.some((ct) => missing.includes(ct)) &&
                  !model.subsystemTechIds.includes(t.id)
              );
              if (unlockedHelperTech) {
                const updatedModel = applyFaceliftToModel(
                  model,
                  {
                    modelId: model.id,
                    subsystemTechIds: [...model.subsystemTechIds, unlockedHelperTech.id],
                  },
                  company,
                  era,
                  dataset,
                  state.commodityPrices
                );
                const idx = company.models.findIndex((m) => m.id === model.id);
                if (idx !== -1) {
                  company.models[idx] = updatedModel;
                  logs.push({
                    role: 'rd',
                    message: `Entwicklungsleitung überarbeitet „${model.name}“ (Nachrüstung: ${unlockedHelperTech.name}).`,
                  });
                }
              }
            }
          }
        }
      }
    }

    // Auto-select next tech research if idle
    if (!company.activeTechProject && !manualOverrideKeys.has('rd_tech')) {
      const unlockedSet = new Set(company.unlockedTechIds);
      const patentedExclusiveSet = new Set(
        state.patents
          .filter(
            (p) =>
              p.ownerCompanyId !== company.id &&
              p.expiresQuarter > currentQ &&
              p.policy === 'exclusive'
          )
          .map((p) => p.techId)
      );

      const candidates = dataset.technologies.filter(
        (t) =>
          t.historicalYear - 3 <= state.date.year &&
          !unlockedSet.has(t.id) &&
          !patentedExclusiveSet.has(t.id) &&
          era.unlockedSubsystems.includes(t.subsystemSlot) &&
          t.prerequisites.every((p) => unlockedSet.has(p))
      );

      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          let scoreA = 0;
          let scoreB = 0;

          if (a.complianceTags.some((t) => neededTags.has(t))) scoreA += 120;
          if (b.complianceTags.some((t) => neededTags.has(t))) scoreB += 120;

          if (rdFocus === 'patents') {
            if (a.patentable && !state.patents.some((p) => p.techId === a.id)) scoreA += 45;
            if (b.patentable && !state.patents.some((p) => p.techId === b.id)) scoreB += 45;
          } else if (rdFocus === 'quality') {
            scoreA += (a.attributeEffects.reliability ?? 0) + (a.attributeEffects.safety ?? 0);
            scoreB += (b.attributeEffects.reliability ?? 0) + (b.attributeEffects.safety ?? 0);
          }

          scoreA -= a.rdPointsCost * 0.03;
          scoreB -= b.rdPointsCost * 0.03;
          return scoreB - scoreA;
        });

        const chosen = candidates[0];
        company.activeTechProject =
          company.pausedTechProjects?.[chosen.id] ?? createTechProject(chosen);
        logs.push({
          role: 'rd',
          message: `CTO beginnt Forschung: „${chosen.name}“ (${company.activeTechProject.requiredPoints} Punkte).`,
        });
      }
    }
  }

  // 4. Finance Manager (Finanzvorstand / CFO)
  const finMgr = company.managers.finance;
  if (finMgr && finMgr.enabled) {
    const minCashReserveUsd = Number(finMgr.rules.minCashReserveUsd ?? 20000);
    const autoRepay = finMgr.rules.autoRepayHighInterestLoans !== false;
    const warnLowRunwayQuarters = Number(finMgr.rules.warnLowRunwayQuarters ?? 3);

    if (
      autoRepay &&
      !manualOverrideKeys.has('repay_loan') &&
      company.loans.length > 0 &&
      company.cashUsd > minCashReserveUsd + 2000
    ) {
      const sortedLoans = [...company.loans].sort(
        (a, b) => b.annualRatePct - a.annualRatePct
      );
      const targetLoan = sortedLoans[0];
      if (targetLoan && targetLoan.remainingUsd > 0) {
        const availableExcess = Math.floor(company.cashUsd - minCashReserveUsd);
        const repayAmount = Math.min(targetLoan.remainingUsd, availableExcess);
        if (repayAmount >= 1000) {
          targetLoan.remainingUsd -= repayAmount;
          company.cashUsd -= repayAmount;
          company.loans = company.loans.filter((l) => l.remainingUsd > 0);
          logs.push({
            role: 'finance',
            message: `CFO tilgt teures Darlehen (${targetLoan.type}, ${targetLoan.annualRatePct.toFixed(1)} %): $${repayAmount.toLocaleString('en-US')} abgelöst.`,
          });
        }
      }
    }

    if (company.lastQuarterProfitUsd < 0) {
      const burn = Math.abs(company.lastQuarterProfitUsd);
      const runway = company.cashUsd / Math.max(1, burn);
      if (runway < warnLowRunwayQuarters) {
        logs.push({
          role: 'finance',
          message: `Liquiditätswarnung: Barreserve deckt aktuelles Defizit nur noch für ca. ${runway.toFixed(1)} Quartale.`,
        });
      }
    }
  }

  return logs;
}
