import { MARKETING_CAMPAIGN_TYPES } from '../../data/extraFeatures';
import type { ImageAxis, StaticGameDataset } from '../types/dataSchemas';
import type { BrandImage, CompanyState, GameState, VehicleModel } from '../types/gameState';

const IMAGE_AXES: ImageAxis[] = ['prestige', 'sportiness', 'reliability', 'innovation'];

function clampImage(value: number): number {
  return Math.max(0, Math.min(100, Number(value.toFixed(1))));
}

function createImageFrom(src: BrandImage): BrandImage {
  return {
    prestige: src.prestige,
    sportiness: src.sportiness,
    reliability: src.reliability,
    innovation: src.innovation,
  };
}

function getAllCompanies(state: GameState): CompanyState[] {
  return [state.playerCompany, ...state.aiCompanies];
}

function computeModelImageSignal(
  model: VehicleModel,
  dataset: StaticGameDataset
): BrandImage {
  const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
  const avgPrice =
    Object.values(model.regionalPrices).length > 0
      ? Object.values(model.regionalPrices).reduce((a, b) => a + b, 0) /
        Object.values(model.regionalPrices).length
      : model.unitCostUsd * 1.25;

  const isLuxuryStyle = body?.targetSegments.includes('luxury') || body?.targetSegments.includes('executive');
  const isSportStyle = body?.targetSegments.includes('sport');

  const pricePrestigeBoost = Math.min(22, Math.max(-12, (avgPrice - 1100) / 110));
  const prestigeSignal =
    0.45 * model.attributes.comfort +
    0.35 * model.attributes.style +
    (isLuxuryStyle ? 12 : 0) +
    pricePrestigeBoost;

  const sportinessSignal =
    0.62 * model.attributes.performance +
    0.28 * model.attributes.style +
    (isSportStyle ? 14 : 0);

  const safetyComponent = Math.min(100, model.safetyStars * 19);
  const reliabilitySignal =
    0.72 * model.attributes.reliability +
    0.28 * safetyComponent -
    (model.cutCornersActive ? 10 : 0);

  const techFeatureBonus = Math.min(18, model.subsystemTechIds.length * 4.5);
  const innovationSignal =
    0.38 * model.attributes.efficiency +
    0.34 * model.attributes.safety +
    0.18 * model.attributes.style +
    techFeatureBonus;

  return {
    prestige: clampImage(prestigeSignal),
    sportiness: clampImage(sportinessSignal),
    reliability: clampImage(reliabilitySignal),
    innovation: clampImage(innovationSignal),
  };
}

function computeCampaignImageBoost(
  company: CompanyState,
  regionId: string
): Partial<BrandImage> {
  const campaigns = company.marketingCampaigns ?? [];
  if (campaigns.length === 0) return {};

  const acc: Partial<BrandImage> = {};
  for (const camp of campaigns) {
    if (camp.quartersRemaining <= 0) continue;
    if (camp.scope === 'region' && camp.targetRegionId !== regionId) continue;
    const meta = MARKETING_CAMPAIGN_TYPES[camp.type];
    if (!meta) continue;
    const budgetFactor = Math.min(
      1.8,
      Math.sqrt(Math.max(0, camp.quarterlyBudgetUsd) / 1500) * 0.65
    );
    const scopeWeight = camp.scope === 'global' ? 0.55 : 0.85;
    for (const axis of IMAGE_AXES) {
      const fx = meta.imageEffects[axis];
      if (!fx) continue;
      if (fx < 0 && (company.regionalImages[regionId]?.[axis] ?? company.globalImage[axis]) <= 55) {
        continue;
      }
      acc[axis] = (acc[axis] ?? 0) + fx * budgetFactor * scopeWeight;
    }
  }
  return acc;
}

