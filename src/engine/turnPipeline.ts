import { MARKETING_CAMPAIGN_TYPES } from '../data/extraFeatures';
import { STAFF_DEPARTMENTS } from '../data/skills';
import {
  FACTORY_TIERS,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  getTierUpgradeOffer,
  syncFactoryFigures,
} from './factoryTiers';
import {
  getBodyStylePopularityAtDate,
  getCommodityPricesAtDate,
  getRegionMacroAtDate,
} from './interpolator';
import { runAiQuarterDecisions, spawnNewAiManufacturers } from './modules/ai';
import { describePriceWar } from './modules/rivalMoves';
import {
  generateAnnualMagazineAwards,
  generateQuarterlyComparisonTests,
  recordMagazineArticle,
} from './modules/autoFotoMagazine';
import {
  REGIONAL_CAMPAIGN_FOCUS_META,
  computeActiveRegionalBrandCampaignSpendUsd,
  computeCompanyDealerNetworkQuarterlyCost,
  computeCompanyWarrantyCosts,
  computeDealerTierChangeCost,
  computeServiceLevelChangeCost,
  getCompanyRegionDealership,
  syncCompanyDealerPresence,
  updateRegionalBrandAwareness,
} from './modules/distribution';
import {
  applyActiveEventsToMacro,
  getActiveMacroInterestDeltaPct,
  processMacroEventsAndTriggers,
  resolveBoardEventChoice,
} from './modules/events';
import {
  computeAvailableCreditUsd,
  computeCreditSpreadPct,
  finalizeQuarterFinances,
} from './modules/finance';
import {
  FINANCE_COMPANY_COST_USD,
  isFinanceModeAvailable,
  settleCarFinance,
} from './modules/carFinance';
import { canRace, computeRaceCostUsd, getRace, runRace } from './modules/motorsport';
import {
  changeWorkforcePolicy,
  computeWarrantyFactor,
  raiseWageDemand,
  settleWageDemand,
} from './modules/workforce';
import { updateCompanyBrandImages } from './modules/image';
import { executeManagers } from './modules/managers';
import { runGlobalMarketSimulation } from './modules/market';
import { evaluateModelMediaReviewWithRng } from './modules/mediaReview';
import {
  computePatentLicenseFeeUsd,
  expirePatents,
  getMissingPrerequisites,
  grantPatentIfEligible,
  settlePatentRoyalties,
} from './modules/patents';
import { advanceFactoriesAndProduce } from './modules/production';
import { evaluateQualityRecallsAndScandals } from './modules/qualityRisk';
import {
  advanceCompanyRd,
  applyFaceliftToModel,
  createComponentFromPayload,
  createModelVariantFromPayload,
  createVehicleModelFromPayload,
  getPlayerRdSpeedMultiplier,
  recomputeModelAttributesAndCosts,
} from './modules/rd';
import {
  advanceSkillTraining,
  continueTechPlan,
  getTechPlan,
  sanitizeSkillPlan,
  setTechPlan,
  type TechPlanContext,
} from './modules/researchPlan';
import { evaluateAllCompaniesCompliance, syncActiveRegulations } from './modules/regulations';
import {
  awardQuarterlySkillPoints,
  computeCompanyCapabilities,
  computeStaffQuarterlyWagesUsd,
  setCompanyStaffTier,
} from './modules/skillsWorkforce';
import { createSupplierComponent, rollSupplierDisruptions } from './modules/suppliers';
import type { PlayerCommand } from './types/commands';
import type { EraDefinition, StaticGameDataset } from './types/dataSchemas';
import type {
  AnnualTop10Report,
  CompanyState,
  FactoryState,
  GameState,
  GlobalModelRankingEntry,
  LoanRecord,
  ModelMarketingCampaign,
  RaceEntry,
  RegionalBrandCampaign,
  WageDemandAnswer,
} from './types/gameState';
import type {
  HistorySnapshot,
  ModelMediaReviewEntry,
  ModelSalesSummary,
  OneOffPayment,
  QuarterReport,
} from './types/report';

