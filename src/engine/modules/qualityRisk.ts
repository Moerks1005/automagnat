import { randomChance } from '../prng';
import { computeCompanyCapabilities } from './skillsWorkforce';
import type { EraDefinition, StaticGameDataset } from '../types/dataSchemas';
import type { CompanyState, GameState, VehicleModel } from '../types/gameState';

export interface QualityRiskEvaluationResult {
  penaltiesByCompany: Record<string, number>;
  logs: string[];
}

function getAllCompanies(state: GameState): CompanyState[] {
  return [state.playerCompany, ...state.aiCompanies];
}

function applyReliabilityImageHit(company: CompanyState, delta: number, affectedRegionIds?: string[]): void {
  const drop = Math.abs(delta);
  company.globalImage.reliability = Math.max(0, Number((company.globalImage.reliability - drop).toFixed(2)));
  const targets =
    affectedRegionIds && affectedRegionIds.length > 0
      ? affectedRegionIds
      : Object.keys(company.regionalImages);
  for (const regionId of targets) {
    const img = company.regionalImages[regionId];
    if (img) {
      img.reliability = Math.max(0, Number((img.reliability - drop).toFixed(2)));
    }
  }
}

function applyPrestigeImageHit(company: CompanyState, delta: number, affectedRegionIds?: string[]): void {
  const drop = Math.abs(delta);
  company.globalImage.prestige = Math.max(0, Number((company.globalImage.prestige - drop).toFixed(2)));
  const targets =
    affectedRegionIds && affectedRegionIds.length > 0
      ? affectedRegionIds
      : Object.keys(company.regionalImages);
  for (const regionId of targets) {
    const img = company.regionalImages[regionId];
    if (img) {
      img.prestige = Math.max(0, Number((img.prestige - drop).toFixed(2)));
    }
  }
}

function computeQuarterlyRecallProbability(model: VehicleModel, riskMultiplier = 1.0): number {
  if (model.fleetOnRoad < 5) return 0;

  let prob = 0;
  if (model.attributes.reliability < 45) {
    prob += (45 - model.attributes.reliability) * 0.0025;
  } else if (model.attributes.reliability < 55) {
    prob += (55 - model.attributes.reliability) * 0.0005;
  }

  if (model.qaLevel < 0.9) {
    prob += (0.9 - model.qaLevel) * 0.14;
  } else if (model.qaLevel > 1.05) {
    prob = Math.max(0, prob - (model.qaLevel - 1.0) * 0.04);
  }

  const wq = model.workmanshipQuality ?? 50;
  if (wq < 45) {
    prob += (45 - wq) * 0.0014;
  } else if (wq > 60) {
    prob = Math.max(0, prob - (wq - 60) * 0.0006);
  }

  const mq = model.materialQuality ?? 50;
  if (mq < 40) {
    prob += (40 - mq) * 0.001;
  }

  if (model.cutCornersActive) {
    prob += 0.045;
  }

  return Math.max(0, Math.min(0.32, prob * riskMultiplier));
}

export function evaluateQualityRecallsAndScandals(
  state: GameState,
  dataset?: StaticGameDataset,
  era?: EraDefinition
): QualityRiskEvaluationResult {
  const penaltiesByCompany: Record<string, number> = {};
  const logs: string[] = [];
  const resolvedEra =
    era ??
    dataset?.eras.find((e) => state.date.year >= e.startYear && state.date.year <= e.endYear) ??
    dataset?.eras[0];

  for (const company of getAllCompanies(state)) {
    penaltiesByCompany[company.id] = 0;
    const companyLabel = company.name ?? (company.isPlayer ? state.companyName : company.id);
    const riskMultiplier = resolvedEra
      ? computeCompanyCapabilities(company, resolvedEra, state.date.year).recallRiskMultiplier
      : 1.0;

    // 1. Evaluate quality defects & recalls on models with active road fleets
    for (const model of company.models) {
      if (model.fleetOnRoad <= 0 || model.status === 'in_rd') continue;

      const recallProb = computeQuarterlyRecallProbability(model, riskMultiplier);
      if (recallProb <= 0) continue;

      const roll = randomChance(state.prngState, recallProb);
      state.prngState = roll.nextState;

      if (roll.hit) {
        const affectedRate = model.cutCornersActive ? 0.55 : model.qaLevel < 0.9 ? 0.42 : 0.3;
        const affectedUnits = Math.max(1, Math.round(model.fleetOnRoad * affectedRate));
        const recallCostPerUnit = Math.max(25, Math.round(model.unitCostUsd * (model.cutCornersActive ? 0.16 : 0.11)));
        const recallCost = affectedUnits * recallCostPerUnit;

        penaltiesByCompany[company.id] += recallCost;

        const enabledRegions = Object.entries(model.regionalSalesEnabled)
          .filter(([, enabled]) => enabled)
          .map(([regionId]) => regionId);
        const imageHit = model.cutCornersActive ? 9 : model.qaLevel < 0.9 ? 6 : 4;
        applyReliabilityImageHit(company, imageHit, enabledRegions);

        logs.push(
          `[${companyLabel}] Rückrufaktion für „${model.name}“: ${affectedUnits} Fahrzeuge betroffen, Kosten $${recallCost.toLocaleString('en-US')} (-${imageHit} Zuverlässigkeits-Image).`
        );
      }
    }

    // 2. Evaluate active gray-area risks (compliance bypasses & risky event choices)
    const remainingRisks = [];
    for (const risk of company.activeGrayAreaRisks) {
      const roll = randomChance(state.prngState, risk.quarterlyDetectionChance);
      state.prngState = roll.nextState;

      if (roll.hit) {
        let totalScandalCost = Math.round(risk.scandalCashPenaltyUsd);

        // Forced recall & deactivation of the bypass if tied to a regulation bypass
        if (risk.source === 'regulation_bypass' && risk.modelId && risk.regionId && risk.regulationId) {
          const targetModel = company.models.find((m) => m.id === risk.modelId);
          if (targetModel) {
            const bypassList = targetModel.grayAreaBypasses[risk.regionId];
            if (bypassList) {
              targetModel.grayAreaBypasses[risk.regionId] = bypassList.filter((id) => id !== risk.regulationId);
            }
            if (targetModel.fleetOnRoad > 0) {
              const forcedRetrofitUnits = Math.max(1, Math.round(targetModel.fleetOnRoad * 0.25));
              const retrofitCost = forcedRetrofitUnits * Math.max(30, Math.round(targetModel.unitCostUsd * 0.09));
              totalScandalCost += retrofitCost;
            }
          }
        }

        penaltiesByCompany[company.id] += totalScandalCost;

        const relHit = Math.max(4, Math.abs(risk.scandalImagePenalty));
        const prestigeHit = Math.max(2, Math.round(relHit * 0.5));
        const targetRegions = risk.regionId ? [risk.regionId] : undefined;
        applyReliabilityImageHit(company, relHit, targetRegions);
        applyPrestigeImageHit(company, prestigeHit, targetRegions);

        logs.push(
          `[${companyLabel}] SKANDAL aufgedeckt (${risk.label}): Strafzahlung & Zwangsrückruf $${totalScandalCost.toLocaleString('en-US')}, massiver Vertrauensverlust (-${relHit} Zuverlässigkeit, -${prestigeHit} Prestige).`
        );
      } else {
        remainingRisks.push(risk);
      }
    }
    company.activeGrayAreaRisks = remainingRisks;
  }

  return { penaltiesByCompany, logs };
}
