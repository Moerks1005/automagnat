import type { RegulationDefinition, StaticGameDataset } from '../types/dataSchemas';
import type {
  ActiveRegulationState,
  CompanyState,
  GameState,
  ModelComplianceResult,
  UnmetRegulationDetail,
  VehicleModel,
} from '../types/gameState';
import type { RegulatoryAlert } from '../types/report';

function toQuarterIndex(year: number, quarter: 1 | 2 | 3 | 4): number {
  return year * 4 + (quarter - 1);
}

function collectModelComplianceTags(
  model: VehicleModel,
  company: CompanyState,
  dataset: StaticGameDataset,
): Set<string> {
  const tags = new Set<string>();

  if (model.bodyMaterial === 'all_steel') {
    tags.add('all_steel_body');
  }

  const componentIds = [model.engineId, model.transmissionId, model.chassisId];
  for (const compId of componentIds) {
    const comp = company.components.find((c) => c.id === compId);
    if (!comp) continue;
    for (const tag of comp.complianceTags) {
      tags.add(tag);
    }
    if (comp.engineSpec?.hasElectricStarter) {
      tags.add('electric_starter');
    }
    if (comp.transmissionSpec?.shiftType === 'synchromesh') {
      tags.add('synchromesh');
    }
    if (comp.chassisSpec) {
      if (
        comp.chassisSpec.brakeType === 'four_wheel_mechanical' ||
        comp.chassisSpec.brakeType === 'four_wheel_hydraulic'
      ) {
        tags.add('four_wheel_brakes');
      }
      if (comp.chassisSpec.brakeType === 'four_wheel_hydraulic') {
        tags.add('hydraulic_brakes');
      }
      if (comp.chassisSpec.frameType === 'unibody') {
        tags.add('unibody');
      }
      if (comp.chassisSpec.suspensionType === 'coil_independent') {
        tags.add('independent_suspension');
      }
    }
  }

  if (model.bodyMaterial === 'all_steel') {
    tags.add('all_steel_body');
  }
  if (
    model.paintFinish === 'two_tone_lacquer' ||
    model.paintFinish === 'coachbuilt_gloss'
  ) {
    tags.add('modern_paint');
  }

  for (const techId of model.subsystemTechIds) {
    const tech = dataset.technologies.find((t) => t.id === techId);
    if (!tech) continue;
    for (const tag of tech.complianceTags) {
      tags.add(tag);
    }
  }

  if (model.supplierKitIds.length > 0) {
    for (const supplier of dataset.suppliers) {
      for (const offering of supplier.catalogOfferings) {
        if (model.supplierKitIds.includes(offering.offeringId)) {
          for (const tag of offering.grantedComplianceTags) {
            tags.add(tag);
          }
        }
      }
    }
  }

  return tags;
}

function checkRegulationViolation(
  model: VehicleModel,
  modelTags: Set<string>,
  regDef: RegulationDefinition,
): {
  violated: boolean;
  rawPenaltyUsd: number;
  detailText: string;
} {
  const req = regDef.requirement;

  if (req.requiredComplianceTags && req.requiredComplianceTags.length > 0) {
    const missing = req.requiredComplianceTags.filter((tag) => !modelTags.has(tag));
    if (missing.length > 0) {
      return {
        violated: true,
        rawPenaltyUsd: regDef.enforcementType === 'penalty' ? 35 : 0,
        detailText: `Fehlende Ausstattung: ${missing.join(', ')}`,
      };
    }
  }

  if (req.maxDisplacementTaxFormula) {
    const formula = req.maxDisplacementTaxFormula;
    if (formula.type === 'rac_hp') {
      const excess = Math.max(0, model.racHorsepower - formula.threshold);
      if (excess > 0) {
        const rawPenalty = Math.round(excess * formula.penaltyPerPointUsd);
        if (rawPenalty > 0) {
          return {
            violated: true,
            rawPenaltyUsd: rawPenalty,
            detailText: `Steuer-PS (${model.racHorsepower.toFixed(1)}) über Grenzwert (${formula.threshold})`,
          };
        }
      }
    } else if (formula.type === 'fleet_co2') {
      const estimatedCo2 = Math.max(50, Math.round(280 - model.attributes.efficiency * 1.8));
      const excess = Math.max(0, estimatedCo2 - formula.threshold);
      if (excess > 0) {
        const rawPenalty = Math.round(excess * formula.penaltyPerPointUsd);
        return {
          violated: true,
          rawPenaltyUsd: rawPenalty,
          detailText: `Flottenverbrauch über CO2-Grenzwert (${formula.threshold})`,
        };
      }
    }
  }

  if (req.minSafetyScore !== undefined) {
    const threshold = req.minSafetyScore;
    const score = threshold <= 5 ? model.safetyStars : model.attributes.safety;
    if (score < threshold) {
      return {
        violated: true,
        rawPenaltyUsd: regDef.enforcementType === 'penalty' ? 35 : 0,
        detailText: `Sicherheitswert (${score.toFixed(1)}) unter Mindestanforderung (${threshold})`,
      };
    }
  }

  return { violated: false, rawPenaltyUsd: 0, detailText: '' };
}

export function syncActiveRegulations(state: GameState, dataset: StaticGameDataset): void {
  const currentQ = toQuarterIndex(state.date.year, state.date.quarter);
  const nextActive: ActiveRegulationState[] = [];

  for (const reg of dataset.regulations) {
    const announceQ = toQuarterIndex(reg.announceYear, reg.announceQuarter);
    if (currentQ < announceQ) {
      continue;
    }

    const effectiveQ = toQuarterIndex(reg.effectiveYear, reg.effectiveQuarter);
    const quartersUntilEffective = Math.max(0, effectiveQ - currentQ);
    const status: 'announced' | 'active' = currentQ >= effectiveQ ? 'active' : 'announced';

    nextActive.push({
      regulationId: reg.id,
      status,
      quartersUntilEffective,
    });
  }

  state.activeRegulations = nextActive;
}

