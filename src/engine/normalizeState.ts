import { evaluateModelMediaReview } from './modules/mediaReview';
import type { EraDefinition, StaticGameDataset } from './types/dataSchemas';
import type { CompanyState, GameState } from './types/gameState';

function resolveEra(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

function normalizeCompany(
  company: CompanyState,
  state: GameState,
  era: EraDefinition,
  dataset: StaticGameDataset
): CompanyState {
  if (!Array.isArray(company.marketingCampaigns)) {
    company.marketingCampaigns = [];
  }

  for (const fac of company.factories) {
    if (fac.variantProductionSplit === undefined) {
      fac.variantProductionSplit = undefined;
    }
  }

  const homeMacro =
    state.regionStates[company.homeRegionId]?.macro ??
    dataset.regions.find((r) => r.id === company.homeRegionId)?.anchors[0];

  for (const model of company.models) {
    if (model.materialQuality === undefined) model.materialQuality = 50;
    if (model.workmanshipQuality === undefined) model.workmanshipQuality = 50;
    if (model.tuningFocus === undefined) model.tuningFocus = 'balanced';
    if (model.paintFinish === undefined) model.paintFinish = 'standard_color';
    if (!Array.isArray(model.extraFeatures)) model.extraFeatures = [];
    if (model.optionalExtraRevenuePerUnitUsd === undefined) model.optionalExtraRevenuePerUnitUsd = 0;
    if (model.optionalExtraCostPerUnitUsd === undefined) model.optionalExtraCostPerUnitUsd = 0;
    if (model.currentYearUnitsSold === undefined) model.currentYearUnitsSold = 0;
    if (model.lastYearUnitsSold === undefined) model.lastYearUnitsSold = 0;
    if (model.launchedYear === undefined) model.launchedYear = state.date.year;

    if ((model.status === 'active' || model.status === 'facelift') && !model.mediaReview) {
      model.mediaReview = evaluateModelMediaReview(model, company, {
        year: state.date.year,
        quarter: state.date.quarter,
        era,
        homeMacro,
        dataset,
      });
    }
  }

  return company;
}

export function normalizeGameState(state: GameState, dataset: StaticGameDataset): GameState {
  if (!Array.isArray(state.annualTop10History)) {
    state.annualTop10History = [];
  }

  const era = resolveEra(dataset, state.date.year);
  normalizeCompany(state.playerCompany, state, era, dataset);
  for (const ai of state.aiCompanies) {
    normalizeCompany(ai, state, era, dataset);
  }

  return state;
}
