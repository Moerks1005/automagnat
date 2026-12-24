import type { EraDefinition, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, VehicleModel } from '../types/gameState';
import type { ManagerActionLog } from '../types/report';
import type { DutyContext, ManagerPayment } from './managerDuties';
import { runProductionDuties } from './managerProduction';
import { runSalesDuties } from './managerSales';
import { getManagerSkill } from './managerSkill';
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

export interface ManagerTurnResult {
  logs: ManagerActionLog[];
  payments: ManagerPayment[];
}

export function executeManagers(
  state: GameState,
  manualOverrideKeys: Set<string>,
  dataset: StaticGameDataset
): ManagerTurnResult {
  const logs: ManagerActionLog[] = [];
  const payments: ManagerPayment[] = [];
  const company = state.playerCompany;
  const currentQ = state.date.totalQuartersElapsed;
  const era = resolveEraFromDataset(dataset, state.date.year);

  // 1. Sales and production; sales goes first, because plants supply the markets it opens
  const runDuties = (role: 'sales' | 'production', run: (ctx: DutyContext) => void) => {
    const manager = company.managers[role];
    if (!manager?.enabled) return;
    const ownPayments: ManagerPayment[] = [];
    const skill = getManagerSkill(company, manager, currentQ);
    run({ state, company, dataset, manager, skill, manualOverrideKeys, logs, payments: ownPayments });
    payments.push(...ownPayments);
  };
  runDuties('sales', runSalesDuties);
  runDuties('production', runProductionDuties);

  // 2. R&D Manager (Technischer Direktor / CTO)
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
                  state.date.year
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

  // 3. Finance Manager (Finanzvorstand / CFO)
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
          payments.push({ label: 'Kredittilgung durch die Finanzleitung', amountUsd: repayAmount });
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

  return { logs, payments };
}
