import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Factory,
  Megaphone,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import { BODY_STYLE_MAP, STATIC_DATASET } from '../../data/index';
import {
  DEALER_SERVICE_CONFIG,
  DEALER_TIER_CONFIG,
  DEALER_TIER_ORDER,
  REGIONAL_CAMPAIGN_FOCUS_META,
  WARRANTY_POLICY_CONFIG,
  WARRANTY_POLICY_ORDER,
  computeAwarenessDemandFactor,
  computeCompanyDealerNetworkQuarterlyCost,
  computeCompanyWarrantyCosts,
  computeDealerTierChangeCost,
  computeEffectiveDealerReach,
  computeRegionBranchCount,
  computeRegionDealerQuarterlyCost,
  computeRegionalDealerThroughputCap,
  computeServiceLevelChangeCost,
  getCompanyRegionDealership,
  getStatutoryWarrantyInfo,
} from '../../engine/modules/distribution';
import type { PlayerCommand } from '../../engine/types/commands';
import type { BuyerSegment, ImageAxis } from '../../engine/types/dataSchemas';
import type {
  DealerNetworkTier,
  DealerServiceLevel,
  RegionalBrandCampaignFocus,
  RegionalDealerNetwork,
  VehicleModel,
  WarrantyPolicyTier,
} from '../../engine/types/gameState';
import { resolveRegionName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from './UiPrimitives';

const SEGMENT_PRICE_MULTIPLIER: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

const IMAGE_AXES: Array<{ key: ImageAxis; label: string }> = [
  { key: 'prestige', label: 'Prestige' },
  { key: 'sportiness', label: 'Sportlichkeit' },
  { key: 'reliability', label: 'Zuverlässigkeit' },
  { key: 'innovation', label: 'Innovation' },
];

const CAMPAIGN_FOCUS_ORDER: RegionalBrandCampaignFocus[] = [
  'awareness',
  'reliability',
  'prestige',
  'sportiness',
  'innovation',
];

function computeModelRefPrice(model: VehicleModel, gdpPerCapitaUsd: number): number {
  const body = BODY_STYLE_MAP.get(model.bodyStyleId);
  const segs = body?.targetSegments ?? ['family'];
  const avgMult =
    segs.reduce((s, seg) => s + (SEGMENT_PRICE_MULTIPLIER[seg] ?? 0.35), 0) /
    Math.max(1, segs.length);
  return Math.max(380, Math.round(gdpPerCapitaUsd * avgMult));
}

export interface DealerNetworkPanelProps {
  initialRegionId?: string | null;
}

export const DealerNetworkPanel: React.FC<DealerNetworkPanelProps> = ({ initialRegionId }) => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const activePack = useNamePackStore((s) => s.activePack);

  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedRegionId, setSelectedRegionId] = useState<string>(
    initialRegionId ?? gameState?.playerCompany.homeRegionId ?? STATIC_DATASET.regions[0].id
  );
  const [campFocus, setCampFocus] = useState<RegionalBrandCampaignFocus>('awareness');
  const [campBudget, setCampBudget] = useState<number>(1800);
  const [campDuration, setCampDuration] = useState<number>(2);
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>({});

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

  // Compute effective state overlaid with pending commands
  const effectiveState = useMemo(() => {
    if (!gameState) return null;
    const player = gameState.playerCompany;
    const dealerships: Record<string, RegionalDealerNetwork> = {};
    for (const r of STATIC_DATASET.regions) {
      dealerships[r.id] = { ...getCompanyRegionDealership(player, r.id, STATIC_DATASET) };
    }
    let warrantyPolicy: WarrantyPolicyTier = player.warrantyPolicy ?? 'statutory';
    const modelPrices: Record<string, Record<string, number>> = {};
    const modelEnabled: Record<string, Record<string, boolean>> = {};

    for (const m of player.models) {
      modelPrices[m.id] = { ...m.regionalPrices };
      modelEnabled[m.id] = { ...m.regionalSalesEnabled };
    }

    for (const cmd of pendingCommands) {
      if (cmd.type === 'setRegionalDealerTier') {
        const { regionId, tier } = cmd.payload;
        const cur = dealerships[regionId];
        if (cur) {
          dealerships[regionId] = {
            tier,
            branchCount: computeRegionBranchCount(regionId, tier, STATIC_DATASET),
            serviceLevel: tier === 'none' || tier === 'factory_direct' ? 0 : cur.serviceLevel,
          };
        }
      } else if (cmd.type === 'setRegionalServiceLevel') {
        const cur = dealerships[cmd.payload.regionId];
        if (cur && cur.tier !== 'none' && cur.tier !== 'factory_direct') {
          dealerships[cmd.payload.regionId] = { ...cur, serviceLevel: cmd.payload.serviceLevel };
        }
      } else if (cmd.type === 'setWarrantyPolicy') {
        warrantyPolicy = cmd.payload.policy;
      } else if (cmd.type === 'setModelPrice') {
        if (modelPrices[cmd.payload.modelId]) {
          modelPrices[cmd.payload.modelId][cmd.payload.regionId] = cmd.payload.priceUsd;
        }
      } else if (cmd.type === 'setModelGlobalPrice') {
        if (modelPrices[cmd.payload.modelId]) {
          for (const r of STATIC_DATASET.regions) {
            modelPrices[cmd.payload.modelId][r.id] = cmd.payload.priceUsd;
          }
        }
      } else if (cmd.type === 'toggleModelRegion') {
        if (modelEnabled[cmd.payload.modelId]) {
          modelEnabled[cmd.payload.modelId][cmd.payload.regionId] = cmd.payload.enabled;
        }
      }
    }

    return { dealerships, warrantyPolicy, modelPrices, modelEnabled };
  }, [gameState, pendingCommands]);

  if (!gameState || !effectiveState) return null;

  const { playerCompany, date } = gameState;
  const activeModels = playerCompany.models.filter(
    (m) => m.status === 'active' || m.status === 'facelift'
  );
  const statutory = getStatutoryWarrantyInfo(date.year);

  // Aggregate network stats using effective dealerships
  const effectiveCompanyPreview = {
    ...playerCompany,
    regionalDealerships: effectiveState.dealerships,
    warrantyPolicy: effectiveState.warrantyPolicy,
  };
  const totalQuarterlyDealerCost = computeCompanyDealerNetworkQuarterlyCost(
    effectiveCompanyPreview,
    gameState,
    STATIC_DATASET
  );
  const warrantyPreview = computeCompanyWarrantyCosts(
    effectiveCompanyPreview,
    date.year,
    STATIC_DATASET
  );

  let activeRegionsCount = 0;
  let totalBranches = 0;
  for (const r of STATIC_DATASET.regions) {
    const net = effectiveState.dealerships[r.id];
    if (net && net.tier !== 'none') {
      activeRegionsCount += 1;
      totalBranches += net.tier === 'factory_direct' ? 1 : net.branchCount;
    }
  }

  const filteredRegions = STATIC_DATASET.regions.filter((r) => {
    const net = effectiveState.dealerships[r.id];
    const isActive = net && net.tier !== 'none';
    if (filterMode === 'active') return isActive;
    if (filterMode === 'inactive') return !isActive;
    return true;
  });

  const activeRegionDef =
    STATIC_DATASET.regions.find((r) => r.id === selectedRegionId) ?? STATIC_DATASET.regions[0];
  const activeRegionId = activeRegionDef.id;
  const activeRegionName = resolveRegionName(activeRegionId, activePack, activeRegionDef.defaultName);
  const activeRegionState = gameState.regionStates[activeRegionId];
  const activeMacro = activeRegionState?.macro ?? activeRegionDef.anchors[0];
  const activeNet = effectiveState.dealerships[activeRegionId];
  const savedNet = getCompanyRegionDealership(playerCompany, activeRegionId, STATIC_DATASET);
  const hasActiveFactory = playerCompany.factories.some(
    (f) => f.regionId === activeRegionId && f.status === 'active'
  );
  const activeReachPct = Math.round(
    computeEffectiveDealerReach(activeNet, date.year, hasActiveFactory) * 100
  );
  const activeThroughputCap = computeRegionalDealerThroughputCap(
    activeNet,
    date.year,
    hasActiveFactory
  );
  const activeQuarterCost = computeRegionDealerQuarterlyCost(activeNet, activeMacro.wageIndex);
  const activeAwareness = Math.round(playerCompany.regionalBrandAwareness?.[activeRegionId] ?? 0);
  const awarenessReachPct = Math.round(computeAwarenessDemandFactor(activeAwareness) * 100);
  const activeRegImage = playerCompany.regionalImages[activeRegionId] ?? playerCompany.globalImage;

  const activeRegionalCampaigns = (playerCompany.regionalBrandCampaigns ?? []).filter(
    (c) => c.regionId === activeRegionId && c.quartersRemaining > 0
  );
  const queuedRegCampaigns = pendingCommands
    .map((cmd, idx) => ({ cmd, idx }))
    .filter(
      (x): x is {
        cmd: Extract<PlayerCommand, { type: 'startRegionalBrandCampaign' }>;
        idx: number;
      } => x.cmd.type === 'startRegionalBrandCampaign' && x.cmd.payload.regionId === activeRegionId
    );
  const queuedCancelRegCampIds = new Set(
    pendingCommands
      .filter(
        (c): c is Extract<PlayerCommand, { type: 'cancelRegionalBrandCampaign' }> =>
          c.type === 'cancelRegionalBrandCampaign'
      )
      .map((c) => c.payload.campaignId)
  );

  const selectedCampMeta = REGIONAL_CAMPAIGN_FOCUS_META[campFocus];

  const handleSelectDealerTier = (tier: DealerNetworkTier) => {
    if (tier === savedNet.tier) {
      upsertCommand(
        (c) => c.type === 'setRegionalDealerTier' && c.payload.regionId === activeRegionId,
        null
      );
    } else {
      upsertCommand(
        (c) => c.type === 'setRegionalDealerTier' && c.payload.regionId === activeRegionId,
        {
          type: 'setRegionalDealerTier',
          payload: { regionId: activeRegionId, tier },
        }
      );
    }
  };

  const handleSelectServiceLevel = (level: DealerServiceLevel) => {
    if (level === savedNet.serviceLevel) {
      upsertCommand(
        (c) => c.type === 'setRegionalServiceLevel' && c.payload.regionId === activeRegionId,
        null
      );
    } else {
      upsertCommand(
        (c) => c.type === 'setRegionalServiceLevel' && c.payload.regionId === activeRegionId,
        {
          type: 'setRegionalServiceLevel',
          payload: { regionId: activeRegionId, serviceLevel: level },
        }
      );
    }
  };

  const handleSelectWarrantyPolicy = (policy: WarrantyPolicyTier) => {
    if (policy === (playerCompany.warrantyPolicy ?? 'statutory')) {
      upsertCommand((c) => c.type === 'setWarrantyPolicy', null);
    } else {
      upsertCommand((c) => c.type === 'setWarrantyPolicy', {
        type: 'setWarrantyPolicy',
        payload: { policy },
      });
    }
  };

  const handleToggleModelInRegion = (model: VehicleModel, nextEnabled: boolean) => {
    const savedEnabled = model.regionalSalesEnabled[activeRegionId] !== false;
    if (nextEnabled === savedEnabled) {
      upsertCommand(
        (c) =>
          c.type === 'toggleModelRegion' &&
          c.payload.modelId === model.id &&
          c.payload.regionId === activeRegionId,
        null
      );
    } else {
      upsertCommand(
        (c) =>
          c.type === 'toggleModelRegion' &&
          c.payload.modelId === model.id &&
          c.payload.regionId === activeRegionId,
        {
          type: 'toggleModelRegion',
          payload: { modelId: model.id, regionId: activeRegionId, enabled: nextEnabled },
        }
      );
    }
  };

  const handleSetModelRegionPrice = (model: VehicleModel, rawPrice: number) => {
    const cleanPrice = Math.max(50, Math.round(rawPrice));
    const draftKey = `${activeRegionId}:${model.id}`;
    setPriceDrafts((prev) => ({ ...prev, [draftKey]: cleanPrice }));
    const savedPrice = model.regionalPrices[activeRegionId];
    if (cleanPrice === savedPrice) {
      upsertCommand(
        (c) =>
          c.type === 'setModelPrice' &&
          c.payload.modelId === model.id &&
          c.payload.regionId === activeRegionId,
        null
      );
    } else {
      upsertCommand(
        (c) =>
          c.type === 'setModelPrice' &&
          c.payload.modelId === model.id &&
          c.payload.regionId === activeRegionId,
        {
          type: 'setModelPrice',
          payload: { modelId: model.id, regionId: activeRegionId, priceUsd: cleanPrice },
        }
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Global Distribution & Warranty KPI Summary */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatPill
          label="Aktive Märkte"
          value={`${activeRegionsCount} / 14`}
          icon={<Store className="h-3 w-3" />}
          tone={activeRegionsCount > 0 ? 'accent' : 'warn'}
        />
        <StatPill
          label="Filialen weltweit"
          value={formatNumber(totalBranches)}
          icon={<Building2 className="h-3 w-3" />}
        />
        <StatPill
          label="Kosten pro Quartal"
          value={formatCurrency(totalQuarterlyDealerCost, { compact: true })}
          tone={totalQuarterlyDealerCost > 15000 ? 'warn' : 'default'}
        />
        <StatPill
          label="Garantie (geschätzt)"
          value={formatCurrency(warrantyPreview.totalCostUsd, { compact: true })}
          icon={<ShieldCheck className="h-3 w-3" />}
          tone={warrantyPreview.totalCostUsd > 8000 ? 'warn' : 'good'}
        />
      </div>

      {/* Warranty & Statutory Guarantee Policy Card */}
      <EraCard
        title="Garantie & Gesetzliche Gewährleistung"
        subtitle={`Historischer Rechtsstand ${date.year}: ${statutory.label}`}
      >
        <div className="space-y-3">
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 font-ui text-xs text-[var(--text-secondary)]">
            {statutory.description}
            {warrantyPreview.avgServiceDiscountPct > 0 && (
              <span className="ml-1 font-semibold text-[var(--status-green-text)]">
                Ihr Werkstattnetz senkt Reparaturkosten aktuell um{' '}
                {warrantyPreview.avgServiceDiscountPct} %.
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {WARRANTY_POLICY_ORDER.map((polId) => {
              const cfg = WARRANTY_POLICY_CONFIG[polId];
              const isSelected = effectiveState.warrantyPolicy === polId;
              const est = computeCompanyWarrantyCosts(
                { ...effectiveCompanyPreview, warrantyPolicy: polId },
                date.year,
                STATIC_DATASET
              );
              return (
                <button
                  key={polId}
                  type="button"
                  onClick={() => handleSelectWarrantyPolicy(polId)}
                  className={`rounded-[var(--radius-control)] border p-2.5 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-primary)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                      {cfg.label}
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-[var(--accent-text)]">
                      {est.totalWarrantyQuarters} Q gesamt
                    </span>
                  </div>
                  <p className="mt-1 font-ui text-[11px] leading-snug text-[var(--text-muted)]">
                    {cfg.description}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 font-mono-num text-[11px]">
                    <span className="text-[var(--text-secondary)]">
                      ~{formatCurrency(est.totalCostUsd)} pro Quartal
                    </span>
                    {cfg.reliabilityImageBoostPerQ > 0 ? (
                      <span className="font-bold text-[var(--status-green-text)]">
                        +{cfg.reliabilityImageBoostPerQ.toFixed(1).replace('.', ',')} Zuverlässigkeit/Q
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">Kein Image-Bonus</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </EraCard>

      {/* Region Selector Strip */}
      <EraCard
        title="Regionenmenü: Händlernetz & Vertrieb"
        subtitle="Wählen Sie eine Weltregion, um Filialnetz, Kampagnen und Modellpreise zu steuern"
      >
        <div className="space-y-3">
          <SegmentedTabs<'all' | 'active' | 'inactive'>
            value={filterMode}
            onChange={setFilterMode}
            size="sm"
            options={[
              { value: 'all', label: 'Alle (14)' },
              { value: 'active', label: `Aktiv (${activeRegionsCount})` },
              { value: 'inactive', label: `Ohne Netz (${14 - activeRegionsCount})` },
            ]}
          />

          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {filteredRegions.map((r) => {
              const rName = resolveRegionName(r.id, activePack, r.defaultName);
              const net = effectiveState.dealerships[r.id];
              const aw = Math.round(playerCompany.regionalBrandAwareness?.[r.id] ?? 0);
              const isSelected = r.id === activeRegionId;
              const tierLabel = DEALER_TIER_CONFIG[net.tier].shortLabel;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRegionId(r.id)}
                  className={`rounded-[var(--radius-control)] border px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                      {rName}
                    </span>
                    {r.id === playerCompany.homeRegionId && (
                      <span className="rounded bg-[var(--accent-primary)] px-1 py-0.5 font-mono-num text-[9px] font-bold text-[var(--text-on-accent)]">
                        HEIM
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 font-mono-num text-[10px] text-[var(--text-muted)]">
                    <span
                      className={
                        net.tier === 'none'
                          ? 'text-[var(--text-muted)]'
                          : net.tier === 'factory_direct'
                            ? 'font-semibold text-[var(--status-yellow-text)]'
                            : 'font-semibold text-[var(--status-green-text)]'
                      }
                    >
                      {tierLabel}
                      {net.branchCount > 0 && net.tier !== 'factory_direct'
                        ? ` (${net.branchCount})`
                        : ''}
                    </span>
                    <span>Bek. {aw}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </EraCard>

      {/* Selected Region Detailed Management */}
      <EraCard
        title={`${activeRegionName} — Händlernetz & Service`}
        subtitle={`Markt: ${formatNumber(activeRegionState?.totalMarketSizeUnits ?? 0)} Autos pro Quartal · Kaufkraft ${formatCurrency(activeMacro.gdpPerCapitaUsd)}${hasActiveFactory ? ' · Eigenes Werk aktiv' : ''}`}
        variant="accent"
      >
        <div className="space-y-4">
          {/* Active Region Summary Pills */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <StatPill
              label="Abdeckung"
              value={`${activeReachPct} %`}
              tone={activeReachPct >= 60 ? 'good' : activeReachPct > 0 ? 'warn' : 'bad'}
            />
            <StatPill
              label="Kapazität"
              value={activeThroughputCap > 0 ? `max. ${formatNumber(activeThroughputCap)}` : '0'}
            />
            <StatPill
              label="Filialkosten"
              value={`${formatCurrency(activeQuarterCost)}`}
            />
            <StatPill
              label="Bekanntheit"
              value={`${activeAwareness} %`}
              tone={activeAwareness >= 50 ? 'good' : activeAwareness >= 20 ? 'warn' : 'bad'}
            />
          </div>

          {/* Dealership Tier Selector */}
          <div className="space-y-2">
            <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
              Vertriebsstruktur & Filialdichte wählen
            </div>
            <div className="space-y-2">
              {DEALER_TIER_ORDER.map((tierId) => {
                const cfg = DEALER_TIER_CONFIG[tierId];
                const isSelected = activeNet.tier === tierId;
                const disabled = tierId === 'factory_direct' && !hasActiveFactory;
                const branches = computeRegionBranchCount(activeRegionId, tierId, STATIC_DATASET);
                const previewNet: RegionalDealerNetwork = {
                  tier: tierId,
                  branchCount: branches,
                  serviceLevel:
                    tierId === 'none' || tierId === 'factory_direct' ? 0 : activeNet.serviceLevel,
                };
                const { setupCostUsd } = computeDealerTierChangeCost(
                  savedNet,
                  tierId,
                  activeRegionId,
                  STATIC_DATASET,
                  activeMacro.wageIndex
                );
                const qCost = computeRegionDealerQuarterlyCost(previewNet, activeMacro.wageIndex);
                const reachPct = Math.round(
                  computeEffectiveDealerReach(previewNet, date.year, hasActiveFactory) * 100
                );
                const cap = computeRegionalDealerThroughputCap(
                  previewNet,
                  date.year,
                  hasActiveFactory
                );

                return (
                  <button
                    key={tierId}
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelectDealerTier(tierId)}
                    className={`w-full rounded-[var(--radius-control)] border p-2.5 text-left transition-colors ${
                      disabled
                        ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-subtle)] opacity-55'
                        : isSelected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-primary)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {tierId === 'factory_direct' ? (
                          <Factory className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        ) : (
                          <Store className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        )}
                        <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                          {cfg.label}
                        </span>
                        {branches > 0 && tierId !== 'factory_direct' && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--text-secondary)]">
                            {branches} Filialen
                          </span>
                        )}
                      </div>
                      <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">
                        {reachPct} % · max. {formatNumber(cap)} Autos pro Quartal
                      </span>
                    </div>
                    <p className="mt-1 font-ui text-[11px] leading-snug text-[var(--text-muted)]">
                      {cfg.description}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px]">
                      <span className="text-[var(--text-secondary)]">
                        Betrieb: {formatCurrency(qCost)} pro Quartal
                      </span>
                      {tierId !== savedNet.tier ? (
                        <span className="font-semibold text-[var(--text-primary)]">
                          {setupCostUsd > 0
                            ? `Einmalig: ${formatCurrency(setupCostUsd)}`
                            : 'Keine Umbaukosten'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[var(--status-green-text)]">
                          <CheckCircle2 className="h-3 w-3" /> Aktuelle Stufe
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Service & Spare Parts Workshop Upgrade */}
          {activeNet.tier !== 'none' && activeNet.tier !== 'factory_direct' && (
            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <div className="flex items-center gap-1.5 font-ui text-xs font-bold text-[var(--text-primary)]">
                <Wrench className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Service- & Werkstattnetz ({activeNet.branchCount} Filialen)</span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {([0, 1, 2] as DealerServiceLevel[]).map((lvl) => {
                  const cfg = DEALER_SERVICE_CONFIG[lvl];
                  const isSelected = activeNet.serviceLevel === lvl;
                  const upgCost = computeServiceLevelChangeCost(
                    savedNet,
                    lvl,
                    activeMacro.wageIndex
                  );
                  const extraQCost = Math.round(
                    activeNet.branchCount *
                      cfg.quarterlyCostPerBranchUsd *
                      (0.72 + 0.28 * Math.max(0.5, activeMacro.wageIndex))
                  );
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleSelectServiceLevel(lvl)}
                      className={`rounded-[var(--radius-control)] border p-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                      }`}
                    >
                      <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                        {cfg.shortLabel}
                      </div>
                      <p className="mt-0.5 font-ui text-[10px] leading-snug text-[var(--text-muted)]">
                        {cfg.description}
                      </p>
                      <div className="mt-1.5 font-mono-num text-[10px] font-semibold text-[var(--text-secondary)]">
                        +{formatCurrency(extraQCost)} pro Quartal
                        {upgCost > 0 && lvl > savedNet.serviceLevel
                          ? ` · Ausbau ${formatCurrency(upgCost)}`
                          : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </EraCard>

      {/* Vehicle Sales & Pricing Matrix for Selected Region */}
      <EraCard
        title={`Fahrzeugangebot & Preise in ${activeRegionName}`}
        subtitle="Aktivieren oder pausieren Sie Modelle für diese Region und passen Sie den Verkaufspreis direkt an"
      >
        {activeNet.tier === 'none' && (
          <div className="mb-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              In <strong>{activeRegionName}</strong> besteht aktuell kein Händlernetz. Bauen Sie
              oben mindestens eine Vertriebsstufe auf, damit Ihre Fahrzeuge hier verkauft werden
              können.
            </span>
          </div>
        )}

        {activeModels.length === 0 ? (
          <p className="font-ui text-xs text-[var(--text-muted)]">
            Noch keine serienreifen Modelle vorhanden.
          </p>
        ) : (
          <div className="space-y-2.5">
            {activeModels.map((model) => {
              const isEnabled = effectiveState.modelEnabled[model.id]?.[activeRegionId] !== false;
              const currentPrice =
                effectiveState.modelPrices[model.id]?.[activeRegionId] ??
                Math.round(model.unitCostUsd * 1.35);
              const draftKey = `${activeRegionId}:${model.id}`;
              const inputPrice = priceDrafts[draftKey] ?? currentPrice;
              const refPrice = computeModelRefPrice(model, activeMacro.gdpPerCapitaUsd);
              const compliance = model.complianceByRegion[activeRegionId];
              const penalty = compliance?.status === 'penalized' ? compliance.penaltyPerUnitUsd : 0;
              const marginUsd = currentPrice - model.unitCostUsd - penalty;
              const stock = Math.round(
                playerCompany.regionalInventory[activeRegionId]?.[model.id] ?? 0
              );

              return (
                <div
                  key={model.id}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                          {model.name}
                        </span>
                        {compliance?.status === 'banned' && (
                          <TrafficBadge status="red" label="Verbot" size="sm" />
                        )}
                        {compliance?.status === 'penalized' && (
                          <TrafficBadge status="yellow" label={`+$${penalty} Strafe`} size="sm" />
                        )}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        Kosten {formatCurrency(model.unitCostUsd)} · Lager {formatNumber(stock)} Stück ·
                        Marge{' '}
                        <span
                          className={
                            marginUsd < 0
                              ? 'font-bold text-[var(--status-red-text)]'
                              : 'font-semibold text-[var(--status-green-text)]'
                          }
                        >
                          {formatCurrency(marginUsd, { signed: true })}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleToggleModelInRegion(model, !isEnabled)}
                      className={`min-h-[38px] rounded-[var(--radius-control)] border px-3 font-ui text-xs font-bold transition-colors ${
                        isEnabled
                          ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green-text)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                      }`}
                    >
                      {isEnabled ? 'Verkauf EIN' : 'Pausiert'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-1 items-center gap-1.5 min-w-[160px]">
                      <input
                        type="number"
                        min={50}
                        step={10}
                        value={inputPrice}
                        onChange={(e) => {
                          const val = Math.max(50, Number(e.target.value) || 50);
                          handleSetModelRegionPrice(model, val);
                        }}
                        aria-label={`Preis für ${model.name} in ${activeRegionName}`}
                        className="font-mono-num min-h-[40px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2.5 text-xs font-bold text-[var(--text-primary)]"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleSetModelRegionPrice(model, currentPrice * 0.95)}
                        className="min-h-[40px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]"
                      >
                        -5%
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetModelRegionPrice(model, refPrice)}
                        className="min-h-[40px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-ui text-[11px] font-semibold text-[var(--accent-text)]"
                      >
                        <Tag className="mr-0.5 inline h-3 w-3" />
                        {formatCurrency(refPrice)}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetModelRegionPrice(model, currentPrice * 1.05)}
                        className="min-h-[40px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]"
                      >
                        +5%
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </EraCard>

      {/* Regional Brand Awareness, Regional Image & Regional Brand Campaigns */}
      <EraCard
        title={`Markenbekanntheit & Regional-Kampagnen (${activeRegionName})`}
        subtitle="Image und Bekanntheit werden für jede Weltregion einzeln aufgebaut"
      >
        <div className="space-y-4">
          {/* Awareness Bar */}
          <div>
            <div className="mb-1 flex items-center justify-between text-xs font-ui">
              <span className="font-bold text-[var(--text-primary)]">
                Markenbekanntheit in {activeRegionName}
              </span>
              <span className="font-mono-num font-bold text-[var(--accent-text)]">
                {activeAwareness} % (Nachfrage-Faktor {awarenessReachPct} %)
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
              <div
                className="h-full"
                style={{
                  width: `${Math.min(100, Math.max(2, activeAwareness))}%`,
                  backgroundColor: 'var(--accent-primary)',
                }}
              />
            </div>
            <p className="mt-1 font-ui text-[11px] text-[var(--text-muted)]">
              Steigt durch verkaufte Fahrzeuge vor Ort, aktive Händlerfilialen und gezielte
              Regionalkampagnen.
            </p>
          </div>

          {/* 4-Axis Regional Image */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {IMAGE_AXES.map(({ key, label }) => {
              const val = Math.round(activeRegImage[key] ?? 0);
              return (
                <div
                  key={key}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2"
                >
                  <div className="font-ui text-[10px] uppercase text-[var(--text-muted)]">
                    {label}
                  </div>
                  <div className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                    {val} / 100
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active & Queued Regional Brand Campaigns */}
          {(activeRegionalCampaigns.length > 0 || queuedRegCampaigns.length > 0) && (
            <div className="space-y-1.5">
              <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                Laufende Regional-Kampagnen
              </div>
              {activeRegionalCampaigns.map((camp) => {
                const meta = REGIONAL_CAMPAIGN_FOCUS_META[camp.focus];
                const isCanceling = queuedCancelRegCampIds.has(camp.id);
                return (
                  <div
                    key={camp.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                        {meta?.label ?? camp.focus}
                      </div>
                      <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                        {formatCurrency(camp.quarterlyBudgetUsd)} pro Quartal · noch {camp.quartersRemaining}/
                        {camp.quartersTotal} Q
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isCanceling}
                      onClick={() =>
                        queueCommand({
                          type: 'cancelRegionalBrandCampaign',
                          payload: { campaignId: camp.id },
                        })
                      }
                      className="era-btn era-btn-secondary min-h-[36px] px-2.5 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{isCanceling ? 'Stoppt' : 'Stoppen'}</span>
                    </button>
                  </div>
                );
              })}

              {queuedRegCampaigns.map(({ cmd, idx }) => {
                const meta = REGIONAL_CAMPAIGN_FOCUS_META[cmd.payload.focus];
                return (
                  <div
                    key={`qcamp-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-2 text-[var(--status-green-text)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-ui text-xs font-bold truncate">
                        Vorgemerkt: {meta?.label ?? cmd.payload.focus}
                      </div>
                      <div className="font-mono-num text-[11px]">
                        {formatCurrency(cmd.payload.quarterlyBudgetUsd)} pro Quartal ·{' '}
                        {cmd.payload.durationQuarters} Q
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePendingCommand(idx)}
                      className="era-btn era-btn-secondary min-h-[34px] px-2 text-xs"
                    >
                      Zurücknehmen
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Launch Regional Brand Campaign */}
          <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
            <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
              Neue Regional-Kampagne in {activeRegionName} starten
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CAMPAIGN_FOCUS_ORDER.map((focusId) => {
                const meta = REGIONAL_CAMPAIGN_FOCUS_META[focusId];
                const selected = campFocus === focusId;
                return (
                  <button
                    key={focusId}
                    type="button"
                    onClick={() => {
                      setCampFocus(focusId);
                      setCampBudget(meta.defaultBudgetUsd);
                    }}
                    className={`min-h-[38px] rounded-[var(--radius-control)] border px-2.5 py-1 font-ui text-xs font-semibold transition-colors ${
                      selected
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {focusId === 'awareness' ? 'Bekanntheit' : meta.label.replace('Image: ', '')}
                  </button>
                );
              })}
            </div>

            <p className="font-ui text-[11px] text-[var(--text-muted)]">
              {selectedCampMeta.description}
            </p>

            <SliderField
              label="Quartalsbudget"
              min={selectedCampMeta.minBudgetUsd}
              max={selectedCampMeta.maxBudgetUsd}
              step={100}
              value={campBudget}
              onChange={setCampBudget}
              formatValue={(v) => `${formatCurrency(v)}`}
              leftLabel={formatCurrency(selectedCampMeta.minBudgetUsd)}
              rightLabel={formatCurrency(selectedCampMeta.maxBudgetUsd)}
            />

            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setCampDuration(q)}
                  className={`min-h-[38px] rounded-[var(--radius-control)] border font-mono-num text-xs font-bold ${
                    campDuration === q
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {q} Q
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                queueCommand({
                  type: 'startRegionalBrandCampaign',
                  payload: {
                    regionId: activeRegionId,
                    focus: campFocus,
                    quarterlyBudgetUsd: campBudget,
                    durationQuarters: campDuration,
                  },
                })
              }
              className="era-btn era-btn-primary w-full min-h-[44px] text-xs"
            >
              <Megaphone className="h-4 w-4" />
              <span>
                Kampagne starten ({formatCurrency(campBudget * campDuration)} gesamt)
              </span>
            </button>
          </div>
        </div>
      </EraCard>
    </div>
  );
};
