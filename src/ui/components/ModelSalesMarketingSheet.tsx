import React, { useEffect, useMemo, useState } from 'react';
import {
  Megaphone,
  Trash2,
} from 'lucide-react';
import {
  MARKETING_CAMPAIGN_TYPES,
  STATIC_DATASET,
  getEraForYear,
} from '../../data/index';
import {
  buildModelSalesDiagnostics,
  evaluateModelMediaReview,
} from '../../engine/modules/mediaReview';
import type { PlayerCommand } from '../../engine/types/commands';
import type { MarketingCampaignType, VehicleModel } from '../../engine/types/gameState';
import { resolveRegionName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { BottomSheet } from './BottomSheet';
import { MediaReviewCard } from './MediaReviewCard';
import { SalesForecastCard } from './SalesForecastCard';
import { Term } from './Term';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  formatCurrency,
  formatNumber,
} from './UiPrimitives';

interface PriceInputProps {
  value: number;
  onCommit: (price: number) => void;
  id?: string;
  ariaLabel?: string;
  className?: string;
}

/** Takes over the price as soon as the field is left or confirmed */
const PriceInput: React.FC<PriceInputProps> = ({
  value,
  onCommit,
  id,
  ariaLabel,
  className = 'min-w-0 flex-1',
}) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    const parsed = Number(draft);
    if (draft !== null && Number.isFinite(parsed) && parsed > 0 && parsed !== value) {
      onCommit(parsed);
    }
    setDraft(null);
  };
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={50}
      step={10}
      aria-label={ariaLabel}
      value={draft ?? String(Math.round(value))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className={`font-mono-num min-h-[44px] rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-2.5 text-sm font-bold text-[var(--text-primary)] ${className}`}
    />
  );
};

export interface ModelSalesMarketingSheetProps {
  model: VehicleModel | null;
  initialTab?: 'pricing' | 'campaigns' | 'press';
  onClose: () => void;
}