function resolveEraFromDataset(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

const MAX_RACE_REPORTS = 24;

function formatUsd(amount: number): string {
  return `$${Math.round(amount).toLocaleString('de-DE')}`;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getUmrüstungCostDiscount(company: CompanyState, dataset: StaticGameDataset): number {
  const prodMgr = company.managers.production;
  if (!prodMgr || !prodMgr.enabled) return 0;
  const arch = dataset.managers.find((m) => m.id === prodMgr.archetypeId);
  if (arch && arch.perkEffect.metric === 'retooling_discount') {
    return clamp(arch.perkEffect.value, 0, 0.25);
  }
  return 0;
}

function computeActiveCampaignSpendUsd(company: CompanyState): number {
  return (company.marketingCampaigns ?? [])
    .filter((c) => c.quartersRemaining > 0)
    .reduce((sum, c) => sum + Math.max(0, c.quarterlyBudgetUsd), 0);
}

function buildAnnualTop10Report(
  state: GameState,
  year: number,
  dataset: StaticGameDataset
): AnnualTop10Report {
  const mfrNameMap = new Map(dataset.manufacturers.map((m) => [m.id, m.shortName]));
  const companies = [state.playerCompany, ...state.aiCompanies];
  const allEntries: GlobalModelRankingEntry[] = [];

  for (const company of companies) {
    const companyName = company.isPlayer
      ? state.companyName
      : (company.name ?? mfrNameMap.get(company.id) ?? company.id);

    for (const m of company.models) {
      if (m.status === 'in_rd') continue;
      const yearUnitsSold = m.currentYearUnitsSold ?? m.lastQuarterUnitsSold ?? 0;
      const enabledPrices = Object.entries(m.regionalPrices)
        .filter(([rId]) => m.regionalSalesEnabled[rId] !== false)
        .map(([, p]) => p);
      const allPrices = enabledPrices.length > 0 ? enabledPrices : Object.values(m.regionalPrices);
      const avgPriceUsd =
        allPrices.length > 0
          ? Math.round(allPrices.reduce((s, p) => s + p, 0) / allPrices.length)
          : Math.round(m.unitCostUsd * 1.3);
      const modelEra = resolveEraFromDataset(dataset, m.launchedYear ?? year);

      allEntries.push({
        rank: 0,
        modelId: m.id,
        modelName: m.name,
        companyId: company.id,
        companyName,
        isPlayer: company.isPlayer,
        bodyStyleId: m.bodyStyleId,
        yearUnitsSold,
        quarterUnitsSold: m.lastQuarterUnitsSold,
        cumulativeUnitsSold: m.cumulativeUnitsSold,
        avgPriceUsd,
        mediaGrade: m.mediaReview?.overallGrade ?? null,
        eraThemeId: modelEra.themeId,
        parentModelId: m.parentModelId,
        variantLabel: m.variantLabel,
      });

      m.lastYearUnitsSold = yearUnitsSold;
    }
  }

  allEntries.sort((a, b) => {
    if (b.yearUnitsSold !== a.yearUnitsSold) return b.yearUnitsSold - a.yearUnitsSold;
    if (b.cumulativeUnitsSold !== a.cumulativeUnitsSold) {
      return b.cumulativeUnitsSold - a.cumulativeUnitsSold;
    }
    return a.modelId.localeCompare(b.modelId);
  });

  const rankedAll = allEntries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const totalGlobalYearUnits = rankedAll.reduce((sum, e) => sum + e.yearUnitsSold, 0);
  const playerBestEntry = rankedAll.find((e) => e.isPlayer);

  return {
    year,
    totalGlobalYearUnits,
    entries: rankedAll.slice(0, 10),
    playerBestRank: playerBestEntry ? playerBestEntry.rank : null,
  };
}

function applyPlayerCommandsInternal(
  state: GameState,
  commands: PlayerCommand[],
  dataset: StaticGameDataset
): {
  cashDeltaUsd: number;
  eventCashDeltaUsd: number;
  manualOverrideKeys: Set<string>;
  rejectedCommands: string[];
  completedSkillName?: string;
  oneOffPayments: OneOffPayment[];
  wageAnswer?: WageDemandAnswer;
  raceEntry?: RaceEntry;
} {
  const player = state.playerCompany;
  const era = resolveEraFromDataset(dataset, state.date.year);
  const currentQ = state.date.totalQuartersElapsed;
  const manualOverrideKeys = new Set<string>();
  let cashDeltaUsd = 0;
  let eventCashDeltaUsd = 0;
  let cmdSeq = 0;
  const rejectedCommands: string[] = [];
  const oneOffPayments: OneOffPayment[] = [];
  let wageAnswer: WageDemandAnswer | undefined;
  let raceEntry: RaceEntry | undefined;
  /** Names a payment for the quarter report; costs that belong to the net result set inResult */
  const notePayment = (
    label: string,
    amountUsd: number,
    inResult = false,
    explanation?: string
  ): void => {
    if (amountUsd !== 0) oneOffPayments.push({ label, amountUsd, inResult, explanation });
  };
  const regionLabel = (regionId: string): string =>
    dataset.regions.find((region) => region.id === regionId)?.defaultName ?? regionId;
  const techPlanContext: TechPlanContext = {
    dataset,
    patents: state.patents,
    year: state.date.year,
    currentQ: state.date.totalQuartersElapsed,
  };
  const canAfford = (costUsd: number, label: string): boolean => {
    if (costUsd <= 0 || player.cashUsd >= costUsd) return true;
    rejectedCommands.push(
      `${label}: zu wenig Geld in der Kasse (nötig: ${formatUsd(costUsd)}, vorhanden: ${formatUsd(player.cashUsd)}).`
    );
    return false;
  };

  for (const cmd of commands) {
    cmdSeq += 1;
    const uidSuffix = `${currentQ}_${cmdSeq}`;

    switch (cmd.type) {
      case 'startComponentRd': {
        const compId = `comp_p_${uidSuffix}`;
        const comp = createComponentFromPayload(
          compId,
          cmd.payload,
          era,
          player.unlockedTechIds,
          currentQ,
          player,
          state.date.year
        );
        player.components.push(comp);
        manualOverrideKeys.add('rd_component');
        break;
      }

      case 'buySupplierComponent': {
        const compId = `supcomp_p_${uidSuffix}`;
        const comp = createSupplierComponent(
          compId,
          cmd.payload.supplierId,
          cmd.payload.offeringId,
          cmd.payload.customName,
          currentQ,
          dataset
        );
        player.components.push(comp);
        break;
      }

      case 'startModelDesign': {
        const modelId = `model_p_${uidSuffix}`;
        const model = createVehicleModelFromPayload(
          modelId,
          cmd.payload,
          player,
          era,
          dataset,
          state.commodityPrices,
          state.date.year
        );
        player.models.push(model);
        manualOverrideKeys.add(`price:${modelId}:*`);
        break;
      }

      case 'startFacelift': {
        const idx = player.models.findIndex((m) => m.id === cmd.payload.modelId);
        if (idx !== -1) {
          player.models[idx] = applyFaceliftToModel(
            player.models[idx],
            cmd.payload,
            player,
            era,
            state.date.year
          );
          manualOverrideKeys.add(`facelift:${cmd.payload.modelId}`);
        }
        break;
      }

      case 'createModelVariant': {
        const parent = player.models.find((m) => m.id === cmd.payload.parentModelId);
        if (
          parent &&
          !parent.parentModelId &&
          parent.status !== 'in_rd' &&
          player.unlockedTechIds.includes('tech_modular_variants')
        ) {
          const modelId = `model_p_${uidSuffix}`;
          const variant = createModelVariantFromPayload(
            modelId,
            cmd.payload,
            parent,
            player,
            era,
            dataset,
            state.commodityPrices,
            state.date.year
          );
          player.models.push(variant);
          manualOverrideKeys.add(`price:${modelId}:*`);
        }
        break;
      }

      case 'discontinueModel': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          model.status = 'discontinued';
          player.marketingCampaigns = (player.marketingCampaigns ?? []).filter(
            (c) => c.modelId !== model.id
          );
          for (const fac of player.factories) {
            if (fac.variantProductionSplit && model.id in fac.variantProductionSplit) {
              const nextSplit = { ...fac.variantProductionSplit };
              delete nextSplit[model.id];
              fac.variantProductionSplit =
                Object.keys(nextSplit).length > 0 ? nextSplit : undefined;
            }
            if (fac.assignedModelId === model.id) {
              fac.assignedModelId = null;
              fac.targetProductionUnits = 0;
              fac.variantProductionSplit = undefined;
            }
          }
        }
        break;
      }

      case 'setModelPrice': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          model.regionalPrices[cmd.payload.regionId] = Math.max(
            50,
            Math.round(cmd.payload.priceUsd)
          );
          manualOverrideKeys.add(`price:${model.id}:${cmd.payload.regionId}`);
        }
        break;
      }

      case 'setModelGlobalPrice': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          const roundedPrice = Math.max(50, Math.round(cmd.payload.priceUsd));
          for (const region of dataset.regions) {
            model.regionalPrices[region.id] = roundedPrice;
            manualOverrideKeys.add(`price:${model.id}:${region.id}`);
          }
          manualOverrideKeys.add(`price:${model.id}:*`);
        }
        break;
      }

      case 'toggleModelRegion': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          model.regionalSalesEnabled[cmd.payload.regionId] = cmd.payload.enabled;
          manualOverrideKeys.add(`region:${model.id}:${cmd.payload.regionId}`);
        }
        break;
      }

      case 'startModelCampaign': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        const meta = MARKETING_CAMPAIGN_TYPES[cmd.payload.type];
        if (model && meta && model.status !== 'in_rd' && model.status !== 'discontinued') {
          const budget = clamp(
            Math.round(cmd.payload.quarterlyBudgetUsd),
            meta.minBudgetUsd,
            meta.maxBudgetUsd
          );
          const duration = clamp(Math.round(cmd.payload.durationQuarters), 1, 4);
          const existing = (player.marketingCampaigns ?? []).filter(
            (c) =>
              !(
                c.modelId === model.id &&
                c.type === cmd.payload.type &&
                c.scope === cmd.payload.scope &&
                c.targetRegionId ===
                  (cmd.payload.scope === 'region' ? cmd.payload.targetRegionId : undefined)
              )
          );
          const newCamp: ModelMarketingCampaign = {
            id: `camp_p_${uidSuffix}`,
            modelId: model.id,
            type: cmd.payload.type,
            scope: cmd.payload.scope,
            targetRegionId:
              cmd.payload.scope === 'region' ? cmd.payload.targetRegionId : undefined,
            quarterlyBudgetUsd: budget,
            quartersTotal: duration,
            quartersRemaining: duration,
            startedQuarter: currentQ,
          };
          player.marketingCampaigns = [...existing, newCamp];
        }
        break;
      }

      case 'cancelModelCampaign': {
        player.marketingCampaigns = (player.marketingCampaigns ?? []).filter(
          (c) => c.id !== cmd.payload.campaignId
        );
        break;
      }

      case 'setRegionalDealerTier': {
        const { regionId, tier } = cmd.payload;
        const regionExists = dataset.regions.some((r) => r.id === regionId);
        if (regionExists) {
          const hasActiveFactory = player.factories.some(
            (f) => f.regionId === regionId && f.status === 'active'
          );
          if (tier === 'factory_direct' && !hasActiveFactory) {
            break;
          }
          if (!player.regionalDealerships) {
            player.regionalDealerships = {};
          }
          const current = getCompanyRegionDealership(player, regionId, dataset);
          if (current.tier !== tier) {
            const wageIndex = state.regionStates[regionId]?.macro.wageIndex ?? 1.0;
            const { setupCostUsd, newBranchCount } = computeDealerTierChangeCost(
              current,
              tier,
              regionId,
              dataset,
              wageIndex
            );
            if (!canAfford(setupCostUsd, 'Ausbau des Händlernetzes')) break;
            if (setupCostUsd > 0) {
              player.cashUsd -= setupCostUsd;
              cashDeltaUsd -= setupCostUsd;
              notePayment(`Händlernetz ${regionLabel(regionId)} geändert`, -setupCostUsd);
            }
            player.regionalDealerships[regionId] = {
              tier,
              branchCount: newBranchCount,
              serviceLevel: tier === 'none' || tier === 'factory_direct' ? 0 : current.serviceLevel,
            };
            syncCompanyDealerPresence(player, state.date.year, dataset);
            manualOverrideKeys.add(`dealer:${regionId}`);
          }
        }
        break;
      }

      case 'setRegionalServiceLevel': {
        const { regionId, serviceLevel } = cmd.payload;
        if (!player.regionalDealerships) {
          player.regionalDealerships = {};
        }
        const current = getCompanyRegionDealership(player, regionId, dataset);
        if (
          current.tier !== 'none' &&
          current.tier !== 'factory_direct' &&
          current.serviceLevel !== serviceLevel
        ) {
          const wageIndex = state.regionStates[regionId]?.macro.wageIndex ?? 1.0;
          const upgradeCost = computeServiceLevelChangeCost(current, serviceLevel, wageIndex);
          if (!canAfford(upgradeCost, 'Ausbau der Werkstätten')) break;
          if (upgradeCost > 0) {
            player.cashUsd -= upgradeCost;
            cashDeltaUsd -= upgradeCost;
            notePayment(`Werkstätten ${regionLabel(regionId)} ausgebaut`, -upgradeCost);
          }
          player.regionalDealerships[regionId] = {
            ...current,
            serviceLevel,
          };
          syncCompanyDealerPresence(player, state.date.year, dataset);
          manualOverrideKeys.add(`dealer_service:${regionId}`);
        }
        break;
      }

      case 'setWarrantyPolicy': {
        player.warrantyPolicy = cmd.payload.policy;
        manualOverrideKeys.add('warranty_policy');
        break;
      }

      case 'startRegionalBrandCampaign': {
        const { regionId, focus, quarterlyBudgetUsd, durationQuarters } = cmd.payload;
        const meta = REGIONAL_CAMPAIGN_FOCUS_META[focus];
        const regionExists = dataset.regions.some((r) => r.id === regionId);
        if (meta && regionExists) {
          const budget = clamp(
            Math.round(quarterlyBudgetUsd),
            meta.minBudgetUsd,
            meta.maxBudgetUsd
          );
          const duration = clamp(Math.round(durationQuarters), 1, 4);
          const existing = (player.regionalBrandCampaigns ?? []).filter(
            (c) => !(c.regionId === regionId && c.focus === focus)
          );
          const newCamp: RegionalBrandCampaign = {
            id: `regcamp_p_${uidSuffix}`,
            regionId,
            focus,
            quarterlyBudgetUsd: budget,
            quartersTotal: duration,
            quartersRemaining: duration,
            startedQuarter: currentQ,
          };
          player.regionalBrandCampaigns = [...existing, newCamp];
        }
        break;
      }

      case 'cancelRegionalBrandCampaign': {
        player.regionalBrandCampaigns = (player.regionalBrandCampaigns ?? []).filter(
          (c) => c.id !== cmd.payload.campaignId
        );
        break;
      }

      case 'setModelQaAndShortcut': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          model.qaLevel = clamp(cmd.payload.qaLevel, 0.5, 1.5);
          model.cutCornersActive = cmd.payload.cutCornersActive;
          if (model.pendingFacelift) {
            model.pendingFacelift.qaLevel = model.qaLevel;
            model.pendingFacelift.cutCornersActive = model.cutCornersActive;
          }
          recomputeModelAttributesAndCosts(
            model,
            player.components,
            era,
            dataset,
            state.commodityPrices,
            player,
            state.date.year
          );
        }
        break;
      }

      case 'toggleGrayAreaBypass': {
        const model = player.models.find((m) => m.id === cmd.payload.modelId);
        if (model) {
          const currentList = model.grayAreaBypasses[cmd.payload.regionId] ?? [];
          if (cmd.payload.enabled) {
            if (!currentList.includes(cmd.payload.regulationId)) {
              model.grayAreaBypasses[cmd.payload.regionId] = [
                ...currentList,
                cmd.payload.regulationId,
              ];
            }
            const regDef = dataset.regulations.find((r) => r.id === cmd.payload.regulationId);
            const bypassDef = regDef?.grayAreaBypass;
            const alreadyActive = player.activeGrayAreaRisks.some(
              (r) =>
                r.source === 'regulation_bypass' &&
                r.modelId === model.id &&
                r.regionId === cmd.payload.regionId &&
                r.regulationId === cmd.payload.regulationId
            );
            if (bypassDef && !alreadyActive) {
              player.activeGrayAreaRisks.push({
                id: `bypass_${model.id}_${cmd.payload.regionId}_${cmd.payload.regulationId}`,
                source: 'regulation_bypass',
                label: `${model.name} (${cmd.payload.regionId}): ${bypassDef.label}`,
                modelId: model.id,
                regionId: cmd.payload.regionId,
                regulationId: cmd.payload.regulationId,
                quarterlyDetectionChance: bypassDef.quarterlyDetectionChance,
                scandalCashPenaltyUsd: bypassDef.scandalFineUsd,
                scandalImagePenalty: bypassDef.imagePenaltyReliability,
                startedQuarter: currentQ,
              });
            }
          } else {
            model.grayAreaBypasses[cmd.payload.regionId] = currentList.filter(
              (id) => id !== cmd.payload.regulationId
            );
            player.activeGrayAreaRisks = player.activeGrayAreaRisks.filter(
              (r) =>
                !(
                  r.source === 'regulation_bypass' &&
                  r.modelId === model.id &&
                  r.regionId === cmd.payload.regionId &&
                  r.regulationId === cmd.payload.regulationId
                )
            );
          }
        }
        break;
      }

      case 'startTechResearch': {
        const { techId } = cmd.payload;
        const plan = getTechPlan(player).filter((id) => id !== techId);
        setTechPlan(player, [techId, ...plan], techPlanContext);
        manualOverrideKeys.add('rd_tech');
        break;
      }

      case 'setTechQueue': {
        setTechPlan(player, cmd.payload.techIds, techPlanContext);
        manualOverrideKeys.add('rd_tech');
        break;
      }

      case 'unlockSkill': {
        player.skillQueue = sanitizeSkillPlan(
          [...(player.skillQueue ?? []), cmd.payload.skillId],
          player.unlockedSkillIds ?? [],
          state.date.year
        );
        break;
      }

      case 'setSkillQueue': {
        player.skillQueue = sanitizeSkillPlan(
          cmd.payload.skillIds,
          player.unlockedSkillIds ?? [],
          state.date.year
        );
        break;
      }

      case 'setDepartmentStaffTier': {
        const res = setCompanyStaffTier(player, cmd.payload.departmentId, cmd.payload.tier);
        if (res.success && res.hiringFeeUsd > 0) {
          cashDeltaUsd -= res.hiringFeeUsd;
          eventCashDeltaUsd -= res.hiringFeeUsd;
          const department = STAFF_DEPARTMENTS.find((d) => d.id === cmd.payload.departmentId);
          notePayment(
            `Fachkräfte eingestellt: ${department?.label ?? cmd.payload.departmentId}`,
            -res.hiringFeeUsd,
            true
          );
        }
        break;
      }

      case 'setPatentPolicy': {
        const patent = state.patents.find(
          (p) => p.techId === cmd.payload.techId && p.ownerCompanyId === player.id
        );
        if (patent) {
          patent.policy = cmd.payload.policy;
          patent.royaltyPerUnitUsd = Math.max(0, Math.round(cmd.payload.royaltyPerUnitUsd));
          manualOverrideKeys.add(`patent_policy:${cmd.payload.techId}`);
        }
        break;
      }

      case 'licensePatent': {
        const patent = state.patents.find(
          (p) => p.techId === cmd.payload.techId && p.expiresQuarter > currentQ
        );
        if (patent && patent.ownerCompanyId !== player.id && patent.policy !== 'exclusive') {
          const owner = state.aiCompanies.find((c) => c.id === patent.ownerCompanyId);
          const blockedRegional =
            patent.policy === 'regional_exclusive' &&
            owner?.homeRegionId === player.homeRegionId;
          const techDef = dataset.technologies.find((t) => t.id === patent.techId);
          const missing = getMissingPrerequisites(techDef, player.unlockedTechIds, dataset);
          const alreadyLicensed = patent.licenseeCompanyIds.includes(player.id);
          if (!blockedRegional && !alreadyLicensed) {
            if (missing.length > 0) {
              rejectedCommands.push(
                `Lizenz „${techDef?.name ?? patent.techId}“: Es fehlt noch ${missing.join(', ')}.`
              );
              break;
            }
            const fee = computePatentLicenseFeeUsd(techDef);
            if (!canAfford(fee, `Lizenz „${techDef?.name ?? patent.techId}“`)) break;
            player.cashUsd -= fee;
            cashDeltaUsd -= fee;
            eventCashDeltaUsd -= fee;
            notePayment(`Lizenz „${techDef?.name ?? patent.techId}“`, -fee, true);
            if (owner) owner.cashUsd += fee;
            if (!patent.licenseeCompanyIds.includes(player.id)) {
              patent.licenseeCompanyIds.push(player.id);
            }
            if (!player.unlockedTechIds.includes(patent.techId)) {
              player.unlockedTechIds.push(patent.techId);
            }
          }
        }
        break;
      }

      case 'buildFactory': {
        const tierCfg = FACTORY_TIERS[cmd.payload.tier];
        if (tierCfg && tierCfg.availableFromYear <= state.date.year) {
          const cost = tierCfg.buildCostUsd;
          if (!canAfford(cost, `Neubau „${cmd.payload.name.trim() || 'Werk'}“`)) break;
          player.cashUsd -= cost;
          cashDeltaUsd -= cost;
          notePayment(`Neubau „${cmd.payload.name.trim() || 'Werk'}“`, -cost);
          const fac: FactoryState = {
            id: `fac_p_${uidSuffix}`,
            regionId: cmd.payload.regionId,
            name: cmd.payload.name.trim() || `${cmd.payload.regionId} Werk`,
            tier: cmd.payload.tier,
            capacityPerQuarter: tierCfg.capacityPerQuarter,
            fixedCostPerQuarterUsd: tierCfg.fixedCostPerQuarterUsd,
            status: 'building',
            quartersRemaining: tierCfg.buildQuarters,
            assignedModelId: null,
            targetProductionUnits: 0,
            exportAllocations: { [cmd.payload.regionId]: 100 },
            lastQuarterProducedUnits: 0,
          };
          player.factories.push(fac);
        }
        break;
      }

      case 'upgradeFactory': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        const targetCfg = FACTORY_TIERS[cmd.payload.targetTier];
        if (
          factory &&
          targetCfg &&
          factory.status === 'active' &&
          !factory.expansionQuartersRemaining &&
          targetCfg.availableFromYear <= state.date.year
        ) {
          const discount = getUmrüstungCostDiscount(player, dataset);
          const offer = getTierUpgradeOffer(factory, cmd.payload.targetTier);
          const cost = Math.round(offer.costUsd * (1 - discount));
          if (!canAfford(cost, `Ausbau „${factory.name}“`)) break;
          player.cashUsd -= cost;
          cashDeltaUsd -= cost;
          notePayment(`Ausbau „${factory.name}“`, -cost);
          factory.status = 'retooling';
          factory.pendingTier = cmd.payload.targetTier;
          factory.quartersRemaining = targetCfg.retoolQuarters;
        }
        break;
      }

      case 'expandFactory': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        const offer = factory ? getExpansionOffer(factory) : null;
        if (factory && offer) {
          const cost = Math.round(offer.costUsd * (1 - getUmrüstungCostDiscount(player, dataset)));
          if (!canAfford(cost, `Neue Hallen für „${factory.name}“`)) break;
          player.cashUsd -= cost;
          cashDeltaUsd -= cost;
          notePayment(`Neue Hallen für „${factory.name}“`, -cost);
          factory.expansionQuartersRemaining = offer.quarters;
        }
        break;
      }

      case 'setFactoryShifts': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        const { shifts } = cmd.payload;
        if (
          factory &&
          factory.status === 'active' &&
          shifts !== (factory.shifts ?? 1) &&
          shifts <= FACTORY_TIERS[factory.tier].maxShifts
        ) {
          const cost = computeShiftChangeCostUsd(factory, shifts);
          if (!canAfford(cost, `Neue Schicht in „${factory.name}“`)) break;
          player.cashUsd -= cost;
          cashDeltaUsd -= cost;
          notePayment(`Neue Schicht in „${factory.name}“ angelernt`, -cost);
          factory.shifts = shifts;
          syncFactoryFigures(factory);
          factory.targetProductionUnits = Math.min(
            factory.targetProductionUnits,
            factory.capacityPerQuarter
          );
        }
        break;
      }

      case 'assignFactoryModel': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        if (factory) {
          const oldModel = factory.assignedModelId
            ? player.models.find((m) => m.id === factory.assignedModelId)
            : undefined;
          const newModel = cmd.payload.modelId
            ? player.models.find((m) => m.id === cmd.payload.modelId)
            : undefined;
          const sameFamily = Boolean(
            oldModel &&
              newModel &&
              (oldModel.parentModelId ?? oldModel.id) === (newModel.parentModelId ?? newModel.id)
          );
          const switchingExistingModel =
            factory.assignedModelId !== null &&
            cmd.payload.modelId !== null &&
            factory.assignedModelId !== cmd.payload.modelId &&
            factory.status === 'active' &&
            !sameFamily;
          factory.assignedModelId = cmd.payload.modelId;
          if (cmd.payload.modelId === null) {
            factory.targetProductionUnits = 0;
            factory.variantProductionSplit = undefined;
          } else {
            // A freshly assigned plant starts at full capacity instead of silently building nothing
            if (factory.targetProductionUnits <= 0) {
              factory.targetProductionUnits = factory.capacityPerQuarter;
            }
            if (!sameFamily) {
              factory.variantProductionSplit = undefined;
            }
            if (switchingExistingModel) {
              factory.status = 'retooling';
              factory.quartersRemaining = FACTORY_TIERS[factory.tier].retoolQuarters;
            }
          }
          manualOverrideKeys.add(`factory_model:${factory.id}`);
        }
        break;
      }

      case 'setFactoryProduction': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        if (factory) {
          factory.targetProductionUnits = Math.max(
            0,
            Math.min(factory.capacityPerQuarter, Math.round(cmd.payload.targetUnits))
          );
          manualOverrideKeys.add(`factory_prod:${factory.id}`);
        }
        break;
      }

      case 'setFactoryVariantSplit': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        if (factory) {
          factory.variantProductionSplit = { ...cmd.payload.splits };
        }
        break;
      }

      case 'setExportAllocations': {
        const factory = player.factories.find((f) => f.id === cmd.payload.factoryId);
        if (factory) {
          factory.exportAllocations = { ...cmd.payload.allocations };
          manualOverrideKeys.add(`factory_alloc:${factory.id}`);
        }
        break;
      }

      case 'takeLoan': {
        const requested = Math.max(0, Math.round(cmd.payload.principalUsd));
        const availableCredit = computeAvailableCreditUsd(player);
        const principal = Math.min(requested, availableCredit);
        if (requested > principal) {
          rejectedCommands.push(
            principal > 0
              ? `Kredit gekürzt: Die Bank gewährt nur ${formatUsd(principal)} statt ${formatUsd(requested)}.`
              : 'Kredit abgelehnt: Ihr Kreditrahmen ist ausgeschöpft.'
          );
        }
        const termQuarters = Math.max(4, Math.round(cmd.payload.termQuarters));
        if (principal > 0) {
          const spread = computeCreditSpreadPct(player.creditRatingScore, player);
          const bondPremium = cmd.payload.loanType === 'bond' ? 0.45 : 0;
          const annualRatePct = Number(
            (era.baseInterestRatePct + spread + bondPremium).toFixed(2)
          );
          const qRate = annualRatePct / 100 / 4;
          const quarterlyPaymentUsd = Math.ceil(
            (principal * qRate) / (1 - Math.pow(1 + qRate, -termQuarters))
          );
          const loan: LoanRecord = {
            id: `loan_p_${uidSuffix}`,
            type: cmd.payload.loanType,
            principalUsd: principal,
            remainingUsd: principal,
            annualRatePct,
            quartersRemaining: termQuarters,
            quarterlyPaymentUsd,
          };
          player.loans.push(loan);
          player.cashUsd += principal;
          cashDeltaUsd += principal;
          notePayment('Kredit ausgezahlt', principal);
          manualOverrideKeys.add('take_loan');
        }
        break;
      }

      case 'repayLoan': {
        const loan = player.loans.find((l) => l.id === cmd.payload.loanId);
        if (loan) {
          const repay = Math.min(
            loan.remainingUsd,
            Math.max(0, Math.round(cmd.payload.amountUsd))
          );
          if (repay > 0) {
            loan.remainingUsd -= repay;
            player.cashUsd -= repay;
            cashDeltaUsd -= repay;
            notePayment('Kredit vorzeitig getilgt', -repay);
            player.loans = player.loans.filter((l) => l.remainingUsd > 0);
            manualOverrideKeys.add('repay_loan');
          }
        }
        break;
      }

      case 'setBudgets': {
        player.rdBudgetUsd = Math.max(0, Math.round(cmd.payload.rdBudgetUsd));
        player.marketingBudgetUsd = Math.max(0, Math.round(cmd.payload.marketingBudgetUsd));
        player.marketingFocus = cmd.payload.marketingFocus;
        manualOverrideKeys.add('rd_budget');
        break;
      }

      case 'hireManager': {
        const arch = dataset.managers.find((m) => m.id === cmd.payload.archetypeId);
        if (arch && arch.availableFromYear <= state.date.year) {
          player.managers[arch.role] = {
            role: arch.role,
            archetypeId: arch.id,
            hiredQuarter: currentQ,
            enabled: true,
            rules: { ...arch.defaultRules },
          };
        }
        break;
      }

      case 'fireManager': {
        delete player.managers[cmd.payload.role];
        break;
      }

      case 'updateManagerRules': {
        const mgr = player.managers[cmd.payload.role];
        if (mgr) {
          mgr.enabled = cmd.payload.enabled;
          mgr.rules = { ...mgr.rules, ...cmd.payload.rules };
        }
        break;
      }

      case 'setWorkforcePolicy': {
        changeWorkforcePolicy(player, cmd.payload);
        break;
      }

      case 'answerWageDemand': {
        wageAnswer = cmd.payload.answer;
        break;
      }

      case 'setCarFinance': {
        const { mode, terms, limitUsd } = cmd.payload;
        if (!isFinanceModeAvailable(mode, state.date.year)) break;
        if (mode === 'own' && !player.carLoans) {
          const label = 'Eigene Finanzgesellschaft';
          if (!canAfford(FINANCE_COMPANY_COST_USD, label)) break;
          player.cashUsd -= FINANCE_COMPANY_COST_USD;
          cashDeltaUsd -= FINANCE_COMPANY_COST_USD;
          eventCashDeltaUsd -= FINANCE_COMPANY_COST_USD;
          notePayment(
            label,
            -FINANCE_COMPANY_COST_USD,
            true,
            'Einmalige Gründungskosten, damit Käufer ihre Raten direkt bei Ihnen zahlen.'
          );
          player.carLoans = [];
        }
        player.carFinance = { mode, terms, limitUsd: Math.max(0, Math.round(limitUsd)) };
        break;
      }

      case 'enterRace': {
        const { modelId, effort } = cmd.payload;
        const race = getRace(player.homeRegionId, state.date.year, state.date.quarter);
        const model = player.models.find((m) => m.id === modelId);
        if (!race || !model || !canRace(model) || raceEntry) break;
        const cost = computeRaceCostUsd(effort, state.date.year);
        if (!canAfford(cost, race.name)) break;
        player.cashUsd -= cost;
        cashDeltaUsd -= cost;
        eventCashDeltaUsd -= cost;
        notePayment(`Start beim Rennen „${race.name}“`, -cost, true);
        raceEntry = { modelId, effort };
        break;
      }

      case 'resolveBoardEvent': {
        const boardEvent = state.pendingBoardEvents.find((e) => e.id === cmd.payload.eventId);
        const res = resolveBoardEventChoice(
          state,
          cmd.payload.eventId,
          cmd.payload.choiceId,
          true
        );
        cashDeltaUsd += res.immediateCashDeltaUsd;
        eventCashDeltaUsd += res.immediateCashDeltaUsd;
        notePayment(
          `Entscheidung zu „${boardEvent?.title ?? 'Vorstand'}“`,
          res.immediateCashDeltaUsd,
          true
        );
        break;
      }
    }
  }

  // A licence taken above may have finished the running research
  continueTechPlan(player, techPlanContext);

  const training = advanceSkillTraining(player, state.date.year);
  cashDeltaUsd -= training.cashCostUsd;
  eventCashDeltaUsd -= training.cashCostUsd;
  notePayment(
    `Ausbildung „${training.skillName}“`,
    -training.cashCostUsd,
    true,
    training.completedSkillName
      ? 'Letzte Rate für eine Kompetenz aus Ihrem Lernplan. Sie ist jetzt erlernt.'
      : 'Rate für eine Kompetenz aus Ihrem Lernplan. Fällt an, bis sie erlernt ist.'
  );
  if (training.unpaid) {
    rejectedCommands.push(
      `Kompetenz „${training.unpaid.skillName}“ pausiert: Für die Rate von ${formatUsd(training.unpaid.instalmentUsd)} fehlt das Geld.`
    );
  }

  return {
    cashDeltaUsd,
    eventCashDeltaUsd,
    manualOverrideKeys,
    rejectedCommands,
    oneOffPayments,
    wageAnswer,
    raceEntry,
    completedSkillName: training.completedSkillName,
  };
}

