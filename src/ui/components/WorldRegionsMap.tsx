import React from 'react';

export type WorldMapMode = 'compliance' | 'dealers' | 'awareness' | 'share' | 'demand';

export interface WorldRegionMapEntry {
  id: string;
  name: string;
  complianceStatus?: 'green' | 'yellow' | 'red' | 'neutral';
  marketSharePct?: number;
  dealerPct?: number;
  awarenessPct?: number;
  demandScore?: number; // 0..1 or 0..100
  hasFactory?: boolean;
}

export interface WorldRegionsMapProps {
  regions: WorldRegionMapEntry[];
  mode: WorldMapMode;
  selectedRegionId: string | null;
  onSelectRegion: (regionId: string) => void;
  className?: string;
}

interface RegionGeometry {
  id: string;
  shortCode: string;
  labelX: number;
  labelY: number;
  paths: string[];
}

// 14 Weltregionen (stilisierter Atlas mit großzügigen Touch-Flächen, Europa leicht vergrößert für Daumen-Bedienung)
const REGION_GEOMETRIES: RegionGeometry[] = [
  {
    id: 'canada',
    shortCode: 'CAN',
    labelX: 112,
    labelY: 54,
    paths: ['M 36,34 L 176,22 L 194,48 L 166,76 L 44,74 L 28,54 Z'],
  },
  {
    id: 'us_west_south',
    shortCode: 'US-W/S',
    labelX: 68,
    labelY: 114,
    paths: ['M 40,76 L 98,76 L 96,136 L 62,144 L 36,118 Z'],
  },
  {
    id: 'us_midwest',
    shortCode: 'US-MW',
    labelX: 122,
    labelY: 104,
    paths: ['M 100,76 L 146,76 L 146,126 L 98,134 Z'],
  },
  {
    id: 'us_northeast',
    shortCode: 'US-O',
    labelX: 168,
    labelY: 98,
    paths: ['M 148,74 L 192,70 L 188,118 L 148,124 Z'],
  },
  {
    id: 'latin_america',
    shortCode: 'LATAM',
    labelX: 148,
    labelY: 222,
    paths: ['M 72,148 L 116,144 L 142,172 L 198,188 L 186,256 L 154,306 L 134,296 L 122,220 L 96,182 Z'],
  },
  {
    id: 'uk_ireland',
    shortCode: 'UK',
    labelX: 256,
    labelY: 74,
    paths: ['M 240,56 L 272,56 L 274,90 L 238,90 Z'],
  },
  {
    id: 'nordics',
    shortCode: 'NORD',
    labelX: 326,
    labelY: 42,
    paths: ['M 294,22 L 360,22 L 362,62 L 296,62 Z'],
  },
  {
    id: 'france_benelux',
    shortCode: 'FR/B',
    labelX: 268,
    labelY: 112,
    paths: ['M 244,94 L 292,94 L 292,130 L 244,126 Z'],
  },
  {
    id: 'central_europe',
    shortCode: 'DACH',
    labelX: 318,
    labelY: 104,
    paths: ['M 294,76 L 344,76 L 344,126 L 294,126 Z'],
  },
  {
    id: 'southern_europe',
    shortCode: 'SÜD',
    labelX: 298,
    labelY: 146,
    paths: ['M 238,132 L 342,130 L 344,164 L 242,162 Z'],
  },
  {
    id: 'eastern_europe',
    shortCode: 'OST',
    labelX: 382,
    labelY: 96,
    paths: ['M 348,66 L 428,64 L 424,142 L 348,142 Z'],
  },
  {
    id: 'south_se_asia',
    shortCode: 'SAS',
    labelX: 468,
    labelY: 162,
    paths: ['M 426,136 L 516,136 L 522,198 L 486,204 L 456,184 L 424,168 Z'],
  },
  {
    id: 'east_asia',
    shortCode: 'OAS',
    labelX: 544,
    labelY: 108,
    paths: ['M 468,62 L 588,58 L 604,116 L 584,136 L 474,132 Z'],
  },
  {
    id: 'oceania_africa',
    shortCode: 'OZ/AF',
    labelX: 320,
    labelY: 230,
    paths: [
      // Afrika
      'M 262,174 L 358,174 L 378,224 L 342,292 L 302,290 L 278,236 L 252,208 Z',
      // Ozeanien / Australien
      'M 518,222 L 606,222 L 614,284 L 538,292 L 514,258 Z',
    ],
  },
];

