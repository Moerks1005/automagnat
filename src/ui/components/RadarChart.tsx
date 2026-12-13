import React from 'react';
import type { AttributeKey } from '../../engine/types/dataSchemas';
import type { VehicleAttributes } from '../../engine/types/gameState';

export interface RadarChartProps {
  attributes: VehicleAttributes;
  referenceAttributes?: VehicleAttributes;
  size?: number;
  showValues?: boolean;
  compact?: boolean;
  className?: string;
}

const AXES: Array<{ key: AttributeKey; label: string; shortLabel: string }> = [
  { key: 'performance', label: 'Leistung', shortLabel: 'Leist.' },
  { key: 'style', label: 'Stil', shortLabel: 'Stil' },
  { key: 'comfort', label: 'Komfort', shortLabel: 'Komf.' },
  { key: 'safety', label: 'Sicherheit', shortLabel: 'Sich.' },
  { key: 'reliability', label: 'Zuverläss.', shortLabel: 'Zuverl.' },
  { key: 'efficiency', label: 'Effizienz', shortLabel: 'Effiz.' },
];

const RINGS = [25, 50, 75, 100];

function clampAttr(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  axisIndex: number,
  totalAxes: number
): { x: number; y: number } {
  const angle = -Math.PI / 2 + (axisIndex * 2 * Math.PI) / totalAxes;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

function buildPolygonPoints(
  values: VehicleAttributes,
  cx: number,
  cy: number,
  maxRadius: number
): string {
  return AXES.map((axis, i) => {
    const val = clampAttr(values[axis.key]);
    const pt = polarToCartesian(cx, cy, (val / 100) * maxRadius, i, AXES.length);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');
}

export const RadarChart: React.FC<RadarChartProps> = ({
  attributes,
  referenceAttributes,
  size = 220,
  showValues = true,
  compact = false,
  className = '',
}) => {
  const vbWidth = 280;
  const vbHeight = 236;
  const cx = vbWidth / 2;
  const cy = vbHeight / 2 + 2;
  const maxRadius = compact ? 64 : 70;
  const labelRadius = maxRadius + (compact ? 17 : 21);

  const primaryPoints = buildPolygonPoints(attributes, cx, cy, maxRadius);
  const referencePoints = referenceAttributes
    ? buildPolygonPoints(referenceAttributes, cx, cy, maxRadius)
    : null;

  return (
    <div className={`flex flex-col items-center justify-center ${className}`}>
      <svg
        viewBox={`0 0 ${vbWidth} ${vbHeight}`}
        width={size}
        height={Math.round((size * vbHeight) / vbWidth)}
        role="img"
        aria-label="Fahrzeug-Attribut-Radar"
        className="max-w-full h-auto overflow-visible select-none"
      >
        {/* Concentric Hex Rings */}
        {RINGS.map((ring) => {
          const pts = AXES.map((_, i) => {
            const p = polarToCartesian(cx, cy, (ring / 100) * maxRadius, i, AXES.length);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          }).join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="var(--chart-grid)"
              strokeWidth={ring === 100 ? 1.4 : 1}
              strokeDasharray={ring === 50 ? '2 2' : undefined}
            />
          );
        })}

        {/* Radial Axes */}
        {AXES.map((axis, i) => {
          const outer = polarToCartesian(cx, cy, maxRadius, i, AXES.length);
          return (
            <line
              key={axis.key}
              x1={cx}
              y1={cy}
              x2={outer.x}
              y2={outer.y}
              stroke="var(--chart-grid)"
              strokeWidth={1}
            />
          );
        })}

        {/* Scale markers along top axis */}
        {!compact && (
          <>
            <text
              x={cx + 3}
              y={cy - maxRadius * 0.5 + 3}
              fontSize="8"
              fill="var(--text-muted)"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              50
            </text>
            <text
              x={cx + 3}
              y={cy - maxRadius + 8}
              fontSize="8"
              fill="var(--text-muted)"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              100
            </text>
          </>
        )}

        {/* Optional Reference Polygon (e.g. Vorgänger / Basis) */}
        {referencePoints && (
          <polygon
            points={referencePoints}
            fill="none"
            stroke="var(--chart-reference)"
            strokeWidth={1.75}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}

        {/* Primary Attribute Polygon */}
        <polygon
          points={primaryPoints}
          fill="var(--chart-primary-fill)"
          stroke="var(--chart-primary)"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />

        {/* Vertex Dots */}
        {AXES.map((axis, i) => {
          const val = clampAttr(attributes[axis.key]);
          const pt = polarToCartesian(cx, cy, (val / 100) * maxRadius, i, AXES.length);
          return (
            <circle
              key={`${axis.key}-dot`}
              cx={pt.x}
              cy={pt.y}
              r={compact ? 2.6 : 3.2}
              fill="var(--chart-primary)"
              stroke="var(--bg-surface)"
              strokeWidth={1.2}
            />
          );
        })}

        {/* Axis Labels & Live Scores */}
        {AXES.map((axis, i) => {
          const pos = polarToCartesian(cx, cy, labelRadius, i, AXES.length);
          const val = Math.round(clampAttr(attributes[axis.key]));

          let textAnchor: 'start' | 'middle' | 'end' = 'middle';
          if (i === 1 || i === 2) textAnchor = 'start';
          if (i === 4 || i === 5) textAnchor = 'end';

          const dyOffset = i === 0 ? -4 : i === 3 ? 8 : 0;

          return (
            <g key={`${axis.key}-label`} transform={`translate(${pos.x.toFixed(1)}, ${(pos.y + dyOffset).toFixed(1)})`}>
              <text
                x={0}
                y={0}
                textAnchor={textAnchor}
                fontSize={compact ? '9.5' : '10.5'}
                fontWeight="600"
                fill="var(--text-primary)"
                style={{ fontFamily: 'var(--font-ui)' }}
              >
                {compact ? axis.shortLabel : axis.label}
              </text>
              {showValues && (
                <text
                  x={0}
                  y={compact ? 10 : 12}
                  textAnchor={textAnchor}
                  fontSize={compact ? '9' : '10'}
                  fontWeight="700"
                  fill="var(--accent-text)"
                  style={{ fontFamily: 'var(--font-mono)' }}
                >
                  {val}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
