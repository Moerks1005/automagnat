import { MARKETING_CAMPAIGN_TYPES } from '../../data/extraFeatures';
import {
  DEALER_SERVICE_CONFIG,
  WARRANTY_POLICY_CONFIG,
  computeRegionalBrandCampaignEffects,
  getCompanyRegionDealership,
} from './distribution';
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
    const scopeWeight = camp.scope === 'global' ? 0.35 : 0.95;
    for (const axis of IMAGE_AXES) {
      const fx = meta.imageEffects[axis];
      if (!fx) continue;
      if (fx < 0 && (company.regionalImages[regionId]?.[axis] ?? company.globalImage[axis]) <= 55) {
        continue;
      }
      acc[axis] = (acc[axis] ?? 0) + fx * budgetFactor * scopeWeight;
    }
  }

  // Dedicated Regional Brand Image Campaigns
  const regionalCampFx = computeRegionalBrandCampaignEffects(company, regionId);
  for (const axis of IMAGE_AXES) {
    const val = regionalCampFx.imageBoost[axis];
    if (val) {
      acc[axis] = (acc[axis] ?? 0) + val;
    }
  }

  return acc;
}

export function updateCompanyBrandImages(
  state: GameState,
  dataset: StaticGameDataset,
  salesByCompanyRegion?: Map<string, Record<string, number>>
): void {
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

    const activeDealerRegionCount = Math.max(
      1,
      regionIds.filter((rId) => getCompanyRegionDealership(company, rId, dataset).tier !== 'none')
        .length
    );
    // Corporate marketing budget is spread thinly across active dealer regions;
    // targeted regional campaigns are much stronger for building specific regional images.
    const marketingScale = Math.min(
      1.4,
      (Math.sqrt(Math.max(0, company.marketingBudgetUsd) / 4000) * 0.55) /
        Math.sqrt(activeDealerRegionCount)
    );

    const warrantyCfg =
      WARRANTY_POLICY_CONFIG[company.warrantyPolicy ?? 'statutory'] ??
      WARRANTY_POLICY_CONFIG.statutory;
    const companyRegionSales = salesByCompanyRegion?.get(company.id) ?? {};

    // Precompute signal per model
    const modelSignals = new Map<string, BrandImage>();
    for (const model of activeModels) {
      modelSignals.set(model.id, computeModelImageSignal(model, dataset));
    }

    // Extension Hook (Post-MVP): 'motorsport' channel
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
      const net = getCompanyRegionDealership(company, regionId, dataset);
      const presence = company.dealerPresence[regionId] ?? 0;
      const awareness = company.regionalBrandAwareness?.[regionId] ?? 0;
      const regionUnitsSold = companyRegionSales[regionId] ?? 0;
      const isRegionActive = net.tier !== 'none' || regionUnitsSold > 0;

      // Models relevant in this region (sold or enabled here when a dealer network exists)
      const regionalModels = isRegionActive
        ? activeModels.filter(
            (m) =>
              m.regionalSalesEnabled[regionId] ||
              (company.regionalInventory[regionId]?.[m.id] ?? 0) > 0
          )
        : [];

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
        const weight = Math.max(1, regionUnitsSold > 0 ? model.lastQuarterUnitsSold : 1);
        signalWeight += weight;
        for (const axis of IMAGE_AXES) {
          targetSignal[axis] += sig[axis] * weight;
        }
      }

      const campaignBoost = computeCampaignImageBoost(company, regionId);
      const serviceRelBonus =
        net.tier !== 'none' && net.tier !== 'factory_direct'
          ? DEALER_SERVICE_CONFIG[net.serviceLevel]?.reliabilityImageBonusPerQ ?? 0
          : 0;

      // Voluntary extended warranty gives an enormous reliability image push in active regions
      const warrantyActivityFactor =
        regionUnitsSold > 0 ? 1.0 : net.tier !== 'none' ? 0.55 : 0;
      const warrantyRelBoost =
        warrantyCfg.reliabilityImageBoostPerQ * warrantyActivityFactor;
      const warrantyPrestigeBoost =
        warrantyCfg.prestigeImageBoostPerQ * warrantyActivityFactor;

      if (signalWeight > 0 && isRegionActive) {
        // Regions where you actually sell cars earn image faster
        const salesMomentum = regionUnitsSold > 0 ? 0.11 : 0.045;
        for (const axis of IMAGE_AXES) {
          const avgTarget = targetSignal[axis] / signalWeight;
          let delta = (avgTarget - regImg[axis]) * salesMomentum;

          if (axis === company.marketingFocus && presence > 0.05) {
            delta += marketingScale * (0.35 + 0.65 * presence);
          }
          if (axis === 'innovation' && patentInnovationBoost > 0 && presence > 0.05) {
            delta += patentInnovationBoost * 0.35;
          }
          if (axis === 'reliability') {
            delta += warrantyRelBoost + serviceRelBonus;
          }
          if (axis === 'prestige') {
            delta += warrantyPrestigeBoost;
          }
          const campDelta = campaignBoost[axis] ?? 0;
          const msBonus = motorsportHookBonus[axis] ?? 0;
          regImg[axis] = clampImage(regImg[axis] + delta + campDelta + msBonus);
        }
      } else {
        // Inactive region: image can still be built via dedicated regional campaigns,
        // otherwise drifts slowly toward an unknown baseline (22)
        for (const axis of IMAGE_AXES) {
          const drift = (22 - regImg[axis]) * 0.03;
          const campDelta = campaignBoost[axis] ?? 0;
          const relService = axis === 'reliability' ? serviceRelBonus * 0.5 : 0;
          regImg[axis] = clampImage(regImg[axis] + drift + campDelta + relService);
        }
      }

      const regionWeight = Math.max(
        regionId === company.homeRegionId ? 1.6 : 0.05,
        presence * 2.0 + (awareness / 100) * 1.2
      );
      globalWeightSum += regionWeight;
      for (const axis of IMAGE_AXES) {
        weightedGlobalSum[axis] += regImg[axis] * regionWeight;
      }
    }

    if (globalWeightSum > 0) {
      for (const axis of IMAGE_AXES) {
        const regionalBlend = weightedGlobalSum[axis] / globalWeightSum;
        const patentLift = axis === 'innovation' ? patentInnovationBoost * 0.25 : 0;
        const nextVal = company.globalImage[axis] * 0.55 + regionalBlend * 0.45 + patentLift;
        company.globalImage[axis] = clampImage(nextVal);
      }
    }
  }
}
