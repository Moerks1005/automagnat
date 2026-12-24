import { evaluateModelMediaReview } from './modules/mediaReview';
import { createInitialMagazineState, ensureMagazineState } from './modules/autoFotoMagazine';
import {
  getDefaultChassisTrackWidthMm,
  getDefaultTransmissionTorqueNm,
} from './modules/componentEngineering';
import {
  buildInitialBrandAwareness,
  buildInitialRegionalDealerships,
  computeRegionBranchCount,
  syncCompanyDealerPresence,
} from './modules/distribution';
import { applyVariantSplit, setPlantOrders } from './productionLines';
import { buildStartingAiSkillsAndStaff, defaultPlayerStaffTiers } from './modules/skillsWorkforce';
import type { EraDefinition, StaticGameDataset } from './types/dataSchemas';
import type { CompanyState, DealerNetworkTier, FactoryState, GameState } from './types/gameState';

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
  if (!Array.isArray(company.regionalBrandCampaigns)) {
    company.regionalBrandCampaigns = [];
  }
  if (!company.warrantyPolicy) {
    company.warrantyPolicy = 'statutory';
  }
  if (company.lastQuarterWarrantyCostUsd === undefined) {
    company.lastQuarterWarrantyCostUsd = 0;
  }
  if (company.lastQuarterDealerNetworkCostUsd === undefined) {
    company.lastQuarterDealerNetworkCostUsd = 0;
  }
  if (!company.regionalDealerships) {
    const base = buildInitialRegionalDealerships(
      company.homeRegionId,
      dataset,
      company.isPlayer,
      !company.isPlayer
    );
    // Migrate legacy dealerPresence values if savegame already had established presence
    for (const region of dataset.regions) {
      const legacyPres = company.dealerPresence?.[region.id] ?? 0;
      if (legacyPres >= 0.78) {
        const tier: DealerNetworkTier = 'small_towns';
        base[region.id] = {
          tier,
          branchCount: computeRegionBranchCount(region.id, tier, dataset),
          serviceLevel: 0,
        };
      } else if (legacyPres >= 0.48) {
        const tier: DealerNetworkTier = 'major_cities';
        base[region.id] = {
          tier,
          branchCount: computeRegionBranchCount(region.id, tier, dataset),
          serviceLevel: 0,
        };
      } else if (legacyPres >= 0.22) {
        const tier: DealerNetworkTier = 'capitals';
        base[region.id] = {
          tier,
          branchCount: computeRegionBranchCount(region.id, tier, dataset),
          serviceLevel: 0,
        };
      }
    }
    company.regionalDealerships = base;
  }
  syncCompanyDealerPresence(company, state.date.year, dataset);

  if (!company.regionalBrandAwareness) {
    company.regionalBrandAwareness = buildInitialBrandAwareness(
      company.homeRegionId,
      dataset,
      company.isPlayer,
      !company.isPlayer
    );
  }

  if (!Array.isArray(company.unlockedSkillIds)) {
    if (company.isPlayer) {
      company.unlockedSkillIds = [];
    } else {
      const mfr = dataset.manufacturers.find((m) => m.id === company.id);
      const aiInit = mfr
        ? buildStartingAiSkillsAndStaff(mfr, state.date.year)
        : { unlockedSkillIds: [], skillPoints: 18, staffTiers: defaultPlayerStaffTiers() };
      company.unlockedSkillIds = aiInit.unlockedSkillIds;
      if (!company.staffTiers) company.staffTiers = aiInit.staffTiers;
      if (company.skillPoints === undefined) company.skillPoints = aiInit.skillPoints;
    }
  }
  if (company.skillPoints === undefined) {
    company.skillPoints = company.isPlayer ? 25 : 18;
  }
  if (!company.staffTiers) {
    company.staffTiers = defaultPlayerStaffTiers();
  }

  // Saves from before plants could build several models only knew a split between variants
  for (const fac of company.factories as Array<
    FactoryState & { variantProductionSplit?: Record<string, number> }
  >) {
    if (fac.variantProductionSplit) {
      const orders = applyVariantSplit(fac, fac.variantProductionSplit, company.models);
      setPlantOrders(fac, orders, company.models);
    }
    delete fac.variantProductionSplit;
  }

  const homeMacro =
    state.regionStates[company.homeRegionId]?.macro ??
    dataset.regions.find((r) => r.id === company.homeRegionId)?.anchors[0];

  for (const comp of company.components) {
    if (comp.transmissionSpec) {
      if (comp.transmissionSpec.torqueRatingNm === undefined) {
        comp.transmissionSpec.torqueRatingNm = getDefaultTransmissionTorqueNm(comp.transmissionSpec);
      }
      if (!comp.transmissionSpec.driveType) {
        comp.transmissionSpec.driveType = 'shaft_rwd';
      }
    }
    if (comp.chassisSpec) {
      if (comp.chassisSpec.trackWidthMm === undefined) {
        comp.chassisSpec.trackWidthMm = getDefaultChassisTrackWidthMm(comp.chassisSpec.wheelbaseMm);
      }
      if (comp.chassisSpec.suspensionStiffness === undefined) {
        comp.chassisSpec.suspensionStiffness = 50;
      }
    }
  }

  for (const model of company.models) {
    if (model.materialQuality === undefined) model.materialQuality = 50;
    if (model.workmanshipQuality === undefined) model.workmanshipQuality = 50;
    if (model.tuningFocus === undefined) model.tuningFocus = 'balanced';
    if (model.paintFinish === undefined) model.paintFinish = 'standard_color';
    if (model.visualVariantIndex === undefined) model.visualVariantIndex = 1;
    if (!Array.isArray(model.extraFeatures)) model.extraFeatures = [];
    if (model.optionalExtraRevenuePerUnitUsd === undefined) model.optionalExtraRevenuePerUnitUsd = 0;
    if (model.optionalExtraCostPerUnitUsd === undefined) model.optionalExtraCostPerUnitUsd = 0;
    if (model.experienceUnits === undefined) model.experienceUnits = model.cumulativeUnitsSold;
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

/** Everything after the brand in the names that rivals give their models, parts and plants */
const RIVAL_NAME_SUFFIX =
  /(Grand|Volks|Tourer|Serie|Geschlossene|Transporter|Typ-|2-Gang|3-Gang|Getriebe|Standard-|Fahrgestell|Chassis|Stammwerk|Fließbandwerk|\d+-Zyl\.)/;

function replaceInStrings<T>(value: T, replacements: Array<[string, string]>): T {
  if (typeof value === 'string') {
    return replacements.reduce<string>((text, [from, to]) => text.split(from).join(to), value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((entry) => replaceInStrings(entry, replacements)) as T;
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, replaceInStrings(entry, replacements)])
    ) as T;
  }
  return value;
}

