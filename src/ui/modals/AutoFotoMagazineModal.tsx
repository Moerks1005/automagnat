import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Newspaper,
  Scale,
  Star,
  Trophy,
} from 'lucide-react';
import { BODY_STYLE_MAP, MANUFACTURER_MAP, getEraForYear } from '../../data/index';
import {
  AUTO_FOTO_PUBLICATION_NAME,
  getAutoFotoTagline,
} from '../../engine/modules/mediaReview';
import type { BuyerSegment, EraThemeId } from '../../engine/types/dataSchemas';
import type {
  CompanyState,
  MagazineArticleEntry,
  VehicleModel,
} from '../../engine/types/gameState';
import { resolveManufacturerShortName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { type AutoFotoSection, useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import {
  MediaReviewBadge,
  MediaReviewCard,
  formatGermanGrade,
  getGradeStyle,
} from '../components/MediaReviewCard';
import { RaceReportCard } from '../components/RaceReportCard';
import { SegmentedTabs, StatPill, formatCurrency, formatNumber } from '../components/UiPrimitives';
import { VehicleSilhouette } from '../components/VehicleSilhouette';

const SEGMENT_FILTER_LABELS: Record<BuyerSegment | 'all', string> = {
  all: 'Alle Klassen',
  economy: 'Klein/Spar',
  family: 'Familie',
  executive: 'Mittelklasse',
  luxury: 'Luxus',
  sport: 'Sport',
  utility: 'Nutzfzg.',
};

const SUBGRADE_COMPARE_ROWS: Array<{
  key: keyof NonNullable<VehicleModel['mediaReview']>['subGrades'];
  label: string;
}> = [
  { key: 'powertrain', label: 'Antrieb' },
  { key: 'comfortStyle', label: 'Komfort & Stil' },
  { key: 'quality', label: 'Qualität' },
  { key: 'safetyTech', label: 'Sicherheit' },
  { key: 'valueForMoney', label: 'Preis/Leistung' },
];

export const AutoFotoMagazineModal: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const showAutoFotoModal = useUiStore((s) => s.showAutoFotoModal);
  const autoFotoInitialSection = useUiStore((s) => s.autoFotoInitialSection);
  const setShowAutoFotoModal = useUiStore((s) => s.setShowAutoFotoModal);
  const markMagazineRead = useUiStore((s) => s.markMagazineRead);
  const activePack = useNamePackStore((s) => s.activePack);

  const [section, setSection] = useState<AutoFotoSection>(autoFotoInitialSection);
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'player' | 'ai'>('all');
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(null);
  const [awardYear, setAwardYear] = useState<number | null>(null);
  const [rankingSegment, setRankingSegment] = useState<BuyerSegment | 'all'>('all');
  const [compareSlotA, setCompareSlotA] = useState<string>('');
  const [compareSlotB, setCompareSlotB] = useState<string>('');
  const [compareSlotC, setCompareSlotC] = useState<string>('none');

  useEffect(() => {
    if (showAutoFotoModal) {
      setSection(autoFotoInitialSection);
      if (gameState) {
        markMagazineRead(gameState.date.totalQuartersElapsed);
      }
    }
  }, [showAutoFotoModal, autoFotoInitialSection, gameState, markMagazineRead]);

  const activeCatalog = useMemo(() => {
    if (!gameState) return [];
    const items: Array<{
      key: string;
      model: VehicleModel;
      company: CompanyState;
      companyName: string;
      bodyName: string;
      primarySegment: BuyerSegment;
      eraThemeId: EraThemeId;
      avgPriceUsd: number;
    }> = [];
    for (const company of [gameState.playerCompany, ...gameState.aiCompanies]) {
      const mfr = MANUFACTURER_MAP.get(company.id);
      const companyName = company.isPlayer
        ? gameState.companyName
        : resolveManufacturerShortName(
            company.id,
            activePack,
            company.name ?? mfr?.shortName ?? company.id
          );
      for (const model of company.models) {
        if (model.status === 'in_rd' || !model.mediaReview) continue;
        const body = BODY_STYLE_MAP.get(model.bodyStyleId);
        const prices = Object.entries(model.regionalPrices)
          .filter(([rId]) => model.regionalSalesEnabled[rId] !== false)
          .map(([, p]) => p);
        const pool = prices.length > 0 ? prices : Object.values(model.regionalPrices);
        const avgPriceUsd =
          pool.length > 0
            ? Math.round(pool.reduce((s, p) => s + p, 0) / pool.length)
            : Math.round(model.unitCostUsd * 1.35);
        const era = getEraForYear(model.launchedYear ?? gameState.date.year);
        items.push({
          key: `${company.id}:${model.id}`,
          model,
          company,
          companyName,
          bodyName: body?.name ?? model.bodyStyleId,
          primarySegment: body?.targetSegments[0] ?? 'family',
          eraThemeId: era.themeId,
          avgPriceUsd,
        });
      }
    }
    return items.sort(
      (a, b) =>
        (a.model.mediaReview?.overallGrade ?? 6) - (b.model.mediaReview?.overallGrade ?? 6)
    );
  }, [gameState, activePack]);

  useEffect(() => {
    if (activeCatalog.length >= 2 && !compareSlotA && !compareSlotB) {
      const playerFirst = activeCatalog.find((i) => i.company.isPlayer);
      const aiFirst = activeCatalog.find((i) => !i.company.isPlayer);
      setCompareSlotA((playerFirst ?? activeCatalog[0]).key);
      setCompareSlotB((aiFirst ?? activeCatalog[1]).key);
    }
  }, [activeCatalog, compareSlotA, compareSlotB]);

  if (!gameState || !showAutoFotoModal) return null;

  const magazine = gameState.magazine ?? {
    articles: [],
    comparisonTests: [],
    annualAwards: [],
  };

  const filteredArticles: MagazineArticleEntry[] = magazine.articles.filter((art) => {
    if (ownerFilter === 'player') return art.isPlayer;
    if (ownerFilter === 'ai') return !art.isPlayer;
    return true;
  });

  const selectedAwards =
    magazine.annualAwards.find((a) => a.year === awardYear) ?? magazine.annualAwards[0] ?? null;

  const rankedList = activeCatalog.filter((item) =>
    rankingSegment === 'all' ? true : item.primarySegment === rankingSegment
  );

  const customCompareItems = [compareSlotA, compareSlotB, compareSlotC]
    .filter((k) => k && k !== 'none')
    .map((k) => activeCatalog.find((i) => i.key === k))
    .filter((i): i is NonNullable<typeof i> => Boolean(i));

  return (
    <BottomSheet
      open={true}
      onOpenChange={setShowAutoFotoModal}
      title={`${AUTO_FOTO_PUBLICATION_NAME} · Ausgabe ${gameState.date.year} Q${gameState.date.quarter}`}
      subtitle={getAutoFotoTagline(gameState.date.year)}
      footer={
        <button
          type="button"
          onClick={() => setShowAutoFotoModal(false)}
          className="era-btn era-btn-primary w-full min-h-[46px]"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>Magazin schließen</span>
        </button>
      }
    >
      <div className="space-y-3.5">
        {/* Historic Newspaper Masthead Banner */}
        <div
          style={{
            backgroundColor: '#F3ECE0',
            borderColor: '#2B241E',
            color: '#1F1A15',
          }}
          className="overflow-hidden rounded-[var(--radius-control)] border-2 text-center shadow-xs"
        >
          <div className="px-3 py-2.5">
            <div className="flex items-center justify-center gap-2 font-mono-num text-[10px] font-bold uppercase tracking-widest opacity-75">
              <Camera className="h-3.5 w-3.5" />
              <span>Unabhängige Testredaktion · Seit 1900</span>
            </div>
            <div className="font-display text-2xl font-black tracking-tight uppercase">
              {AUTO_FOTO_PUBLICATION_NAME}
            </div>
            <div className="font-ui text-[10px] italic opacity-80">
              {getAutoFotoTagline(gameState.date.year)}
            </div>
          </div>
          <div className="border-t border-[#2B241E]/25 bg-[#F5EFE4]">
            <img
              src={`${import.meta.env.BASE_URL}magazine/${
                gameState.date.year < 1914
                  ? 'cover_1900s.webp'
                  : gameState.date.year < 1929
                    ? 'cover_1920s.webp'
                    : 'cover_1930s.webp'
              }`}
              alt={`${AUTO_FOTO_PUBLICATION_NAME} Titelbild ${gameState.date.year}`}
              loading="lazy"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="mx-auto block h-auto max-h-56 w-full object-contain sm:max-h-64"
            />
          </div>
        </div>

        {/* Navigation Sections */}
        <SegmentedTabs<AutoFotoSection>
          size="sm"
          value={section}
          onChange={setSection}
          options={[
            { value: 'tests', label: 'Einzeltests', badge: magazine.articles.length },
            {
              value: 'comparisons',
              label: 'Vergleiche',
              badge: magazine.comparisonTests.length,
            },
            {
              value: 'awards',
              label: 'Jahrespreise',
              badge: magazine.annualAwards.length || undefined,
            },
            { value: 'rankings', label: 'Bestenliste' },
            { value: 'races', label: 'Rennen' },
          ]}
        />

        {/* ==================== 1. EINZELTESTS ==================== */}
        {section === 'tests' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'Alle Berichte' },
                  { id: 'player', label: 'Eigene Modelle' },
                  { id: 'ai', label: 'Konkurrenz' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setOwnerFilter(opt.id)}
                  className={`min-h-[38px] rounded-[var(--radius-control)] border px-2 text-xs font-ui font-semibold cursor-pointer ${
                    ownerFilter === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {filteredArticles.length === 0 ? (
              <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border-subtle)] p-4 text-center font-ui text-xs text-[var(--text-muted)]">
                Noch keine Testberichte in dieser Kategorie erschienen.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredArticles.map((art) => {
                  const isOpen = expandedArticleId === art.id;
                  const bodyName = BODY_STYLE_MAP.get(art.bodyStyleId)?.name ?? art.bodyStyleId;
                  return (
                    <article
                      key={art.id}
                      style={
                        art.isPlayer
                          ? { borderColor: 'var(--accent-primary)' }
                          : undefined
                      }
                      className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="w-20 shrink-0">
                          <VehicleSilhouette
                            bodyStyleId={art.bodyStyleId}
                            eraThemeId={art.eraThemeId}
                            visualVariantIndex={art.visualVariantIndex}
                            compact
                          />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-mono-num text-[10px] font-bold text-[var(--text-muted)]">
                              {art.year} Q{art.quarter} · {art.companyName}
                              {art.isPlayer ? ' (Ihr Konzern)' : ''}
                            </span>
                            <MediaReviewBadge review={art.review} />
                          </div>
                          <h4 className="font-display text-sm font-bold leading-snug text-[var(--text-primary)]">
                            {art.headline}
                          </h4>
                          <div className="font-ui text-[11px] text-[var(--text-secondary)]">
                            {bodyName} · Ø {formatCurrency(art.avgPriceUsd)}
                            {art.isFacelift ? ' · Facelift-Test' : ''}
                          </div>
                        </div>
                      </div>

                      {art.review.outlierHighlight && (
                        <div
                          style={{
                            backgroundColor: 'var(--status-yellow-bg)',
                            borderColor: 'var(--status-yellow-border)',
                            color: 'var(--status-yellow-text)',
                          }}
                          className="rounded border px-2 py-1 text-[10px] font-ui font-semibold"
                        >
                          ★ {art.review.outlierHighlight}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedArticleId(isOpen ? null : art.id)}
                        className="flex min-h-[38px] w-full items-center justify-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-xs font-ui font-semibold text-[var(--text-primary)] cursor-pointer"
                      >
                        <Newspaper className="h-3.5 w-3.5" />
                        <span>{isOpen ? 'Testbericht einklappen' : 'Vollständigen Test lesen'}</span>
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      {isOpen && (
                        <MediaReviewCard
                          review={art.review}
                          modelName={art.modelName}
                          compact
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== 2. VERGLEICHSTESTS & DIREKTVERGLEICH ==================== */}
        {section === 'comparisons' && (
          <div className="space-y-4">
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[#F5EFE4]">
              <img
                src={`${import.meta.env.BASE_URL}magazine/banner_comparison.webp`}
                alt="Auto Foto Vergleichstests"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
              />
            </div>

            {/* Interactive Custom Head-to-Head Comparison */}
            <div className="rounded-[var(--radius-card)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 font-display text-sm font-bold text-[var(--text-primary)]">
                <Scale className="h-4 w-4 text-[var(--accent-text)]" />
                <span>Eigenen Direktvergleich zusammenstellen</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                {[
                  { label: 'Fahrzeug A', val: compareSlotA, set: setCompareSlotA, allowNone: false },
                  { label: 'Fahrzeug B', val: compareSlotB, set: setCompareSlotB, allowNone: false },
                  { label: 'Fahrzeug C', val: compareSlotC, set: setCompareSlotC, allowNone: true },
                ].map((slot) => (
                  <label key={slot.label} className="block text-[10px] font-ui font-semibold text-[var(--text-secondary)]">
                    {slot.label}
                    <select
                      value={slot.val}
                      onChange={(e) => slot.set(e.target.value)}
                      className="mt-0.5 min-h-[38px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[11px] font-ui text-[var(--text-primary)]"
                    >
                      {slot.allowNone && <option value="none">— Optional —</option>}
                      {activeCatalog.map((item) => (
                        <option key={item.key} value={item.key}>
                          {item.companyName}: {item.model.name} (
                          {formatGermanGrade(item.model.mediaReview?.overallGrade ?? 3)})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              {customCompareItems.length >= 2 && (
                <div className="overflow-x-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-ui">
                      <tr>
                        <th className="p-2 font-semibold text-[var(--text-muted)]">Kriterium</th>
                        {customCompareItems.map((it) => (
                          <th key={it.key} className="p-2 font-bold text-[var(--text-primary)]">
                            <div className="truncate max-w-[110px]">{it.model.name}</div>
                            <div className="font-normal text-[10px] text-[var(--text-muted)] truncate max-w-[110px]">
                              {it.companyName}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] font-mono-num">
                      <tr>
                        <td className="p-2 font-ui font-bold text-[var(--text-primary)]">Gesamtnote</td>
                        {customCompareItems.map((it) => {
                          const g = it.model.mediaReview?.overallGrade ?? 3;
                          const st = getGradeStyle(g);
                          return (
                            <td key={it.key} className="p-2 font-black" style={{ color: st.text }}>
                              {formatGermanGrade(g)}
                            </td>
                          );
                        })}
                      </tr>
                      {SUBGRADE_COMPARE_ROWS.map((r) => (
                        <tr key={r.key}>
                          <td className="p-2 font-ui text-[var(--text-secondary)]">{r.label}</td>
                          {customCompareItems.map((it) => {
                            const g = it.model.mediaReview?.subGrades[r.key] ?? 3;
                            const st = getGradeStyle(g);
                            return (
                              <td key={it.key} className="p-2 font-bold" style={{ color: st.text }}>
                                {formatGermanGrade(g)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      <tr>
                        <td className="p-2 font-ui text-[var(--text-secondary)]">Ø Preis</td>
                        {customCompareItems.map((it) => (
                          <td key={it.key} className="p-2 text-[var(--text-primary)]">
                            {formatCurrency(it.avgPriceUsd)}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Editorial Comparison Tests */}
            <div className="space-y-3">
              {magazine.comparisonTests.map((cmp) => (
                <article
                  key={cmp.id}
                  className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-3 space-y-2.5"
                >
                  <div>
                    <div className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                      Redaktions-Vergleichstest · {cmp.year} Q{cmp.quarter}
                    </div>
                    <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                      {cmp.title}
                    </h4>
                    <p className="font-ui mt-1 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {cmp.introText}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {cmp.participants.map((p) => (
                      <div
                        key={`${p.companyId}:${p.modelId}`}
                        style={
                          p.isPlayer
                            ? {
                                borderColor: 'var(--accent-primary)',
                                backgroundColor: 'var(--accent-soft)',
                              }
                            : undefined
                        }
                        className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
                      >
                        <span className="font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-primary)] bg-[var(--bg-surface)] text-xs font-black text-[var(--text-primary)]">
                          {p.rank}
                        </span>
                        <div className="w-16 shrink-0">
                          <VehicleSilhouette
                            bodyStyleId={p.bodyStyleId}
                            eraThemeId={p.eraThemeId}
                            visualVariantIndex={p.visualVariantIndex}
                            compact
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-xs font-bold text-[var(--text-primary)] truncate">
                              {p.modelName}
                            </span>
                            <MediaReviewBadge grade={p.overallGrade} />
                          </div>
                          <div className="font-ui text-[10px] text-[var(--text-muted)]">
                            {p.companyName} · {formatCurrency(p.avgPriceUsd)}
                          </div>
                          <div className="font-ui text-[10px] text-[var(--text-secondary)] leading-snug mt-0.5">
                            {p.verdictSnippet}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[var(--radius-control)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-ui text-[11px] font-semibold text-[var(--text-primary)]">
                    Fazit: {cmp.winnerSummary}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* ==================== 3. JAHRESPREISE ==================== */}
        {section === 'races' && (
          <div className="flex flex-col gap-2.5">
            {(magazine.raceReports ?? []).length === 0 ? (
              <p className="font-ui rounded-[var(--radius-card)] border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
                Noch kein Rennen gefahren. Die Saison läuft vom 2. bis zum 4. Quartal.
              </p>
            ) : (
              magazine.raceReports?.map((race) => <RaceReportCard key={race.id} report={race} />)
            )}
          </div>
        )}

        {section === 'awards' && (
          <div className="space-y-3">
            {magazine.annualAwards.length === 0 ? (
              <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--border-subtle)] p-4 text-center font-ui text-xs text-[var(--text-muted)]">
                Die erste feierliche Preisverleihung („Goldenes Objektiv“) findet am Ende des Jahres in Q4 statt.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {magazine.annualAwards.map((aw) => {
                    const active = selectedAwards?.year === aw.year;
                    return (
                      <button
                        key={aw.year}
                        type="button"
                        onClick={() => setAwardYear(aw.year)}
                        className={`min-h-[36px] rounded-[var(--radius-control)] border px-2.5 font-mono-num text-xs font-bold cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {aw.year}
                      </button>
                    );
                  })}
                </div>

                {selectedAwards && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-3">
                      <img
                        src={`${import.meta.env.BASE_URL}magazine/trophy_golden_lens.webp`}
                        alt="Pokal Goldenes Objektiv"
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                        className="h-16 w-16 shrink-0 rounded-[var(--radius-control)] border border-[#D97706]/50 bg-[#F5EFE4] object-contain p-1 sm:h-20 sm:w-20"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
                          <Trophy className="h-4 w-4 text-[var(--accent-text)] shrink-0" />
                          <span>Auto Foto Jahrespreise {selectedAwards.year}</span>
                        </div>
                        <p className="font-ui mt-1 text-xs text-[var(--text-secondary)] leading-snug">
                          {selectedAwards.editorialSummary}
                        </p>
                      </div>
                    </div>

                    {selectedAwards.winners.map((w) => {
                      const isHero = w.categoryId === 'car_of_the_year';
                      return (
                        <div
                          key={w.categoryId}
                          style={
                            isHero
                              ? {
                                  backgroundColor: '#FEF3C7',
                                  borderColor: '#D97706',
                                  color: '#451A03',
                                }
                              : w.isPlayer
                                ? { borderColor: 'var(--accent-primary)' }
                                : undefined
                          }
                          className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-ui flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide">
                              {isHero ? (
                                <Trophy className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <Award className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                              )}
                              <span>{w.categoryLabel}</span>
                            </span>
                            <MediaReviewBadge grade={w.overallGrade} />
                          </div>

                          <div className="flex items-center gap-2.5">
                            <div className="w-24 shrink-0">
                              <VehicleSilhouette
                                bodyStyleId={w.bodyStyleId}
                                eraThemeId={w.eraThemeId}
                                visualVariantIndex={w.visualVariantIndex}
                                compact
                              />
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="font-display text-sm font-bold truncate">
                                {w.modelName}
                              </div>
                              <div className="font-ui text-xs opacity-85 truncate">
                                {w.companyName}
                                {w.isPlayer ? ' · Ihr Konzern!' : ''}
                              </div>
                              <div className="font-mono-num text-[10px] opacity-80">
                                {formatNumber(w.yearUnitsSold)} Autos · Ø {formatCurrency(w.avgPriceUsd)}
                              </div>
                            </div>
                          </div>
                          <p className="font-ui text-[11px] leading-snug opacity-90">
                            {w.laudatio}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ==================== 4. BESTENLISTE ==================== */}
        {section === 'rankings' && (
          <div className="space-y-2.5">
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[#F5EFE4]">
              <img
                src={`${import.meta.env.BASE_URL}magazine/proving_ground.webp`}
                alt="Auto Foto Teststrecke und Bestenliste"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
                className="mx-auto block h-auto max-h-52 w-full object-contain sm:max-h-60"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'economy', 'family', 'executive', 'luxury', 'sport', 'utility'] as const).map(
                (seg) => (
                  <button
                    key={seg}
                    type="button"
                    onClick={() => setRankingSegment(seg)}
                    className={`min-h-[34px] rounded-[var(--radius-control)] border px-2 text-[11px] font-ui font-semibold cursor-pointer ${
                      rankingSegment === seg
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {SEGMENT_FILTER_LABELS[seg]}
                  </button>
                )
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <StatPill
                label="Getestete Modelle"
                value={String(rankedList.length)}
                icon={<Star className="h-3.5 w-3.5" />}
              />
              <StatPill
                label="Bestnote"
                value={
                  rankedList.length > 0
                    ? `Note ${formatGermanGrade(rankedList[0].model.mediaReview?.overallGrade ?? 3)}`
                    : '—'
                }
                tone="accent"
              />
            </div>

            <div className="space-y-1.5">
              {rankedList.map((item, idx) => (
                <div
                  key={item.key}
                  style={
                    item.company.isPlayer
                      ? {
                          borderColor: 'var(--accent-primary)',
                          backgroundColor: 'var(--accent-soft)',
                        }
                      : undefined
                  }
                  className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2"
                >
                  <span className="font-mono-num w-6 text-center text-xs font-black text-[var(--text-primary)]">
                    {idx + 1}
                  </span>
                  <div className="w-14 shrink-0">
                    <VehicleSilhouette
                      bodyStyleId={item.model.bodyStyleId}
                      eraThemeId={item.eraThemeId}
                      visualVariantIndex={item.model.visualVariantIndex}
                      compact
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xs font-bold text-[var(--text-primary)] truncate">
                      {item.model.name}
                    </div>
                    <div className="font-ui text-[10px] text-[var(--text-muted)] truncate">
                      {item.companyName} · {item.bodyName} · {formatCurrency(item.avgPriceUsd)}
                    </div>
                  </div>
                  <MediaReviewBadge review={item.model.mediaReview} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