export function applyPlayerCommands(
  state: GameState,
  commands: PlayerCommand[],
  dataset: StaticGameDataset
): { cashDeltaUsd: number; manualOverrideKeys: Set<string> } {
  const { cashDeltaUsd, manualOverrideKeys } = applyPlayerCommandsInternal(
    state,
    commands,
    dataset
  );
  return { cashDeltaUsd, manualOverrideKeys };
}

function buildSummaryMetrics(state: GameState, globalSharePct: number): Record<string, number> {
  const debtUsd = state.playerCompany.loans.reduce((s, l) => s + l.remainingUsd, 0);
  return {
    cashUsd: state.playerCompany.cashUsd,
    debtUsd,
    totalUnitsSold: state.playerCompany.totalUnitsSold,
    totalRevenueUsd: state.playerCompany.totalRevenueUsd,
    globalMarketSharePct: globalSharePct,
    avgBrandImage: Number(
      (
        (state.playerCompany.globalImage.prestige +
          state.playerCompany.globalImage.sportiness +
          state.playerCompany.globalImage.reliability +
          state.playerCompany.globalImage.innovation) /
        4
      ).toFixed(1)
    ),
  };
}

export interface StepOptions {
  /** Leaves out strikes and race results, which nobody can know in advance */
  isForecast?: boolean;
}

