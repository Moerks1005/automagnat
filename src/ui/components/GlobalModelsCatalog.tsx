import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Car,
  Filter,
  Search,
  Star,
  TrendingUp,
} from 'lucide-react';
import {
  BODY_STYLE_MAP,
  MANUFACTURER_MAP,
  REGION_MAP,
  STATIC_DATASET,
  getEraForYear,
} from '../../data/index';
import {
  buildModelSalesDiagnostics,
  evaluateModelMediaReview,
} from '../../engine/modules/mediaReview';
import type { EraThemeId } from '../../engine/types/dataSchemas';
import type { CompanyState, VehicleModel } from '../../engine/types/gameState';
import {
  resolveManufacturerColor,
  resolveManufacturerShortName,
  resolveRegionName,
} from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { BottomSheet } from './BottomSheet';
import { MediaReviewBadge, MediaReviewCard } from './MediaReviewCard';
import { RadarChart } from './RadarChart';
import {
  EraCard,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from './UiPrimitives';
import { VehicleSilhouette } from './VehicleSilhouette';

type CatalogSortKey =
  | 'year_units'
  | 'quarter_units'
  | 'cumulative_units'
  | 'price_asc'
  | 'price_desc'
  | 'grade';

type PriceBracket = 'all' | 'under_600' | '600_1200' | '1200_2500' | 'over_2500';

interface CatalogModelItem {
  key: string;
  model: VehicleModel;
  company: CompanyState;
  companyName: string;
  companyColor: string;
  isPlayer: boolean;
  bodyStyleName: string;
  eraThemeId: EraThemeId;
  avgPriceUsd: number;
  quarterUnits: number;
  yearUnits: number;
  cumulativeUnits: number;
  mediaGrade: number | null;
}

export const GlobalModelsCatalog: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const activePack = useNamePackStore((s) => s.activePack);

  const [searchQuery, setSearchQuery] = useState('');
  const [bodyFilter, setBodyFilter] = useState<string>('all');
  const [makerFilter, setMakerFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'all'>('active');
  const [priceBracket, setPriceBracket] = useState<PriceBracket>('all');
  const [sortKey, setSortKey] = useState<CatalogSortKey>('year_units');

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [comparePlayerModelId, setComparePlayerModelId] = useState<string>('none');

  const catalogItems = useMemo<CatalogModelItem[]>(() => {
    if (!gameState) return [];
    const companies: CompanyState[] = [
      gameState.playerCompany,
      ...gameState.aiCompanies,
    ];
    const list: CatalogModelItem[] = [];

    for (const company of companies) {
      const mfrDef = MANUFACTURER_MAP.get(company.id);
      const companyName = company.isPlayer
        ? gameState.companyName
        : resolveManufacturerShortName(
            company.id,
            activePack,
            company.name ?? mfrDef?.shortName ?? company.id
          );
      const companyColor = company.isPlayer
        ? '#1E40AF'
        : resolveManufacturerColor(company.id, activePack, mfrDef?.brandColor ?? '#6B7280');

      for (const model of company.models) {
        if (model.status === 'in_rd') continue;
        const body = BODY_STYLE_MAP.get(model.bodyStyleId);
        const enabledPrices = Object.entries(model.regionalPrices)
          .filter(([rId]) => model.regionalSalesEnabled[rId] !== false)
          .map(([, p]) => p);
        const priceList =
          enabledPrices.length > 0 ? enabledPrices : Object.values(model.regionalPrices);
        const avgPriceUsd =
          priceList.length > 0
            ? Math.round(priceList.reduce((s, p) => s + p, 0) / priceList.length)
            : Math.round(model.unitCostUsd * 1.3);
        const era = getEraForYear(model.launchedYear ?? gameState.date.year);

        list.push({
          key: `${company.id}:${model.id}`,
          model,
          company,
          companyName,
          companyColor,
          isPlayer: company.isPlayer,
          bodyStyleName: body?.name ?? model.bodyStyleId,
          eraThemeId: era.themeId,
          avgPriceUsd,
          quarterUnits: model.lastQuarterUnitsSold,
          yearUnits: model.currentYearUnitsSold ?? model.lastQuarterUnitsSold,
          cumulativeUnits: model.cumulativeUnitsSold,
          mediaGrade: model.mediaReview?.overallGrade ?? null,
        });
      }
    }

    return list;
  }, [gameState, activePack]);

  const manufacturerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of catalogItems) {
      if (!item.isPlayer && !map.has(item.company.id)) {
        map.set(item.company.id, item.companyName);
      }
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1], 'de'));
  }, [catalogItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const res = catalogItems.filter((item) => {
      if (statusFilter === 'active' && item.model.status === 'discontinued') {
        return false;
      }
      if (bodyFilter !== 'all' && item.model.bodyStyleId !== bodyFilter) {
        return false;
      }
      if (makerFilter === 'player' && !item.isPlayer) return false;
      if (makerFilter !== 'all' && makerFilter !== 'player' && item.company.id !== makerFilter) {
        return false;
      }
      if (priceBracket === 'under_600' && item.avgPriceUsd >= 600) return false;
      if (priceBracket === '600_1200' && (item.avgPriceUsd < 600 || item.avgPriceUsd > 1200)) {
        return false;
      }
      if (priceBracket === '1200_2500' && (item.avgPriceUsd <= 1200 || item.avgPriceUsd > 2500)) {
        return false;
      }
      if (priceBracket === 'over_2500' && item.avgPriceUsd <= 2500) return false;
      if (q) {
        const hay = `${item.model.name} ${item.companyName} ${item.bodyStyleName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    res.sort((a, b) => {
      switch (sortKey) {
        case 'year_units':
          return b.yearUnits - a.yearUnits || b.cumulativeUnits - a.cumulativeUnits;
        case 'quarter_units':
          return b.quarterUnits - a.quarterUnits || b.yearUnits - a.yearUnits;
        case 'cumulative_units':
          return b.cumulativeUnits - a.cumulativeUnits;
        case 'price_asc':
          return a.avgPriceUsd - b.avgPriceUsd;
        case 'price_desc':
          return b.avgPriceUsd - a.avgPriceUsd;
        case 'grade': {
          const ga = a.mediaGrade ?? 99;
          const gb = b.mediaGrade ?? 99;
          return ga - gb;
        }
      }
    });

    return res;
  }, [catalogItems, statusFilter, bodyFilter, makerFilter, priceBracket, searchQuery, sortKey]);

  if (!gameState) return null;

  const playerModelsForCompare = gameState.playerCompany.models.filter(
    (m) => m.status !== 'in_rd'
  );
  const selectedItem = catalogItems.find((i) => i.key === selectedKey) ?? null;

  const openDetail = (item: CatalogModelItem) => {
    setSelectedKey(item.key);
    if (item.isPlayer) {
      setComparePlayerModelId('none');
    } else {
      const sameBody = playerModelsForCompare.find(
        (m) => m.bodyStyleId === item.model.bodyStyleId && m.status !== 'discontinued'
      );
      const fallback = sameBody ?? playerModelsForCompare[0];
      setComparePlayerModelId(fallback ? fallback.id : 'none');
    }
  };

  const compareModel =
    comparePlayerModelId !== 'none'
      ? playerModelsForCompare.find((m) => m.id === comparePlayerModelId)
      : undefined;

  const totalCatalogQuarterUnits = filteredItems.reduce((s, i) => s + i.quarterUnits, 0);
  const totalCatalogYearUnits = filteredItems.reduce((s, i) => s + i.yearUnits, 0);

  return (
    <div className="space-y-4">
      {/* Filter & Search Bar */}
      <EraCard
        title="Weltweiter Modell- & Konkurrenzvergleich"
        subtitle="Alle angebotenen Fahrzeuge der Konkurrenz und Ihres Konzerns im Überblick"
        headerRight={
          <span className="font-mono-num rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-bold text-[var(--text-primary)]">
            {filteredItems.length} Modelle
          </span>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <StatPill
              label="Jahresabsatz (Auswahl)"
              value={formatNumber(totalCatalogYearUnits)}
              icon={<TrendingUp className="h-3 w-3" />}
            />
            <StatPill
              label="Letztes Quartal (Auswahl)"
              value={formatNumber(totalCatalogQuarterUnits)}
              icon={<Car className="h-3 w-3" />}
            />
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Modell oder Hersteller suchen..."
              className="font-ui min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="font-ui flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <Filter className="h-3 w-3" /> Karosserieform
              </span>
              <select
                value={bodyFilter}
                onChange={(e) => setBodyFilter(e.target.value)}
                className="font-ui min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="all">Alle Formen</option>
                {STATIC_DATASET.bodyStyles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-ui block text-[11px] font-semibold text-[var(--text-muted)]">
                Hersteller
              </span>
              <select
                value={makerFilter}
                onChange={(e) => setMakerFilter(e.target.value)}
                className="font-ui min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="all">Alle Hersteller</option>
                <option value="player">★ Nur eigene Modelle</option>
                {manufacturerOptions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-ui block text-[11px] font-semibold text-[var(--text-muted)]">
                Preisklasse
              </span>
              <select
                value={priceBracket}
                onChange={(e) => setPriceBracket(e.target.value as PriceBracket)}
                className="font-ui min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="all">Alle Preise</option>
                <option value="under_600">Bis $600</option>
                <option value="600_1200">$600 – $1.200</option>
                <option value="1200_2500">$1.200 – $2.500</option>
                <option value="over_2500">Über $2.500</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-ui block text-[11px] font-semibold text-[var(--text-muted)]">
                Status
              </span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'active' | 'all')}
                className="font-ui min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="active">Nur aktive Modelle</option>
                <option value="all">Inkl. eingestellte</option>
              </select>
            </label>

            <label className="col-span-2 space-y-1 sm:col-span-2">
              <span className="font-ui flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)]">
                <ArrowUpDown className="h-3 w-3" /> Sortierung
              </span>
              <select
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as CatalogSortKey)}
                className="font-ui min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              >
                <option value="year_units">Meistverkauft (Laufendes Jahr)</option>
                <option value="quarter_units">Meistverkauft (Letztes Quartal)</option>
                <option value="cumulative_units">Meistverkauft (Gesamt seit Start)</option>
                <option value="grade">Beste Fachpresse-Note</option>
                <option value="price_asc">Preis (aufsteigend)</option>
                <option value="price_desc">Preis (absteigend)</option>
              </select>
            </label>
          </div>
        </div>
      </EraCard>

      {/* Catalog List */}
      {filteredItems.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center font-ui text-sm text-[var(--text-muted)]">
          Keine Fahrzeuge passend zu den gewählten Filtern gefunden.
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item, idx) => (
            <button
              key={item.key}
              type="button"
              onClick={() => openDetail(item)}
              style={{
                borderColor: item.isPlayer ? 'var(--accent-primary)' : undefined,
                backgroundColor: item.isPlayer ? 'var(--accent-soft)' : undefined,
              }}
              className="era-card flex w-full items-center gap-3 p-3 text-left transition-transform active:scale-[0.99] cursor-pointer"
            >
              <div className="w-24 shrink-0 sm:w-28">
                <VehicleSilhouette
                  bodyStyleId={item.model.bodyStyleId}
                  eraThemeId={item.eraThemeId}
                  bodyMaterial={item.model.bodyMaterial}
                  visualVariantIndex={item.model.visualVariantIndex}
                  compact
                />
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="font-mono-num text-[11px] font-bold text-[var(--text-muted)]">
                      #{idx + 1}
                    </span>
                    <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                      {item.model.name}
                    </span>
                    {item.model.variantLabel && (
                      <span className="font-ui shrink-0 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                        {item.model.variantLabel}
                      </span>
                    )}
                  </div>

                  <MediaReviewBadge
                    review={item.model.mediaReview}
                    grade={item.mediaGrade}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-ui">
                  <span
                    className="inline-flex items-center gap-1 font-semibold"
                    style={{ color: item.isPlayer ? 'var(--accent-text)' : 'var(--text-secondary)' }}
                  >
                    <span
                      className="inline-block h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.companyColor }}
                    />
                    {item.companyName}
                    {item.isPlayer && ' (Sie)'}
                  </span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="text-[var(--text-muted)]">{item.bodyStyleName}</span>
                  {item.model.status === 'discontinued' && (
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
                      Eingestellt
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 pt-1 text-[11px] font-mono-num">
                  <div>
                    <span className="block font-ui text-[10px] text-[var(--text-muted)]">
                      Jahr
                    </span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatNumber(item.yearUnits)} Stück
                    </span>
                  </div>
                  <div>
                    <span className="block font-ui text-[10px] text-[var(--text-muted)]">
                      Quartal
                    </span>
                    <span className="font-semibold text-[var(--text-secondary)]">
                      {formatNumber(item.quarterUnits)} Stück
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block font-ui text-[10px] text-[var(--text-muted)]">
                      Ø Preis
                    </span>
                    <span className="font-bold text-[var(--text-primary)]">
                      {formatCurrency(item.avgPriceUsd)}
                    </span>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Detail & Comparison Modal */}
      <BottomSheet
        open={Boolean(selectedItem)}
        onOpenChange={(open) => {
          if (!open) setSelectedKey(null);
        }}
        title={selectedItem ? selectedItem.model.name : ''}
        subtitle={
          selectedItem
            ? `${selectedItem.companyName} · ${selectedItem.bodyStyleName} · Baujahr ${
                selectedItem.model.launchedYear ?? gameState.date.year
              }`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setSelectedKey(null)}
            className="era-btn era-btn-primary w-full min-h-[48px] text-sm"
          >
            Schließen
          </button>
        }
      >
        {selectedItem && (
          <div className="space-y-4">
            <VehicleSilhouette
              bodyStyleId={selectedItem.model.bodyStyleId}
              eraThemeId={selectedItem.eraThemeId}
              bodyMaterial={selectedItem.model.bodyMaterial}
              visualVariantIndex={selectedItem.model.visualVariantIndex}
            />

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <StatPill
                label="Jahr"
                value={`${formatNumber(selectedItem.yearUnits)} Stück`}
                tone={selectedItem.yearUnits > 0 ? 'accent' : 'default'}
              />
              <StatPill
                label="Gesamt"
                value={`${formatNumber(selectedItem.cumulativeUnits)} Stück`}
              />
              <StatPill
                label="Ø Listenpreis"
                value={formatCurrency(selectedItem.avgPriceUsd)}
              />
              <StatPill
                label="Sicherheit"
                value={`${selectedItem.model.safetyStars.toFixed(1).replace('.', ',')} ★`}
                icon={<Star className="h-3 w-3" />}
              />
            </div>

            {/* Radar Comparison */}
            <EraCard
              title="Leistungsvergleich"
              subtitle={
                compareModel
                  ? `Vergleich gegen Ihr Modell „${compareModel.name}“`
                  : 'Technische Fahreigenschaften im Überblick'
              }
            >
              <div className="space-y-3">
                {playerModelsForCompare.length > 0 && (
                  <label className="flex flex-col gap-1">
                    <span className="font-ui text-xs font-semibold text-[var(--text-secondary)]">
                      Mit eigenem Modell vergleichen:
                    </span>
                    <select
                      value={comparePlayerModelId}
                      onChange={(e) => setComparePlayerModelId(e.target.value)}
                      className="font-ui min-h-[42px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
                    >
                      <option value="none">Kein Vergleichsmodell</option>
                      {playerModelsForCompare
                        .filter((pm) => !(selectedItem.isPlayer && pm.id === selectedItem.model.id))
                        .map((pm) => (
                          <option key={pm.id} value={pm.id}>
                            {pm.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}

                <div className="flex flex-col items-center">
                  <RadarChart
                    attributes={selectedItem.model.attributes}
                    referenceAttributes={compareModel?.attributes}
                    size={220}
                  />
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-[11px] font-ui text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: 'var(--accent-primary)' }}
                      />
                      {selectedItem.model.name}
                    </span>
                    {compareModel && (
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block h-2.5 w-2.5 rounded-full border border-dashed border-[var(--text-muted)]" />
                        {compareModel.name} (Vergleich)
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </EraCard>

            {/* Availability in Regions */}
            <EraCard title="Aktive Absatzmärkte & Preise">
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {STATIC_DATASET.regions
                  .filter((r) => selectedItem.model.regionalSalesEnabled[r.id] !== false)
                  .map((r) => {
                    const price = selectedItem.model.regionalPrices[r.id] ?? selectedItem.avgPriceUsd;
                    const comp = selectedItem.model.complianceByRegion[r.id];
                    const name = resolveRegionName(r.id, activePack, REGION_MAP.get(r.id)?.defaultName ?? r.defaultName);
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="font-ui truncate text-[var(--text-primary)]">{name}</span>
                          {comp?.status === 'banned' && <TrafficBadge status="red" label="Gesperrt" />}
                        </div>
                        <span className="font-mono-num shrink-0 font-bold text-[var(--text-primary)]">
                          {formatCurrency(price)}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </EraCard>

            {/* Press Review */}
            <MediaReviewCard
              review={
                selectedItem.model.mediaReview ??
                evaluateModelMediaReview(selectedItem.model, selectedItem.company, {
                  year: gameState.date.year,
                  quarter: gameState.date.quarter,
                  era: getEraForYear(gameState.date.year),
                  homeMacro: gameState.regionStates[selectedItem.company.homeRegionId]?.macro,
                  dataset: STATIC_DATASET,
                })
              }
              modelName={selectedItem.model.name}
              diagnostics={
                selectedItem.isPlayer
                  ? buildModelSalesDiagnostics(
                      selectedItem.model,
                      selectedItem.company,
                      gameState,
                      STATIC_DATASET
                    )
                  : undefined
              }
            />
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