export const ModelSalesMarketingSheet: React.FC<ModelSalesMarketingSheetProps> = ({
  model,
  initialTab = 'pricing',
  onClose,
}) => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const activePack = useNamePackStore((s) => s.activePack);

  const [tab, setTab] = useState<'pricing' | 'campaigns' | 'press'>(initialTab);

  // Campaign builder state
  const [campType, setCampType] = useState<MarketingCampaignType>('print_posters');
  const [campScope, setCampScope] = useState<'global' | 'region'>('region');
  const [campRegionId, setCampRegionId] = useState<string>('central_europe');
  const [campBudget, setCampBudget] = useState<number>(1500);
  const [campDuration, setCampDuration] = useState<number>(2);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, model?.id]);

  // Compute effective model pricing & toggles including pending commands
  const effectivePricing = useMemo(() => {
    if (!model) {
      return {
        prices: {} as Record<string, number>,
        enabled: {} as Record<string, boolean>,
      };
    }
    const prices: Record<string, number> = { ...model.regionalPrices };
    const enabled: Record<string, boolean> = { ...model.regionalSalesEnabled };

    for (const cmd of pendingCommands) {
      if (cmd.type === 'setModelGlobalPrice' && cmd.payload.modelId === model.id) {
        for (const r of STATIC_DATASET.regions) {
          prices[r.id] = cmd.payload.priceUsd;
        }
      } else if (cmd.type === 'setModelPrice' && cmd.payload.modelId === model.id) {
        prices[cmd.payload.regionId] = cmd.payload.priceUsd;
      } else if (cmd.type === 'toggleModelRegion' && cmd.payload.modelId === model.id) {
        enabled[cmd.payload.regionId] = cmd.payload.enabled;
      }
    }
    return { prices, enabled };
  }, [model, pendingCommands]);

  useEffect(() => {
    if (!model || !gameState) return;
    setCampRegionId(gameState.playerCompany.homeRegionId);
  }, [model?.id]);

  if (!gameState || !model) return null;

  const { playerCompany, date } = gameState;
  const era = getEraForYear(date.year);

  const upsertCommand = (
    predicate: (cmd: PlayerCommand) => boolean,
    nextCmd: PlayerCommand
  ) => {
    const cur = useGameStore.getState().pendingCommands;
    for (let i = cur.length - 1; i >= 0; i--) {
      if (predicate(cur[i])) {
        removePendingCommand(i);
      }
    }
    queueCommand(nextCmd);
  };

  const applyGlobalPrice = (targetPrice: number) => {
    const clean = Math.max(50, Math.round(targetPrice));
    upsertCommand(
      (c) =>
        (c.type === 'setModelGlobalPrice' || c.type === 'setModelPrice') &&
        c.payload.modelId === model.id,
      {
        type: 'setModelGlobalPrice',
        payload: { modelId: model.id, priceUsd: clean },
      }
    );
  };

  const applyRegionalPrice = (regionId: string, targetPrice: number) => {
    const clean = Math.max(50, Math.round(targetPrice));
    upsertCommand(
      (c) =>
        c.type === 'setModelPrice' &&
        c.payload.modelId === model.id &&
        c.payload.regionId === regionId,
      {
        type: 'setModelPrice',
        payload: { modelId: model.id, regionId, priceUsd: clean },
      }
    );
  };

  const toggleRegion = (regionId: string, nextEnabled: boolean) => {
    upsertCommand(
      (c) =>
        c.type === 'toggleModelRegion' &&
        c.payload.modelId === model.id &&
        c.payload.regionId === regionId,
      {
        type: 'toggleModelRegion',
        payload: { modelId: model.id, regionId, enabled: nextEnabled },
      }
    );
  };

  const activeCampaigns = (playerCompany.marketingCampaigns ?? []).filter(
    (c) => c.modelId === model.id && c.quartersRemaining > 0
  );
  const queuedCampaignStarts = pendingCommands
    .map((cmd, idx) => ({ cmd, idx }))
    .filter(
      (x): x is { cmd: Extract<PlayerCommand, { type: 'startModelCampaign' }>; idx: number } =>
        x.cmd.type === 'startModelCampaign' && x.cmd.payload.modelId === model.id
    );
  const queuedCancelIds = new Set(
    pendingCommands
      .filter((c): c is Extract<PlayerCommand, { type: 'cancelModelCampaign' }> => c.type === 'cancelModelCampaign')
      .map((c) => c.payload.campaignId)
  );

  const selectedCampMeta = MARKETING_CAMPAIGN_TYPES[campType];
  const handleCampTypeChange = (nextType: MarketingCampaignType) => {
    setCampType(nextType);
    const meta = MARKETING_CAMPAIGN_TYPES[nextType];
    if (meta) {
      setCampBudget(meta.defaultBudgetUsd);
    }
  };

  const handleLaunchCampaign = () => {
    queueCommand({
      type: 'startModelCampaign',
      payload: {
        modelId: model.id,
        type: campType,
        scope: campScope,
        targetRegionId: campScope === 'region' ? campRegionId : undefined,
        quarterlyBudgetUsd: campBudget,
        durationQuarters: campDuration,
      },
    });
  };

  const review =
    model.mediaReview ??
    evaluateModelMediaReview(model, playerCompany, {
      year: date.year,
      quarter: date.quarter,
      era,
      homeMacro: gameState.regionStates[playerCompany.homeRegionId]?.macro,
      dataset: STATIC_DATASET,
    });
  const diagnostics = buildModelSalesDiagnostics(
    model,
    playerCompany,
    gameState,
    STATIC_DATASET
  );

  const avgEnabledPrice = (() => {
    const vals = Object.entries(effectivePricing.prices)
      .filter(([rId]) => effectivePricing.enabled[rId] !== false)
      .map(([, p]) => p);
    if (vals.length === 0) return model.unitCostUsd;
    return Math.round(vals.reduce((s, p) => s + p, 0) / vals.length);
  })();
  const avgMarginUsd = avgEnabledPrice - model.unitCostUsd;
  const sliderMin = Math.floor((model.unitCostUsd * 0.9) / 10) * 10;
  const sliderMax = Math.max(
    Math.ceil((model.unitCostUsd * 3) / 10) * 10,
    Math.ceil(avgEnabledPrice / 10) * 10
  );
  const isPriceOrder = (cmd: PlayerCommand) =>
    (cmd.type === 'setModelGlobalPrice' || cmd.type === 'setModelPrice') &&
    cmd.payload.modelId === model.id;
  const hasPriceOrders = pendingCommands.some(isPriceOrder);
  const resetPrices = () => {
    const cur = useGameStore.getState().pendingCommands;
    for (let i = cur.length - 1; i >= 0; i--) {
      if (isPriceOrder(cur[i])) removePendingCommand(i);
    }
  };
  const enabledRegionCount = STATIC_DATASET.regions.filter(
    (r) => effectivePricing.enabled[r.id] !== false
  ).length;
  const hasRegionalPrices =
    new Set(STATIC_DATASET.regions.map((r) => effectivePricing.prices[r.id])).size > 1;

  return (
    <BottomSheet
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={model.name}
      subtitle={`Zuletzt ${formatNumber(model.lastQuarterUnitsSold)} verkauft`}
      footer={
        <button
          type="button"
          onClick={onClose}
          className="era-btn era-btn-primary w-full min-h-[48px] text-sm"
        >
          Fertig
        </button>
      }
    >
      <div className="space-y-4">
        <SegmentedTabs<'pricing' | 'campaigns' | 'press'>
          value={tab}
          onChange={setTab}
          size="sm"
          options={[
            { value: 'pricing', label: 'Preis' },
            {
              value: 'campaigns',
              label: 'Werbung',
              badge:
                activeCampaigns.length + queuedCampaignStarts.length > 0
                  ? activeCampaigns.length + queuedCampaignStarts.length
                  : undefined,
            },
            { value: 'press', label: 'Presse' },
          ]}
        />

        {tab === 'pricing' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <StatPill label={<Term id="unitCost" />} value={formatCurrency(model.unitCostUsd)} />
              <StatPill label="Ø Preis" value={formatCurrency(avgEnabledPrice)} />
              <StatPill
                label="Pro Auto übrig"
                value={formatCurrency(avgMarginUsd, { signed: true })}
                tone={avgMarginUsd >= 100 ? 'good' : avgMarginUsd >= 0 ? 'warn' : 'bad'}
              />
            </div>

            <SliderField
              label="Verkaufspreis in allen Regionen"
              value={avgEnabledPrice}
              min={sliderMin}
              max={sliderMax}
              step={10}
              formatValue={(v) => formatCurrency(v)}
              leftLabel={formatCurrency(sliderMin)}
              rightLabel={formatCurrency(sliderMax)}
              onChange={applyGlobalPrice}
            />
            <div className="flex items-center gap-2">
              <label
                htmlFor="global-price-input"
                className="font-ui shrink-0 text-xs font-semibold text-[var(--text-secondary)]"
              >
                Genauer Preis ($)
              </label>
              <PriceInput
                id="global-price-input"
                value={avgEnabledPrice}
                onCommit={applyGlobalPrice}
              />
              {hasPriceOrders && (
                <button
                  type="button"
                  onClick={resetPrices}
                  className="era-btn era-btn-secondary min-h-[44px] shrink-0 px-3 text-xs"
                >
                  Zurücksetzen
                </button>
              )}
            </div>

            {model.status === 'active' ? (
              <SalesForecastCard
                gameState={gameState}
                commands={pendingCommands}
                modelId={model.id}
                onPickPriceFactor={(factor) => applyGlobalPrice(avgEnabledPrice * factor)}
              />
            ) : (
              <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                Eine Vorschau gibt es, sobald das Modell fertig entwickelt ist und verkauft wird.
              </p>
            )}

            <EraCard
              collapsible
              defaultOpen={hasRegionalPrices}
              title="Preise einzelner Regionen"
              subtitle={`Verkauf in ${enabledRegionCount} von ${STATIC_DATASET.regions.length} Regionen freigegeben`}
            >
              <div className="space-y-2">
                {STATIC_DATASET.regions.map((region) => {
                  const regName = resolveRegionName(region.id, activePack, region.defaultName);
                  const enabled = effectivePricing.enabled[region.id] !== false;
                  const activePrice =
                    effectivePricing.prices[region.id] ?? Math.round(model.unitCostUsd * 1.35);
                  const compliance = model.complianceByRegion[region.id];
                  const stock = Math.round(
                    playerCompany.regionalInventory[region.id]?.[model.id] ?? 0
                  );
                  const hasDealers = (playerCompany.dealerPresence[region.id] ?? 0) > 0.005;

                  return (
                    <div
                      key={region.id}
                      className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1 basis-32">
                        <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                          {regName}
                        </div>
                        <div className="font-ui text-[11px] text-[var(--text-muted)]">
                          {hasDealers ? `${formatNumber(stock)} im Lager` : 'Noch keine Händler'}
                          {compliance?.status === 'banned' && ' · Verkauf verboten'}
                          {compliance?.status === 'penalized' &&
                            ` · Abgabe ${formatCurrency(compliance.penaltyPerUnitUsd)} pro Auto`}
                        </div>
                      </div>
                      <PriceInput
                        value={activePrice}
                        ariaLabel={`Preis in ${regName}`}
                        className="w-24"
                        onCommit={(price) => applyRegionalPrice(region.id, price)}
                      />
                      <button
                        type="button"
                        aria-pressed={enabled}
                        onClick={() => toggleRegion(region.id, !enabled)}
                        className={`font-ui min-h-[44px] w-20 rounded-[var(--radius-control)] border px-1.5 text-[11px] font-bold ${
                          enabled
                            ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {enabled ? 'Verkauf' : 'Gesperrt'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </EraCard>
          </div>
        )}

        {tab === 'campaigns' && (
          <div className="space-y-4">
            {/* Active & Queued Campaigns */}
            {(activeCampaigns.length > 0 || queuedCampaignStarts.length > 0) && (
              <EraCard title="Laufende & geplante Kampagnen">
                <div className="space-y-2">
                  {activeCampaigns.map((camp) => {
                    const meta = MARKETING_CAMPAIGN_TYPES[camp.type];
                    const scopeLabel =
                      camp.scope === 'global'
                        ? 'Weltweit (14 Märkte)'
                        : resolveRegionName(
                            camp.targetRegionId ?? '',
                            activePack,
                            camp.targetRegionId ?? 'Region'
                          );
                    const isCanceling = queuedCancelIds.has(camp.id);
                    return (
                      <div
                        key={camp.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                            {meta?.label ?? camp.type}
                          </div>
                          <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                            {scopeLabel} · {formatCurrency(camp.quarterlyBudgetUsd)} pro Quartal · noch{' '}
                            {camp.quartersRemaining}/{camp.quartersTotal} Q
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isCanceling}
                          onClick={() =>
                            queueCommand({
                              type: 'cancelModelCampaign',
                              payload: { campaignId: camp.id },
                            })
                          }
                          className="era-btn era-btn-secondary min-h-[38px] px-2.5 text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{isCanceling ? 'Wird gestoppt' : 'Stoppen'}</span>
                        </button>
                      </div>
                    );
                  })}

                  {queuedCampaignStarts.map(({ cmd, idx }) => {
                    const meta = MARKETING_CAMPAIGN_TYPES[cmd.payload.type];
                    const scopeLabel =
                      cmd.payload.scope === 'global'
                        ? 'Weltweit'
                        : resolveRegionName(
                            cmd.payload.targetRegionId ?? '',
                            activePack,
                            cmd.payload.targetRegionId ?? ''
                          );
                    return (
                      <div
                        key={`queued-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] p-2.5 text-[var(--status-green-text)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-ui text-xs font-bold truncate">
                            Vorgemerkt: {meta?.label ?? cmd.payload.type}
                          </div>
                          <div className="font-mono-num text-[11px]">
                            {scopeLabel} · {formatCurrency(cmd.payload.quarterlyBudgetUsd)} pro Quartal ·{' '}
                            {cmd.payload.durationQuarters} Q
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removePendingCommand(idx)}
                          className="era-btn era-btn-secondary min-h-[36px] px-2 text-xs"
                        >
                          Zurücknehmen
                        </button>
                      </div>
                    );
                  })}
                </div>
              </EraCard>
            )}

            {/* New Campaign Launcher */}
            <EraCard
              title="Neue Marketingkampagne starten"
              subtitle="Kurbelt gezielt die Nachfrage und Händlerpräsenz dieses Modells an"
              variant="accent"
            >
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Object.values(MARKETING_CAMPAIGN_TYPES).map((meta) => {
                    const selected = campType === meta.id;
                    return (
                      <button
                        key={meta.id}
                        type="button"
                        onClick={() => handleCampTypeChange(meta.id)}
                        className={`rounded-[var(--radius-control)] border p-2.5 text-left transition-colors ${
                          selected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                          {meta.label}
                        </div>
                        <div className="font-ui mt-0.5 text-[11px] leading-snug text-[var(--text-muted)]">
                          {meta.description}
                        </div>
                        <div className="font-mono-num mt-1 text-[10px] font-semibold text-[var(--accent-text)]">
                          Empfohlen: {formatCurrency(meta.defaultBudgetUsd)} pro Quartal
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Scope */}
                <div className="space-y-2">
                  <div className="font-ui text-xs font-semibold text-[var(--text-primary)]">
                    Reichweite
                  </div>
                  <SegmentedTabs<'region' | 'global'>
                    value={campScope}
                    onChange={setCampScope}
                    size="sm"
                    options={[
                      { value: 'region', label: 'Einzelmarkt (höherer Fokus)' },
                      { value: 'global', label: 'Weltweit (alle 14 Märkte)' },
                    ]}
                  />
                  {campScope === 'region' && (
                    <select
                      value={campRegionId}
                      onChange={(e) => setCampRegionId(e.target.value)}
                      className="font-ui min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {STATIC_DATASET.regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {resolveRegionName(r.id, activePack, r.defaultName)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Budget Slider */}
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

                {/* Duration Pills */}
                <div className="space-y-1.5">
                  <div className="font-ui text-xs font-semibold text-[var(--text-primary)]">
                    Laufzeit
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setCampDuration(q)}
                        className={`min-h-[42px] rounded-[var(--radius-control)] border font-mono-num text-xs font-bold ${
                          campDuration === q
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {q} Q
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs">
                  <span className="font-ui text-[var(--text-secondary)]">
                    Gesamtaufwand ({campDuration} Quartale):
                  </span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {formatCurrency(campBudget * campDuration)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleLaunchCampaign}
                  className="era-btn era-btn-primary w-full min-h-[46px] text-sm"
                >
                  <Megaphone className="h-4 w-4" />
                  <span>Kampagne zum Quartalszug vormerken</span>
                </button>
              </div>
            </EraCard>
          </div>
        )}

        {tab === 'press' && (
          <MediaReviewCard
            review={review}
            modelName={model.name}
            isPreview={!model.mediaReview}
            diagnostics={diagnostics}
          />
        )}
      </div>
    </BottomSheet>
  );
};
