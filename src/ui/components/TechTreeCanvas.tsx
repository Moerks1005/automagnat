import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  FlaskConical,
  Lock,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { MANUFACTURER_MAP, STATIC_DATASET, TECH_MAP } from '../../data/index';
import { getTechApplicationInfo } from '../../engine/modules/techApplication';
import type { TechnologyDefinition } from '../../engine/types/dataSchemas';
import type { GameState } from '../../engine/types/gameState';
import { resolveManufacturerName } from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { TrafficBadge, formatCurrency } from './UiPrimitives';

export const EARLY_RESEARCH_LEAD_YEARS = 3;

const CATEGORY_ROWS: Array<{
  id: string;
  label: string;
  match: (t: TechnologyDefinition) => boolean;
}> = [
  { id: 'engine', label: 'Motor', match: (t) => t.category === 'engine' },
  { id: 'transmission', label: 'Getriebe', match: (t) => t.category === 'transmission' },
  { id: 'chassis', label: 'Fahrgestell', match: (t) => t.category === 'chassis' },
  { id: 'body', label: 'Karosserie', match: (t) => t.category === 'body' },
  {
    id: 'safety',
    label: 'Sicherheit',
    match: (t) => t.category === 'safety' || t.category === 'emissions',
  },
];

const STAT_LABELS: Record<string, string> = {
  performance: 'Leistung',
  comfort: 'Komfort',
  reliability: 'Zuverläss.',
  safety: 'Sicherheit',
  efficiency: 'Effizienz',
  style: 'Stil',
};

const NODE_W = 186;
const NODE_H = 74;
const COL_STEP = 224;
const ROW_STEP = 104;
const LEFT_PAD = 96;
const TOP_PAD = 42;

interface PositionedNode {
  tech: TechnologyDefinition;
  x: number;
  y: number;
  rowIndex: number;
}

export interface TechTreeCanvasProps {
  gameState: GameState;
  estimatedRdPointsPerQ: number;
}

