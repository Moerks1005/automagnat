import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Globe2,
  Megaphone,
  Tag,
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
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from './UiPrimitives';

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
  const [globalPriceInput, setGlobalPriceInput] = useState<number>(900);
  const [regionalInputs, setRegionalInputs] = useState<Record<string, number>>({});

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
      return { prices: {}, enabled: {} as Record<string, boolean>, globalPending: false };
    }
    const prices: Record<string, number> = { ...model.regionalPrices };
    const enabled: Record<string, boolean> = { ...model.regionalSalesEnabled };
    let globalPending = false;

    for (const cmd of pendingCommands) {
      if (cmd.type === 'setModelGlobalPrice' && cmd.payload.modelId === model.id) {
        for (const r of STATIC_DATASET.regions) {
          prices[r.id] = cmd.payload.priceUsd;
        }
        globalPending = true;
      } else if (cmd.type === 'setModelPrice' && cmd.payload.modelId === model.id) {
        prices[cmd.payload.regionId] = cmd.payload.priceUsd;
      } else if (cmd.type === 'toggleModelRegion' && cmd.payload.modelId === model.id) {
        enabled[cmd.payload.regionId] = cmd.payload.enabled;
      }
    }
    return { prices, enabled, globalPending };
  }, [model, pendingCommands]);

  useEffect(() => {
    if (!model || !gameState) return;
    const enabledPrices = Object.entries(effectivePricing.prices)
      .filter(([rId]) => effectivePricing.enabled[rId] !== false)
      .map(([, p]) => p);
    const avg =
      enabledPrices.length > 0
        ? Math.round(enabledPrices.reduce((s, p) => s + p, 0) / enabledPrices.length)
        : Math.round(model.unitCostUsd * 1.4);
    setGlobalPriceInput(avg);
    setRegionalInputs({ ...effectivePricing.prices });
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
    setGlobalPriceInput(clean);
    const nextReg: Record<string, number> = {};
    for (const r of STATIC_DATASET.regions) {
      nextReg[r.id] = clean;
    }
    setRegionalInputs(nextReg);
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

  return (
    <BottomSheet
      open={true}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={model.name}
      subtitle={`Stückkosten ${formatCurrency(model.unitCostUsd)} · Ø Preis ${formatCurrency(avgEnabledPrice)} · Absatz ${formatNumber(model.lastQuarterUnitsSold)} Stk/Q`}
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
            { value: 'pricing', label: 'Preise & Märkte' },
            {
              value: 'campaigns',
              label: 'Kampagnen',
              badge:
                activeCampaigns.length + queuedCampaignStarts.length > 0
                  ? activeCampaigns.length + queuedCampaignStarts.length
                  : undefined,
            },
            { value: 'press', label: 'Presse & Analyse' },
          ]}
        />

        {tab === 'pricing' && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              <StatPill label="Stückkosten" value={formatCurrency(model.unitCostUsd)} />
              <StatPill label="Ø Verkaufspreis" value={formatCurrency(avgEnabledPrice)} />
              <StatPill
                label="Ø Marge"
                value={formatCurrency(avgMarginUsd, { signed: true })}
                tone={avgMarginUsd >= 100 ? 'good' : avgMarginUsd >= 0 ? 'warn' : 'bad'}
              />
            </div>

            {/* Global Price Quick Set */}
            <EraCard
              title="Weltpreis für alle Märkte"
              subtitle="Passt den Listenpreis in allen 14 Regionen sofort für die nächste Quartalsrunde an"
              variant="accent"
            >
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[1.2, 1.35, 1.5, 1.75].map((mult) => {
                    const preset = Math.max(50, Math.round((model.unitCostUsd * mult) / 10) * 10);
                    return (
                      <button
                        key={mult}
                        type="button"
                        onClick={() => setGlobalPriceInput(preset)}
                        className="min-h-[36px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono-num text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
                      >
                        +{Math.round((mult - 1) * 100)}% ({formatCurrency(preset)})
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="flex flex-1 items-center gap-2">
                    <label
                      htmlFor="global-price-input"
                      className="font-ui text-xs font-semibold text-[var(--text-secondary)] shrink-0"
                    >
                      Preis ($):
                    </label>
                    <input
                      id="global-price-input"
                      type="number"
                      min={50}
                      step={10}
                      value={globalPriceInput}
                      onChange={(e) => setGlobalPriceInput(Math.max(50, Number(e.target.value) || 50))}
                      className="font-mono-num min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 text-sm font-bold text-[var(--text-primary)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => applyGlobalPrice(globalPriceInput)}
                    className="era-btn era-btn-primary min-h-[44px] shrink-0 px-4 text-xs"
                  >
                    <Globe2 className="h-4 w-4" />
                    <span>Weltpreis setzen</span>
                  </button>
                </div>

                {effectivePricing.globalPending && (
                  <div className="flex items-center gap-1.5 font-ui text-xs font-semibold text-[var(--status-green-text)]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>Weltpreis für die nächste Simulation vorgemerkt.</span>
                  </div>
                )}
              </div>
            </EraCard>

            {/* Per-Region Prices & Toggles */}
            <div className="space-y-2">
              <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                Regionale Preise & Vertriebsfreigabe
              </h4>
              {STATIC_DATASET.regions.map((region) => {
                const regName = resolveRegionName(region.id, activePack, region.defaultName);
                const enabled = effectivePricing.enabled[region.id] !== false;
                const activePrice = effectivePricing.prices[region.id] ?? Math.round(model.unitCostUsd * 1.35);
                const inputPrice = regionalInputs[region.id] ?? activePrice;
                const compliance = model.complianceByRegion[region.id];
                const stock = Math.round(playerCompany.regionalInventory[region.id]?.[model.id] ?? 0);
                const margin = activePrice - model.unitCostUsd;
                const priceDirty = Math.round(inputPrice) !== Math.round(activePrice);

                return (
                  <div
                    key={region.id}
                    className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-ui flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]">
                          <span className="truncate">{regName}</span>
                          {compliance?.status === 'banned' && (
                            <TrafficBadge status="red" label="Gesperrt" />
                          )}
                          {compliance?.status === 'penalized' && (
                            <TrafficBadge status="yellow" label="Strafzoll" />
                          )}
                        </div>
                        <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          Lager: {formatNumber(stock)} · Marge: {formatCurrency(margin, { signed: true })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleRegion(region.id, !enabled)}
                        className={`min-h-[36px] rounded-[var(--radius-control)] border px-2.5 py-1 font-ui text-[11px] font-bold transition-colors ${
                          enabled
                            ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green-text)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {enabled ? 'Vertrieb aktiv' : 'Pausiert'}
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={50}
                        step={10}
                        value={inputPrice}
                        onChange={(e) =>
                          setRegionalInputs((prev) => ({
                            ...prev,
                            [region.id]: Math.max(50, Number(e.target.value) || 50),
                          }))
                        }
                        aria-label={`Preis für ${regName}`}
                        className="font-mono-num min-h-[40px] flex-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                      />
                      <button
                        type="button"
                        onClick={() => applyRegionalPrice(region.id, inputPrice)}
                        className={`min-h-[40px] rounded-[var(--radius-control)] border px-3 font-ui text-xs font-semibold ${
                          priceDirty
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <Tag className="mr-1 inline h-3 w-3" />
                        Übernehmen
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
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
                            {scopeLabel} · {formatCurrency(camp.quarterlyBudgetUsd)}/Q · noch{' '}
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
                            {scopeLabel} · {formatCurrency(cmd.payload.quarterlyBudgetUsd)}/Q ·{' '}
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
                          Empfohlen: {formatCurrency(meta.defaultBudgetUsd)}/Q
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
                  formatValue={(v) => `${formatCurrency(v)}/Q`}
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
