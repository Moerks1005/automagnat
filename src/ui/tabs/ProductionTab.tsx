import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Factory,
  Globe,
  Lock,
  Package,
  Plus,
  Truck,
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
import { FACTORY_TIERS } from '../../engine/initGame';
import type { PlayerCommand } from '../../engine/types/commands';
import type { CommodityId, FactoryTierId } from '../../engine/types/dataSchemas';
import type { FactoryState, VehicleModel } from '../../engine/types/gameState';
import { resolveRegionName, resolveSupplierName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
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

const ALL_TIER_ORDER: FactoryTierId[] = [
  'workshop',
  'batch_line',
  'assembly_line',
  'automated_line',
];

function getFactoryStatusInfo(
  factory: FactoryState
): { tone: 'green' | 'yellow' | 'red'; label: string } {
  if (factory.status === 'building') {
    return { tone: 'yellow', label: `Im Bau (${factory.quartersRemaining} Q)` };
  }
  if (factory.status === 'retooling') {
    return { tone: 'yellow', label: `Umrüstung (${factory.quartersRemaining} Q)` };
  }
  return { tone: 'green', label: 'Aktiv' };
}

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
    return gameState.playerCompany.factories.map((fac) => {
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
        effectiveAssignedModelId,
        effectiveTargetUnits,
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
    let delta = 0;
    for (const cmd of pendingCommands) {
      if (cmd.type === 'buildFactory') {
        delta -= FACTORY_TIERS[cmd.payload.tier].buildCostUsd;
      } else if (cmd.type === 'upgradeFactory') {
        const cfg = FACTORY_TIERS[cmd.payload.targetTier];
        delta -= Math.round(cfg.buildCostUsd * 0.72 * (1 - cooDiscount));
      } else if (cmd.type === 'takeLoan') {
        delta += cmd.payload.principalUsd;
      } else if (cmd.type === 'repayLoan') {
        delta -= cmd.payload.amountUsd;
      }
    }
    return delta;
  }, [pendingCommands, cooDiscount]);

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
    if (clamped === factory.targetProductionUnits) {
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
      return enabled && !banned && presence >= 0.05;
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
        const importTariffPct = gameState.regionStates[region.id]?.macro.importTariffPct ?? 15;
        const tariffPerUnit = isLocal
          ? 0
          : Math.round(unitCostRef * (importTariffPct / 100));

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
      {/* Top KPI Summary */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatPill
          label="Werke"
          value={playerCompany.factories.length}
          tone="accent"
          icon={<Factory className="h-3 w-3" />}
        />
        <StatPill
          label="Aktive Kapazität"
          value={`${formatNumber(totalCapacity)}/Q`}
          tone={totalCapacity > 0 ? 'default' : 'warn'}
        />
        <StatPill
          label="Werks-Fixkosten"
          value={`${formatCurrency(totalFixedCosts, { compact: true })}/Q`}
          tone="default"
        />
        <StatPill
          label="Ausstoß Vorquartal"
          value={`${formatNumber(totalLastProduced)} Stk`}
          tone={totalLastProduced > 0 ? 'good' : 'default'}
        />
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

      {/* Commodity Price Indices Card */}
      <EraCard
        title="Rohstoff-Preisindizes"
        subtitle="Basis 1900 = 100 · beeinflusst laufende Material- & Stückkosten"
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
                    {deltaText} vs. 1900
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

      {/* Factories List */}
      <div className="space-y-3">
        {effectiveFactories.map((entry) => {
          const fac = entry.base;
          const tierCfg = FACTORY_TIERS[fac.tier];
          const statusInfo = getFactoryStatusInfo(fac);
          const regionDef = REGION_MAP.get(fac.regionId);
          const regionName = resolveRegionName(
            fac.regionId,
            activePack,
            regionDef?.defaultName ?? fac.regionId
          );
          const model = entry.effectiveAssignedModelId
            ? playerCompany.models.find((m) => m.id === entry.effectiveAssignedModelId) ?? null
            : null;
          const utilPct =
            fac.capacityPerQuarter > 0
              ? Math.min(100, Math.round((entry.effectiveTargetUnits / fac.capacityPerQuarter) * 100))
              : 0;

          const activeAllocEntries = Object.entries(entry.effectiveAllocations).filter(
            ([, w]) => w > 0
          );
          const allocSum = activeAllocEntries.reduce((s, [, w]) => s + w, 0);
          const topExports = activeAllocEntries
            .sort((a, b) => b[1] - a[1])
            .slice(0, 2)
            .map(([rId, w]) => {
              const rName = resolveRegionName(
                rId,
                activePack,
                REGION_MAP.get(rId)?.defaultName ?? rId
              );
              const pct = allocSum > 0 ? Math.round((w / allocSum) * 100) : 0;
              return `${rName} ${pct}%`;
            });

          return (
            <EraCard
              key={fac.id}
              onClick={() => handleSelectFactory(fac.id)}
              title={fac.name}
              subtitle={`${regionName} · ${tierCfg.name}`}
              headerRight={
                <TrafficBadge
                  status={statusInfo.tone}
                  label={statusInfo.label}
                  size="sm"
                />
              }
            >
              <div className="space-y-2.5">
                {/* Factory Tier / Construction Illustration */}
                <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                  <img
                    src={`${import.meta.env.BASE_URL}factories/${
                      fac.status === 'building' || fac.status === 'retooling'
                        ? 'state_construction.webp'
                        : fac.tier === 'workshop'
                          ? 'tier_workshop.webp'
                          : fac.tier === 'batch_line'
                            ? 'tier_batch_line.webp'
                            : fac.tier === 'automated_line'
                              ? 'tier_mega_plant.webp'
                              : 'tier_assembly_line.webp'
                    }`}
                    alt={
                      fac.status === 'building' || fac.status === 'retooling'
                        ? `${tierCfg.name} (Bau / Umrüstung)`
                        : tierCfg.name
                    }
                    loading="lazy"
                    onError={(e) => {
                      const img = e.currentTarget;
                      const fallback = `${import.meta.env.BASE_URL}factories/tier_assembly_line.webp`;
                      if (img.src !== fallback && fac.tier === 'automated_line') {
                        img.src = fallback;
                      } else {
                        img.style.display = 'none';
                      }
                    }}
                    className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
                  />
                </div>

                {/* Pending Notices */}
                {(entry.queuedUpgradeTier || entry.queuedModelSwitch) && (
                  <div className="flex flex-wrap gap-1.5">
                    {entry.queuedModelSwitch && (
                      <TrafficBadge
                        status="yellow"
                        size="sm"
                        label={
                          entry.willRetoolOnModelSwitch
                            ? `Modellwechsel vorgemerkt (${tierCfg.retoolQuarters} Q Umrüstung)`
                            : 'Modellzuweisung vorgemerkt'
                        }
                      />
                    )}
                    {entry.queuedUpgradeTier && (
                      <TrafficBadge
                        status="yellow"
                        size="sm"
                        label={`Ausbau -> ${FACTORY_TIERS[entry.queuedUpgradeTier].name} vorgemerkt`}
                      />
                    )}
                  </div>
                )}

                {/* Assigned Model & Costs */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Package className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                    <span className="font-ui font-semibold text-[var(--text-primary)] truncate">
                      {model ? model.name : 'Kein Modell zugewiesen'}
                    </span>
                    {model && model.status !== 'active' && (
                      <span className="font-ui rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                        {model.status === 'in_rd' ? 'In F&E' : 'Facelift'}
                      </span>
                    )}
                  </div>
                  <span className="font-mono-num text-[var(--text-secondary)]">
                    Fix: {formatCurrency(fac.fixedCostPerQuarterUsd)}/Q
                  </span>
                </div>

                {/* Capacity Bar */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px] font-ui text-[var(--text-secondary)]">
                    <span>
                      Auslastung: <strong className="font-mono-num">{utilPct}%</strong> ({entry.effectiveTargetUnits} / {fac.capacityPerQuarter} Stk/Q)
                    </span>
                    <span className="font-mono-num text-[var(--text-muted)]">
                      Vorquartal: {fac.lastQuarterProducedUnits} Stk
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    <div
                      className="h-full transition-all"
                      style={{
                        width: `${utilPct}%`,
                        backgroundColor:
                          fac.status !== 'active'
                            ? 'var(--status-yellow-border)'
                            : 'var(--accent-primary)',
                      }}
                    />
                  </div>
                </div>

                {/* Export Summary & Tap Hint */}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] font-ui text-[var(--text-muted)]">
                  <span className="flex items-center gap-1 truncate">
                    <Truck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {topExports.length > 0 ? topExports.join(' · ') : 'Lokal (100%)'}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold text-[var(--accent-text)]">
                    Verwalten <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </EraCard>
          );
        })}
      </div>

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
                label="Fixkosten / Q"
                value={formatCurrency(selectedFactory.fixedCostPerQuarterUsd)}
              />
              <StatPill
                label="Max. Kapazität"
                value={`${selectedFactory.capacityPerQuarter} Stk/Q`}
              />
              <StatPill
                label="Regional-Lohnfaktor"
                value={`${Math.round(
                  (gameState.regionStates[selectedFactory.regionId]?.macro.wageIndex ?? 1) * 100
                )}% · Arb. ×${FACTORY_TIERS[selectedFactory.tier].laborMultiplier}`}
              />
            </div>

            {selectedFactory.status !== 'active' && (
              <div className="rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] p-3 text-xs font-ui text-[var(--status-yellow-text)]">
                <div className="flex items-center gap-1.5 font-bold">
                  <Clock className="h-4 w-4 shrink-0" />
                  <span>
                    {selectedFactory.status === 'building'
                      ? `Werk befindet sich noch ${selectedFactory.quartersRemaining} Quartal(e) im Bau.`
                      : `Werk rüstet noch ${selectedFactory.quartersRemaining} Quartal(e) um (0 Stk Ausstoß, Fixkosten laufen weiter).`}
                  </span>
                </div>
                {selectedFactory.pendingTier && (
                  <p className="mt-1">
                    Zielstufe nach Abschluss: {FACTORY_TIERS[selectedFactory.pendingTier].name} (
                    {FACTORY_TIERS[selectedFactory.pendingTier].capacityPerQuarter} Stk/Q).
                  </p>
                )}
              </div>
            )}

            {/* 1. Modell zuweisen */}
            <EraCard
              title="1. Modell zuweisen"
              subtitle="Legt fest, welches Fahrzeugmodell in diesem Werk montiert wird"
            >
              {selectedFactory.assignedModelId === null ? (
                <div className="mb-3 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-2 font-ui text-xs text-[var(--status-green-text)]">
                  Erstbelegung: Es fällt kein Umrüstungs-Stillstand an.
                </div>
              ) : (
                <div className="mb-3 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
                  <strong>Hinweis Retooling:</strong> Ein Wechsel auf ein anderes Modell löst in
                  dieser Werksstufe{' '}
                  <strong>{FACTORY_TIERS[selectedFactory.tier].retoolQuarters} Quartal(e)</strong>{' '}
                  Produktionsstillstand bei laufenden Fixkosten (
                  {formatCurrency(selectedFactory.fixedCostPerQuarterUsd)}/Q) aus.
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
                            {formatCurrency(model.unitCostUsd)}/Stk
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-ui text-[var(--text-muted)]">
                          <span>
                            {bodyName} ·{' '}
                            {model.status === 'active'
                              ? 'Serienreif'
                              : model.status === 'in_rd'
                                ? 'In Entwicklung'
                                : 'Facelift'}
                          </span>
                          {willTriggerRetool ? (
                            <span className="font-semibold text-[var(--status-yellow-text)]">
                              +{FACTORY_TIERS[selectedFactory.tier].retoolQuarters} Q Retooling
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
              title="2. Produktionsmenge (Stückzahl)"
              subtitle="Steuert den geplanten Quartalsausstoß dieses Werks"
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
                    unit=" Stk"
                    leftLabel="0 Stk"
                    rightLabel={`${selectedFactory.capacityPerQuarter} Stk (100%)`}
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
                              Verteilt die {formatNumber(selectedEntry.effectiveTargetUnits)} Stk ohne Umrüstung auf Basismodell & Varianten.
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
                                formatValue={() => `${sharePct} % (~${estUnits} Stk)`}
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
                        (0.65 + 0.35 * tierCfg.laborMultiplier * Math.max(0.5, wageIndex))
                    );
                    const totalVarCost = effUnitCost * selectedEntry.effectiveTargetUnits;
                    return (
                      <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-ui">
                        <div className="flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">Effektive Stückkosten (Werk):</span>
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {formatCurrency(effUnitCost)} / Stk
                          </span>
                        </div>
                        <div className="mt-1 flex justify-between gap-2">
                          <span className="text-[var(--text-secondary)]">Variable Produktionskosten:</span>
                          <span className="font-mono-num font-bold text-[var(--text-primary)]">
                            {formatCurrency(totalVarCost)} / Q
                          </span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              )}
            </EraCard>

            {/* 3. Export-Allokation */}
            <EraCard
              title="3. Export-Allokation & Logistik"
              subtitle="Verteilung der Werkproduktion auf Zielmärkte inkl. Fracht & Importzoll"
              headerRight={
                <button
                  type="button"
                  onClick={() => handleDistributeByDemand(selectedFactory, assignedModel)}
                  className="era-btn era-btn-secondary px-2.5 py-1 text-[11px]"
                >
                  Auto-Verteilung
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
                    100% Heimatwerk
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAllExportRegions((prev) => !prev)}
                    className="era-btn era-btn-secondary text-xs"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>
                      {showAllExportRegions ? 'Nur aktive Regionen' : 'Alle 14 Regionen zeigen'}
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
                          Logistik/Stk:{' '}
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
                          label={`Quote (${row.sharePct}% ≈ ${row.estUnits} Stk)`}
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

            {/* 4. Werk ausbauen */}
            <EraCard
              title="4. Werk ausbauen (Modernisierung)"
              subtitle="Steigert Kapazität & senkt Stücklohnkosten — erhöht Fixkosten massiv!"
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
                      const upgradeCost = Math.round(cfg.buildCostUsd * 0.72 * (1 - cooDiscount));
                      const fixedDelta =
                        cfg.fixedCostPerQuarterUsd - selectedFactory.fixedCostPerQuarterUsd;
                      const isQueued = selectedEntry.queuedUpgradeTier === tierId;
                      const canTrigger =
                        unlocked &&
                        selectedFactory.status === 'active' &&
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
                                Kapazität: {cfg.capacityPerQuarter} Stk/Q · Arbeitsfaktor:{' '}
                                {Math.round(cfg.laborMultiplier * 100)}%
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
                                Fixkosten steigen um +{formatCurrency(fixedDelta)}/Q auf{' '}
                                {formatCurrency(cfg.fixedCostPerQuarterUsd)}/Q!
                              </span>
                            </div>
                            <div>
                              Umrüstung (Retooling): <strong>{cfg.retoolQuarters} Quartale</strong>{' '}
                              kompletter Produktionsstillstand!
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
                                <span>Ausbauen</span>
                              </button>
                            )}
                          </div>

                          {unlocked && projectedCash < upgradeCost && !isQueued && (
                            <p className="mt-1.5 font-ui text-[11px] font-semibold text-[var(--status-red-text)]">
                              Achtung: Übersteigt aktuelle Barreserve ({formatCurrency(projectedCash)})
                              — droht Notkredit!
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
        subtitle="Standort in einer von 14 Weltregionen & Fertigungsstufe wählen"
        footer={
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-ui">
              <span className="text-[var(--text-secondary)]">Verfügbar (inkl. Vormerkungen):</span>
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
              disabled={!(FACTORY_TIERS[buildTier].availableFromYear <= currentYear)}
              onClick={handleQueueBuildFactory}
              className="era-btn era-btn-primary w-full text-sm"
            >
              <Factory className="h-4 w-4" />
              <span>
                Bau beauftragen ({formatCurrency(FACTORY_TIERS[buildTier].buildCostUsd)})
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
              Werksbezeichnung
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
              Fertigungsstufe wählen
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
                    <span>Kapazität: {cfg.capacityPerQuarter}/Q</span>
                    <span>Fix: {formatCurrency(cfg.fixedCostPerQuarterUsd)}/Q</span>
                    <span>Bauzeit: {cfg.buildQuarters} Q</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 14 Regions Selection */}
          <div className="space-y-2">
            <div className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Standortregion (alle 14 Weltregionen)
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
                        {formatNumber(rState?.totalMarketSizeUnits ?? 0)} Fzg/Q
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
              <strong>Liquiditätswarnung:</strong> Der Neubau zehrt Ihre Barreserve fast vollständig
              auf. Achten Sie auf laufende Fixkosten während der Bauzeit von{' '}
              {FACTORY_TIERS[buildTier].buildQuarters} Quartalen!
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
