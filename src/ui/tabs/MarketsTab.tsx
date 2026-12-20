import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Factory,
  Fuel,
  Gauge,
  Percent,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trophy,
  Users,
} from 'lucide-react';
import {
  BODY_STYLE_MAP,
  MANUFACTURER_MAP,
  REGULATION_MAP,
  STATIC_DATASET,
} from '../../data/index';
import type { PlayerCommand } from '../../engine/types/commands';
import type { BuyerSegment, ImageAxis } from '../../engine/types/dataSchemas';
import type { VehicleModel } from '../../engine/types/gameState';
import {
  resolveManufacturerColor,
  resolveManufacturerName,
  resolveManufacturerShortName,
  resolveRegionName,
} from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { type MarketsSubTab, useUiStore } from '../../store/useUiStore';
import {
  DEALER_TIER_CONFIG,
  getCompanyRegionDealership,
} from '../../engine/modules/distribution';
import { BottomSheet } from '../components/BottomSheet';
import { DealerNetworkPanel } from '../components/DealerNetworkPanel';
import { GlobalModelsCatalog } from '../components/GlobalModelsCatalog';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';
import {
  WorldRegionsMap,
  type WorldMapMode,
  type WorldRegionMapEntry,
} from '../components/WorldRegionsMap';

type RegionSortKey = 'demand' | 'gdp' | 'share' | 'dealer' | 'compliance' | 'name';

const SEGMENT_LABELS: Record<BuyerSegment, string> = {
  economy: 'Kleinwagen / Spar',
  family: 'Familie',
  executive: 'Obere Mittelklasse',
  luxury: 'Luxus',
  sport: 'Sport',
  utility: 'Nutzfahrzeug',
};

const SEGMENT_PRICE_MULTIPLIER: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

const IMAGE_AXIS_LABELS: Array<{ key: ImageAxis; label: string }> = [
  { key: 'prestige', label: 'Prestige' },
  { key: 'sportiness', label: 'Sportlichkeit' },
  { key: 'reliability', label: 'Zuverlässigkeit' },
  { key: 'innovation', label: 'Innovation' },
];

const SORT_OPTIONS: Array<{ key: RegionSortKey; label: string }> = [
  { key: 'demand', label: 'Marktgröße' },
  { key: 'gdp', label: 'Kaufkraft' },
  { key: 'share', label: 'Anteil' },
  { key: 'dealer', label: 'Händler' },
  { key: 'compliance', label: 'Status' },
  { key: 'name', label: 'Name' },
];

function computeModelRefPrice(model: VehicleModel, gdpPerCapitaUsd: number): number {
  const body = BODY_STYLE_MAP.get(model.bodyStyleId);
  const segs = body?.targetSegments ?? ['family'];
  const avgMult =
    segs.reduce((s, seg) => s + (SEGMENT_PRICE_MULTIPLIER[seg] ?? 0.35), 0) /
    Math.max(1, segs.length);
  return Math.max(380, Math.round(gdpPerCapitaUsd * avgMult));
}