export function stepQuarter(
  state: GameState,
  commands: PlayerCommand[],
  dataset: StaticGameDataset,
  { isForecast = false }: StepOptions = {}
): { nextState: GameState; report: QuarterReport } {
  const nextState: GameState = structuredClone(state);
  const simYear = nextState.date.year;
  const simQuarter = nextState.date.quarter;
  const simQuarterNumber = nextState.date.totalQuartersElapsed + 1;
  const currentEra = resolveEraFromDataset(dataset, simYear);
  nextState.date.currentEraId = currentEra.id;

  // Apply queued player commands before running the 12-stage turn
  const startingCashUsd = nextState.playerCompany.cashUsd;
  const {
    eventCashDeltaUsd: commandCashDeltaUsd,
    manualOverrideKeys,
    rejectedCommands,
    oneOffPayments,
    completedSkillName,
    wageAnswer,
    raceEntry,
  } = applyPlayerCommandsInternal(nextState, commands, dataset);
  let eventCashDeltaUsd = commandCashDeltaUsd;

  // Stage 1: Time, Macro Interpolation, Active Event Modifiers & Historical AI Spawns
  nextState.commodityPrices = getCommodityPricesAtDate(
    dataset.commodities,
    simYear,
    simQuarter
  );
  const bodyWeights = getBodyStylePopularityAtDate(
    dataset.bodyStyles,
    simYear,
    simQuarter
  );
  for (const region of dataset.regions) {
    const macro = getRegionMacroAtDate(region, simYear, simQuarter);
    const existing = nextState.regionStates[region.id];
    nextState.regionStates[region.id] = {
      regionId: region.id,
      macro,
      effectiveDemandMultiplier: 1.0,
      activeBodyStyleWeights: { ...bodyWeights },
      totalMarketSizeUnits: existing?.totalMarketSizeUnits ?? 0,
      affordabilityFactor: existing?.affordabilityFactor ?? 1,
      companyMarketShares: existing?.companyMarketShares ?? {},
    };
  }
  applyActiveEventsToMacro(nextState);

  // Refresh vehicle attributes and material costs against current era & commodities
  for (const company of [nextState.playerCompany, ...nextState.aiCompanies]) {
    for (const model of company.models) {
      if (model.status === 'discontinued') continue;
      recomputeModelAttributesAndCosts(
        model,
        company.components,
        currentEra,
        dataset,
        nextState.commodityPrices,
        company,
        simYear
      );
    }
  }

  const { logs: aiSpawnLogs, brandNews } = spawnNewAiManufacturers(nextState, dataset);

  // Stage 2: R&D Progress, Inventions & Patents
  const patentNews: string[] = [...expirePatents(nextState, dataset)];
  const playerRdMult = getPlayerRdSpeedMultiplier(
    nextState.playerCompany,
    dataset,
    nextState.date.totalQuartersElapsed,
    currentEra,
    simYear
  );
  const playerRdRes = advanceCompanyRd(
    nextState.playerCompany,
    dataset,
    currentEra,
    nextState.date.totalQuartersElapsed,
    playerRdMult,
    nextState.commodityPrices,
    simYear
  );
  for (const techId of playerRdRes.newlyUnlockedTechIds) {
    const granted = grantPatentIfEligible(
      techId,
      nextState.playerCompany.id,
      nextState,
      currentEra,
      dataset
    );
    if (granted) {
      const techName = dataset.technologies.find((t) => t.id === techId)?.name ?? techId;
      patentNews.push(
        `Neues Patent erteilt (${nextState.companyName}): „${techName}“ (Laufzeit bis Q${granted.expiresQuarter}).`
      );
    }
  }

  continueTechPlan(nextState.playerCompany, {
    dataset,
    patents: nextState.patents,
    year: simYear,
    currentQ: nextState.date.totalQuartersElapsed,
  });
  const finishedResearch = [
    ...playerRdRes.newlyUnlockedTechIds.map(
      (id) => dataset.technologies.find((t) => t.id === id)?.name ?? id
    ),
    ...(completedSkillName ? [completedSkillName] : []),
  ];

  const aiRdCompletedByCompany = new Map<
    string,
    Array<{ modelId: string; isFacelift: boolean }>
  >();
  const aiCompletedProjectsByCompany = new Map<string, number>();
  for (const ai of nextState.aiCompanies) {
    const aiRdMult = computeCompanyCapabilities(ai, currentEra, simYear).rdSpeedMultiplier;
    const aiRdRes = advanceCompanyRd(
      ai,
      dataset,
      currentEra,
      nextState.date.totalQuartersElapsed,
      aiRdMult,
      nextState.commodityPrices,
      simYear
    );
    if (aiRdRes.completedModels.length > 0) {
      aiRdCompletedByCompany.set(ai.id, aiRdRes.completedModels);
    }
    aiCompletedProjectsByCompany.set(
      ai.id,
      aiRdRes.newlyUnlockedTechIds.length + aiRdRes.completedModels.length
    );
    for (const techId of aiRdRes.newlyUnlockedTechIds) {
      const granted = grantPatentIfEligible(techId, ai.id, nextState, currentEra, dataset);
      if (granted) {
        const techName = dataset.technologies.find((t) => t.id === techId)?.name ?? techId;
        patentNews.push(`Patent angemeldet (${ai.name ?? ai.id}): „${techName}“.`);
      }
    }
  }

  // Historical Competitor Invention: if nobody unlocked a technology by Q4 of its historicalYear,
  // an innovative active AI competitor introduces it on historical schedule (and patents it if eligible).
  const activeRivals = nextState.aiCompanies.filter((ai) => {
    const mfr = dataset.manufacturers.find((m) => m.id === ai.id);
    return !mfr || mfr.foundedYear <= simYear;
  });
  if (activeRivals.length > 0) {
    for (const tech of dataset.technologies) {
      if (tech.historicalYear > 1935) continue;
      const reachedHistoricalRelease =
        simYear > tech.historicalYear ||
        (simYear === tech.historicalYear && simQuarter === 4);
      if (!reachedHistoricalRelease) continue;

      const alreadyInvented =
        nextState.playerCompany.unlockedTechIds.includes(tech.id) ||
        nextState.aiCompanies.some((c) => c.unlockedTechIds.includes(tech.id));
      if (alreadyInvented) continue;

      // Deterministic selection of an innovative rival based on tech.id hash + innovation personality
      let hash = 0;
      for (let i = 0; i < tech.id.length; i += 1) {
        hash = (hash * 31 + tech.id.charCodeAt(i)) >>> 0;
      }
      const sortedRivals = [...activeRivals].sort((a, b) => {
        const mA = dataset.manufacturers.find((m) => m.id === a.id)?.personality.innovation ?? 0.5;
        const mB = dataset.manufacturers.find((m) => m.id === b.id)?.personality.innovation ?? 0.5;
        return mB - mA || a.id.localeCompare(b.id);
      });
      const topPool = sortedRivals.slice(0, Math.min(4, sortedRivals.length));
      const inventor = topPool[hash % topPool.length];
      if (!inventor) continue;

      // Unlock prerequisites on inventor if needed so tree remains coherent
      for (const prereq of tech.prerequisites) {
        if (!inventor.unlockedTechIds.includes(prereq)) {
          inventor.unlockedTechIds.push(prereq);
        }
      }
      inventor.unlockedTechIds.push(tech.id);
      const granted = grantPatentIfEligible(tech.id, inventor.id, nextState, currentEra, dataset);
      const inventorName = inventor.name ?? inventor.id;
      patentNews.push(
        granted
          ? `Historische Erfindung (${simYear}): ${inventorName} bringt „${tech.name}“ auf den Markt und sichert sich das Patent!`
          : `Historische Erfindung (${simYear}): ${inventorName} führt „${tech.name}“ erfolgreich im Markt ein.`
      );
    }
  }

  // Stage 3: Smart Automation (4 Department Managers)
  const cashBeforeManagersUsd = nextState.playerCompany.cashUsd;
  const managerActionLogs = executeManagers(nextState, manualOverrideKeys, dataset);
  const managerCashDeltaUsd = nextState.playerCompany.cashUsd - cashBeforeManagersUsd;
  if (managerCashDeltaUsd !== 0) {
    oneOffPayments.push({
      label: 'Kredittilgung durch die Finanzleitung',
      amountUsd: managerCashDeltaUsd,
      inResult: false,
    });
  }

  // Stage 4: AI Competitor Moves
  const aiTurnLogs = runAiQuarterDecisions(nextState, dataset);
  for (const ai of nextState.aiCompanies) {
    if (ai.priceWar?.startedQuarter !== nextState.date.totalQuartersElapsed) continue;
    const companyName = ai.name ?? ai.id;
    brandNews.push({
      kind: 'price_war',
      companyId: ai.id,
      companyName,
      regionId: ai.priceWar.regionId,
      text: describePriceWar(companyName, ai.priceWar.regionId, dataset),
    });
  }

  // Stage 5: Regulations, Homologation & 1-5 Star Safety
  syncActiveRegulations(nextState, dataset);
  const regulatoryAlerts = evaluateAllCompaniesCompliance(nextState, dataset);

  // Evaluate Auto Foto press reviews (with deterministic range + rare outlier rolls)
  const mediaReviews: ModelMediaReviewEntry[] = [];
  const reviewedPlayerIds = new Set<string>();
  const playerHomeMacro = nextState.regionStates[nextState.playerCompany.homeRegionId]?.macro;
  for (const entry of playerRdRes.completedModels) {
    const model = nextState.playerCompany.models.find((m) => m.id === entry.modelId);
    if (!model) continue;
    const revOut = evaluateModelMediaReviewWithRng(
      model,
      nextState.playerCompany,
      {
        year: simYear,
        quarter: simQuarter,
        era: currentEra,
        homeMacro: playerHomeMacro,
        dataset,
      },
      nextState.prngState
    );
    nextState.prngState = revOut.nextPrngState;
    model.mediaReview = revOut.review;
    recordMagazineArticle(
      nextState,
      nextState.playerCompany,
      model,
      entry.isFacelift,
      simYear,
      simQuarter,
      dataset
    );
    reviewedPlayerIds.add(model.id);
    mediaReviews.push({
      modelId: model.id,
      modelName: model.name,
      isFacelift: entry.isFacelift,
      review: revOut.review,
    });
  }
  for (const model of nextState.playerCompany.models) {
    if (model.status !== 'in_rd' && !model.mediaReview && !reviewedPlayerIds.has(model.id)) {
      const revOut = evaluateModelMediaReviewWithRng(
        model,
        nextState.playerCompany,
        {
          year: simYear,
          quarter: simQuarter,
          era: currentEra,
          homeMacro: playerHomeMacro,
          dataset,
        },
        nextState.prngState
      );
      nextState.prngState = revOut.nextPrngState;
      model.mediaReview = revOut.review;
      recordMagazineArticle(
        nextState,
        nextState.playerCompany,
        model,
        model.faceliftCount > 0,
        simYear,
        simQuarter,
        dataset
      );
      mediaReviews.push({
        modelId: model.id,
        modelName: model.name,
        isFacelift: model.faceliftCount > 0,
        review: revOut.review,
      });
    }
  }
  for (const ai of nextState.aiCompanies) {
    const completedList = aiRdCompletedByCompany.get(ai.id) ?? [];
    const completedMap = new Map(completedList.map((e) => [e.modelId, e.isFacelift]));
    const aiHomeMacro = nextState.regionStates[ai.homeRegionId]?.macro;
    for (const model of ai.models) {
      if (model.status !== 'in_rd' && (completedMap.has(model.id) || !model.mediaReview)) {
        const isFacelift = completedMap.get(model.id) ?? model.faceliftCount > 0;
        const revOut = evaluateModelMediaReviewWithRng(
          model,
          ai,
          {
            year: simYear,
            quarter: simQuarter,
            era: currentEra,
            homeMacro: aiHomeMacro,
            dataset,
          },
          nextState.prngState
        );
        nextState.prngState = revOut.nextPrngState;
        model.mediaReview = revOut.review;
        recordMagazineArticle(nextState, ai, model, isFacelift, simYear, simQuarter, dataset);
      }
    }
  }

  // Generate quarterly Auto Foto comparison tests
  const magazineComparisonTests = generateQuarterlyComparisonTests(
    nextState,
    simYear,
    simQuarter,
    dataset
  );

  // Stage 6: Production, Suppliers & Logistics
  const { disruptedSupplierIds, news: supplierNews } = rollSupplierDisruptions(
    nextState,
    dataset
  );
  const cashBeforeSalesUsd = nextState.playerCompany.cashUsd;
  const workforceNews = settleWageDemand(nextState, wageAnswer, dataset, !isForecast);
  const prodRes = advanceFactoriesAndProduce(nextState, dataset, disruptedSupplierIds);

  // Stage 7: Regional Market Demand & Sales
  const marketRes = runGlobalMarketSimulation(nextState, dataset);

  // Add guaranteed contract revenues (e.g. WW1 military truck contracts)
  let guaranteedRevUsd = 0;
  for (const mod of nextState.playerCompany.activePlayerModifiers) {
    if (
      mod.expiresQuarter > nextState.date.totalQuartersElapsed &&
      mod.guaranteedRevenuePerQuarterUsd
    ) {
      guaranteedRevUsd += mod.guaranteedRevenuePerQuarterUsd;
    }
  }
  if (guaranteedRevUsd > 0) {
    marketRes.revenueByCompany[nextState.playerCompany.id] =
      (marketRes.revenueByCompany[nextState.playerCompany.id] ?? 0) + guaranteedRevUsd;
    nextState.playerCompany.totalRevenueUsd += guaranteedRevUsd;
  }

  // Stage 8: Quality, Recalls & Gray-Area Risk Checks
  const riskRes = evaluateQualityRecallsAndScandals(nextState, dataset, currentEra);

  const raceReport = isForecast ? null : runRace(nextState, raceEntry, dataset);
  if (raceReport) {
    if (nextState.magazine) {
      nextState.magazine.raceReports = [
        raceReport,
        ...(nextState.magazine.raceReports ?? []),
      ].slice(0, MAX_RACE_REPORTS);
    }
    if (raceReport.player) {
      const { prizeUsd, skillPoints } = raceReport.player;
      nextState.playerCompany.skillPoints =
        (nextState.playerCompany.skillPoints ?? 0) + skillPoints;
      if (prizeUsd > 0) {
        nextState.playerCompany.cashUsd += prizeUsd;
        eventCashDeltaUsd += prizeUsd;
        oneOffPayments.push({
          label: `Preisgeld „${raceReport.name}“`,
          amountUsd: prizeUsd,
          inResult: true,
        });
      }
    }
  }

  // Stage 9: Patent & License Royalties
  const royaltyRes = settlePatentRoyalties(
    nextState,
    dataset,
    prodRes.producedByCompanyModel
  );
  patentNews.push(...royaltyRes.news);

  // Stage 10: Corporate Finance, Taxes, Credit Service & Insolvency
  const effectiveBaseRatePct = Math.max(
    1.5,
    currentEra.baseInterestRatePct + getActiveMacroInterestDeltaPct(nextState)
  );
  const taxRatePct = 18;

  // Undo any cash adjustment already applied to playerCompany during resolveBoardEvent/skill/staff commands
  // so finalizeQuarterFinances records eventCashDeltaUsd cleanly without double-counting.
  if (eventCashDeltaUsd !== 0) {
    nextState.playerCompany.cashUsd -= eventCashDeltaUsd;
  }

  const playerId = nextState.playerCompany.id;
  const playerStaffWagesUsd = computeStaffQuarterlyWagesUsd(
    nextState.playerCompany,
    playerHomeMacro?.wageIndex ?? 1.0
  );
  const playerDealerCostUsd = computeCompanyDealerNetworkQuarterlyCost(
    nextState.playerCompany,
    nextState,
    dataset
  );
  const playerWarrantySummary = computeCompanyWarrantyCosts(
    nextState.playerCompany,
    simYear,
    dataset
  );
  const playerWarrantyCostUsd = Math.round(
    playerWarrantySummary.totalCostUsd * computeWarrantyFactor(nextState.playerCompany)
  );
  nextState.playerCompany.lastQuarterDealerNetworkCostUsd = playerDealerCostUsd;
  nextState.playerCompany.lastQuarterWarrantyCostUsd = playerWarrantyCostUsd;

  const playerFinancialSummary = finalizeQuarterFinances(nextState.playerCompany, {
    revenueUsd: marketRes.revenueByCompany[playerId] ?? 0,
    cogsUsd:
      (prodRes.cogsByCompany[playerId] ?? 0) +
      (marketRes.extraOptionCogsByCompany[playerId] ?? 0),
    logisticsAndTariffsUsd: prodRes.logisticsAndTariffsByCompany[playerId] ?? 0,
    factoryFixedUsd: prodRes.factoryFixedCostsByCompany[playerId] ?? 0,
    penaltiesAndRecallsUsd:
      (riskRes.penaltiesByCompany[playerId] ?? 0) +
      (marketRes.regulatoryPenaltiesByCompany[playerId] ?? 0),
    licenseNetUsd: royaltyRes.netByCompanyId[playerId] ?? 0,
    eventCashDeltaUsd,
    baseRatePct: effectiveBaseRatePct,
    taxRatePct,
    staffWagesUsd: playerStaffWagesUsd,
    dealerNetworkCostsUsd: playerDealerCostUsd,
    warrantyCostsUsd: playerWarrantyCostUsd,
    workforceCostsUsd: prodRes.workforceCostsUsd,
    carFinance: settleCarFinance(
      nextState.playerCompany,
      marketRes.revenueByCompanyRegion[playerId] ?? {},
      nextState,
      cashBeforeSalesUsd
    ),
    inventoryHoldingUsd: marketRes.inventoryHoldingByCompany[playerId] ?? 0,
    extraMarketingExpenseUsd:
      computeActiveCampaignSpendUsd(nextState.playerCompany) +
      computeActiveRegionalBrandCampaignSpendUsd(nextState.playerCompany),
    quarterIndex: simQuarterNumber,
  });

  for (const ai of nextState.aiCompanies) {
    if (ai.insolvencyQuarters >= 3) {
      continue;
    }
    const aiHomeMacro = nextState.regionStates[ai.homeRegionId]?.macro;
    const aiStaffWagesUsd = computeStaffQuarterlyWagesUsd(ai, aiHomeMacro?.wageIndex ?? 1.0);
    const aiDealerCostUsd = computeCompanyDealerNetworkQuarterlyCost(ai, nextState, dataset);
    const aiWarrantySummary = computeCompanyWarrantyCosts(ai, simYear, dataset);
    ai.lastQuarterDealerNetworkCostUsd = aiDealerCostUsd;
    ai.lastQuarterWarrantyCostUsd = aiWarrantySummary.totalCostUsd;

    finalizeQuarterFinances(ai, {
      revenueUsd: marketRes.revenueByCompany[ai.id] ?? 0,
      cogsUsd:
        (prodRes.cogsByCompany[ai.id] ?? 0) +
        (marketRes.extraOptionCogsByCompany[ai.id] ?? 0),
      logisticsAndTariffsUsd: prodRes.logisticsAndTariffsByCompany[ai.id] ?? 0,
      factoryFixedUsd: prodRes.factoryFixedCostsByCompany[ai.id] ?? 0,
      penaltiesAndRecallsUsd:
        (riskRes.penaltiesByCompany[ai.id] ?? 0) +
        (marketRes.regulatoryPenaltiesByCompany[ai.id] ?? 0),
      licenseNetUsd: royaltyRes.netByCompanyId[ai.id] ?? 0,
      eventCashDeltaUsd: 0,
      baseRatePct: effectiveBaseRatePct,
      taxRatePct,
      staffWagesUsd: aiStaffWagesUsd,
      dealerNetworkCostsUsd: aiDealerCostUsd,
      warrantyCostsUsd: aiWarrantySummary.totalCostUsd,
      carFinance: settleCarFinance(
        ai,
        marketRes.revenueByCompanyRegion[ai.id] ?? {},
        nextState,
        ai.cashUsd
      ),
      inventoryHoldingUsd: marketRes.inventoryHoldingByCompany[ai.id] ?? 0,
      extraMarketingExpenseUsd:
        computeActiveCampaignSpendUsd(ai) + computeActiveRegionalBrandCampaignSpendUsd(ai),
      quarterIndex: simQuarterNumber,
    });
  }

  // Compute global market share & model summaries
  const totalIndustrySalesUnits = Object.values(marketRes.salesUnitsByCompany).reduce(
    (sum, u) => sum + u,
    0
  );
  const playerUnitsSold = marketRes.salesUnitsByCompany[playerId] ?? 0;
  const globalMarketSharePct =
    totalIndustrySalesUnits > 0
      ? Number(((playerUnitsSold / totalIndustrySalesUnits) * 100).toFixed(2))
      : 0;

  if (nextState.playerCompany.insolvencyQuarters >= 3 && !nextState.gameOver) {
    nextState.gameOver = {
      status: 'bankruptcy',
      reason:
        'Insolvenz: Ihr Unternehmen war drei Quartale in Folge zahlungsunfähig und musste den Konkurs anmelden.',
      quarterIndex: simQuarterNumber,
      summaryMetrics: buildSummaryMetrics(nextState, globalMarketSharePct),
    };
  }

  // Stage 11: Regional Brand Awareness, 4-Axis Brand Image Drift & Campaign Countdown
  updateRegionalBrandAwareness(nextState, dataset, marketRes.salesByCompanyRegion);
  updateCompanyBrandImages(nextState, dataset, marketRes.salesByCompanyRegion);
  for (const company of [nextState.playerCompany, ...nextState.aiCompanies]) {
    if (company.marketingCampaigns && company.marketingCampaigns.length > 0) {
      company.marketingCampaigns = company.marketingCampaigns
        .map((c) => ({ ...c, quartersRemaining: c.quartersRemaining - 1 }))
        .filter((c) => c.quartersRemaining > 0);
    }
    if (company.regionalBrandCampaigns && company.regionalBrandCampaigns.length > 0) {
      company.regionalBrandCampaigns = company.regionalBrandCampaigns
        .map((c) => ({ ...c, quartersRemaining: c.quartersRemaining - 1 }))
        .filter((c) => c.quartersRemaining > 0);
    }
  }

  // Stage 12: Macro & Board Event Triggers, Annual Top 10, 1935 Victory Check & QuarterReport
  const eventLogs = processMacroEventsAndTriggers(
    nextState,
    dataset,
    riskRes.logs.length
  );

  let annualTop10: AnnualTop10Report | undefined;
  let annualMagazineAwards = undefined;
  if (simQuarter === 4) {
    annualTop10 = buildAnnualTop10Report(nextState, simYear, dataset);
    nextState.annualTop10History = [
      ...(nextState.annualTop10History ?? []).filter((h) => h.year !== simYear),
      annualTop10,
    ];
    annualMagazineAwards = generateAnnualMagazineAwards(nextState, simYear, dataset);
  }

  if (simYear === 1935 && simQuarter === 4 && !nextState.gameOver) {
    nextState.gameOver = {
      status: 'victory_1935',
      reason:
        'Historisches Ziel erreicht: Ihr Automobilkonzern hat die Pionierzeit, Kriegswirtschaft und Weltwirtschaftskrise bis Ende 1935 Q4 solvent gemeistert!',
      quarterIndex: simQuarterNumber,
      summaryMetrics: buildSummaryMetrics(nextState, globalMarketSharePct),
    };
  }

  workforceNews.push(...raiseWageDemand(nextState, dataset));

  // Advance calendar date to next quarter
  const nextQuarter: 1 | 2 | 3 | 4 =
    simQuarter === 4 ? 1 : ((simQuarter + 1) as 1 | 2 | 3 | 4);
  const nextYear = simQuarter === 4 ? simYear + 1 : simYear;
  const nextEra = resolveEraFromDataset(dataset, nextYear);
  nextState.date = {
    year: nextYear,
    quarter: nextQuarter,
    totalQuartersElapsed: simQuarterNumber,
    currentEraId: nextEra.id,
  };

  // Build model sales summaries for player
  const playerProducedMap = prodRes.producedByCompanyModel[playerId] ?? {};
  const playerSalesMap = marketRes.modelSalesByCompany[playerId] ?? {};
  const modelSummaries: ModelSalesSummary[] = nextState.playerCompany.models
    .filter(
      (m) =>
        m.status !== 'in_rd' ||
        (playerProducedMap[m.id] ?? 0) > 0 ||
        (playerSalesMap[m.id]?.units ?? 0) > 0
    )
    .map((m) => {
      const produced = playerProducedMap[m.id] ?? 0;
      const saleStat = playerSalesMap[m.id] ?? {
        units: 0,
        revenue: 0,
        topRegionId: null,
      };
      const optCost = m.optionalExtraCostPerUnitUsd ?? 0;
      return {
        modelId: m.id,
        modelName: m.name,
        unitsProduced: produced,
        unitsSold: saleStat.units,
        revenueUsd: saleStat.revenue,
        grossProfitUsd: Math.round(saleStat.revenue - saleStat.units * (m.unitCostUsd + optCost)),
        topRegionId: saleStat.topRegionId,
        diagnostics: marketRes.playerDiagnostics[m.id],
      };
    });

  const playerUnitsProduced = Object.values(playerProducedMap).reduce((s, n) => s + n, 0);

  // Award quarterly Kompetenzpunkte (KP) to player and active AI competitors
  const playerGoodReviews = mediaReviews.filter((r) => r.review.overallGrade <= 2.3).length;
  const skillPointsEarned = awardQuarterlySkillPoints(
    nextState.playerCompany,
    {
      unitsProduced: playerUnitsProduced,
      unitsSold: playerUnitsSold,
      completedRdProjects:
        playerRdRes.newlyUnlockedTechIds.length + playerRdRes.completedModels.length,
      goodReviewCount: playerGoodReviews,
    },
    currentEra,
    simYear
  );

  for (const ai of nextState.aiCompanies) {
    if (ai.insolvencyQuarters >= 3) continue;
    const aiProduced = Object.values(prodRes.producedByCompanyModel[ai.id] ?? {}).reduce(
      (s, n) => s + n,
      0
    );
    const aiSold = marketRes.salesUnitsByCompany[ai.id] ?? 0;
    const aiCompleted = aiCompletedProjectsByCompany.get(ai.id) ?? 0;
    awardQuarterlySkillPoints(
      ai,
      {
        unitsProduced: aiProduced,
        unitsSold: aiSold,
        completedRdProjects: aiCompleted,
        goodReviewCount: 0,
      },
      currentEra,
      simYear
    );
  }

  const playerDebtUsd = nextState.playerCompany.loans.reduce(
    (s, l) => s + Math.max(0, l.remainingUsd),
    0
  );
  const avgBrandImage = Number(
    (
      (nextState.playerCompany.globalImage.prestige +
        nextState.playerCompany.globalImage.sportiness +
        nextState.playerCompany.globalImage.reliability +
        nextState.playerCompany.globalImage.innovation) /
      4
    ).toFixed(1)
  );

  const historySnapshot: HistorySnapshot = {
    quarterIndex: simQuarterNumber,
    year: simYear,
    quarter: simQuarter,
    cashUsd: playerFinancialSummary.endingCashUsd,
    revenueUsd: playerFinancialSummary.revenueUsd,
    netProfitUsd: playerFinancialSummary.netProfitUsd,
    globalMarketSharePct,
    unitsProduced: playerUnitsProduced,
    unitsSold: playerUnitsSold,
    avgBrandImage,
    debtUsd: Math.round(playerDebtUsd),
  };

  const aiHighlights = [
    ...aiSpawnLogs,
    ...aiTurnLogs,
    ...playerRdRes.logs,
    ...(prodRes.factoryLogsByCompany[playerId] ?? []),
    ...eventLogs,
  ];

  const report: QuarterReport = {
    date: {
      year: simYear,
      quarter: simQuarter,
      totalQuartersElapsed: simQuarterNumber,
      eraId: currentEra.id,
    },
    financialSummary: playerFinancialSummary,
    startingCashUsd,
    oneOffPayments,
    previousQuarter: state.previousQuarter,
    unitsProduced: playerUnitsProduced,
    unitsSold: playerUnitsSold,
    globalMarketSharePct,
    modelSummaries,
    managerActionLogs,
    regulatoryAlerts,
    workforceNews: workforceNews.length > 0 ? workforceNews : undefined,
    raceReport: raceReport ?? undefined,
    recallAndScandalEvents: riskRes.logs,
    patentNews,
    supplierNews,
    aiHighlights,
    brandNews: brandNews.length > 0 ? brandNews : undefined,
    rejectedCommands: rejectedCommands.length > 0 ? rejectedCommands : undefined,
    skillPointsEarned,
    finishedResearch: finishedResearch.length > 0 ? finishedResearch : undefined,
    mediaReviews: mediaReviews.length > 0 ? mediaReviews : undefined,
    magazineComparisonTests:
      magazineComparisonTests.length > 0 ? magazineComparisonTests : undefined,
    annualMagazineAwards,
    annualTop10,
    brandImageAfter: { ...nextState.playerCompany.globalImage },
    historySnapshot,
  };

  nextState.previousQuarter = {
    financialSummary: playerFinancialSummary,
    unitsProduced: playerUnitsProduced,
    unitsSold: playerUnitsSold,
  };

  return { nextState, report };
}