export function evaluateModelCompliance(
  model: VehicleModel,
  company: CompanyState,
  activeRegs: ActiveRegulationState[],
  dataset: StaticGameDataset,
): Record<string, ModelComplianceResult> {
  const results: Record<string, ModelComplianceResult> = {};
  const modelTags = collectModelComplianceTags(model, company, dataset);
  const regDefMap = new Map(dataset.regulations.map((r) => [r.id, r]));

  for (const region of dataset.regions) {
    let status: 'compliant' | 'penalized' | 'banned' = 'compliant';
    let penaltyPerUnitUsd = 0;
    let effectiveSafetyStars = model.safetyStars;
    const unmetRegulations: UnmetRegulationDetail[] = [];
    const bypassedIds = model.grayAreaBypasses[region.id] ?? [];

    for (const regState of activeRegs) {
      if (regState.status !== 'active') {
        continue;
      }

      const regDef = regDefMap.get(regState.regulationId);
      if (!regDef || !regDef.regionIds.includes(region.id)) {
        continue;
      }

      const check = checkRegulationViolation(model, modelTags, regDef);
      if (!check.violated) {
        continue;
      }

      const hasBypass = Boolean(regDef.grayAreaBypass && bypassedIds.includes(regDef.id));

      if (regDef.enforcementType === 'mandate') {
        if (hasBypass && regDef.grayAreaBypass) {
          // Gray-area homologation circumvents outright ban at regulatory risk
          continue;
        }
        status = 'banned';
        unmetRegulations.push({
          regulationId: regDef.id,
          type: 'mandate',
          detail: check.detailText,
          canGrayBypass: Boolean(regDef.grayAreaBypass),
        });
      } else if (regDef.enforcementType === 'penalty') {
        let effectivePenalty = check.rawPenaltyUsd;
        if (hasBypass && regDef.grayAreaBypass) {
          effectivePenalty = Math.round(
            effectivePenalty * Math.max(0, 1 - regDef.grayAreaBypass.costReductionOrAvoidancePct),
          );
        }
        penaltyPerUnitUsd += effectivePenalty;
        if (effectivePenalty > 0 && status !== 'banned') {
          status = 'penalized';
        }
        if (effectivePenalty > 0 || !hasBypass) {
          unmetRegulations.push({
            regulationId: regDef.id,
            type: 'penalty',
            detail: `${check.detailText} (+${effectivePenalty} USD pro Auto)`,
            canGrayBypass: Boolean(regDef.grayAreaBypass),
          });
        }
      } else if (regDef.enforcementType === 'rating_factor') {
        if (!hasBypass) {
          effectiveSafetyStars = Math.max(1.0, Number((effectiveSafetyStars - 0.6).toFixed(1)));
          unmetRegulations.push({
            regulationId: regDef.id,
            type: 'rating_factor',
            detail: check.detailText,
            canGrayBypass: Boolean(regDef.grayAreaBypass),
          });
        }
      }
    }

    results[region.id] = {
      status,
      penaltyPerUnitUsd,
      unmetRegulations,
      effectiveSafetyStars,
    };
  }

  return results;
}

export function evaluateAllCompaniesCompliance(
  state: GameState,
  dataset: StaticGameDataset,
): RegulatoryAlert[] {
  const alerts: RegulatoryAlert[] = [];
  const regDefMap = new Map(dataset.regulations.map((r) => [r.id, r]));
  const allCompanies = [state.playerCompany, ...state.aiCompanies];

  for (const company of allCompanies) {
    for (const model of company.models) {
      if (model.status === 'discontinued') {
        continue;
      }

      const complianceMap = evaluateModelCompliance(
        model,
        company,
        state.activeRegulations,
        dataset,
      );
      model.complianceByRegion = complianceMap;

      if (!company.isPlayer) {
        continue;
      }

      const modelTags = collectModelComplianceTags(model, company, dataset);

      for (const region of dataset.regions) {
        const hasPresence =
          Boolean(model.regionalSalesEnabled[region.id]) ||
          region.id === company.homeRegionId ||
          (company.regionalInventory[region.id]?.[model.id] ?? 0) > 0;

        if (!hasPresence) {
          continue;
        }

        const compResult = complianceMap[region.id];
        if (compResult && (compResult.status === 'banned' || compResult.status === 'penalized')) {
          for (const unmet of compResult.unmetRegulations) {
            if (unmet.type === 'rating_factor') continue;
            alerts.push({
              regionId: region.id,
              modelId: model.id,
              modelName: model.name,
              regulationId: unmet.regulationId,
              status: compResult.status === 'banned' ? 'banned' : 'penalized',
              message: `${model.name} in ${region.defaultName}: ${unmet.detail}`,
            });
          }
        }

        // Emit upcoming warning alerts for announced regulations within 8 quarters
        for (const regState of state.activeRegulations) {
          if (regState.status !== 'announced' || regState.quartersUntilEffective > 8) {
            continue;
          }
          const regDef = regDefMap.get(regState.regulationId);
          if (!regDef || !regDef.regionIds.includes(region.id)) {
            continue;
          }
          const check = checkRegulationViolation(model, modelTags, regDef);
          if (check.violated) {
            alerts.push({
              regionId: region.id,
              modelId: model.id,
              modelName: model.name,
              regulationId: regDef.id,
              status: 'warning',
              message: `In ${regState.quartersUntilEffective} Q in ${region.defaultName}: ${regDef.name} (${check.detailText})`,
            });
          }
        }
      }
    }
  }

  return alerts;
}