function getRegionFill(entry: WorldRegionMapEntry | undefined, mode: WorldMapMode): string {
  if (!entry) return 'var(--map-land-default)';

  if (mode === 'compliance') {
    switch (entry.complianceStatus) {
      case 'green':
        return 'var(--status-green-border)';
      case 'yellow':
        return 'var(--status-yellow-border)';
      case 'red':
        return 'var(--status-red-border)';
      default:
        return 'var(--map-land-default)';
    }
  }

  if (mode === 'dealers') {
    const pct = entry.dealerPct ?? 0;
    if (pct <= 0) return 'var(--map-land-default)';
    if (pct < 25) return 'rgba(180, 120, 40, 0.42)';
    if (pct < 55) return 'rgba(43, 110, 68, 0.45)';
    if (pct < 85) return 'rgba(43, 110, 68, 0.72)';
    return 'var(--status-green-border)';
  }

  if (mode === 'awareness') {
    const aw = entry.awarenessPct ?? 0;
    if (aw <= 3) return 'var(--map-land-default)';
    if (aw < 25) return 'rgba(37, 99, 235, 0.30)';
    if (aw < 60) return 'rgba(37, 99, 235, 0.62)';
    return 'rgba(37, 99, 235, 0.90)';
  }

  if (mode === 'share') {
    const share = entry.marketSharePct ?? 0;
    if (share <= 0.1) return 'var(--map-land-default)';
    if (share < 8) return 'rgba(43, 110, 68, 0.42)';
    if (share < 20) return 'rgba(43, 110, 68, 0.72)';
    return 'var(--status-green-border)';
  }

  // mode === 'demand'
  const rawDemand = entry.demandScore ?? 0;
  const normalized = rawDemand <= 1.5 ? rawDemand * 100 : rawDemand;
  if (normalized <= 5) return 'var(--map-land-default)';
  if (normalized < 35) return 'rgba(179, 107, 30, 0.35)';
  if (normalized < 70) return 'rgba(179, 107, 30, 0.68)';
  return 'var(--accent-secondary)';
}

function getLabelBadgeFill(isSelected: boolean): string {
  return isSelected ? 'var(--accent-primary)' : 'var(--bg-elevated)';
}

function getLabelTextFill(isSelected: boolean): string {
  return isSelected ? 'var(--text-on-accent)' : 'var(--text-primary)';
}

