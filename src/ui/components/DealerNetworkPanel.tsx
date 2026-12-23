import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Megaphone,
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
import { BottomSheet } from './BottomSheet';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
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
  { key: 'prestige', label: 'Ansehen' },
  { key: 'sportiness', label: 'Sportlich' },
  { key: 'reliability', label: 'Zuverlässig' },
  { key: 'innovation', label: 'Fortschritt' },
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

type DealerSection = 'network' | 'models' | 'promotion' | 'warranty';

const stepButton =
  'flex w-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] active:scale-95';
const priceButton =
  'font-ui min-h-[44px] shrink-0 cursor-pointer rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-semibold text-[var(--text-primary)]';
const choiceStyle = (selected: boolean) =>
  selected
    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]';

export interface DealerNetworkPanelProps {
  initialRegionId?: string | null;
}

export const DealerNetworkPanel: React.FC<DealerNetworkPanelProps> = ({ initialRegionId }) => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const activePack = useNamePackStore((s) => s.activePack);

  const [section, setSection] = useState<DealerSection>('network');
  const [showRegionSheet, setShowRegionSheet] = useState(false);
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

  const stepRegion = (offset: number) => {
    const ids = STATIC_DATASET.regions.map((r) => r.id);
    const index = ids.indexOf(activeRegionId);
    setSelectedRegionId(ids[(index + offset + ids.length) % ids.length]);
  };
  const hasServiceChoice = activeNet.tier !== 'none' && activeNet.tier !== 'factory_direct';
  const serviceConfig = DEALER_SERVICE_CONFIG[activeNet.serviceLevel];
  const serviceUpgradeUsd = computeServiceLevelChangeCost(
    savedNet,
    activeNet.serviceLevel,
    activeMacro.wageIndex
  );
  const serviceQuarterlyUsd = Math.round(
    activeNet.branchCount *
      serviceConfig.quarterlyCostPerBranchUsd *
      (0.72 + 0.28 * Math.max(0.5, activeMacro.wageIndex))
  );

  return (
    <div className="flex flex-col gap-3">
      <EraCard variant="accent">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-stretch gap-1.5">
            <button
              type="button"
              aria-label="Vorige Region"
              onClick={() => stepRegion(-1)}
              className={stepButton}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setShowRegionSheet(true)}
              className="flex min-h-[48px] min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2 py-1 text-center"
            >
              <span className="min-w-0">
                <span className="font-display block text-[15px] font-bold leading-tight text-[var(--text-primary)]">
                  {activeRegionName}
                </span>
                <span className="font-ui block text-xs leading-snug text-[var(--text-secondary)]">
                  {formatNumber(activeRegionState?.totalMarketSizeUnits ?? 0)} Autos pro Quartal gefragt
                </span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
            </button>
            <button
              type="button"
              aria-label="Nächste Region"
              onClick={() => stepRegion(1)}
              className={stepButton}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <dl className="grid grid-cols-4 divide-x divide-[var(--border-subtle)] text-center">
            {[
              { label: 'Abdeckung', value: `${activeReachPct} %` },
              { label: 'Bekannt', value: `${activeAwareness} %` },
              { label: 'Max. Autos', value: formatNumber(activeThroughputCap) },
              { label: 'Kosten', value: formatCurrency(activeQuarterCost, { compact: true }) },
            ].map((kpi) => (
              <div key={kpi.label} className="flex min-w-0 flex-col-reverse px-0.5">
                <dt className="font-ui text-[11px] text-[var(--text-secondary)]">{kpi.label}</dt>
                <dd className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                  {kpi.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="font-ui border-t border-[var(--border-subtle)] pt-2 text-center text-xs leading-snug text-[var(--text-secondary)]">
            Weltweit {activeRegionsCount} von {STATIC_DATASET.regions.length} Märkten,{' '}
            {formatNumber(totalBranches)} {totalBranches === 1 ? 'Filiale' : 'Filialen'},{' '}
            {formatCurrency(totalQuarterlyDealerCost, { compact: true })} pro Quartal
          </p>
        </div>
      </EraCard>

      <SegmentedTabs<DealerSection>
        value={section}
        onChange={setSection}
        size="sm"
        options={[
          { value: 'network', label: 'Filialen' },
          { value: 'models', label: 'Preise' },
          { value: 'promotion', label: 'Werbung' },
          { value: 'warranty', label: 'Garantie' },
        ]}
      />

      {section === 'network' && (
        <EraCard>
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Händlernetz">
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
                const reachPct = Math.round(
                  computeEffectiveDealerReach(previewNet, date.year, hasActiveFactory) * 100
                );
                const cap = computeRegionalDealerThroughputCap(
                  previewNet,
                  date.year,
                  hasActiveFactory
                );
                const costs = [
                  `${formatCurrency(computeRegionDealerQuarterlyCost(previewNet, activeMacro.wageIndex))} pro Quartal`,
                  tierId === savedNet.tier
                    ? 'besteht'
                    : setupCostUsd > 0
                      ? `einmalig ${formatCurrency(setupCostUsd)}`
                      : 'ohne Umbaukosten',
                ];
                return (
                  <OptionRow
                    key={tierId}
                    selected={isSelected}
                    disabled={disabled}
                    onSelect={() => handleSelectDealerTier(tierId)}
                    title={cfg.shortLabel}
                    value={tierId === 'none' ? '' : `${reachPct} % · max. ${formatNumber(cap)}`}
                    detail={
                      disabled
                        ? 'Nur mit eigenem Werk vor Ort'
                        : tierId === 'none' && tierId === savedNet.tier
                          ? 'Kein Verkauf in dieser Region'
                          : costs.join(' · ')
                    }
                    description={isSelected ? cfg.description : undefined}
                  />
                );
              })}
            </div>

            {hasServiceChoice && (
              <div className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-3">
                <h4 className="font-ui text-[13px] font-bold text-[var(--text-primary)]">
                  Werkstätten der {formatNumber(activeNet.branchCount)}{' '}
                  {activeNet.branchCount === 1 ? 'Filiale' : 'Filialen'}
                </h4>
                <SegmentedTabs
                  size="sm"
                  value={String(activeNet.serviceLevel)}
                  onChange={(value) => handleSelectServiceLevel(Number(value) as DealerServiceLevel)}
                  options={[
                    { value: '0', label: 'Keine' },
                    { value: '1', label: 'Werkstatt' },
                    { value: '2', label: 'Meister' },
                  ]}
                />
                <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                  {serviceConfig.description}{' '}
                  {serviceQuarterlyUsd > 0 && (
                    <strong className="text-[var(--text-primary)]">
                      {formatCurrency(serviceQuarterlyUsd)} pro Quartal
                      {serviceUpgradeUsd > 0
                        ? `, Ausbau einmalig ${formatCurrency(serviceUpgradeUsd)}`
                        : ''}
                      .
                    </strong>
                  )}
                </p>
              </div>
            )}
          </div>
        </EraCard>
      )}

      {section === 'models' && (
        <EraCard>
          {activeNet.tier === 'none' && (
            <div className="font-ui mb-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 text-[13px] leading-snug text-[var(--status-yellow-text)]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                In {activeRegionName} haben Sie noch keine Händler. Ohne Händler wird hier nichts
                verkauft.
              </span>
            </div>
          )}
          {activeModels.length === 0 ? (
            <p className="font-ui text-[13px] text-[var(--text-secondary)]">
              Sie haben noch kein fertiges Modell.
            </p>
          ) : (
            <ul className="flex flex-col divide-y divide-[var(--border-subtle)]">
              {activeModels.map((model) => {
                const isEnabled = effectiveState.modelEnabled[model.id]?.[activeRegionId] !== false;
                const currentPrice =
                  effectiveState.modelPrices[model.id]?.[activeRegionId] ??
                  Math.round(model.unitCostUsd * 1.35);
                const inputPrice = priceDrafts[`${activeRegionId}:${model.id}`] ?? currentPrice;
                const refPrice = computeModelRefPrice(model, activeMacro.gdpPerCapitaUsd);
                const compliance = model.complianceByRegion[activeRegionId];
                const penalty =
                  compliance?.status === 'penalized' ? compliance.penaltyPerUnitUsd : 0;
                const marginUsd = currentPrice - model.unitCostUsd - penalty;
                const stock = Math.round(
                  playerCompany.regionalInventory[activeRegionId]?.[model.id] ?? 0
                );
                return (
                  <li key={model.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-ui text-[13px] font-bold leading-tight text-[var(--text-primary)] [overflow-wrap:anywhere]">
                          {model.name}
                        </div>
                        <div className="font-ui mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">
                          Gewinn pro Auto{' '}
                          <strong
                            className={
                              marginUsd < 0
                                ? 'text-[var(--status-red-text)]'
                                : 'text-[var(--status-green-text)]'
                            }
                          >
                            {formatCurrency(marginUsd, { signed: true })}
                          </strong>
                          {stock > 0 ? `, ${formatNumber(stock)} auf Lager` : ''}
                        </div>
                      </div>
                      {compliance?.status === 'banned' && (
                        <TrafficBadge status="red" label="Verbot" size="sm" />
                      )}
                      {compliance?.status === 'penalized' && (
                        <TrafficBadge status="yellow" label={`+$${penalty} Strafe`} size="sm" />
                      )}
                      <button
                        type="button"
                        aria-pressed={isEnabled}
                        onClick={() => handleToggleModelInRegion(model, !isEnabled)}
                        className={`font-ui min-h-[44px] shrink-0 cursor-pointer rounded-[var(--radius-control)] border px-3 text-[13px] font-bold ${
                          isEnabled
                            ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {isEnabled ? 'Im Verkauf' : 'Pausiert'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSetModelRegionPrice(model, currentPrice * 0.95)}
                        className={priceButton}
                      >
                        -5 %
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={50}
                        step={10}
                        value={inputPrice}
                        onChange={(e) =>
                          handleSetModelRegionPrice(model, Math.max(50, Number(e.target.value) || 50))
                        }
                        aria-label={`Preis für ${model.name} in ${activeRegionName}`}
                        className="font-mono-num min-h-[44px] w-0 min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2 text-center text-base font-bold text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => handleSetModelRegionPrice(model, currentPrice * 1.05)}
                        className={priceButton}
                      >
                        +5 %
                      </button>
                      <button
                        type="button"
                        aria-label={`Üblichen Preis ${formatCurrency(refPrice)} übernehmen`}
                        onClick={() => handleSetModelRegionPrice(model, refPrice)}
                        className={`${priceButton} leading-tight`}
                      >
                        <span className="block text-[11px] font-normal">üblich</span>
                        {formatCurrency(refPrice)}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </EraCard>
      )}

      {section === 'promotion' && (
        <EraCard>
          <div className="flex flex-col gap-3">
            <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
              {activeAwareness} % kennen Ihre Marke hier. Damit erreichen Sie {awarenessReachPct} %
              der möglichen Nachfrage. Verkäufe, Händler und Werbung erhöhen die Bekanntheit.
            </p>
            <dl className="grid grid-cols-4 divide-x divide-[var(--border-subtle)] text-center">
              {IMAGE_AXES.map(({ key, label }) => (
                <div key={key} className="flex min-w-0 flex-col-reverse px-0.5">
                  <dt className="font-ui text-[11px] text-[var(--text-secondary)]">{label}</dt>
                  <dd className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                    {Math.round(activeRegImage[key] ?? 0)}
                  </dd>
                </div>
              ))}
            </dl>

            {activeRegionalCampaigns.map((camp) => {
              const isCanceling = queuedCancelRegCampIds.has(camp.id);
              return (
                <CampaignRow
                  key={camp.id}
                  title={REGIONAL_CAMPAIGN_FOCUS_META[camp.focus]?.label ?? camp.focus}
                  detail={`${formatCurrency(camp.quarterlyBudgetUsd)} pro Quartal, noch ${camp.quartersRemaining} von ${camp.quartersTotal} Quartalen`}
                  actionLabel={isCanceling ? 'Endet' : 'Stoppen'}
                  disabled={isCanceling}
                  onAction={() =>
                    queueCommand({
                      type: 'cancelRegionalBrandCampaign',
                      payload: { campaignId: camp.id },
                    })
                  }
                />
              );
            })}
            {queuedRegCampaigns.map(({ cmd, idx }) => (
              <CampaignRow
                key={`queued-${idx}`}
                title={`Vorgemerkt: ${REGIONAL_CAMPAIGN_FOCUS_META[cmd.payload.focus]?.label ?? cmd.payload.focus}`}
                detail={`${formatCurrency(cmd.payload.quarterlyBudgetUsd)} pro Quartal, ${cmd.payload.durationQuarters} Quartale`}
                actionLabel="Zurück"
                onAction={() => removePendingCommand(idx)}
              />
            ))}

            <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-3">
              <h4 className="font-ui text-[13px] font-bold text-[var(--text-primary)]">
                Neue Kampagne
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {CAMPAIGN_FOCUS_ORDER.map((focusId) => {
                  const meta = REGIONAL_CAMPAIGN_FOCUS_META[focusId];
                  return (
                    <button
                      key={focusId}
                      type="button"
                      aria-pressed={campFocus === focusId}
                      onClick={() => {
                        setCampFocus(focusId);
                        setCampBudget(meta.defaultBudgetUsd);
                      }}
                      className={`font-ui min-h-[44px] flex-auto cursor-pointer rounded-[var(--radius-control)] border px-2 text-xs font-semibold ${choiceStyle(campFocus === focusId)}`}
                    >
                      {focusId === 'awareness' ? 'Bekanntheit' : meta.label.replace('Image: ', '')}
                    </button>
                  );
                })}
              </div>
              <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                {selectedCampMeta.description}
              </p>
              <SliderField
                label="Geld pro Quartal"
                min={selectedCampMeta.minBudgetUsd}
                max={selectedCampMeta.maxBudgetUsd}
                step={100}
                value={campBudget}
                onChange={setCampBudget}
                formatValue={(v) => formatCurrency(v)}
                leftLabel={formatCurrency(selectedCampMeta.minBudgetUsd)}
                rightLabel={formatCurrency(selectedCampMeta.maxBudgetUsd)}
              />
              <div className="flex items-center gap-1.5">
                <span className="font-ui mr-1 text-xs text-[var(--text-secondary)]">Quartale</span>
                {[1, 2, 3, 4].map((q) => (
                  <button
                    key={q}
                    type="button"
                    aria-pressed={campDuration === q}
                    onClick={() => setCampDuration(q)}
                    className={`font-mono-num min-h-[44px] flex-1 cursor-pointer rounded-[var(--radius-control)] border text-sm font-bold ${choiceStyle(campDuration === q)}`}
                  >
                    {q}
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
                className="era-btn era-btn-primary w-full text-[13px]"
              >
                <Megaphone className="h-4 w-4" />
                <span>Starten für {formatCurrency(campBudget * campDuration)}</span>
              </button>
            </div>
          </div>
        </EraCard>
      )}

      {section === 'warranty' && (
        <EraCard>
          <div className="flex flex-col gap-2.5">
            <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
              Gilt für alle Regionen. {statutory.description}
              {warrantyPreview.avgServiceDiscountPct > 0
                ? ` Ihre Werkstätten senken die Reparaturkosten um ${warrantyPreview.avgServiceDiscountPct} %.`
                : ''}
            </p>
            <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Garantie">
              {WARRANTY_POLICY_ORDER.map((polId) => {
                const cfg = WARRANTY_POLICY_CONFIG[polId];
                const isSelected = effectiveState.warrantyPolicy === polId;
                const est = computeCompanyWarrantyCosts(
                  { ...effectiveCompanyPreview, warrantyPolicy: polId },
                  date.year,
                  STATIC_DATASET
                );
                const boost = cfg.reliabilityImageBoostPerQ;
                return (
                  <OptionRow
                    key={polId}
                    selected={isSelected}
                    onSelect={() => handleSelectWarrantyPolicy(polId)}
                    title={cfg.label}
                    value={`${formatCurrency(est.totalCostUsd)} pro Quartal`}
                    detail={`Dauer: ${est.totalWarrantyQuarters} ${est.totalWarrantyQuarters === 1 ? 'Quartal' : 'Quartale'}${
                      boost > 0
                        ? ` · Zuverlässigkeit +${boost.toFixed(1).replace('.', ',')} pro Quartal`
                        : ''
                    }`}
                    description={isSelected ? cfg.description : undefined}
                  />
                );
              })}
            </div>
          </div>
        </EraCard>
      )}

      <BottomSheet
        open={showRegionSheet}
        onOpenChange={setShowRegionSheet}
        title="Region wählen"
        subtitle="Grün: Händler vorhanden"
      >
        <ul className="grid grid-cols-2 gap-1.5">
          {STATIC_DATASET.regions.map((r) => {
            const net = effectiveState.dealerships[r.id];
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRegionId(r.id);
                    setShowRegionSheet(false);
                  }}
                  className={`flex h-full min-h-[52px] w-full cursor-pointer flex-col justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left ${
                    r.id === activeRegionId
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  }`}
                >
                  <span className="font-ui text-[13px] font-bold leading-tight text-[var(--text-primary)]">
                    {resolveRegionName(r.id, activePack, r.defaultName)}
                    {r.id === playerCompany.homeRegionId ? ' (Heimat)' : ''}
                  </span>
                  <span
                    className={`font-ui text-xs ${
                      net.tier === 'none'
                        ? 'text-[var(--text-muted)]'
                        : 'font-semibold text-[var(--status-green-text)]'
                    }`}
                  >
                    {net.tier === 'none' ? 'Keine Händler' : DEALER_TIER_CONFIG[net.tier].shortLabel}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </div>
  );
};

interface OptionRowProps {
  selected: boolean;
  disabled?: boolean;
  title: string;
  value: string;
  detail: string;
  /** Only shown for the chosen option, so the list stays short */
  description?: string;
  onSelect: () => void;
}

const OptionRow: React.FC<OptionRowProps> = ({
  selected,
  disabled,
  title,
  value,
  detail,
  description,
  onSelect,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    disabled={disabled}
    onClick={onSelect}
    className={`font-ui min-h-[52px] w-full rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left ${
      selected
        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
    } ${disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'}`}
  >
    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span className="text-[13px] font-bold text-[var(--text-primary)]">{title}</span>
      <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">{value}</span>
    </span>
    <span className="block text-xs leading-snug text-[var(--text-secondary)]">{detail}</span>
    {description && (
      <span className="mt-1 block text-xs leading-snug text-[var(--text-secondary)]">
        {description}
      </span>
    )}
  </button>
);

interface CampaignRowProps {
  title: string;
  detail: string;
  actionLabel: string;
  disabled?: boolean;
  onAction: () => void;
}

const CampaignRow: React.FC<CampaignRowProps> = ({
  title,
  detail,
  actionLabel,
  disabled,
  onAction,
}) => (
  <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2">
    <div className="font-ui min-w-0 flex-1">
      <div className="text-[13px] font-bold leading-tight text-[var(--text-primary)]">{title}</div>
      <div className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">{detail}</div>
    </div>
    <button
      type="button"
      disabled={disabled}
      onClick={onAction}
      className="era-btn era-btn-secondary min-h-[44px] shrink-0 px-3 text-xs"
    >
      {actionLabel}
    </button>
  </div>
);