/** Saves from before the brand renaming still carry real-world company and model names */
function renameLegacyBrands(state: GameState, dataset: StaticGameDataset): void {
  const replacements: Array<[string, string]> = [];

  for (const ai of state.aiCompanies) {
    const mfr = dataset.manufacturers.find((m) => m.id === ai.id);
    if (!mfr) continue;
    const mergedFrom = dataset.manufacturers.find(
      (m) =>
        m.mergerRule?.mergeWithId === ai.id && state.triggeredEventIds.includes(`merged_${m.id}`)
    );
    const currentName = mergedFrom?.mergerRule?.resultingName ?? mfr.defaultName;
    if (ai.name === currentName) continue;
    if (ai.name) replacements.push([ai.name, currentName]);
    ai.name = currentName;

    for (const item of [...ai.models, ...ai.components, ...ai.factories]) {
      const suffixStart = item.name.search(RIVAL_NAME_SUFFIX);
      if (suffixStart <= 0) continue;
      const renamed = `${mfr.shortName} ${item.name.slice(suffixStart)}`;
      replacements.push([item.name, renamed]);
      item.name = renamed;
    }
  }

  if (replacements.length === 0) return;
  // Longest first, so that "Example Tourer 1900 Spezial" is not caught by "Example Tourer 1900"
  replacements.sort((a, b) => b[0].length - a[0].length);
  state.annualTop10History = replaceInStrings(state.annualTop10History, replacements);
  for (const ai of state.aiCompanies) ai.models = replaceInStrings(ai.models, replacements);
  if (state.magazine) state.magazine = replaceInStrings(state.magazine, replacements);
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

  renameLegacyBrands(state, dataset);

  if (!state.magazine) {
    createInitialMagazineState(state, dataset);
  } else {
    ensureMagazineState(state);
  }

  return state;
}