export const MarketsTab: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const removePendingCommand = useGameStore((s) => s.removePendingCommand);
  const marketsSubTab = useUiStore((s) => s.marketsSubTab);
  const setMarketsSubTab = useUiStore((s) => s.setMarketsSubTab);
  const selectedRegionId = useUiStore((s) => s.selectedRegionId);
  const setSelectedRegionId = useUiStore((s) => s.setSelectedRegionId);
  const setShowAnnualTop10Modal = useUiStore((s) => s.setShowAnnualTop10Modal);
  const activePack = useNamePackStore((s) => s.activePack);

  const [mapMode, setMapMode] = useState<WorldMapMode>('compliance');
  const [sortKey, setSortKey] = useState<RegionSortKey>('demand');
  const [sortAsc, setSortAsc] = useState<boolean>(false);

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

  const activePlayerModels = useMemo(() => {
    if (!gameState) return [];
    return gameState.playerCompany.models.filter(
      (m) => m.status === 'active' || m.status === 'facelift'
    );
  }, [gameState]);

  const effectiveModelMap = useMemo(() => {
    const map = new Map<
      string,
      {
        regionalPrices: Record<string, number>;
        regionalSalesEnabled: Record<string, boolean>;
        grayAreaBypasses: Record<string, string[]>;
        pendingRegionToggles: Set<string>;
        pendingPrices: Set<string>;
        pendingBypasses: Set<string>;
      }
    >();

    for (const model of activePlayerModels) {
      const prices = { ...model.regionalPrices };
      const enabled = { ...model.regionalSalesEnabled };
      const bypasses: Record<string, string[]> = {};
      for (const [rId, list] of Object.entries(model.grayAreaBypasses)) {
        bypasses[rId] = [...list];
      }
      const pendingRegionToggles = new Set<string>();
      const pendingPrices = new Set<string>();
      const pendingBypasses = new Set<string>();

      for (const cmd of pendingCommands) {
        if (cmd.type === 'toggleModelRegion' && cmd.payload.modelId === model.id) {
          enabled[cmd.payload.regionId] = cmd.payload.enabled;
          pendingRegionToggles.add(cmd.payload.regionId);
        } else if (cmd.type === 'setModelPrice' && cmd.payload.modelId === model.id) {
          prices[cmd.payload.regionId] = cmd.payload.priceUsd;
          pendingPrices.add(cmd.payload.regionId);
        } else if (cmd.type === 'toggleGrayAreaBypass' && cmd.payload.modelId === model.id) {
          const cur = bypasses[cmd.payload.regionId] ?? [];
          if (cmd.payload.enabled) {
            if (!cur.includes(cmd.payload.regulationId)) {
              bypasses[cmd.payload.regionId] = [...cur, cmd.payload.regulationId];
            }
          } else {
            bypasses[cmd.payload.regionId] = cur.filter(
              (id) => id !== cmd.payload.regulationId
            );
          }
          pendingBypasses.add(`${cmd.payload.regionId}:${cmd.payload.regulationId}`);
        }
      }

      map.set(model.id, {
        regionalPrices: prices,
        regionalSalesEnabled: enabled,
        grayAreaBypasses: bypasses,
        pendingRegionToggles,
        pendingPrices,
        pendingBypasses,
      });
    }
    return map;
  }, [activePlayerModels, pendingCommands]);

  const regionEntries = useMemo(() => {
    if (!gameState) return [];

    const maxMarketSize = Math.max(
      1,
      ...STATIC_DATASET.regions.map(
        (r) => gameState.regionStates[r.id]?.totalMarketSizeUnits ?? 0
      )
    );

    return STATIC_DATASET.regions.map((region) => {
      const rState = gameState.regionStates[region.id];
      const macro = rState?.macro ?? region.anchors[0];
      const name = resolveRegionName(region.id, activePack, region.defaultName);
      const sharePct = Number(
        ((rState?.companyMarketShares[gameState.playerCompany.id] ?? 0) * 100).toFixed(1)
      );
      const dealerPct = Math.round(
        (gameState.playerCompany.dealerPresence[region.id] ?? 0) * 100
      );
      const dealerNet = getCompanyRegionDealership(
        gameState.playerCompany,
        region.id,
        STATIC_DATASET
      );
      const dealerTierLabel = DEALER_TIER_CONFIG[dealerNet.tier].shortLabel;
      const awarenessPct = Math.round(
        gameState.playerCompany.regionalBrandAwareness?.[region.id] ?? 0
      );
      const hasFactory = gameState.playerCompany.factories.some(
        (f) => f.regionId === region.id
      );

      // Compute regulatory traffic status across active models
      const enabledModels = activePlayerModels.filter((m) => {
        const eff = effectiveModelMap.get(m.id);
        return eff ? eff.regionalSalesEnabled[region.id] !== false : false;
      });
      const evalPool = enabledModels.length > 0 ? enabledModels : activePlayerModels;

      let complianceStatus: 'green' | 'yellow' | 'red' = 'green';
      let complianceLabel = 'Frei';
      if (evalPool.length > 0) {
        const hasBanned = evalPool.some(
          (m) => m.complianceByRegion[region.id]?.status === 'banned'
        );
        const hasPenalized = evalPool.some(
          (m) => m.complianceByRegion[region.id]?.status === 'penalized'
        );
        if (hasBanned) {
          complianceStatus = 'red';
          complianceLabel = 'Verbot';
        } else if (hasPenalized) {
          complianceStatus = 'yellow';
          complianceLabel = 'Strafsteuer';
        } else {
          complianceStatus = 'green';
          complianceLabel = enabledModels.length > 0 ? 'Zugelassen' : 'Konform';
        }
      } else {
        const hasActiveMandateOrPenalty = gameState.activeRegulations.some((ar) => {
          if (ar.status !== 'active') return false;
          const def = REGULATION_MAP.get(ar.regulationId);
          return (
            def &&
            def.regionIds.includes(region.id) &&
            (def.enforcementType === 'mandate' || def.enforcementType === 'penalty')
          );
        });
        if (hasActiveMandateOrPenalty) {
          complianceStatus = 'yellow';
          complianceLabel = 'Auflagen';
        }
      }

      const regionRegs = gameState.activeRegulations.filter((ar) =>
        REGULATION_MAP.get(ar.regulationId)?.regionIds.includes(region.id)
      );

      const stockTotal = Object.values(
        gameState.playerCompany.regionalInventory[region.id] ?? {}
      ).reduce((s, u) => s + u, 0);

      const demandScore = Math.round(
        ((rState?.totalMarketSizeUnits ?? 0) / maxMarketSize) * 100
      );

      return {
        region,
        rState,
        macro,
        name,
        sharePct,
        dealerPct,
        dealerNet,
        dealerTierLabel,
        awarenessPct,
        hasFactory,
        complianceStatus,
        complianceLabel,
        regionRegs,
        stockTotal,
        demandScore,
      };
    });
  }, [gameState, activePack, activePlayerModels, effectiveModelMap]);

  const mapEntries: WorldRegionMapEntry[] = useMemo(
    () =>
      regionEntries.map((e) => ({
        id: e.region.id,
        name: e.name,
        complianceStatus: e.complianceStatus,
        marketSharePct: e.sharePct,
        dealerPct: e.dealerPct,
        awarenessPct: e.awarenessPct,
        demandScore: e.demandScore,
        hasFactory: e.hasFactory,
      })),
    [regionEntries]
  );

  const sortedEntries = useMemo(() => {
    const severityRank = { red: 3, yellow: 2, green: 1 };
    const copy = [...regionEntries];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'demand':
          cmp =
            (a.rState?.totalMarketSizeUnits ?? 0) -
            (b.rState?.totalMarketSizeUnits ?? 0);
          break;
        case 'gdp':
          cmp = a.macro.gdpPerCapitaUsd - b.macro.gdpPerCapitaUsd;
          break;
        case 'share':
          cmp = a.sharePct - b.sharePct;
          break;
        case 'dealer':
          cmp = a.dealerPct - b.dealerPct;
          break;
        case 'compliance':
          cmp = severityRank[a.complianceStatus] - severityRank[b.complianceStatus];
          break;
        case 'name':
          cmp = a.name.localeCompare(b.name, 'de');
          break;
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [regionEntries, sortKey, sortAsc]);

  if (!gameState) return null;

  const { playerCompany } = gameState;
  const selectedEntry =
    regionEntries.find((e) => e.region.id === selectedRegionId) ?? null;

  const handleSortClick = (key: RegionSortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(key === 'name');
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Sub-Tab Switcher + Top 10 Button */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SegmentedTabs<MarketsSubTab>
            value={marketsSubTab}
            onChange={setMarketsSubTab}
            options={[
              { value: 'regions', label: 'Weltkarte' },
              { value: 'dealerships', label: 'Händlernetz & Garantie' },
              { value: 'models', label: 'Konkurrenz' },
            ]}
          />
        </div>
        {(gameState.annualTop10History?.length ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => setShowAnnualTop10Modal(true)}
            className="era-btn era-btn-secondary min-h-[44px] shrink-0 px-3 text-xs"
          >
            <Trophy className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Jahres-Top 10</span>
          </button>
        )}
      </div>

      {marketsSubTab === 'models' ? (
        <GlobalModelsCatalog />
      ) : marketsSubTab === 'dealerships' ? (
        <DealerNetworkPanel initialRegionId={selectedRegionId} />
      ) : (
        <>
          {/* Map Mode Switcher */}
          <SegmentedTabs<WorldMapMode>
            value={mapMode}
            onChange={setMapMode}
            size="sm"
            options={[
              { value: 'dealers', label: 'Händlernetz' },
              { value: 'awareness', label: 'Bekanntheit' },
              { value: 'compliance', label: 'Gesetze' },
              { value: 'share', label: 'Anteil' },
              { value: 'demand', label: 'Nachfrage' },
            ]}
          />

          {/* Interactive 14-Region World Map */}
          <WorldRegionsMap
            regions={mapEntries}
            mode={mapMode}
            selectedRegionId={selectedRegionId}
            onSelectRegion={(id) => setSelectedRegionId(id)}
          />

      {/* Sortable List of all 14 Regions */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
            Alle 14 Weltregionen
          </h2>
          <button
            type="button"
            onClick={() => setSortAsc((p) => !p)}
            className="era-btn era-btn-secondary px-3 py-1.5 text-xs"
            aria-label="Sortierreihenfolge umkehren"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            <span>{sortAsc ? 'Aufsteigend' : 'Absteigend'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {SORT_OPTIONS.map((opt) => {
            const active = sortKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => handleSortClick(opt.key)}
                className={`min-h-[44px] rounded-[var(--radius-control)] border px-3 py-1.5 font-ui text-xs font-semibold transition-colors ${
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          {sortedEntries.map((entry) => {
            const upcomingCount = entry.regionRegs.filter(
              (r) => r.status === 'announced'
            ).length;

            return (
              <EraCard
                key={entry.region.id}
                onClick={() => setSelectedRegionId(entry.region.id)}
                title={entry.name}
                subtitle={`${entry.region.currencyLabel} · Markt: ${formatNumber(
                  entry.rState?.totalMarketSizeUnits ?? 0
                )} Fzg/Q${entry.hasFactory ? ' · Eigenes Werk' : ''}`}
                headerRight={
                  <TrafficBadge
                    status={entry.complianceStatus}
                    label={entry.complianceLabel}
                    size="sm"
                  />
                }
              >
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5">
                    <div className="font-ui text-[10px] uppercase text-[var(--text-muted)]">
                      Kaufkraft
                    </div>
                    <div className="font-mono-num font-bold text-[var(--text-primary)]">
                      {formatCurrency(entry.macro.gdpPerCapitaUsd)}
                    </div>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5">
                    <div className="font-ui text-[10px] uppercase text-[var(--text-muted)]">
                      Straßen
                    </div>
                    <div className="font-mono-num font-bold text-[var(--text-primary)]">
                      {Math.round(entry.macro.roadQuality * 100)} %
                    </div>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5">
                    <div className="font-ui text-[10px] uppercase text-[var(--text-muted)]">
                      Händlernetz
                    </div>
                    <div className="font-mono-num font-bold text-[var(--text-primary)] truncate">
                      {entry.dealerTierLabel} ({entry.dealerPct}%)
                    </div>
                  </div>
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1.5">
                    <div className="font-ui text-[10px] uppercase text-[var(--text-muted)]">
                      Bekanntheit / Anteil
                    </div>
                    <div className="font-mono-num font-bold text-[var(--accent-text)]">
                      {entry.awarenessPct} % · {entry.sharePct.toFixed(1).replace('.', ',')} %
                    </div>
                  </div>
                </div>

                {(upcomingCount > 0 || entry.stockTotal > 0) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-ui text-[var(--text-muted)]">
                    {upcomingCount > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--status-yellow-text)]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {upcomingCount} angekündigte Regulierung(en)
                      </span>
                    ) : (
                      <span />
                    )}
                    {entry.stockTotal > 0 && (
                      <span className="font-mono-num">
                        Lagerbestand: {formatNumber(entry.stockTotal)} Stk
                      </span>
                    )}
                  </div>
                )}
              </EraCard>
            );
          })}
        </div>
      </div>

      {/* Regional Detail Bottom Sheet */}
      <BottomSheet
        open={Boolean(selectedEntry)}
        onOpenChange={(open) => {
          if (!open) setSelectedRegionId(null);
        }}
        title={selectedEntry?.name ?? 'Region'}
        subtitle={
          selectedEntry
            ? `${selectedEntry.region.currencyLabel} · ${
                selectedEntry.region.leftHandTraffic ? 'Linksverkehr' : 'Rechtsverkehr'
              } · ${formatNumber(selectedEntry.rState?.totalMarketSizeUnits ?? 0)} Fzg/Q`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedRegionId(null)}
            className="era-btn era-btn-primary w-full text-sm"
          >
            Fertig
          </button>
        }
      >
        {selectedEntry && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
              <img
                src={`${import.meta.env.BASE_URL}markets/${
                  selectedEntry.region.id === playerCompany.homeRegionId
                    ? gameState.date.year < 1914
                      ? 'showroom_1900s.webp'
                      : gameState.date.year < 1929
                        ? 'showroom_1920s.webp'
                        : 'showroom_1930s.webp'
                    : 'export_harbor.webp'
                }`}
                alt={
                  selectedEntry.region.id === playerCompany.homeRegionId
                    ? `Showroom ${selectedEntry.name}`
                    : `Export nach ${selectedEntry.name}`
                }
                loading="lazy"
                onError={(e) => {
                  const img = e.currentTarget;
                  const fallback = `${import.meta.env.BASE_URL}markets/showroom_1920s.webp`;
                  if (
                    selectedEntry.region.id === playerCompany.homeRegionId &&
                    img.src !== fallback &&
                    !img.src.endsWith('/markets/showroom_1920s.webp')
                  ) {
                    img.src = fallback;
                  } else {
                    img.style.display = 'none';
                  }
                }}
                className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
              />
            </div>

            {/* Macro Indicators */}
            <EraCard title="Makro-Kennzahlen" subtitle="Historisch interpolierte Quartalsdaten">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <StatPill
                  label="Bevölkerung"
                  value={`${selectedEntry.macro.populationM.toFixed(1).replace('.', ',')} Mio.`}
                  icon={<Users className="h-3 w-3" />}
                />
                <StatPill
                  label="BIP / Kopf"
                  value={formatCurrency(selectedEntry.macro.gdpPerCapitaUsd)}
                  tone="accent"
                />
                <StatPill
                  label="Motorisierung"
                  value={`${selectedEntry.macro.motorizationRate.toFixed(2).replace('.', ',')}/1k`}
                  icon={<Gauge className="h-3 w-3" />}
                />
                <StatPill
                  label="Straßenqualität"
                  value={`${Math.round(selectedEntry.macro.roadQuality * 100)} %`}
                />
                <StatPill
                  label="Spritpreis-Index"
                  value={`${Math.round(selectedEntry.macro.fuelPriceIndex * 100)}`}
                  icon={<Fuel className="h-3 w-3" />}
                />
                <StatPill
                  label="Importzoll"
                  value={`${Math.round(selectedEntry.macro.importTariffPct)} %`}
                  icon={<Percent className="h-3 w-3" />}
                />
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-ui">
                <span>
                  Händlernetz:{' '}
                  <strong className="font-mono-num">
                    {selectedEntry.dealerTierLabel} ({selectedEntry.dealerPct} %)
                  </strong>
                </span>
                <span>
                  Bekanntheit:{' '}
                  <strong className="font-mono-num">{selectedEntry.awarenessPct} %</strong>
                </span>
                <span>
                  Marktanteil:{' '}
                  <strong className="font-mono-num text-[var(--accent-text)]">
                    {selectedEntry.sharePct.toFixed(1).replace('.', ',')} %
                  </strong>
                </span>
                {selectedEntry.hasFactory && (
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--status-green-text)]">
                    <Factory className="h-3.5 w-3.5" /> Eigenes Werk
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setMarketsSubTab('dealerships');
                }}
                className="era-btn era-btn-secondary mt-2.5 w-full min-h-[42px] text-xs"
              >
                <Store className="h-4 w-4 text-[var(--accent-text)]" />
                <span>Händlernetz, Service & Regional-Kampagne verwalten</span>
              </button>

              {selectedEntry.rState &&
                Math.abs(selectedEntry.rState.effectiveDemandMultiplier - 1) > 0.01 && (
                  <div className="mt-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
                    Aktiver Event-Nachfragefaktor:{' '}
                    <strong className="font-mono-num">
                      {Math.round(selectedEntry.rState.effectiveDemandMultiplier * 100)} %
                    </strong>
                  </div>
                )}
            </EraCard>

            {/* Active & Announced Regulations in Region */}
            <EraCard
              title="Regulierungen & Gesetze"
              subtitle="Mandate, Strafsteuern und Sicherheitsratings in dieser Region"
            >
              {selectedEntry.regionRegs.length === 0 ? (
                <p className="font-ui text-xs text-[var(--text-muted)]">
                  Aktuell keine besonderen Zulassungsvorschriften oder Strafsteuern aktiv oder
                  angekündigt.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedEntry.regionRegs.map((regState) => {
                    const def = REGULATION_MAP.get(regState.regulationId);
                    if (!def) return null;
                    const typeLabel =
                      def.enforcementType === 'mandate'
                        ? 'Mandat (Verbot)'
                        : def.enforcementType === 'penalty'
                          ? 'Strafsteuer'
                          : 'Sicherheitsrating';

                    return (
                      <div
                        key={def.id}
                        className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                            {def.name}
                          </span>
                          <TrafficBadge
                            status={
                              regState.status === 'active'
                                ? def.enforcementType === 'mandate'
                                  ? 'red'
                                  : 'yellow'
                                : 'yellow'
                            }
                            label={
                              regState.status === 'active'
                                ? `Aktiv · ${typeLabel}`
                                : `In ${regState.quartersUntilEffective} Q · ${typeLabel}`
                            }
                            size="sm"
                          />
                        </div>
                        <p className="mt-1 font-ui text-xs text-[var(--text-secondary)]">
                          {def.description}
                        </p>
                        <div className="mt-1.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                          {def.requirement.requiredComplianceTags &&
                            `Pflicht-Ausstattung: ${def.requirement.requiredComplianceTags.join(', ')}`}
                          {def.requirement.maxDisplacementTaxFormula &&
                            `Grenzwert: ${def.requirement.maxDisplacementTaxFormula.threshold} RAC-PS (+$${def.requirement.maxDisplacementTaxFormula.penaltyPerPointUsd}/PS)`}
                          {def.requirement.minSafetyScore !== undefined &&
                            `Mindest-Sicherheitswert: ${def.requirement.minSafetyScore}`}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </EraCard>

            {/* Active Models: Pricing Slider, Live Margin, Purchasing Power Warning, Region Toggle, Gray-Area Switch */}
            <EraCard
              title="Aktive Modelle in dieser Region"
              subtitle="Vertrieb schalten, Preis & Marge optimieren, Grauzonen-Risiken abwägen"
            >
              {activePlayerModels.length === 0 ? (
                <p className="font-ui text-xs text-[var(--text-muted)]">
                  Noch kein serienreifes Modell vorhanden. Starten Sie eine Fahrzeugentwicklung im
                  Tab „Konstruktion“.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {activePlayerModels.map((model) => {
                    const regionId = selectedEntry.region.id;
                    const eff = effectiveModelMap.get(model.id);
                    const isEnabled = eff
                      ? eff.regionalSalesEnabled[regionId] !== false
                      : model.regionalSalesEnabled[regionId] !== false;
                    const priceUsd =
                      eff?.regionalPrices[regionId] ??
                      model.regionalPrices[regionId] ??
                      Math.round(model.unitCostUsd * 1.35);
                    const effBypassIds =
                      eff?.grayAreaBypasses[regionId] ??
                      model.grayAreaBypasses[regionId] ??
                      [];

                    const compliance = model.complianceByRegion[regionId];
                    const penaltyUsd =
                      compliance?.status === 'penalized' ? compliance.penaltyPerUnitUsd : 0;
                    const refPrice = computeModelRefPrice(
                      model,
                      selectedEntry.macro.gdpPerCapitaUsd
                    );
                    const overRatio = priceUsd / refPrice;

                    const marginUsd = priceUsd - model.unitCostUsd - penaltyUsd;
                    const marginPct = priceUsd > 0 ? (marginUsd / priceUsd) * 100 : 0;
                    const estTariff = selectedEntry.hasFactory
                      ? 0
                      : Math.round(
                          model.unitCostUsd * (selectedEntry.macro.importTariffPct / 100)
                        );
                    const stock =
                      playerCompany.regionalInventory[regionId]?.[model.id] ?? 0;
                    const invAge =
                      playerCompany.inventoryAgeQuarters[regionId]?.[model.id] ?? 0;

                    const sliderMin = Math.max(120, Math.round(model.unitCostUsd * 0.7));
                    const sliderMax = Math.max(
                      2500,
                      Math.round(refPrice * 2.4),
                      Math.round(model.unitCostUsd * 3.5),
                      priceUsd + 400
                    );

                    // Find active regulations in this region eligible for gray-area bypass
                    const grayAreaRegs = selectedEntry.regionRegs
                      .filter((ar) => ar.status === 'active')
                      .map((ar) => REGULATION_MAP.get(ar.regulationId))
                      .filter((def): def is NonNullable<typeof def> => {
                        if (!def || !def.grayAreaBypass) return false;
                        const isCurrentlyUnmet = compliance?.unmetRegulations.some(
                          (u) => u.regulationId === def.id && u.canGrayBypass
                        );
                        const isAlreadyBypassed =
                          (model.grayAreaBypasses[regionId] ?? []).includes(def.id) ||
                          effBypassIds.includes(def.id);
                        return Boolean(isCurrentlyUnmet || isAlreadyBypassed);
                      });

                    return (
                      <div
                        key={model.id}
                        className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-3 space-y-3"
                      >
                        {/* Header & Enable Toggle */}
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="font-ui text-sm font-bold text-[var(--text-primary)] truncate">
                              {model.name}
                            </div>
                            <div className="font-mono-num text-[11px] text-[var(--text-muted)]">
                              Kosten: {formatCurrency(model.unitCostUsd)} · ★{' '}
                              {(compliance?.effectiveSafetyStars ?? model.safetyStars).toFixed(1)}{' '}
                              · Lager: {stock} Stk ({invAge} Q)
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {compliance && (
                              <TrafficBadge
                                status={
                                  compliance.status === 'banned'
                                    ? 'red'
                                    : compliance.status === 'penalized'
                                      ? 'yellow'
                                      : 'green'
                                }
                                label={
                                  compliance.status === 'banned'
                                    ? 'Gesperrt'
                                    : compliance.status === 'penalized'
                                      ? `Strafe +$${penaltyUsd}`
                                      : 'Zugelassen'
                                }
                                size="sm"
                              />
                            )}
                          </div>
                        </div>

                        {/* Region Enable/Disable Switch */}
                        <button
                          type="button"
                          onClick={() => {
                            const nextEnabled = !isEnabled;
                            if (nextEnabled === (model.regionalSalesEnabled[regionId] !== false)) {
                              upsertCommand(
                                (c) =>
                                  c.type === 'toggleModelRegion' &&
                                  c.payload.modelId === model.id &&
                                  c.payload.regionId === regionId,
                                null
                              );
                            } else {
                              upsertCommand(
                                (c) =>
                                  c.type === 'toggleModelRegion' &&
                                  c.payload.modelId === model.id &&
                                  c.payload.regionId === regionId,
                                {
                                  type: 'toggleModelRegion',
                                  payload: {
                                    modelId: model.id,
                                    regionId,
                                    enabled: nextEnabled,
                                  },
                                }
                              );
                            }
                          }}
                          className="era-btn w-full justify-between text-xs"
                          style={
                            isEnabled
                              ? {
                                  backgroundColor: 'var(--status-green-bg)',
                                  borderColor: 'var(--status-green-border)',
                                  color: 'var(--status-green-text)',
                                  borderWidth: '1px',
                                }
                              : {
                                  backgroundColor: 'var(--bg-subtle)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-secondary)',
                                  borderWidth: '1px',
                                }
                          }
                        >
                          <span className="flex items-center gap-1.5">
                            <Store className="h-4 w-4" />
                            <span>
                              {isEnabled
                                ? 'Regionalvertrieb aktiv'
                                : 'Regionalvertrieb pausiert'}
                            </span>
                          </span>
                          <span className="font-mono-num font-bold">
                            {isEnabled ? 'EIN' : 'AUS'}
                          </span>
                        </button>

                        {/* Unmet Regulations Warning */}
                        {compliance && compliance.unmetRegulations.length > 0 && (
                          <div className="rounded-[var(--radius-control)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] px-2.5 py-2 font-ui text-[11px] text-[var(--status-red-text)] space-y-0.5">
                            {compliance.unmetRegulations.map((u) => (
                              <div key={u.regulationId}>• {u.detail}</div>
                            ))}
                          </div>
                        )}

                        {/* Price Slider + Live Margin + Purchasing Power Warning */}
                        <div className="space-y-2">
                          <SliderField
                            label="Verkaufspreis (Regional)"
                            value={priceUsd}
                            min={sliderMin}
                            max={sliderMax}
                            step={10}
                            formatValue={(v) => formatCurrency(v)}
                            leftLabel={formatCurrency(sliderMin)}
                            rightLabel={`Richtwert ${formatCurrency(refPrice)}`}
                            onChange={(nextPrice) => {
                              const basePrice = model.regionalPrices[regionId];
                              if (nextPrice === basePrice) {
                                upsertCommand(
                                  (c) =>
                                    c.type === 'setModelPrice' &&
                                    c.payload.modelId === model.id &&
                                    c.payload.regionId === regionId,
                                  null
                                );
                              } else {
                                upsertCommand(
                                  (c) =>
                                    c.type === 'setModelPrice' &&
                                    c.payload.modelId === model.id &&
                                    c.payload.regionId === regionId,
                                  {
                                    type: 'setModelPrice',
                                    payload: {
                                      modelId: model.id,
                                      regionId,
                                      priceUsd: nextPrice,
                                    },
                                  }
                                );
                              }
                            }}
                          />

                          {/* Live Margin Readout */}
                          <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs">
                            <div>
                              <div className="font-ui text-[10px] text-[var(--text-muted)]">
                                Live-Marge (nach Strafe)
                              </div>
                              <div
                                className="font-mono-num font-bold"
                                style={{
                                  color:
                                    marginUsd < 0
                                      ? 'var(--status-red-text)'
                                      : marginPct < 10
                                        ? 'var(--status-yellow-text)'
                                        : 'var(--status-green-text)',
                                }}
                              >
                                {formatCurrency(marginUsd, { signed: true })} ({marginPct.toFixed(0)}%)
                              </div>
                            </div>
                            <div>
                              <div className="font-ui text-[10px] text-[var(--text-muted)]">
                                {selectedEntry.hasFactory ? 'Lokale Fertigung' : 'Nach Export-Zoll'}
                              </div>
                              <div className="font-mono-num font-semibold text-[var(--text-primary)]">
                                {selectedEntry.hasFactory
                                  ? '0 $ Zoll'
                                  : `${formatCurrency(marginUsd - estTariff, { signed: true })} (-${formatCurrency(estTariff)})`}
                              </div>
                            </div>
                          </div>

                          {/* Purchasing Power Warning */}
                          {overRatio > 1.15 && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--status-red-border)] bg-[var(--status-red-bg)] px-2.5 py-2 font-ui text-xs text-[var(--status-red-text)]">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                              <span>
                                <strong>Kaufkraft-Warnung:</strong> Preis liegt{' '}
                                {Math.round((overRatio - 1) * 100)} % über dem regionalen
                                Segment-Richtwert ({formatCurrency(refPrice)}) — Nachfrage bricht
                                stark ein!
                              </span>
                            </div>
                          )}
                          {overRatio > 1.0 && overRatio <= 1.15 && (
                            <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-2.5 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                              <span>
                                Leicht über regionalem Kaufkraft-Richtwert (
                                {formatCurrency(refPrice)}).
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Risky Gray-Area Bypass Switch */}
                        {grayAreaRegs.length > 0 && (
                          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                            {grayAreaRegs.map((regDef) => {
                              const bypass = regDef.grayAreaBypass!;
                              const isBypassed = effBypassIds.includes(regDef.id);
                              const baseBypassed = (
                                model.grayAreaBypasses[regionId] ?? []
                              ).includes(regDef.id);
                              const isPending = eff?.pendingBypasses.has(
                                `${regionId}:${regDef.id}`
                              );

                              return (
                                <div
                                  key={regDef.id}
                                  className="rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] p-2.5 space-y-2"
                                >
                                  <div className="flex items-start gap-2">
                                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-yellow-text)]" />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-ui text-xs font-bold text-[var(--status-yellow-text)]">
                                        Grauzonen-Option: {regDef.name}
                                      </div>
                                      <p className="font-ui text-[11px] text-[var(--status-yellow-text)]">
                                        {bypass.label}
                                      </p>
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 text-[11px] font-ui text-[var(--status-yellow-text)]">
                                    <div>
                                      Aufdeckungs-Chance:{' '}
                                      <strong className="font-mono-num">
                                        {(bypass.quarterlyDetectionChance * 100)
                                          .toFixed(1)
                                          .replace('.', ',')}{' '}
                                        %/Q
                                      </strong>
                                    </div>
                                    <div>
                                      Skandalstrafe:{' '}
                                      <strong className="font-mono-num">
                                        {formatCurrency(bypass.scandalFineUsd)}
                                      </strong>
                                    </div>
                                    <div className="col-span-2">
                                      Folge bei Aufdeckung: Zwangsrückruf +{' '}
                                      <strong className="font-mono-num">
                                        {bypass.imagePenaltyReliability}
                                      </strong>{' '}
                                      Zuverlässigkeit
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextState = !isBypassed;
                                      if (nextState === baseBypassed) {
                                        upsertCommand(
                                          (c) =>
                                            c.type === 'toggleGrayAreaBypass' &&
                                            c.payload.modelId === model.id &&
                                            c.payload.regionId === regionId &&
                                            c.payload.regulationId === regDef.id,
                                          null
                                        );
                                      } else {
                                        upsertCommand(
                                          (c) =>
                                            c.type === 'toggleGrayAreaBypass' &&
                                            c.payload.modelId === model.id &&
                                            c.payload.regionId === regionId &&
                                            c.payload.regulationId === regDef.id,
                                          {
                                            type: 'toggleGrayAreaBypass',
                                            payload: {
                                              modelId: model.id,
                                              regionId,
                                              regulationId: regDef.id,
                                              enabled: nextState,
                                            },
                                          }
                                        );
                                      }
                                    }}
                                    className="era-btn w-full justify-between text-xs"
                                    style={
                                      isBypassed
                                        ? {
                                            backgroundColor: 'var(--status-red-bg)',
                                            borderColor: 'var(--status-red-border)',
                                            color: 'var(--status-red-text)',
                                            borderWidth: '1px',
                                          }
                                        : {
                                            backgroundColor: 'var(--bg-elevated)',
                                            borderColor: 'var(--border-primary)',
                                            color: 'var(--text-primary)',
                                            borderWidth: '1px',
                                          }
                                    }
                                  >
                                    <span className="flex items-center gap-1.5">
                                      {isBypassed ? (
                                        <ShieldAlert className="h-4 w-4" />
                                      ) : (
                                        <ShieldCheck className="h-4 w-4" />
                                      )}
                                      <span>
                                        {isBypassed
                                          ? 'Grauzonen-Bypass AKTIV (Riskant!)'
                                          : 'Grauzonen-Bypass aktivieren'}
                                      </span>
                                    </span>
                                    <span className="font-mono-num font-bold">
                                      {isPending
                                        ? 'Vorgemerkt'
                                        : isBypassed
                                          ? 'EIN'
                                          : 'AUS'}
                                    </span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </EraCard>

            {/* 4-Layer Regional Brand Image */}
            <EraCard
              title="4-Ebenen-Regionalimage"
              subtitle={`Markenwahrnehmung in ${selectedEntry.name}`}
            >
              {(() => {
                const regImg =
                  playerCompany.regionalImages[selectedEntry.region.id] ??
                  playerCompany.globalImage;
                return (
                  <div className="space-y-2.5">
                    {IMAGE_AXIS_LABELS.map(({ key, label }) => {
                      const val = Math.round(regImg[key] ?? 0);
                      return (
                        <div key={key}>
                          <div className="mb-1 flex items-center justify-between text-xs font-ui">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {label}
                            </span>
                            <span className="font-mono-num font-bold text-[var(--accent-text)]">
                              {val} / 100
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                            <div
                              className="h-full"
                              style={{
                                width: `${Math.min(100, Math.max(0, val))}%`,
                                backgroundColor: 'var(--accent-primary)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </EraCard>

            {/* Segment Demand Weights */}
            <EraCard
              title="Segment-Nachfragegewichte"
              subtitle="Käuferverteilung in diesem Markt"
            >
              <div className="space-y-2">
                {(Object.keys(SEGMENT_LABELS) as BuyerSegment[])
                  .map((seg) => ({
                    seg,
                    label: SEGMENT_LABELS[seg],
                    pct: Math.round(
                      (selectedEntry.region.segmentDemandWeights[seg] ?? 0) * 100
                    ),
                  }))
                  .sort((a, b) => b.pct - a.pct)
                  .map((item) => (
                    <div key={item.seg}>
                      <div className="mb-1 flex items-center justify-between text-xs font-ui">
                        <span className="text-[var(--text-primary)]">{item.label}</span>
                        <span className="font-mono-num font-bold text-[var(--text-secondary)]">
                          {item.pct} %
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.min(100, item.pct * 2.2)}%`,
                            backgroundColor: 'var(--accent-secondary)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            </EraCard>

            {/* Top AI Competitors (resolved via useNamePackStore) */}
            <EraCard
              title="Top-Wettbewerber vor Ort"
              subtitle="Marken aufgelöst über aktives Name-Pack"
            >
              {(() => {
                const regionId = selectedEntry.region.id;
                const shares = selectedEntry.rState?.companyMarketShares ?? {};
                const allCompanies = [playerCompany, ...gameState.aiCompanies];

                const rows = allCompanies
                  .map((comp) => {
                    const share = (shares[comp.id] ?? 0) * 100;
                    const activeInRegion = comp.models.filter(
                      (m) =>
                        m.status === 'active' &&
                        m.regionalSalesEnabled[regionId] !== false &&
                        m.complianceByRegion[regionId]?.status !== 'banned'
                    );
                    const mfr = MANUFACTURER_MAP.get(comp.id);
                    const displayName = comp.isPlayer
                      ? `${gameState.companyName} (Sie)`
                      : resolveManufacturerName(
                          comp.id,
                          activePack,
                          comp.name ?? mfr?.defaultName ?? comp.id
                        );
                    const shortName = comp.isPlayer
                      ? 'SIE'
                      : resolveManufacturerShortName(
                          comp.id,
                          activePack,
                          mfr?.shortName ?? comp.id.slice(0, 4).toUpperCase()
                        );
                    const color = comp.isPlayer
                      ? 'var(--accent-primary)'
                      : resolveManufacturerColor(
                          comp.id,
                          activePack,
                          mfr?.brandColor ?? '#334155'
                        );

                    const avgPrice =
                      activeInRegion.length > 0
                        ? Math.round(
                            activeInRegion.reduce(
                              (s, m) => s + (m.regionalPrices[regionId] ?? m.unitCostUsd),
                              0
                            ) / activeInRegion.length
                          )
                        : null;

                    return {
                      id: comp.id,
                      isPlayer: comp.isPlayer,
                      displayName,
                      shortName,
                      color,
                      share,
                      isHome: comp.homeRegionId === regionId,
                      activeModelCount: activeInRegion.length,
                      avgPrice,
                    };
                  })
                  .filter((r) => r.share > 0 || r.isHome || r.activeModelCount > 0)
                  .sort((a, b) => {
                    if (Math.abs(b.share - a.share) > 0.01) return b.share - a.share;
                    if (a.isHome !== b.isHome) return a.isHome ? -1 : 1;
                    return b.activeModelCount - a.activeModelCount;
                  })
                  .slice(0, 8);

                if (rows.length === 0) {
                  return (
                    <p className="font-ui text-xs text-[var(--text-muted)]">
                      Noch keine aktiven Wettbewerber in dieser Region vertreten.
                    </p>
                  );
                }

                return (
                  <div className="space-y-2">
                    {rows.map((row, idx) => (
                      <div
                        key={row.id}
                        className={`flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 ${
                          row.isPlayer
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-num text-xs font-bold text-[var(--text-muted)] w-4">
                            {idx + 1}.
                          </span>
                          <span
                            style={{ backgroundColor: row.color }}
                            className="inline-flex h-7 min-w-[40px] items-center justify-center rounded px-1.5 font-mono-num text-[10px] font-bold text-white shrink-0"
                          >
                            {row.shortName}
                          </span>
                          <div className="min-w-0">
                            <div className="font-ui text-xs font-bold text-[var(--text-primary)] truncate">
                              {row.displayName}
                            </div>
                            <div className="font-ui text-[10px] text-[var(--text-muted)]">
                              {row.isHome ? 'Heimatmarkt · ' : ''}
                              {row.activeModelCount} Modell(e)
                              {row.avgPrice ? ` · Ø ${formatCurrency(row.avgPrice)}` : ''}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                            {row.share.toFixed(1).replace('.', ',')} %
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </EraCard>
          </div>
        )}
      </BottomSheet>
        </>
      )}
    </div>
  );
};
