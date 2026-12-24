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
  type FactoryShifts,
} from '../../engine/factoryTiers';
import {
  fitToCapacity,
  getMaxLines,
  getPlantOrders,
  isPlantOrderCommand,
} from '../../engine/productionLines';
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
import type { FactoryState, ProductionOrder, VehicleModel } from '../../engine/types/gameState';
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
  type PlantGroup,
} from '../components/PlantGroupCard';
import { PlantOrdersEditor } from '../components/PlantOrdersEditor';
import { PlantGrowthCard } from '../components/PlantGrowthCard';
import { Term } from '../components/Term';
import { WorkforceCard } from '../components/WorkforceCard';
import {
  addModelToOrders,
  countUsedLines,
  planPlant,
  type PlannedPlant,
} from '../lib/plantPlan';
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

  const plannedPlants = useMemo<PlannedPlant[]>(() => {
    if (!gameState) return [];
    const { factories, models } = gameState.playerCompany;
    return factories.map((plant) => planPlant(plant, pendingCommands, models, cooDiscount));
  }, [gameState, pendingCommands, cooDiscount]);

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
    return delta - plannedPlants.reduce((sum, p) => sum + p.setupCostUsd, 0);
  }, [gameState, pendingCommands, plannedPlants, cooDiscount]);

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

  const selectedEntry = plannedPlants.find((p) => p.plant.id === selectedFactoryId) ?? null;
  const selectedFactory = selectedEntry?.base ?? null;
  const selectedModels = (selectedEntry?.orders ?? [])
    .map((order) => playerCompany.models.find((m) => m.id === order.modelId))
    .filter((m): m is VehicleModel => m !== undefined);

  const availableModels = playerCompany.models.filter((m) => m.status !== 'discontinued');

  const nameRegion = (id: string) =>
    resolveRegionName(id, activePack, REGION_MAP.get(id)?.defaultName ?? id);

  // One card per model, idle plants first because they cost money without earning any.
  // A plant with several models gets a card of its own.
  const plantGroups: PlantGroup[] = [];
  for (const planned of plannedPlants) {
    const models = planned.orders
      .map((order) => playerCompany.models.find((m) => m.id === order.modelId))
      .filter((m): m is VehicleModel => m !== undefined);
    const key = models.length > 1 ? planned.plant.id : (models[0]?.id ?? 'idle');
    const group = plantGroups.find((g) => g.key === key);
    if (group) group.plants.push(planned);
    else plantGroups.push({ key, models, plants: [planned] });
  }
  plantGroups.sort((a, b) => Number(a.models.length > 0) - Number(b.models.length > 0));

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

  const findOrderCommand = (factoryId: string) =>
    useGameStore
      .getState()
      .pendingCommands.find((c) => isPlantOrderCommand(c) && c.payload.factoryId === factoryId);

  const setOrders = (plant: FactoryState, orders: ProductionOrder[]) => {
    const current = getPlantOrders(plant);
    const isUnchanged =
      orders.length === current.length &&
      current.every((c) => orders.some((o) => o.modelId === c.modelId && o.units === c.units));
    upsertCommand(
      (c) => isPlantOrderCommand(c) && c.payload.factoryId === plant.id,
      isUnchanged
        ? null
        : {
            type: 'setFactoryOrders',
            payload: {
              factoryId: plant.id,
              orders: orders.map(({ modelId, units }) => ({ modelId, units })),
            },
          }
    );
  };

  const handleSetUnits = (planned: PlannedPlant, modelId: string, units: number) =>
    setOrders(
      planned.plant,
      planned.orders.map((o) => (o.modelId === modelId ? { ...o, units } : o))
    );

  const setGroupUnits = (plants: PlannedPlant[], modelId: string, units: number) => {
    const shares = splitUnitsByCapacity(
      units,
      plants.map((p) => p.base.capacityPerQuarter)
    );
    plants.forEach((planned, i) => handleSetUnits(planned, modelId, shares[i]));
  };

  const countUnitsElsewhere = (modelId: string, plants: PlannedPlant[]) =>
    plannedPlants
      .filter((p) => !plants.includes(p))
      .flatMap((p) => p.orders)
      .reduce((sum, order) => sum + (order.modelId === modelId ? order.units : 0), 0);

  /** Cars of a model these plants should build to meet the forecast, or null without a forecast */
  const suggestUnits = async (
    modelId: string,
    plants: PlannedPlant[]
  ): Promise<number | null> => {
    try {
      const { points } = await simWorkerClient.forecastModelSales({
        state: gameState,
        commands: useGameStore.getState().pendingCommands,
        modelId,
        priceFactors: [1],
      });
      if (!points[0]) return null;
      return suggestProductionUnits(
        points[0],
        countStock(playerCompany, modelId) + countUnitsElsewhere(modelId, plants),
        plants.reduce((sum, p) => sum + p.base.capacityPerQuarter, 0)
      );
    } catch {
      // The hint below the slider still warns about too many cars
      return null;
    }
  };

  // A new assignment starts with what will probably sell. Without a forecast it keeps its first
  // amount, and an amount the player has chosen in the meantime is never overwritten.
  const refineWithForecast = async (
    modelId: string,
    plants: PlannedPlant[],
    apply: (units: number) => void
  ) => {
    const planned = plants.map((p) => findOrderCommand(p.plant.id));
    const units = await suggestUnits(modelId, plants);
    const isStillPlanned = plants.every((p, i) => findOrderCommand(p.plant.id) === planned[i]);
    if (units && isStillPlanned) apply(units);
  };

  const handleAssignGroup = (plants: PlannedPlant[], modelId: string | null) => {
    const assign = (unitsPerPlant: number[]) =>
      plants.forEach(({ plant }, i) =>
        setOrders(plant, modelId ? [{ modelId, units: unitsPerPlant[i] }] : [])
      );
    const capacities = plants.map((p) => p.base.capacityPerQuarter);
    assign(plants.map((p, i) => p.plannedUnits || capacities[i]));
    if (!modelId) return;
    void refineWithForecast(modelId, plants, (units) =>
      assign(splitUnitsByCapacity(units, capacities))
    );
  };

  const handleReplaceModel = (
    planned: PlannedPlant,
    modelId: string,
    nextModelId: string | null
  ) => {
    if (nextModelId && planned.orders.length === 1) {
      handleAssignGroup([planned], nextModelId);
      return;
    }
    setOrders(
      planned.plant,
      nextModelId
        ? planned.orders.map((o) =>
            o.modelId === modelId ? { modelId: nextModelId, units: o.units } : o
          )
        : planned.orders.filter((o) => o.modelId !== modelId)
    );
  };

  const handleAddModel = (planned: PlannedPlant, modelId: string) => {
    const add = (wantedUnits?: number) =>
      setOrders(
        planned.plant,
        addModelToOrders(planned.orders, modelId, planned.base.capacityPerQuarter, wantedUnits)
      );
    add();
    void refineWithForecast(modelId, [planned], add);
  };

  const handleSplitByDemand = async (planned: PlannedPlant) => {
    const before = findOrderCommand(planned.plant.id);
    const suggestions = await Promise.all(
      planned.orders.map((order) =>
        playerCompany.models.some((m) => m.id === order.modelId && m.status !== 'in_rd')
          ? suggestUnits(order.modelId, [planned])
          : null
      )
    );
    if (findOrderCommand(planned.plant.id) !== before) return;
    const wanted = planned.orders.map((o, i) => ({ ...o, units: suggestions[i] ?? o.units }));
    setOrders(planned.plant, fitToCapacity(wanted, planned.base.capacityPerQuarter));
  };

  const renderOrdersEditor = (planned: PlannedPlant) => (
    <PlantOrdersEditor
      planned={planned}
      models={availableModels}
      costDiscount={cooDiscount}
      availableCashUsd={projectedCash}
      onSetUnits={(modelId, units) => handleSetUnits(planned, modelId, units)}
      onReplaceModel={(modelId, nextId) => handleReplaceModel(planned, modelId, nextId)}
      onAddModel={(modelId) => handleAddModel(planned, modelId)}
      onDistributeByDemand={() => void handleSplitByDemand(planned)}
      renderDemandHint={(order) => {
        const model = playerCompany.models.find((m) => m.id === order.modelId);
        if (model?.status !== 'active' || planned.base.status !== 'active') return null;
        const freeUnits = planned.base.capacityPerQuarter - planned.plannedUnits;
        return (
          <DemandHint
            gameState={gameState}
            commands={pendingCommands}
            modelId={order.modelId}
            capacity={order.units + freeUnits}
            targetUnits={order.units}
            elsewhereUnits={countUnitsElsewhere(order.modelId, [planned])}
            onApply={(units) => handleSetUnits(planned, order.modelId, units)}
          />
        );
      }}
    />
  );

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
    models: VehicleModel[]
  ) => {
    const nextAlloc: Record<string, number> = {};
    const candidates = STATIC_DATASET.regions.filter((r) => {
      if (r.id === factory.regionId) return true;
      const presence = playerCompany.dealerPresence[r.id] ?? 0;
      return (
        presence >= 0.05 &&
        models.some(
          (model) =>
            model.regionalSalesEnabled[r.id] !== false &&
            model.complianceByRegion[r.id]?.status !== 'banned' &&
            computeExportProfitRatio(model, factory.regionId, r.id, gameState, STATIC_DATASET) >=
              MIN_EXPORT_PROFIT_RATIO
        )
      );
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
    // Orders are limited by the capacity at their turn, so they have to follow the shifts
    const orderCommand = findOrderCommand(plant.id);
    if (orderCommand) upsertCommand((c) => c === orderCommand, orderCommand);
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
    const alloc = selectedEntry.exportAllocations;
    const totalWeight = Object.values(alloc).reduce((s, v) => s + Math.max(0, v), 0);
    const unitCostRef =
      selectedModels.length > 0
        ? selectedModels.reduce((sum, m) => sum + m.unitCostUsd, 0) / selectedModels.length
        : 650;

    return STATIC_DATASET.regions
      .map((region) => {
        const isLocal = region.id === selectedFactory.regionId;
        const isEnabledForModel =
          selectedModels.length > 0
            ? selectedModels.some((m) => m.regionalSalesEnabled[region.id] !== false)
            : isLocal;
        const weight = Math.max(0, alloc[region.id] ?? 0);
        const sharePct = totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0;
        const estUnits =
          totalWeight > 0
            ? Math.round((selectedEntry.plannedUnits * weight) / totalWeight)
            : 0;

        const freightPerUnit =
          factoryRegion?.shippingCostPerUnit[region.id] ?? (isLocal ? 10 : 95);
        const importTariffPct = getImportTariffPct(selectedFactory.regionId, region.id, gameState);
        const tariffPerUnit = Math.round(unitCostRef * (importTariffPct / 100));

        const statuses = selectedModels.map((m) => m.complianceByRegion[region.id]?.status);
        const complianceStatus = (['banned', 'penalized'] as const).find((status) =>
          statuses.includes(status)
        );
        const dealerPct = Math.round((playerCompany.dealerPresence[region.id] ?? 0) * 100);
        const stock = selectedModels.reduce(
          (sum, m) => sum + (playerCompany.regionalInventory[region.id]?.[m.id] ?? 0),
          0
        );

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
          complianceStatus: complianceStatus ?? 'compliant',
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
    selectedModels,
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
        {plantGroups.map((group) => {
          const model = group.models[0] ?? null;
          return (
            <PlantGroupCard
              key={group.key}
              group={group}
              models={availableModels}
              nameRegion={nameRegion}
              onSelectPlant={handleSelectFactory}
              onSetLoad={(loadPct) => {
                if (!model) return;
                for (const planned of group.plants) {
                  const units = Math.round((planned.base.capacityPerQuarter * loadPct) / 100);
                  handleSetUnits(planned, model.id, units);
                }
              }}
              onAssignModel={(modelId) => handleAssignGroup(group.plants, modelId)}
              editor={group.plants.length === 1 ? renderOrdersEditor(group.plants[0]) : undefined}
              demandHint={
                model?.status === 'active' &&
                group.plants.some((p) => p.base.status === 'active') ? (
                  <DemandHint
                    gameState={gameState}
                    commands={pendingCommands}
                    modelId={model.id}
                    capacity={group.plants.reduce((sum, p) => sum + p.base.capacityPerQuarter, 0)}
                    targetUnits={group.plants.reduce((sum, p) => sum + p.plannedUnits, 0)}
                    elsewhereUnits={countUnitsElsewhere(model.id, group.plants)}
                    onApply={(units) => setGroupUnits(group.plants, model.id, units)}
                  />
                ) : null
              }
            />
          );
        })}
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

            <EraCard title="Modelle" subtitle="Was dieses Werk baut">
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
                renderOrdersEditor(selectedEntry)
              )}
            </EraCard>

            {selectedModels.length > 0 && (
              <EraCard title="Kosten pro Auto" subtitle="Material und Arbeit in diesem Werk">
                <div className="space-y-2">
                  {selectedModels.map((model) => {
                    const wageIndex =
                      gameState.regionStates[selectedFactory.regionId]?.macro.wageIndex ?? 1;
                    const unitCost = Math.round(
                      model.unitCostUsd *
                        (0.65 +
                          0.35 *
                            FACTORY_TIERS[selectedFactory.tier].laborMultiplier *
                            SHIFT_CONFIG[selectedFactory.shifts ?? 1].laborFactor *
                            Math.max(0.5, wageIndex))
                    );
                    const units =
                      selectedEntry.orders.find((o) => o.modelId === model.id)?.units ?? 0;
                    const suppliers = getEffectiveModelSuppliers(model, playerCompany.components);
                    return (
                      <div
                        key={model.id}
                        className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-ui text-[var(--text-secondary)]"
                      >
                        <div className="flex justify-between gap-2 text-sm font-bold text-[var(--text-primary)]">
                          <span className="min-w-0">{model.name}</span>
                          <span className="font-mono-num shrink-0">{formatCurrency(unitCost)}</span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <span>Zusammen pro Quartal</span>
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {formatCurrency(unitCost * units)}
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <Term id="learning" />
                          <span className="font-mono-num font-bold text-[var(--status-green-text)]">
                            {formatSavingPct(computeLearningFactor(model.experienceUnits ?? 0))}
                          </span>
                        </div>
                        {suppliers.length > 0 && (
                          <div className="mt-1 text-[11px] text-[var(--text-muted)]">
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
                      </div>
                    );
                  })}
                  <div className="flex justify-between gap-2 px-3 text-xs font-ui text-[var(--text-secondary)]">
                    <Term id="bulkDiscount" />
                    <span className="font-mono-num font-bold text-[var(--status-green-text)]">
                      {formatSavingPct(
                        computePurchasingFactor(computeQuarterlyOutput(playerCompany))
                      )}
                    </span>
                  </div>
                </div>
              </EraCard>
            )}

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
                  onClick={() => handleDistributeByDemand(selectedFactory, selectedModels)}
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
                          {!row.isEnabledForModel && selectedModels.length > 0 && (
                            <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-ui text-[10px] text-[var(--text-muted)]">
                              Vertrieb aus
                            </span>
                          )}
                        </div>
                        {selectedModels.length > 0 && (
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
                              selectedEntry.exportAllocations,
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
                      const maxLines = getMaxLines({
                        tier: tierId,
                        expansionLevel: offer.expansionLevel,
                      });
                      const surplusModels =
                        countUsedLines(selectedEntry.orders, playerCompany.models) - maxLines;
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
                              Danach hat es Platz für {maxLines} Linien.
                            </div>
                            {surplusModels > 0 && (
                              <div>
                                Für {surplusModels === 1 ? 'ein Modell' : `${surplusModels} Modelle`}{' '}
                                fehlt dann eine Linie. Behalten werden die Modelle mit den größten
                                Stückzahlen.
                              </div>
                            )}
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
                  <span className="text-[11px] font-ui text-[var(--text-secondary)]">
                    {cfg.baseLines === null
                      ? 'Baut beliebig viele Modelle nebeneinander'
                      : `Platz für ${cfg.baseLines} Linien mit je einem Modell`}
                  </span>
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