export function updateCompanyBrandImages(state: GameState, dataset: StaticGameDataset): void {
  const allCompanies = getAllCompanies(state);
  const regionIds = dataset.regions.map((r) => r.id);

  for (const company of allCompanies) {
    const activeModels = company.models.filter(
      (m) => m.status === 'active' || m.status === 'facelift'
    );
    const ownedActivePatents = state.patents.filter(
      (p) => p.ownerCompanyId === company.id && p.expiresQuarter > state.date.totalQuartersElapsed
    );
    const patentInnovationBoost = Math.min(2.2, ownedActivePatents.length * 0.75);

    // Marketing push: diminishing returns curve so huge budgets cannot buy instant 100 image
    const marketingScale = Math.min(2.0, Math.sqrt(Math.max(0, company.marketingBudgetUsd) / 4000) * 0.7);

    // Precompute signal per model
    const modelSignals = new Map<string, BrandImage>();
    for (const model of activeModels) {
      modelSignals.set(model.id, computeModelImageSignal(model, dataset));
    }

    // Extension Hook (Post-MVP): 'motorsport' channel will feed racing podiums, championship wins
    // and factory-team visibility directly into regional & global `sportiness` and `prestige`
    // via `state.extensions?.motorsport`.
    const motorsportHookBonus: Partial<BrandImage> = {};
    void state.extensions?.motorsport;

    let globalWeightSum = 0;
    const weightedGlobalSum: BrandImage = {
      prestige: 0,
      sportiness: 0,
      reliability: 0,
      innovation: 0,
    };

    for (const regionId of regionIds) {
      if (!company.regionalImages[regionId]) {
        company.regionalImages[regionId] = createImageFrom(company.globalImage);
      }
      const regImg = company.regionalImages[regionId];

      // Models relevant in this region (sold or enabled here)
      const regionalModels = activeModels.filter(
        (m) => m.regionalSalesEnabled[regionId] || (company.regionalInventory[regionId]?.[m.id] ?? 0) > 0
      );

      let signalWeight = 0;
      const targetSignal: BrandImage = {
        prestige: 0,
        sportiness: 0,
        reliability: 0,
        innovation: 0,
      };

      for (const model of regionalModels) {
        const sig = modelSignals.get(model.id);
        if (!sig) continue;
        const weight = Math.max(1, model.lastQuarterUnitsSold);
        signalWeight += weight;
        for (const axis of IMAGE_AXES) {
          targetSignal[axis] += sig[axis] * weight;
        }
      }

      const presence = company.dealerPresence[regionId] ?? 0;
      const campaignBoost = computeCampaignImageBoost(company, regionId);

      if (signalWeight > 0) {
        for (const axis of IMAGE_AXES) {
          const avgTarget = targetSignal[axis] / signalWeight;
          let delta = (avgTarget - regImg[axis]) * 0.1;

          if (axis === company.marketingFocus && (presence > 0.05 || regionId === company.homeRegionId)) {
            delta += marketingScale * (0.4 + 0.6 * presence);
          }
          if (axis === 'innovation' && patentInnovationBoost > 0) {
            delta += patentInnovationBoost * 0.4;
          }
          const campDelta = campaignBoost[axis] ?? 0;
          const msBonus = motorsportHookBonus[axis] ?? 0;
          regImg[axis] = clampImage(regImg[axis] + delta + campDelta + msBonus);
        }
      } else {
        // Gentle decay toward neutral baseline when inactive in a region
        for (const axis of IMAGE_AXES) {
          const drift = (32 - regImg[axis]) * 0.025;
          const mkt =
            axis === company.marketingFocus && regionId === company.homeRegionId
              ? marketingScale * 0.35
              : 0;
          const campDelta = campaignBoost[axis] ?? 0;
          regImg[axis] = clampImage(regImg[axis] + drift + mkt + campDelta * 0.5);
        }
      }

      const regionWeight = Math.max(
        regionId === company.homeRegionId ? 1.5 : 0.1,
        presence * 2.0
      );
      globalWeightSum += regionWeight;
      for (const axis of IMAGE_AXES) {
        weightedGlobalSum[axis] += regImg[axis] * regionWeight;
      }
    }

    if (globalWeightSum > 0) {
      for (const axis of IMAGE_AXES) {
        const regionalBlend = weightedGlobalSum[axis] / globalWeightSum;
        const patentLift = axis === 'innovation' ? patentInnovationBoost * 0.35 : 0;
        const mktLift = axis === company.marketingFocus ? marketingScale * 0.25 : 0;
        const nextVal = company.globalImage[axis] * 0.65 + regionalBlend * 0.35 + patentLift + mktLift;
        company.globalImage[axis] = clampImage(nextVal);
      }
    }
  }
}
