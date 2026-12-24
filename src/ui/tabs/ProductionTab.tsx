import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Factory,
  Globe,
  Lock,
  Plus,
  Wrench,
  X,
} from 'lucide-react';
import {
  BODY_STYLE_MAP,
  COMMODITY_MAP,
  REGION_MAP,
  STATIC_DATASET,
  getEraForYear,
} from '../../data/index';
import {
  FACTORY_TIERS,
  SHIFT_CONFIG,
  computeShiftChangeCostUsd,
  getExpansionOffer,
  getTierUpgradeOffer,
  syncFactoryFigures,
  type FactoryShifts,
} from '../../engine/factoryTiers';
import {
  computeLearningFactor,
  computePurchasingFactor,
  computeQuarterlyOutput,
} from '../../engine/modules/scaleEffects';
import {
  MIN_EXPORT_PROFIT_RATIO,
  computeExportProfitRatio,
  getImportTariffPct,
} from '../../engine/modules/shipping';
import type { PlayerCommand } from '../../engine/types/commands';
import type { CommodityId, FactoryTierId } from '../../engine/types/dataSchemas';
import type { FactoryState, VehicleModel } from '../../engine/types/gameState';
import { resolveRegionName, resolveSupplierName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore } from '../../store/useUiStore';
import { simWorkerClient } from '../../worker/client';
import { BottomSheet } from '../components/BottomSheet';
import { DemandHint } from '../components/DemandHint';
import {
  PlantGroupCard,
  getFactoryImage,
  getFactoryStatusInfo,
  type PlannedPlant,
  type PlantGroup,
} from '../components/PlantGroupCard';
import { PlantGrowthCard } from '../components/PlantGrowthCard';
import { Term } from '../components/Term';
import { WorkforceCard } from '../components/WorkforceCard';
import {
  countStock,
  splitUnitsByCapacity,
  suggestProductionUnits,
} from '../lib/productionPlan';
import {
  EraCard,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';

const MVP_COMMODITIES: Array<{ id: CommodityId; shortLabel: string }> = [
  { id: 'steel', shortLabel: 'Stahl' },
  { id: 'rubber', shortLabel: 'Kautschuk' },
  { id: 'oil_fuel', shortLabel: 'Öl & Treibstoff' },
  { id: 'wood_textile', shortLabel: 'Holz & Textil' },
];

/** Share of the cost saved, from a cost factor such as 0.94 */
function formatSavingPct(costFactor: number): string {
  const pct = Math.round((1 - costFactor) * 100);
  return pct > 0 ? `−${pct} %` : 'noch keine';
}

const ALL_TIER_ORDER: FactoryTierId[] = [
  'workshop',
  'batch_line',
  'assembly_line',
  'automated_line',
];

function getEffectiveModelSuppliers(
  model: VehicleModel,
  components: NonNullable<ReturnType<typeof useGameStore.getState>['gameState']>['playerCompany']['components']
): string[] {
  const ids = new Set<string>();
  for (const cid of [model.engineId, model.transmissionId, model.chassisId]) {
    const comp = components.find((c) => c.id === cid);
    if (comp?.isSupplierPart && comp.supplierId) {
      ids.add(comp.supplierId);
    }
  }
  for (const kitId of model.supplierKitIds) {
    for (const sup of STATIC_DATASET.suppliers) {
      if (sup.catalogOfferings.some((o) => o.offeringId === kitId)) {
        ids.add(sup.id);
      }
    }
  }
  return Array.from(ids);
}

export const ProductionTab: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const activePack = useNamePackStore((s) => s.activePack);
  const setActiveTab = useUiStore((s) => s.setActiveTab);

  const [selectedFactoryId, setSelectedFactoryId] = useState<string | null>(null);
  const [buildSheetOpen, setBuildSheetOpen] = useState<boolean>(false);
  const [buildRegionId, setBuildRegionId] = useState<string>('');
  const [buildTier, setBuildTier] = useState<FactoryTierId>('workshop');
  const [buildName, setBuildName] = useState<string>('');
  const [showAllExportRegions, setShowAllExportRegions] = useState<boolean>(false);

  const upsertCommand = (
    predicate: (cmd: PlayerCommand) => boolean,
    nextCmd: PlayerCommand | null
  ) => {
    const current = useGameStore.getState().pendingCommands;
    for (let i = current.length - 1; i >= 0; i--) {
      if (predicate(current[i])) {
        removePendingCommand(i);
      }
    }
    if (nextCmd) {
      queueCommand(nextCmd);
    }
  };

  const currentYear = gameState?.date.year ?? 1900;
  const currentEra = getEraForYear(currentYear);

  const cooDiscount = useMemo(() => {
    if (!gameState) return 0;
    const prodMgr = gameState.playerCompany.managers.production;
    if (!prodMgr || !prodMgr.enabled) return 0;
    const arch = STATIC_DATASET.managers.find((m) => m.id === prodMgr.archetypeId);
    if (arch && arch.perkEffect.metric === 'retooling_discount') {
      return Math.max(0, Math.min(0.25, arch.perkEffect.value));
    }
    return 0;
  }, [gameState]);

  const effectiveFactories = useMemo(() => {
    if (!gameState) return [];
    const modelMap = new Map(gameState.playerCompany.models.map((m) => [m.id, m]));
    return gameState.playerCompany.factories.map((plant) => {
      // Shifts take effect right away, so all figures below already include a planned change
      const fac = { ...plant };
      let isExpansionQueued = false;
      for (const cmd of pendingCommands) {
        if (cmd.type === 'setFactoryShifts' && cmd.payload.factoryId === plant.id) {
          fac.shifts = cmd.payload.shifts;
          syncFactoryFigures(fac);
        } else if (cmd.type === 'expandFactory' && cmd.payload.factoryId === plant.id) {
          isExpansionQueued = true;
        }
      }
      let effectiveAssignedModelId = fac.assignedModelId;
      let effectiveTargetUnits = fac.targetProductionUnits;
      let effectiveAllocations = { ...fac.exportAllocations };
      let effectiveVariantSplit: Record<string, number> | undefined = fac.variantProductionSplit
        ? { ...fac.variantProductionSplit }
        : undefined;
      let queuedUpgradeTier: FactoryTierId | null = null;
      let queuedModelSwitch = false;

      for (const cmd of pendingCommands) {
        if (cmd.type === 'assignFactoryModel' && cmd.payload.factoryId === fac.id) {
          const prevM = effectiveAssignedModelId ? modelMap.get(effectiveAssignedModelId) : undefined;
          const nextM = cmd.payload.modelId ? modelMap.get(cmd.payload.modelId) : undefined;
          const sameFamily = Boolean(
            prevM &&
              nextM &&
              (prevM.parentModelId ?? prevM.id) === (nextM.parentModelId ?? nextM.id)
          );
          effectiveAssignedModelId = cmd.payload.modelId;
          // A newly assigned plant runs at full capacity unless told otherwise
          if (cmd.payload.modelId !== null && effectiveTargetUnits === 0) {
            effectiveTargetUnits = fac.capacityPerQuarter;
          }
          if (cmd.payload.modelId === null) {
            effectiveTargetUnits = 0;
            effectiveVariantSplit = undefined;
          } else if (!sameFamily) {
            effectiveVariantSplit = undefined;
          }
          queuedModelSwitch = cmd.payload.modelId !== fac.assignedModelId;
        } else if (cmd.type === 'setFactoryProduction' && cmd.payload.factoryId === fac.id) {
          effectiveTargetUnits = cmd.payload.targetUnits;
        } else if (cmd.type === 'setFactoryVariantSplit' && cmd.payload.factoryId === fac.id) {
          effectiveVariantSplit = { ...cmd.payload.splits };
        } else if (cmd.type === 'setExportAllocations' && cmd.payload.factoryId === fac.id) {
          effectiveAllocations = { ...cmd.payload.allocations };
        } else if (cmd.type === 'upgradeFactory' && cmd.payload.factoryId === fac.id) {
          queuedUpgradeTier = cmd.payload.targetTier;
        }
      }

      const oldModel = fac.assignedModelId ? modelMap.get(fac.assignedModelId) : undefined;
      const newModel = effectiveAssignedModelId ? modelMap.get(effectiveAssignedModelId) : undefined;
      const sameFamily = Boolean(
        oldModel &&
          newModel &&
          (oldModel.parentModelId ?? oldModel.id) === (newModel.parentModelId ?? newModel.id)
      );

      const willRetoolOnModelSwitch =
        queuedModelSwitch &&
        fac.status === 'active' &&
        fac.assignedModelId !== null &&
        effectiveAssignedModelId !== null &&
        fac.assignedModelId !== effectiveAssignedModelId &&
        !sameFamily;

      return {
        base: fac,
        plant,
        isExpansionQueued,
        effectiveAssignedModelId,
        effectiveTargetUnits: Math.min(effectiveTargetUnits, fac.capacityPerQuarter),
        effectiveAllocations,
        effectiveVariantSplit,
        queuedUpgradeTier,
        queuedModelSwitch,
        willRetoolOnModelSwitch,
      };
    });
  }, [gameState, pendingCommands]);

  const queuedFactoryBuilds = useMemo(() => {
    return pendingCommands
      .map((cmd, index) => ({ cmd, index }))
      .filter(
        (entry): entry is { cmd: Extract<PlayerCommand, { type: 'buildFactory' }>; index: number } =>
          entry.cmd.type === 'buildFactory'
      );
  }, [pendingCommands]);

  const projectedCashDelta = useMemo(() => {
    const factories = gameState?.playerCompany.factories ?? [];
    let delta = 0;
    for (const cmd of pendingCommands) {
      if (cmd.type === 'buildFactory') {
        delta -= FACTORY_TIERS[cmd.payload.tier].buildCostUsd;
      } else if (cmd.type === 'upgradeFactory') {
        const plant = factories.find((f) => f.id === cmd.payload.factoryId);
        if (plant) {
          const { costUsd } = getTierUpgradeOffer(plant, cmd.payload.targetTier);
          delta -= Math.round(costUsd * (1 - cooDiscount));
        }
      } else if (cmd.type === 'expandFactory') {
        const plant = factories.find((f) => f.id === cmd.payload.factoryId);
        const offer = plant ? getExpansionOffer(plant) : null;
        delta -= Math.round((offer?.costUsd ?? 0) * (1 - cooDiscount));
      } else if (cmd.type === 'setFactoryShifts') {
        const plant = factories.find((f) => f.id === cmd.payload.factoryId);
        if (plant) delta -= computeShiftChangeCostUsd(plant, cmd.payload.shifts);
      } else if (cmd.type === 'takeLoan') {
        delta += cmd.payload.principalUsd;
      } else if (cmd.type === 'repayLoan') {
        delta -= cmd.payload.amountUsd;
      }
    }
    return delta;
  }, [gameState, pendingCommands, cooDiscount]);

  if (!gameState) return null;

  const { playerCompany } = gameState;
  const projectedCash = playerCompany.cashUsd + projectedCashDelta;

  const totalCapacity = playerCompany.factories.reduce(
    (s, f) => s + (f.status === 'active' ? f.capacityPerQuarter : 0),
    0
  );
  const totalFixedCosts = playerCompany.factories.reduce(
    (s, f) => s + (f.status === 'building' ? 0 : f.fixedCostPerQuarterUsd),
    0
  );
  const totalLastProduced = playerCompany.factories.reduce(
    (s, f) => s + f.lastQuarterProducedUnits,
    0
  );

  const selectedEntry =
    effectiveFactories.find((f) => f.base.id === selectedFactoryId) ?? null;
  const selectedFactory = selectedEntry?.base ?? null;

  const assignedModel = selectedEntry?.effectiveAssignedModelId
    ? playerCompany.models.find((m) => m.id === selectedEntry.effectiveAssignedModelId) ?? null
    : null;

  const availableModels = playerCompany.models.filter((m) => m.status !== 'discontinued');

  const nameRegion = (id: string) =>
    resolveRegionName(id, activePack, REGION_MAP.get(id)?.defaultName ?? id);

  // One card per model, idle plants first because they cost money without earning any
  const plantGroups: PlantGroup[] = [];
  for (const entry of effectiveFactories) {
    const model =
      playerCompany.models.find((m) => m.id === entry.effectiveAssignedModelId) ?? null;
    const group = plantGroups.find((g) => g.model?.id === model?.id);
    if (group) group.plants.push(entry);
    else plantGroups.push({ model, plants: [entry] });
  }
  plantGroups.sort((a, b) => Number(a.model !== null) - Number(b.model !== null));

  const openBuildSheet = () => {
    const defaultRegion = playerCompany.homeRegionId || STATIC_DATASET.regions[0].id;
    const regionLabel = resolveRegionName(
      defaultRegion,
      activePack,
      REGION_MAP.get(defaultRegion)?.defaultName ?? defaultRegion
    );
    setBuildRegionId(defaultRegion);
    setBuildTier('workshop');
    setBuildName(`${regionLabel} Werk ${playerCompany.factories.length + 1}`);
    setBuildSheetOpen(true);
  };

  const handleSelectFactory = (factoryId: string) => {
    setShowAllExportRegions(false);
    setSelectedFactoryId(factoryId);
  };

  const handleAssignModel = (factory: FactoryState, modelId: string | null) => {
    if (modelId === factory.assignedModelId) {
      upsertCommand(
        (c) => c.type === 'assignFactoryModel' && c.payload.factoryId === factory.id,
        null
      );
      return;
    }
    upsertCommand(
      (c) => c.type === 'assignFactoryModel' && c.payload.factoryId === factory.id,
      { type: 'assignFactoryModel', payload: { factoryId: factory.id, modelId } }
    );
  };

  const handleProductionTargetChange = (factory: FactoryState, targetUnits: number) => {
    const clamped = Math.max(0, Math.min(factory.capacityPerQuarter, Math.round(targetUnits)));
    const hasQueuedAssignment = useGameStore
      .getState()
      .pendingCommands.some(
        (c) => c.type === 'assignFactoryModel' && c.payload.factoryId === factory.id
      );
    if (clamped === factory.targetProductionUnits && !hasQueuedAssignment) {
      upsertCommand(
        (c) => c.type === 'setFactoryProduction' && c.payload.factoryId === factory.id,
        null
      );
      return;
    }
    upsertCommand(
      (c) => c.type === 'setFactoryProduction' && c.payload.factoryId === factory.id,
      { type: 'setFactoryProduction', payload: { factoryId: factory.id, targetUnits: clamped } }
    );
  };

  const setGroupUnits = (plants: PlannedPlant[], units: number) => {
    const shares = splitUnitsByCapacity(
      units,
      plants.map((p) => p.base.capacityPerQuarter)
    );
    plants.forEach((plant, i) => handleProductionTargetChange(plant.base, shares[i]));
  };

  // A new assignment starts with what will probably sell. Without a forecast it stays at full
  // capacity, and an amount the player has chosen in the meantime is never overwritten.
  const planUnitsForNewAssignment = async (modelId: string, plants: PlannedPlant[]) => {
    const plantIds = new Set(plants.map((p) => p.base.id));
    const hasChosenUnits = () =>
      useGameStore
        .getState()
        .pendingCommands.some(
          (c) => c.type === 'setFactoryProduction' && plantIds.has(c.payload.factoryId)
        );
    if (hasChosenUnits()) return;
    try {
      const { points } = await simWorkerClient.forecastModelSales({
        state: gameState,
        commands: useGameStore.getState().pendingCommands,
        modelId,
        priceFactors: [1],
      });
      const latest = useGameStore.getState();
      const isStillPlanned = latest.pendingCommands.some(
        (c) =>
          c.type === 'assignFactoryModel' &&
          plantIds.has(c.payload.factoryId) &&
          c.payload.modelId === modelId
      );
      if (!points[0] || !isStillPlanned || hasChosenUnits()) return;
      const capacity = plants.reduce((sum, p) => sum + p.base.capacityPerQuarter, 0);
      const units = suggestProductionUnits(
        points[0],
        countStock(gameState.playerCompany, modelId),
        capacity
      );
      if (units > 0) setGroupUnits(plants, units);
    } catch {
      // The hint below the slider still warns about too many cars
    }
  };

  const handleVariantSplitChange = (
    factory: FactoryState,
    currentSplits: Record<string, number>,
    variantId: string,
    weight: number
  ) => {
    const nextSplits: Record<string, number> = {
      ...currentSplits,
      [variantId]: Math.max(0, Math.min(100, Math.round(weight))),
    };
    upsertCommand(
      (c) => c.type === 'setFactoryVariantSplit' && c.payload.factoryId === factory.id,
      {
        type: 'setFactoryVariantSplit',
        payload: { factoryId: factory.id, splits: nextSplits },
      }
    );
  };

  const handleExportWeightChange = (
    factory: FactoryState,
    currentAllocations: Record<string, number>,
    regionId: string,
    weight: number
  ) => {
    const nextAlloc: Record<string, number> = { ...currentAllocations };
    if (weight <= 0) {
      delete nextAlloc[regionId];
    } else {
      nextAlloc[regionId] = Math.min(100, Math.round(weight));
    }
    upsertCommand(
      (c) => c.type === 'setExportAllocations' && c.payload.factoryId === factory.id,
      { type: 'setExportAllocations', payload: { factoryId: factory.id, allocations: nextAlloc } }
    );
  };

  const handleDistributeByDemand = (
    factory: FactoryState,
    model: VehicleModel | null
  ) => {
    const nextAlloc: Record<string, number> = {};
    const candidates = STATIC_DATASET.regions.filter((r) => {
      if (r.id === factory.regionId) return true;
      if (!model) return false;
      const enabled = model.regionalSalesEnabled[r.id] !== false;
      const banned = model.complianceByRegion[r.id]?.status === 'banned';
      const presence = playerCompany.dealerPresence[r.id] ?? 0;
      const isWorthIt =
        computeExportProfitRatio(model, factory.regionId, r.id, gameState, STATIC_DATASET) >=
        MIN_EXPORT_PROFIT_RATIO;
      return enabled && !banned && presence >= 0.05 && isWorthIt;
    });

    const scores = candidates.map((r) => {
      const mkt = gameState.regionStates[r.id]?.totalMarketSizeUnits ?? 50;
      const presence = Math.max(0.1, playerCompany.dealerPresence[r.id] ?? 0.1);
      const localBoost = r.id === factory.regionId ? 1.8 : 1.0;
      return { id: r.id, score: mkt * presence * localBoost };
    });

    const sum = scores.reduce((s, x) => s + x.score, 0);
    if (sum <= 0) {
      nextAlloc[factory.regionId] = 100;
    } else {
      for (const s of scores) {
        const w = Math.max(5, Math.round((s.score / sum) * 100));
        nextAlloc[s.id] = w;
      }
    }

    upsertCommand(
      (c) => c.type === 'setExportAllocations' && c.payload.factoryId === factory.id,
      { type: 'setExportAllocations', payload: { factoryId: factory.id, allocations: nextAlloc } }
    );
  };

  const handleUpgradeFactory = (factory: FactoryState, targetTier: FactoryTierId) => {
    upsertCommand(
      (c) => c.type === 'upgradeFactory' && c.payload.factoryId === factory.id,
      { type: 'upgradeFactory', payload: { factoryId: factory.id, targetTier } }
    );
  };

  const handleSetShifts = (plant: FactoryState, shifts: FactoryShifts) => {
    upsertCommand(
      (c) => c.type === 'setFactoryShifts' && c.payload.factoryId === plant.id,
      shifts === (plant.shifts ?? 1)
        ? null
        : { type: 'setFactoryShifts', payload: { factoryId: plant.id, shifts } }
    );
  };

  const handleToggleExpansion = (plant: FactoryState, isQueued: boolean) => {
    upsertCommand(
      (c) => c.type === 'expandFactory' && c.payload.factoryId === plant.id,
      isQueued ? null : { type: 'expandFactory', payload: { factoryId: plant.id } }
    );
  };

  const handleQueueBuildFactory = () => {
    const region = REGION_MAP.get(buildRegionId) ?? STATIC_DATASET.regions[0];
    const resolvedName = resolveRegionName(region.id, activePack, region.defaultName);
    queueCommand({
      type: 'buildFactory',
      payload: {
        regionId: region.id,
        name: buildName.trim() || `${resolvedName} Werk`,
        tier: buildTier,
      },
    });
    setBuildSheetOpen(false);
  };

  const eligibleBuildTiers = ALL_TIER_ORDER.filter((tierId) => {
    if (tierId === 'automated_line') {
      return (
        currentYear >= FACTORY_TIERS.automated_line.availableFromYear ||
        currentEra.unlockedFactoryTiers.includes('automated_line')
      );
    }
    return true;
  });

  // Compute export allocation rows for selected factory
  const exportRegionRows = useMemo(() => {
    if (!selectedFactory || !selectedEntry) return [];
    const factoryRegion = REGION_MAP.get(selectedFactory.regionId);
    const alloc = selectedEntry.effectiveAllocations;
    const totalWeight = Object.values(alloc).reduce((s, v) => s + Math.max(0, v), 0);
    const unitCostRef = assignedModel?.unitCostUsd ?? 650;

    return STATIC_DATASET.regions
      .map((region) => {
        const isLocal = region.id === selectedFactory.regionId;
        const isEnabledForModel = assignedModel
          ? assignedModel.regionalSalesEnabled[region.id] !== false
          : isLocal;
        const weight = Math.max(0, alloc[region.id] ?? 0);
        const sharePct = totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0;
        const estUnits =
          totalWeight > 0
            ? Math.round((selectedEntry.effectiveTargetUnits * weight) / totalWeight)
            : 0;

        const freightPerUnit =
          factoryRegion?.shippingCostPerUnit[region.id] ?? (isLocal ? 10 : 95);
        const importTariffPct = getImportTariffPct(selectedFactory.regionId, region.id, gameState);
        const tariffPerUnit = Math.round(unitCostRef * (importTariffPct / 100));

        const compliance = assignedModel?.complianceByRegion[region.id];
        const dealerPct = Math.round((playerCompany.dealerPresence[region.id] ?? 0) * 100);
        const stock = assignedModel
          ? playerCompany.regionalInventory[region.id]?.[assignedModel.id] ?? 0
          : 0;

        return {
          region,
          name: resolveRegionName(region.id, activePack, region.defaultName),
          isLocal,
          isEnabledForModel,
          weight,
          sharePct,
          estUnits,
          freightPerUnit,
          tariffPerUnit,
          importTariffPct,
          totalLogisticsPerUnit: freightPerUnit + tariffPerUnit,
          complianceStatus: compliance?.status ?? 'compliant',
          dealerPct,
          stock,
        };
      })
      .filter((row) => {
        if (showAllExportRegions) return true;
        return row.isLocal || row.isEnabledForModel || row.weight > 0;
      })
      .sort((a, b) => {
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
        if (b.weight !== a.weight) return b.weight - a.weight;
        return a.totalLogisticsPerUnit - b.totalLogisticsPerUnit;
      });
  }, [
    selectedFactory,
    selectedEntry,
    assignedModel,
    gameState.regionStates,
    playerCompany.dealerPresence,
    playerCompany.regionalInventory,
    activePack,
    showAllExportRegions,
  ]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatPill
          label={<Term id="capacity" />}
          value={formatNumber(totalCapacity)}
          tone={totalCapacity > 0 ? 'default' : 'warn'}
        />
        <StatPill label="Gebaut" value={formatNumber(totalLastProduced)} />
        <StatPill
          label={<Term id="fixedCosts" />}
          value={formatCurrency(totalFixedCosts, { compact: true })}
        />
      </div>

      {playerCompany.wageDemand && <WorkforceCard />}

      {/* Queued New Factory Builds */}
      {queuedFactoryBuilds.length > 0 && (
        <div className="space-y-2">
          {queuedFactoryBuilds.map(({ cmd, index }) => {
            const tierCfg = FACTORY_TIERS[cmd.payload.tier];
            const regionLabel = resolveRegionName(
              cmd.payload.regionId,
              activePack,
              REGION_MAP.get(cmd.payload.regionId)?.defaultName ?? cmd.payload.regionId
            );
            return (
              <EraCard
                key={`queued-build-${index}`}
                variant="accent"
                title={cmd.payload.name}
                subtitle={`${regionLabel} · ${tierCfg.name} · Baustart nächstes Quartal`}
                headerRight={
                  <button
                    type="button"
                    aria-label="Bauauftrag stornieren"
                    onClick={() => removePendingCommand(index)}
                    className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-ui">
                  <TrafficBadge status="yellow" label={`Vorgemerkt (${tierCfg.buildQuarters} Q Bauzeit)`} size="sm" />
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    Baukosten: {formatCurrency(tierCfg.buildCostUsd)}
                  </span>
                </div>
              </EraCard>
            );
          })}
        </div>
      )}

      <div className="space-y-3">
        {plantGroups.map((group) => (
          <PlantGroupCard
            key={group.model?.id ?? 'idle'}
            group={group}
            models={availableModels}
            nameRegion={nameRegion}
            onSelectPlant={handleSelectFactory}
            onSetLoad={(loadPct) => {
              for (const entry of group.plants) {
                handleProductionTargetChange(
                  entry.base,
                  (entry.base.capacityPerQuarter * loadPct) / 100
                );
              }
            }}
            onAssignModel={(modelId) => {
              for (const entry of group.plants) handleAssignModel(entry.base, modelId);
              if (modelId) void planUnitsForNewAssignment(modelId, group.plants);
            }}
            demandHint={
              group.model &&
              group.model.status === 'active' &&
              group.plants.some((p) => p.base.status === 'active') ? (
                <DemandHint
                  gameState={gameState}
                  commands={pendingCommands}
                  modelId={group.model.id}
                  capacity={group.plants.reduce((sum, p) => sum + p.base.capacityPerQuarter, 0)}
                  targetUnits={group.plants.reduce((sum, p) => sum + p.effectiveTargetUnits, 0)}
                  onApply={(units) => setGroupUnits(group.plants, units)}
                />
              ) : null
            }
          />
        ))}
      </div>

      {/* Build New Factory CTA */}
      <button
        type="button"
        onClick={openBuildSheet}
        className="era-btn era-btn-primary w-full text-sm"
      >
        <Plus className="h-4 w-4" />
        <span>Neues Werk bauen</span>
      </button>

      {!playerCompany.wageDemand && <WorkforceCard />}

      {/* Commodity Price Indices Card */}
      <EraCard
        collapsible
        title="Rohstoffpreise"
        subtitle={MVP_COMMODITIES.map(({ id, shortLabel }) => {
          const deltaPct = Math.round((gameState.commodityPrices[id] ?? 100) - 100);
          return `${shortLabel} ${deltaPct >= 0 ? '+' : '−'}${Math.abs(deltaPct)} %`;
        }).join(', ')}
      >
        <div className="grid grid-cols-2 gap-2">
          {MVP_COMMODITIES.map(({ id, shortLabel }) => {
            const val = gameState.commodityPrices[id] ?? 100;
            const def = COMMODITY_MAP.get(id);
            const rounded = Math.round(val);
            const tone =
              rounded >= 145
                ? 'bad'
                : rounded >= 115
                  ? 'warn'
                  : rounded <= 90
                    ? 'good'
                    : 'default';
            const deltaPct = Math.round(val - 100);
            const deltaText =
              deltaPct === 0 ? '±0%' : `${deltaPct > 0 ? '+' : ''}${deltaPct}%`;

            return (
              <div
                key={id}
                title={def?.name ?? shortLabel}
                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="font-ui text-xs font-semibold text-[var(--text-primary)] truncate">
                    {shortLabel}
                  </div>
                  <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {deltaText} seit 1900
                  </div>
                </div>
                <TrafficBadge
                  status={tone === 'bad' ? 'red' : tone === 'warn' ? 'yellow' : 'green'}
                  label={`${rounded}`}
                  size="sm"
                />
              </div>
            );
          })}
        </div>
      </EraCard>

      {/* Factory Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedFactory)}
        onOpenChange={(open) => {
          if (!open) setSelectedFactoryId(null);
        }}
        title={selectedFactory?.name ?? 'Werk'}
        subtitle={
          selectedFactory
            ? `${resolveRegionName(
                selectedFactory.regionId,
                activePack,
                REGION_MAP.get(selectedFactory.regionId)?.defaultName ?? selectedFactory.regionId
              )} · ${FACTORY_TIERS[selectedFactory.tier].name}`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedFactoryId(null)}
            className="era-btn era-btn-primary w-full text-sm"
          >
            Fertig
          </button>
        }
      >
        {selectedFactory && selectedEntry && (
          <div className="space-y-4">
            <img
              src={getFactoryImage(selectedFactory)}
              alt={FACTORY_TIERS[selectedFactory.tier].name}
              className="block h-auto w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]"
            />
            {/* Status & Quick Metrics */}
            <div className="grid grid-cols-2 gap-2">
              <StatPill
                label="Status"
                value={getFactoryStatusInfo(selectedFactory).label}
                tone={
                  selectedFactory.status === 'active'
                    ? 'good'
                    : 'warn'
                }
              />
              <StatPill
                label={<Term id="fixedCosts" />}
                value={formatCurrency(selectedFactory.fixedCostPerQuarterUsd)}
              />
              <StatPill
                label={<Term id="capacity" />}
                value={`${formatNumber(selectedFactory.capacityPerQuarter)} pro Quartal`}
              />
              <StatPill
                label="Lohnniveau"
                value={`${Math.round(
                  (gameState.regionStates[selectedFactory.regionId]?.macro.wageIndex ?? 1) * 100
                )} %`}
              />
            </div>

            {selectedFactory.status !== 'active' && (
              <div className="rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] p-3 text-xs font-ui text-[var(--status-yellow-text)]">
                <div className="flex items-center gap-1.5 font-bold">
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>
                    {selectedFactory.status === 'building'
                      ? `Werk befindet sich noch ${selectedFactory.quartersRemaining} Quartal(e) im Bau.`
                      : `Werk rüstet noch ${selectedFactory.quartersRemaining} Quartal(e) um (0 Stück Ausstoß, Fixkosten laufen weiter).`}
                  </span>
                </div>
                {selectedFactory.pendingTier && (
                  <p className="mt-1">
                    Zielstufe nach Abschluss: {FACTORY_TIERS[selectedFactory.pendingTier].name} (
                    {formatNumber(
                      getTierUpgradeOffer(selectedFactory, selectedFactory.pendingTier)
                        .capacityPerQuarter
                    )}{' '}
                    pro Quartal).
                  </p>
                )}
              </div>
            )}

            {/* 1. Modell zuweisen */}
            <EraCard
              title="Modell"
              subtitle="Was dieses Werk baut"
            >
              {selectedFactory.assignedModelId === null ? (
                <div className="mb-3 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-2 font-ui text-xs text-[var(--status-green-text)]">
                  Das Werk ist frei und kann sofort anfangen.
                </div>
              ) : (
                <div className="mb-3 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
                  Bei einem anderen Modell braucht das Werk eine <Term id="retooling" /> und steht{' '}
                  <strong>{FACTORY_TIERS[selectedFactory.tier].retoolQuarters} Quartal(e)</strong>{' '}
                  still. Die Fixkosten von {formatCurrency(selectedFactory.fixedCostPerQuarterUsd)}{' '}
                  laufen weiter.
                </div>
              )}

              {availableModels.length === 0 ? (
                <div className="rounded-[var(--radius-control)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 text-center">
                  <p className="font-ui text-xs text-[var(--text-muted)]">
                    Noch kein Fahrzeugmodell im Konzern vorhanden. Entwickeln Sie zuerst ein Modell
                    im Tab „Konstruktion“.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFactoryId(null);
                      setActiveTab('rd');
                    }}
                    className="era-btn era-btn-secondary mt-2 text-xs"
                  >
                    Zur Konstruktion wechseln
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleAssignModel(selectedFactory, null)}
                    className={`flex min-h-[44px] w-full items-center justify-between rounded-[var(--radius-control)] border px-3 py-2 text-left font-ui text-xs transition-colors ${
                      selectedEntry.effectiveAssignedModelId === null
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-bold text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <span>Kein Modell (Werk im Leerlauf)</span>
                    {selectedEntry.effectiveAssignedModelId === null && (
                      <CheckCircle2 className="h-4 w-4 text-[var(--accent-text)]" />
                    )}
                  </button>

                  {availableModels.map((model) => {
                    const isSelected = selectedEntry.effectiveAssignedModelId === model.id;
                    const existingFacModel = selectedFactory.assignedModelId
                      ? playerCompany.models.find((m) => m.id === selectedFactory.assignedModelId)
                      : undefined;
                    const sameFamilySwitch = Boolean(
                      existingFacModel &&
                        (existingFacModel.parentModelId ?? existingFacModel.id) ===
                          (model.parentModelId ?? model.id)
                    );
                    const willTriggerRetool =
                      selectedFactory.status === 'active' &&
                      selectedFactory.assignedModelId !== null &&
                      selectedFactory.assignedModelId !== model.id &&
                      !sameFamilySwitch;
                    const bodyName =
                      BODY_STYLE_MAP.get(model.bodyStyleId)?.name ?? model.bodyStyleId;
                    const suppliers = getEffectiveModelSuppliers(
                      model,
                      playerCompany.components
                    );

                    return (
                      <button
                        key={model.id}
                        type="button"
                        onClick={() => handleAssignModel(selectedFactory, model.id)}
                        className={`flex min-h-[44px] w-full flex-col gap-1 rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="font-ui text-sm font-bold text-[var(--text-primary)] truncate">
                            {model.name}
                          </span>
                          <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                            {formatCurrency(model.unitCostUsd)} pro Stück
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-ui text-[var(--text-muted)]">
                          <span>
                            {bodyName} ·{' '}
                            {model.status === 'active'
                              ? 'Serienreif'
                              : model.status === 'in_rd'
                                ? 'In Entwicklung'
                                : 'Wird überarbeitet'}
                          </span>
                          {willTriggerRetool ? (
                            <span className="font-semibold text-[var(--status-yellow-text)]">
                              +{FACTORY_TIERS[selectedFactory.tier].retoolQuarters} Quartal(e) Umrüstung
                            </span>
                          ) : sameFamilySwitch && selectedFactory.assignedModelId !== model.id ? (
                            <span className="font-semibold text-[var(--status-green-text)]">
                              0 Q Umrüstung (Modellfamilie)
                            </span>
                          ) : null}
                        </div>
                        {suppliers.length > 0 && (
                          <div className="text-[10px] font-ui text-[var(--text-muted)]">
                            Zulieferer:{' '}
                            {suppliers
                              .map((id) =>
                                resolveSupplierName(
                                  id,
                                  activePack,
                                  STATIC_DATASET.suppliers.find((s) => s.id === id)?.defaultName ??
                                    id
                                )
                              )
                              .join(', ')}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </EraCard>

            {/* 2. Stückzahl-Slider & Varianten-Mix */}
            <EraCard
              title="Stückzahl"
            >
              {!assignedModel ? (
                <p className="font-ui text-xs text-[var(--text-muted)]">
                  Bitte weisen Sie dem Werk zuerst ein Fahrzeugmodell zu.
                </p>
              ) : (
                <div className="space-y-3">
                  <SliderField
                    label="Zielmenge pro Quartal"
                    value={selectedEntry.effectiveTargetUnits}
                    min={0}
                    max={selectedFactory.capacityPerQuarter}
                    step={1}
                    unit=" Stück"
                    leftLabel="0 Stück"
                    rightLabel={`${formatNumber(selectedFactory.capacityPerQuarter)} Stück (100 %)`}
                    onChange={(val) => handleProductionTargetChange(selectedFactory, val)}
                  />

                  <div className="grid grid-cols-4 gap-1.5">
                    {[0, 0.5, 0.75, 1].map((pct) => {
                      const target = Math.round(selectedFactory.capacityPerQuarter * pct);
                      const isMatch = selectedEntry.effectiveTargetUnits === target;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => handleProductionTargetChange(selectedFactory, target)}
                          className={`min-h-[44px] rounded-[var(--radius-control)] border font-mono-num text-xs font-semibold ${
                            isMatch
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                          }`}
                        >
                          {Math.round(pct * 100)}%
                        </button>
                      );
                    })}
                  </div>

                  {(() => {
                    const familyRootId = assignedModel.parentModelId ?? assignedModel.id;
                    const familyMembers = playerCompany.models.filter(
                      (m) =>
                        (m.status === 'active' || m.status === 'facelift') &&
                        (m.parentModelId ?? m.id) === familyRootId
                    );
                    if (familyMembers.length < 2) return null;

                    const baseSplits: Record<string, number> = {};
                    const eqWeight = Math.round(100 / familyMembers.length);
                    for (const fm of familyMembers) {
                      baseSplits[fm.id] =
                        selectedEntry.effectiveVariantSplit?.[fm.id] ?? eqWeight;
                    }
                    const weightSum = Object.values(baseSplits).reduce((s, v) => s + v, 0);

                    return (
                      <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                              Varianten-Mix auf dieser Linie
                            </div>
                            <div className="font-ui text-[11px] text-[var(--text-secondary)]">
                              Verteilt die {formatNumber(selectedEntry.effectiveTargetUnits)} Stück ohne Umrüstung auf Basismodell & Varianten.
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          {familyMembers.map((fm) => {
                            const w = baseSplits[fm.id] ?? 0;
                            const sharePct =
                              weightSum > 0
                                ? Math.round((w / weightSum) * 100)
                                : fm.id === assignedModel.id
                                  ? 100
                                  : 0;
                            const estUnits = Math.round(
                              (selectedEntry.effectiveTargetUnits * sharePct) / 100
                            );
                            return (
                              <SliderField
                                key={fm.id}
                                label={`${fm.name}${fm.variantLabel ? ` (${fm.variantLabel})` : ' (Basis)'}`}
                                value={w}
                                min={0}
                                max={100}
                                step={5}
                                onChange={(val) =>
                                  handleVariantSplitChange(
                                    selectedFactory,
                                    baseSplits,
                                    fm.id,
                                    val
                                  )
                                }
                                formatValue={() => `${sharePct} % (~${estUnits} Stück)`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {(() => {
                    const tierCfg = FACTORY_TIERS[selectedFactory.tier];
                    const wageIndex =
                      gameState.regionStates[selectedFactory.regionId]?.macro.wageIndex ?? 1;
                    const effUnitCost = Math.round(
                      assignedModel.unitCostUsd *
                        (0.65 +
                          0.35 *
                            tierCfg.laborMultiplier *
                            SHIFT_CONFIG[selectedFactory.shifts ?? 1].laborFactor *
                            Math.max(0.5, wageIndex))
                    );
                    const totalVarCost = effUnitCost * selectedEntry.effectiveTargetUnits;
                    return (
                      <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-ui">
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">Effektive Stückkosten (Werk):</span>
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {formatCurrency(effUnitCost)} / Stück
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">Variable Produktionskosten:</span>
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {formatCurrency(totalVarCost)} pro Quartal
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">
                            <Term id="learning" />
                          </span>
                          <span className="font-mono-num font-bold text-[var(--status-green-text)]">
                            {formatSavingPct(
                              computeLearningFactor(assignedModel.experienceUnits ?? 0)
                            )}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">
                            <Term id="bulkDiscount" />
                          </span>
                          <span className="font-mono-num font-bold text-[var(--status-green-text)]">
                            {formatSavingPct(
                              computePurchasingFactor(computeQuarterlyOutput(playerCompany))
                            )}
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </EraCard>

            <PlantGrowthCard
              plant={selectedEntry.plant}
              plannedShifts={selectedFactory.shifts ?? 1}
              isExpansionQueued={selectedEntry.isExpansionQueued}
              hasQueuedUpgrade={selectedEntry.queuedUpgradeTier !== null}
              costDiscount={cooDiscount}
              availableCashUsd={projectedCash}
              onSetShifts={(shifts) => handleSetShifts(selectedEntry.plant, shifts)}
              onToggleExpansion={() =>
                handleToggleExpansion(selectedEntry.plant, selectedEntry.isExpansionQueued)
              }
            />

            {/* 3. Export-Allokation */}
            <EraCard
              collapsible
              title="Wohin die Autos gehen"
              subtitle="Verteilung auf Regionen mit Fracht und Zoll"
              headerRight={
                <button
                  type="button"
                  onClick={() => handleDistributeByDemand(selectedFactory, assignedModel)}
                  className="era-btn era-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  Automatisch
                </button>
              }
            >
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      upsertCommand(
                        (c) =>
                          c.type === 'setExportAllocations' &&
                          c.payload.factoryId === selectedFactory.id,
                        {
                          type: 'setExportAllocations',
                          payload: {
                            factoryId: selectedFactory.id,
                            allocations: { [selectedFactory.regionId]: 100 },
                          },
                        }
                      )
                    }
                    className="era-btn era-btn-secondary text-xs"
                  >
                    Alles hier verkaufen
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllExportRegions((prev) => !prev)}
                    className="era-btn era-btn-secondary text-xs"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>
                      {showAllExportRegions ? 'Nur aktive Regionen' : 'Alle Regionen zeigen'}
                    </span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {exportRegionRows.map((row) => (
                    <div
                      key={row.region.id}
                      className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                            {row.name}
                          </span>
                          {row.isLocal && (
                            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-ui text-[10px] font-semibold text-[var(--accent-text)]">
                              Werksstandort
                            </span>
                          )}
                          {!row.isEnabledForModel && assignedModel && (
                            <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-ui text-[10px] text-[var(--text-muted)]">
                              Vertrieb aus
                            </span>
                          )}
                        </div>
                        {assignedModel && (
                          <TrafficBadge
                            status={
                              row.complianceStatus === 'banned'
                                ? 'red'
                                : row.complianceStatus === 'penalized'
                                  ? 'yellow'
                                  : 'green'
                            }
                            size="sm"
                          />
                        )}
                      </div>

                      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] font-ui text-[var(--text-secondary)]">
                        <span>
                          Fracht: <strong className="font-mono-num">{formatCurrency(row.freightPerUnit)}</strong>
                        </span>
                        <span>
                          Zoll ({Math.round(row.importTariffPct)}%):{' '}
                          <strong className="font-mono-num">{formatCurrency(row.tariffPerUnit)}</strong>
                        </span>
                        <span>
                          Logistik pro Stück:{' '}
                          <strong className="font-mono-num text-[var(--text-primary)]">
                            {formatCurrency(row.totalLogisticsPerUnit)}
                          </strong>
                        </span>
                        <span>
                          Händler: <strong className="font-mono-num">{row.dealerPct}%</strong> · Lager:{' '}
                          <strong className="font-mono-num">{row.stock}</strong>
                        </span>
                      </div>

                      <div className="mt-2">
                        <SliderField
                          label={`Quote (${row.sharePct}% ≈ ${row.estUnits} Stück)`}
                          value={row.weight}
                          min={0}
                          max={100}
                          step={5}
                          unit=" Gew."
                          onChange={(val) =>
                            handleExportWeightChange(
                              selectedFactory,
                              selectedEntry.effectiveAllocations,
                              row.region.id,
                              val
                            )
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </EraCard>

            {/* 4. Neue Fertigung */}
            <EraCard
              collapsible
              title="Auf neue Fertigung umrüsten"
              subtitle="Billigere Arbeit und mehr Autos, das Werk steht dafür still"
            >
              {(() => {
                const currentIdx = ALL_TIER_ORDER.indexOf(selectedFactory.tier);
                const higherTiers = ALL_TIER_ORDER.filter((_, idx) => idx > currentIdx);
                if (higherTiers.length === 0) {
                  return (
                    <p className="font-ui text-xs text-[var(--text-muted)]">
                      Dieses Werk befindet sich bereits auf der höchsten Fertigungsstufe.
                    </p>
                  );
                }

                return (
                  <div className="space-y-2.5">
                    {higherTiers.map((tierId) => {
                      const cfg = FACTORY_TIERS[tierId];
                      const unlocked = cfg.availableFromYear <= currentYear;
                      const offer = getTierUpgradeOffer(selectedFactory, tierId);
                      const upgradeCost = Math.round(offer.costUsd * (1 - cooDiscount));
                      const fixedDelta =
                        offer.fixedCostPerQuarterUsd - selectedFactory.fixedCostPerQuarterUsd;
                      const isQueued = selectedEntry.queuedUpgradeTier === tierId;
                      const canTrigger =
                        unlocked &&
                        selectedFactory.status === 'active' &&
                        !selectedFactory.expansionQuartersRemaining &&
                        !selectedEntry.isExpansionQueued &&
                        projectedCash >= upgradeCost &&
                        !isQueued;

                      return (
                        <div
                          key={tierId}
                          className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-ui text-sm font-bold text-[var(--text-primary)]">
                                {cfg.name}
                              </div>
                              <div className="font-mono-num text-xs text-[var(--text-secondary)]">
                                Bis {formatNumber(offer.capacityPerQuarter)} Autos pro Quartal in einer Schicht · Arbeitszeit
                                pro Auto {Math.round(cfg.laborMultiplier * 100)} %
                              </div>
                            </div>
                            {!unlocked && (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-1 font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
                                <Lock className="h-3 w-3" /> ab {cfg.availableFromYear}
                              </span>
                            )}
                          </div>

                          <div className="mt-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-2.5 py-2 font-ui text-[11px] text-[var(--status-yellow-text)] space-y-0.5">
                            <div className="flex items-center gap-1 font-bold">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                Fixkosten {fixedDelta >= 0 ? 'steigen' : 'sinken'} um{' '}
                                {formatCurrency(Math.abs(fixedDelta))} auf{' '}
                                {formatCurrency(offer.fixedCostPerQuarterUsd)} pro Quartal
                              </span>
                            </div>
                            <div>
                              Umrüstung: Das Werk steht <strong>{cfg.retoolQuarters} Quartal(e)</strong> still.
                            </div>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                              Umbaukosten: {formatCurrency(upgradeCost)}
                            </span>
                            {isQueued ? (
                              <button
                                type="button"
                                onClick={() =>
                                  upsertCommand(
                                    (c) =>
                                      c.type === 'upgradeFactory' &&
                                      c.payload.factoryId === selectedFactory.id,
                                    null
                                  )
                                }
                                className="era-btn era-btn-secondary text-xs"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Stornieren</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!canTrigger}
                                onClick={() => handleUpgradeFactory(selectedFactory, tierId)}
                                className="era-btn era-btn-primary text-xs"
                              >
                                <Wrench className="h-3.5 w-3.5" />
                                <span>Umrüsten</span>
                              </button>
                            )}
                          </div>

                          {unlocked && projectedCash < upgradeCost && !isQueued && (
                            <p className="mt-1.5 font-ui text-[11px] font-semibold text-[var(--status-red-text)]">
                              Ihre Kasse reicht nicht: Es fehlen{' '}
                              {formatCurrency(upgradeCost - projectedCash)}.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </EraCard>
          </div>
        )}
      </BottomSheet>

      {/* Build New Factory Bottom Sheet */}
      <BottomSheet
        open={buildSheetOpen}
        onOpenChange={setBuildSheetOpen}
        title="Neues Werk bauen"
        subtitle="Größe und Standort wählen"
        footer={
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-ui">
              <span className="text-[var(--text-secondary)]">Kasse nach allen Plänen:</span>
              <span
                className={`font-mono-num font-bold ${
                  projectedCash - FACTORY_TIERS[buildTier].buildCostUsd < 0
                    ? 'text-[var(--status-red-text)]'
                    : 'text-[var(--text-primary)]'
                }`}
              >
                {formatCurrency(projectedCash)} →{' '}
                {formatCurrency(projectedCash - FACTORY_TIERS[buildTier].buildCostUsd)}
              </span>
            </div>
            <button
              type="button"
              disabled={
                FACTORY_TIERS[buildTier].availableFromYear > currentYear ||
                projectedCash < FACTORY_TIERS[buildTier].buildCostUsd
              }
              onClick={handleQueueBuildFactory}
              className="era-btn era-btn-primary w-full text-sm"
            >
              <Factory className="h-4 w-4" />
              <span>
                {projectedCash < FACTORY_TIERS[buildTier].buildCostUsd
                  ? `Es fehlen ${formatCurrency(FACTORY_TIERS[buildTier].buildCostUsd - projectedCash)}`
                  : `Bau beauftragen (${formatCurrency(FACTORY_TIERS[buildTier].buildCostUsd)})`}
              </span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Factory Name */}
          <div>
            <label
              htmlFor="new-factory-name"
              className="font-ui mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Name des Werks
            </label>
            <input
              id="new-factory-name"
              type="text"
              value={buildName}
              onChange={(e) => setBuildName(e.target.value)}
              placeholder="z. B. Detroit Montagewerk II"
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 font-ui text-sm text-[var(--text-primary)]"
            />
          </div>

          {/* Tier Selection */}
          <div className="space-y-2">
            <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Größe
            </div>
            {eligibleBuildTiers.map((tierId) => {
              const cfg = FACTORY_TIERS[tierId];
              const unlocked = cfg.availableFromYear <= currentYear;
              const isSelected = buildTier === tierId;

              return (
                <button
                  key={tierId}
                  type="button"
                  disabled={!unlocked}
                  onClick={() => setBuildTier(tierId)}
                  className={`flex min-h-[44px] w-full flex-col gap-1 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  } ${!unlocked ? 'opacity-55 cursor-not-allowed' : ''}`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-ui text-sm font-bold text-[var(--text-primary)]">
                      {cfg.name}
                    </span>
                    {unlocked ? (
                      <span className="font-mono-num text-sm font-bold text-[var(--accent-text)]">
                        {formatCurrency(cfg.buildCostUsd)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono-num text-xs text-[var(--text-muted)]">
                        <Lock className="h-3.5 w-3.5" /> Ab {cfg.availableFromYear}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
                    <span>Kapazität: {cfg.capacityPerQuarter} pro Quartal</span>
                    <span>Fix: {formatCurrency(cfg.fixedCostPerQuarterUsd)} pro Quartal</span>
                    <span>Bauzeit: {cfg.buildQuarters} Q</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 14 Regions Selection */}
          <div className="space-y-2">
            <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Standort
            </div>
            <div className="space-y-1.5">
              {STATIC_DATASET.regions.map((region) => {
                const isSelected = buildRegionId === region.id;
                const rName = resolveRegionName(region.id, activePack, region.defaultName);
                const rState = gameState.regionStates[region.id];
                const existingCount = playerCompany.factories.filter(
                  (f) => f.regionId === region.id
                ).length;

                return (
                  <button
                    key={region.id}
                    type="button"
                    onClick={() => {
                      setBuildRegionId(region.id);
                      setBuildName(`${rName} Werk ${playerCompany.factories.length + 1}`);
                    }}
                    className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                          {rName}
                        </span>
                        {existingCount > 0 && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-secondary)]">
                            {existingCount} Werk
                          </span>
                        )}
                      </div>
                      <div className="font-ui text-[11px] text-[var(--text-muted)]">
                        Lohnfaktor {Math.round((rState?.macro.wageIndex ?? 1) * 100)}% · Zoll-Schutz{' '}
                        {Math.round(rState?.macro.importTariffPct ?? 0)}% · Markt{' '}
                        {formatNumber(rState?.totalMarketSizeUnits ?? 0)} Autos pro Quartal
                      </div>
                    </div>
                    {isSelected && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {projectedCash - FACTORY_TIERS[buildTier].buildCostUsd < 10000 && (
            <div className="rounded-[var(--radius-control)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] p-3 font-ui text-xs text-[var(--status-red-text)]">
              Nach diesem Bau ist Ihre Kasse fast leer. Bis das Werk in{' '}
              {FACTORY_TIERS[buildTier].buildQuarters} Quartal(en) fertig ist, bringt es keine
              Einnahmen.
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