export const WorldRegionsMap: React.FC<WorldRegionsMapProps> = ({
  regions,
  mode,
  selectedRegionId,
  onSelectRegion,
  className = '',
}) => {
  const regionLookup = new Map(regions.map((r) => [r.id, r]));
  const selectedEntry = selectedRegionId ? regionLookup.get(selectedRegionId) : undefined;

  return (
    <div className={`w-full overflow-hidden ${className}`}>
      <div className="relative overflow-hidden rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--map-ocean)] shadow-sm">
        <svg
          viewBox="0 0 640 326"
          role="img"
          aria-label="Interaktive 14-Regionen-Weltkarte"
          className="block w-full h-auto select-none touch-manipulation"
        >
          {/* Cartographic Graticule Grid */}
          <g stroke="var(--map-graticule)" strokeWidth={0.8}>
            {[65, 130, 195, 260].map((y) => (
              <line key={`lat-${y}`} x1={0} y1={y} x2={640} y2={y} strokeDasharray="3 4" />
            ))}
            {[106, 212, 320, 428, 534].map((x) => (
              <line key={`lon-${x}`} x1={x} y1={0} x2={x} y2={326} strokeDasharray="3 4" />
            ))}
          </g>

          {/* Subtle Transatlantic & Pacific Shipping Lanes */}
          <g fill="none" stroke="var(--map-graticule)" strokeWidth={1.1} strokeDasharray="4 4">
            <path d="M 192,96 Q 220,84 240,78" />
            <path d="M 358,215 Q 445,235 516,245" />
          </g>

          {/* Compass Rose Accent */}
          <g transform="translate(56, 278)" opacity={0.48}>
            <circle cx={0} cy={0} r={16} fill="none" stroke="var(--map-land-stroke)" strokeWidth={0.9} />
            <path d="M 0,-18 L 3.5,-3.5 L 18,0 L 3.5,3.5 L 0,18 L -3.5,3.5 L -18,0 L -3.5,-3.5 Z" fill="var(--map-land-stroke)" />
            <text
              x={0}
              y={-21}
              textAnchor="middle"
              fontSize="8"
              fontWeight="700"
              fill="var(--text-secondary)"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              N
            </text>
          </g>

          {/* 14 Clickable Region Groups */}
          {REGION_GEOMETRIES.map((geom) => {
            const entry = regionLookup.get(geom.id);
            const isSelected = selectedRegionId === geom.id;
            const fill = getRegionFill(entry, mode);

            return (
              <g
                key={geom.id}
                role="button"
                tabIndex={0}
                aria-label={entry?.name ?? geom.id}
                aria-pressed={isSelected}
                onClick={() => onSelectRegion(geom.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectRegion(geom.id);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                {geom.paths.map((d, idx) => (
                  <path
                    key={`${geom.id}-path-${idx}`}
                    d={d}
                    fill={fill}
                    stroke={isSelected ? 'var(--map-land-selected)' : 'var(--map-land-stroke)'}
                    strokeWidth={isSelected ? 2.8 : 1.2}
                    strokeLinejoin="round"
                  />
                ))}

                {/* Touch-Friendly Region Tag Pill */}
                <g transform={`translate(${geom.labelX}, ${geom.labelY})`}>
                  <rect
                    x={-21}
                    y={-10}
                    width={42}
                    height={19}
                    rx={4}
                    fill={getLabelBadgeFill(isSelected)}
                    stroke={isSelected ? 'var(--accent-secondary)' : 'var(--border-subtle)'}
                    strokeWidth={isSelected ? 1.6 : 1}
                    opacity={0.94}
                  />
                  <text
                    x={0}
                    y={3}
                    textAnchor="middle"
                    fontSize="8.8"
                    fontWeight="700"
                    fill={getLabelTextFill(isSelected)}
                    style={{ fontFamily: 'var(--font-mono)' }}
                  >
                    {geom.shortCode}
                  </text>
                </g>

                {/* Factory Indicator Dot */}
                {entry?.hasFactory && (
                  <g transform={`translate(${geom.labelX + 18}, ${geom.labelY - 10})`}>
                    <circle
                      cx={0}
                      cy={0}
                      r={5}
                      fill="var(--accent-secondary)"
                      stroke="var(--bg-elevated)"
                      strokeWidth={1.3}
                    />
                    <text
                      x={0}
                      y={2.8}
                      textAnchor="middle"
                      fontSize="7"
                      fontWeight="700"
                      fill="var(--text-on-accent)"
                      style={{ fontFamily: 'var(--font-mono)' }}
                    >
                      W
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Legend & Active Region Readout Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
          <div className="font-ui font-semibold text-[var(--text-primary)] truncate">
            {selectedEntry ? (
              <span>
                Ausgewählt: <span className="text-[var(--accent-text)]">{selectedEntry.name}</span>
                {selectedEntry.hasFactory ? ' · Werk aktiv' : ''}
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">Region auf der Karte antippen</span>
            )}
          </div>

          {mode === 'compliance' && (
            <div className="flex items-center gap-2.5 text-[11px] font-ui text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-green-border)]" />
                Frei
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-yellow-border)]" />
                Steuer
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[var(--status-red-border)]" />
                Verbot
              </span>
            </div>
          )}

          {mode === 'dealers' && (
            <div className="flex items-center gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
              <span>Kein Netz</span>
              <span className="h-2.5 w-14 rounded-full bg-gradient-to-r from-[var(--map-land-default)] via-[rgba(180,120,40,0.45)] to-[var(--status-green-border)] border border-[var(--border-subtle)]" />
              <span>Flächendeckend</span>
            </div>
          )}

          {mode === 'awareness' && (
            <div className="flex items-center gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
              <span>Unbekannt</span>
              <span className="h-2.5 w-14 rounded-full bg-gradient-to-r from-[var(--map-land-default)] to-[rgba(37,99,235,0.9)] border border-[var(--border-subtle)]" />
              <span>100%</span>
            </div>
          )}

          {mode === 'share' && (
            <div className="flex items-center gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
              <span>0%</span>
              <span className="h-2.5 w-14 rounded-full bg-gradient-to-r from-[var(--map-land-default)] to-[var(--status-green-border)] border border-[var(--border-subtle)]" />
              <span>20%+</span>
            </div>
          )}

          {mode === 'demand' && (
            <div className="flex items-center gap-2 text-[11px] font-ui text-[var(--text-secondary)]">
              <span>Schwach</span>
              <span className="h-2.5 w-14 rounded-full bg-gradient-to-r from-[var(--map-land-default)] to-[var(--accent-secondary)] border border-[var(--border-subtle)]" />
              <span>Boom</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