export const TechTreeCanvas: React.FC<TechTreeCanvasProps> = ({
  gameState,
  estimatedRdPointsPerQ,
}) => {
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);
  const activePack = useNamePackStore((s) => s.activePack);

  const currentYear = gameState.date.year;
  const currentQ = gameState.date.totalQuartersElapsed;
  const player = gameState.playerCompany;

  const [zoom, setZoom] = useState(0.9);
  const [selectedTechId, setSelectedTechId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
    moved: boolean;
  } | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const unlockedSet = useMemo(() => new Set(player.unlockedTechIds), [player.unlockedTechIds]);
  const queuedTechCmd = pendingCommands.find((c) => c.type === 'startTechResearch');

  // Strict Fog of War: hide future technologies until currentYear >= historicalYear - 3
  const visibleTechs = useMemo(() => {
    return STATIC_DATASET.technologies
      .filter(
        (t) =>
          t.historicalYear <= 1935 &&
          (unlockedSet.has(t.id) || currentYear >= t.historicalYear - EARLY_RESEARCH_LEAD_YEARS)
      )
      .sort((a, b) => a.historicalYear - b.historicalYear || a.id.localeCompare(b.id));
  }, [unlockedSet, currentYear]);

  const hiddenFutureCount = useMemo(
    () =>
      STATIC_DATASET.technologies.filter(
        (t) =>
          t.historicalYear <= 1935 &&
          !unlockedSet.has(t.id) &&
          currentYear < t.historicalYear - EARLY_RESEARCH_LEAD_YEARS
      ).length,
    [unlockedSet, currentYear]
  );

  // Position nodes chronologically by year & category lane without overlaps
  const { nodes, nodeMap, canvasWidth, canvasHeight, yearColumns } = useMemo(() => {
    const distinctYears = Array.from(new Set(visibleTechs.map((t) => t.historicalYear))).sort(
      (a, b) => a - b
    );
    const colByYear = new Map<number, number>();
    distinctYears.forEach((yr, idx) => colByYear.set(yr, idx));

    // Track occupancy per (rowIndex, colIndex) to shift if multiple techs share row & year
    const occupied = new Set<string>();
    const placed: PositionedNode[] = [];

    for (const tech of visibleTechs) {
      const rowIndex = Math.max(
        0,
        CATEGORY_ROWS.findIndex((r) => r.match(tech))
      );
      let col = colByYear.get(tech.historicalYear) ?? 0;
      while (occupied.has(`${rowIndex}:${col}`)) {
        col += 1;
      }
      occupied.add(`${rowIndex}:${col}`);
      placed.push({
        tech,
        rowIndex,
        x: LEFT_PAD + col * COL_STEP,
        y: TOP_PAD + rowIndex * ROW_STEP,
      });
    }

    const maxCol = placed.reduce((m, n) => Math.max(m, Math.round((n.x - LEFT_PAD) / COL_STEP)), 0);
    const width = Math.max(640, LEFT_PAD + (maxCol + 1) * COL_STEP + 110);
    const height = TOP_PAD + CATEGORY_ROWS.length * ROW_STEP + 24;

    const map = new Map<string, PositionedNode>(placed.map((n) => [n.tech.id, n]));
    const yrCols = distinctYears.map((yr) => ({
      year: yr,
      x: LEFT_PAD + (colByYear.get(yr) ?? 0) * COL_STEP,
    }));

    return {
      nodes: placed,
      nodeMap: map,
      canvasWidth: width,
      canvasHeight: height,
      yearColumns: yrCols,
    };
  }, [visibleTechs]);

  // Default selection: active project, or first researchable tech, or newest visible tech
  const effectiveSelectedId = useMemo(() => {
    if (selectedTechId && nodeMap.has(selectedTechId)) return selectedTechId;
    if (player.activeTechProject && nodeMap.has(player.activeTechProject.techId)) {
      return player.activeTechProject.techId;
    }
    const firstAvail = nodes.find(
      (n) =>
        !unlockedSet.has(n.tech.id) &&
        n.tech.prerequisites.every((p) => unlockedSet.has(p))
    );
    return firstAvail?.tech.id ?? nodes[nodes.length - 1]?.tech.id ?? null;
  }, [selectedTechId, nodeMap, player.activeTechProject, nodes, unlockedSet]);

  const selectedTech = effectiveSelectedId ? TECH_MAP.get(effectiveSelectedId) ?? null : null;

  const getPatentForTech = (techId: string) =>
    gameState.patents.find((p) => p.techId === techId && p.expiresQuarter > currentQ);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if ((e.target as HTMLElement).closest('button')) return;
    panRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
      moved: false,
    };
    setIsPanning(true);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const el = scrollContainerRef.current;
    if (!pan || !el || pan.pointerId !== e.pointerId) return;
    const dx = e.clientX - pan.startX;
    const dy = e.clientY - pan.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      pan.moved = true;
    }
    el.scrollLeft = pan.scrollLeft - dx;
    el.scrollTop = pan.scrollTop - dy;
  };

  const endPan = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const el = scrollContainerRef.current;
    if (!pan || pan.pointerId !== e.pointerId) return;
    if (el) {
      try {
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    panRef.current = null;
    setIsPanning(false);
  };

  const centerOnResearchable = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const target =
      nodes.find((n) => n.tech.id === player.activeTechProject?.techId) ??
      nodes.find(
        (n) =>
          !unlockedSet.has(n.tech.id) &&
          n.tech.prerequisites.every((p) => unlockedSet.has(p))
      ) ??
      nodes[nodes.length - 1];
    if (!target) return;
    el.scrollTo({
      left: Math.max(0, target.x * zoom - el.clientWidth / 2 + (NODE_W * zoom) / 2),
      top: Math.max(0, target.y * zoom - el.clientHeight / 2 + (NODE_H * zoom) / 2),
      behavior: 'smooth',
    });
  };

  const resolveMfr = (id: string) => {
    const aiComp = gameState.aiCompanies.find((c) => c.id === id);
    const def = MANUFACTURER_MAP.get(id);
    return resolveManufacturerName(id, activePack, aiComp?.name ?? def?.defaultName ?? id);
  };

  const selectedPatent = selectedTech ? getPatentForTech(selectedTech.id) : undefined;
  const selectedUnlocked = selectedTech ? unlockedSet.has(selectedTech.id) : false;
  const selectedActive = selectedTech
    ? player.activeTechProject?.techId === selectedTech.id
    : false;
  const selectedQueued =
    selectedTech &&
    queuedTechCmd?.type === 'startTechResearch' &&
    queuedTechCmd.payload.techId === selectedTech.id;
  const selectedPrereqsMet = selectedTech
    ? selectedTech.prerequisites.every((p) => unlockedSet.has(p))
    : false;
  const selectedExclusiveBlocked = Boolean(
    selectedPatent &&
      selectedPatent.ownerCompanyId !== player.id &&
      selectedPatent.policy === 'exclusive'
  );
  const selectedCanResearch = Boolean(
    selectedTech &&
      !selectedUnlocked &&
      selectedPrereqsMet &&
      !selectedExclusiveBlocked &&
      !selectedQueued
  );
  const selectedCanLicense = Boolean(
    selectedTech &&
      !selectedUnlocked &&
      selectedPatent &&
      selectedPatent.ownerCompanyId !== player.id &&
      selectedPatent.policy !== 'exclusive' &&
      !(
        selectedPatent.policy === 'regional_exclusive' &&
        gameState.aiCompanies.find((c) => c.id === selectedPatent.ownerCompanyId)?.homeRegionId ===
          player.homeRegionId
      ) &&
      !pendingCommands.some(
        (c) => c.type === 'licensePatent' && c.payload.techId === selectedTech.id
      )
  );
  const selectedAlreadyInventedByAny = selectedTech
    ? unlockedSet.has(selectedTech.id) ||
      gameState.aiCompanies.some((c) => c.unlockedTechIds.includes(selectedTech.id))
    : false;

  return (
    <div className="flex flex-col gap-2.5">
      {/* Toolbar: Zoom, Zentrieren & Legende */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
            aria-label="Herauszoomen"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer active:scale-95"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(0.9)}
            className="font-mono-num h-9 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-xs font-bold text-[var(--text-primary)] cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.35, Number((z + 0.15).toFixed(2))))}
            aria-label="Heranzoomen"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] cursor-pointer active:scale-95"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={centerOnResearchable}
            className="font-ui inline-flex h-9 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer active:scale-95"
          >
            <Compass className="h-3.5 w-3.5 text-[var(--accent-text)]" />
            <span>Fokus</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px] font-ui text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-green-border)]" />
            Erforscht
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-primary)]" />
            Erforschbar
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--border-primary)] opacity-55" />
            Voraussetzung
          </span>
        </div>
      </div>

      {/* Interaktiver, scrollbarer & zoombarer Forschungsbaum */}
      <div
        ref={scrollContainerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        className={`relative h-[380px] sm:h-[430px] w-full overflow-auto rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-surface)] select-none ${
          isPanning ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div
          style={{
            width: `${canvasWidth * zoom}px`,
            height: `${canvasHeight * zoom}px`,
            position: 'relative',
          }}
        >
          <div
            style={{
              width: `${canvasWidth}px`,
              height: `${canvasHeight}px`,
              transform: `scale(${zoom})`,
              transformOrigin: 'top left',
              position: 'relative',
            }}
          >
            {/* Horizontale Kategorie-Spuren */}
            {CATEGORY_ROWS.map((row, idx) => (
              <div
                key={row.id}
                style={{
                  top: `${TOP_PAD + idx * ROW_STEP - 12}px`,
                  height: `${NODE_H + 24}px`,
                  width: `${canvasWidth}px`,
                }}
                className={`absolute left-0 border-b border-[var(--border-subtle)]/60 ${
                  idx % 2 === 0 ? 'bg-[var(--bg-elevated)]/35' : ''
                }`}
              >
                <div className="font-ui sticky left-0 inline-flex h-full w-[86px] items-center px-2.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  {row.label}
                </div>
              </div>
            ))}

            {/* Jahres-Spaltenheader */}
            {yearColumns.map((col) => (
              <div
                key={col.year}
                style={{ left: `${col.x}px`, top: 8, width: `${NODE_W}px` }}
                className="font-mono-num pointer-events-none absolute text-center text-[11px] font-bold text-[var(--text-muted)]"
              >
                {col.year}
                {col.year > currentYear ? ' (Pionier)' : ''}
              </div>
            ))}

            {/* SVG Verbindungslinien zwischen Voraussetzungen */}
            <svg
              width={canvasWidth}
              height={canvasHeight}
              className="pointer-events-none absolute inset-0"
            >
              {nodes.map((node) =>
                node.tech.prerequisites.map((prereqId) => {
                  const parent = nodeMap.get(prereqId);
                  if (!parent) return null;
                  const x1 = parent.x + NODE_W;
                  const y1 = parent.y + NODE_H / 2;
                  const x2 = node.x;
                  const y2 = node.y + NODE_H / 2;
                  const midX = (x1 + x2) / 2;
                  const parentUnlocked = unlockedSet.has(prereqId);
                  const nodeUnlocked = unlockedSet.has(node.tech.id);
                  const stroke = nodeUnlocked
                    ? 'var(--status-green-border)'
                    : parentUnlocked
                      ? 'var(--accent-primary)'
                      : 'var(--border-primary)';
                  return (
                    <path
                      key={`${prereqId}->${node.tech.id}`}
                      d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={nodeUnlocked || parentUnlocked ? 2.5 : 1.75}
                      strokeDasharray={parentUnlocked ? undefined : '5 4'}
                      opacity={parentUnlocked ? 0.9 : 0.45}
                    />
                  );
                })
              )}
            </svg>

            {/* Technologie-Knoten */}
            {nodes.map(({ tech, x, y }) => {
              const isUnlocked = unlockedSet.has(tech.id);
              const isActive = player.activeTechProject?.techId === tech.id;
              const isQueued =
                queuedTechCmd?.type === 'startTechResearch' &&
                queuedTechCmd.payload.techId === tech.id;
              const prereqsMet = tech.prerequisites.every((p) => unlockedSet.has(p));
              const patent = getPatentForTech(tech.id);
              const isExclusiveBlocked = Boolean(
                patent && patent.ownerCompanyId !== player.id && patent.policy === 'exclusive'
              );
              const isSelected = effectiveSelectedId === tech.id;
              const isEarlyWindow = currentYear < tech.historicalYear && !isUnlocked;

              const progressPct =
                isActive && player.activeTechProject
                  ? Math.min(
                      100,
                      Math.round(
                        (player.activeTechProject.progressPoints /
                          Math.max(1, player.activeTechProject.requiredPoints)) *
                          100
                      )
                    )
                  : 0;

              let borderColor = 'var(--border-subtle)';
              let bgColor = 'var(--bg-elevated)';
              if (isUnlocked) {
                borderColor = 'var(--status-green-border)';
                bgColor = 'var(--status-green-bg)';
              } else if (isActive || isQueued) {
                borderColor = 'var(--accent-primary)';
                bgColor = 'var(--accent-soft)';
              } else if (isExclusiveBlocked) {
                borderColor = 'var(--status-red-border)';
                bgColor = 'var(--status-red-bg)';
              } else if (prereqsMet) {
                borderColor = 'var(--accent-primary)';
                bgColor = 'var(--bg-elevated)';
              }

              return (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => setSelectedTechId(tech.id)}
                  style={{
                    left: `${x}px`,
                    top: `${y}px`,
                    width: `${NODE_W}px`,
                    height: `${NODE_H}px`,
                    borderColor,
                    backgroundColor: bgColor,
                  }}
                  className={`absolute flex flex-col justify-between rounded-[var(--radius-control)] border-2 px-2.5 py-1.5 text-left transition-shadow cursor-pointer ${
                    isSelected ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 shadow-md' : 'shadow-xs'
                  } ${!isUnlocked && !prereqsMet ? 'opacity-70' : ''}`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className="font-display text-[11px] font-bold leading-tight text-[var(--text-primary)] line-clamp-2">
                      {tech.name}
                    </span>
                    <span className="shrink-0 mt-0.5">
                      {isUnlocked ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-green-text)]" />
                      ) : isActive || isQueued ? (
                        <FlaskConical className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      ) : !prereqsMet || isExclusiveBlocked ? (
                        <Lock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      ) : isEarlyWindow ? (
                        <Sparkles className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                      ) : null}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono-num">
                    <span className="text-[var(--text-muted)]">
                      {tech.historicalYear} · {tech.rdPointsCost} Pkt.
                    </span>
                    {isActive ? (
                      <span className="font-bold text-[var(--accent-text)]">{progressPct}%</span>
                    ) : patent ? (
                      <span
                        className={`inline-flex items-center gap-0.5 font-bold ${
                          patent.ownerCompanyId === player.id
                            ? 'text-[var(--status-green-text)]'
                            : 'text-[var(--status-yellow-text)]'
                        }`}
                      >
                        <Award className="h-3 w-3" />
                        {patent.ownerCompanyId === player.id ? 'Eigen' : 'Patent'}
                      </span>
                    ) : isEarlyWindow ? (
                      <span className="rounded bg-[var(--accent-soft)] px-1 font-ui font-bold text-[var(--accent-text)]">
                        Pionier
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {hiddenFutureCount > 0 && (
        <div className="font-ui text-center text-[11px] text-[var(--text-muted)]">
          Zukünftige Technologien bleiben verborgen, bis ihr 3-Jahres-Pionierfenster vor der historischen Einführung erreicht ist ({hiddenFutureCount} weitere Innovationen im Verlauf der Epochen).
        </div>
      )}

      {/* Detail- & Aktionskarte für den gewählten Knoten */}
      {selectedTech && (
        <div className="rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-3 text-xs space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h4 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  {selectedTech.name}
                </h4>
                {selectedTech.patentable && !selectedPatent && !selectedAlreadyInventedByAny && (
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-ui font-bold text-[var(--accent-text)]">
                    Patentierbar
                  </span>
                )}
                {currentYear < selectedTech.historicalYear && !selectedAlreadyInventedByAny && (
                  <span className="rounded bg-[var(--status-green-bg)] border border-[var(--status-green-border)] px-1.5 py-0.5 text-[10px] font-ui font-bold text-[var(--status-green-text)]">
                    Pionier-Vorsprung ({selectedTech.historicalYear - currentYear} J. vor Konkurrenz)
                  </span>
                )}
              </div>
              <div className="font-mono-num mt-0.5 text-[11px] text-[var(--text-muted)]">
                Historisch {selectedTech.historicalYear} · Aufwand {selectedTech.rdPointsCost} Entwicklungspunkte (~
                {Math.max(1, Math.ceil(selectedTech.rdPointsCost / Math.max(40, estimatedRdPointsPerQ)))} Q) · Kosten pro Auto{' '}
                {formatCurrency(selectedTech.unitCostDeltaUsd, { signed: true })}
              </div>
            </div>
            <TrafficBadge
              size="sm"
              status={
                selectedUnlocked
                  ? 'green'
                  : selectedActive || selectedQueued
                    ? 'yellow'
                    : selectedExclusiveBlocked
                      ? 'red'
                      : selectedCanResearch
                        ? 'green'
                        : 'yellow'
              }
              label={
                selectedUnlocked
                  ? 'Erforscht'
                  : selectedActive
                    ? 'In Forschung'
                    : selectedQueued
                      ? 'Vorgemerkt'
                      : selectedExclusiveBlocked
                        ? 'Exklusiv-Patent'
                        : selectedCanResearch
                          ? 'Erforschbar'
                          : 'Voraussetzung'
              }
            />
          </div>

          <p className="font-ui text-[11px] text-[var(--text-secondary)] leading-snug">
            {selectedTech.description}
          </p>

          {(() => {
            const appInfo = getTechApplicationInfo(selectedTech.id);
            return (
              <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1.5 text-[11px]">
                <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-ui font-bold text-[var(--accent-text)]">
                  Wirkort: {appInfo.badgeLabel}
                </span>
                <span className="font-ui text-[var(--text-secondary)]">
                  {appInfo.usageHint}
                </span>
              </div>
            );
          })()}

          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono-num">
            {Object.entries(selectedTech.attributeEffects).map(([k, v]) => (
              <span
                key={k}
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)]"
              >
                {STAT_LABELS[k] ?? k}: {v > 0 ? `+${v}` : v}
              </span>
            ))}
          </div>

          {selectedTech.prerequisites.length > 0 && !selectedUnlocked && (
            <div className="font-ui text-[11px] text-[var(--text-muted)]">
              Voraussetzungen:{' '}
              {selectedTech.prerequisites
                .map((p) => {
                  const name = TECH_MAP.get(p)?.name ?? p;
                  return unlockedSet.has(p) ? `✓ ${name}` : `🔒 ${name}`;
                })
                .join(' · ')}
            </div>
          )}

          {selectedPatent && selectedPatent.ownerCompanyId !== player.id && (
            <div className="rounded border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-2.5 py-1.5 text-[11px] font-ui text-[var(--status-yellow-text)]">
              Patentinhaber: <strong>{resolveMfr(selectedPatent.ownerCompanyId)}</strong> ·{' '}
              {selectedPatent.policy === 'exclusive'
                ? 'Exklusiv gesperrt (keine Lizenzvergabe)'
                : `Lizenzierbar für ${formatCurrency(selectedPatent.royaltyPerUnitUsd)} pro Auto`}
            </div>
          )}

          {!selectedUnlocked && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              <button
                type="button"
                disabled={!selectedCanResearch || selectedActive}
                onClick={() =>
                  queueCommand({
                    type: 'startTechResearch',
                    payload: { techId: selectedTech.id },
                  })
                }
                className={`era-btn flex-1 text-xs ${
                  selectedCanResearch && !selectedActive ? 'era-btn-primary' : 'era-btn-secondary'
                }`}
              >
                <FlaskConical className="h-4 w-4" />
                <span>
                  {selectedQueued
                    ? 'Forschung vorgemerkt'
                    : selectedActive
                      ? 'Wird derzeit erforscht'
                      : selectedExclusiveBlocked
                        ? 'Durch Konkurrenzpatent gesperrt'
                        : !selectedPrereqsMet
                          ? 'Voraussetzung zuerst erforschen'
                          : `Forschung starten (${selectedTech.rdPointsCost} Pkt.)`}
                </span>
              </button>

              {selectedCanLicense && selectedPatent && (
                <button
                  type="button"
                  onClick={() =>
                    queueCommand({
                      type: 'licensePatent',
                      payload: { techId: selectedTech.id },
                    })
                  }
                  className="era-btn era-btn-secondary text-xs"
                >
                  <Award className="h-4 w-4" />
                  <span>Lizenz ({formatCurrency(selectedPatent.royaltyPerUnitUsd)} pro Auto)</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
