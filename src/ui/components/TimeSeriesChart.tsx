import React, { useEffect, useMemo, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

export interface TimeSeriesInput {
  label: string;
  values: number[];
  color: string;
  fill?: string;
  dash?: number[];
}

export interface TimeSeriesChartProps {
  dates: string[];
  series: TimeSeriesInput[];
  height?: number;
  formatValue?: (value: number) => string;
  emptyText?: string;
  className?: string;
}

function resolveCssColor(tokenOrColor: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const match = tokenOrColor.match(/^var\((--[^,)]+)(?:,\s*([^)]+))?\)$/);
  if (!match) return tokenOrColor;
  const computed = getComputedStyle(document.documentElement)
    .getPropertyValue(match[1])
    .trim();
  return computed || match[2]?.trim() || fallback;
}

function defaultFormatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.', ',')}M`;
  }
  if (abs >= 10_000) {
    return `${(value / 1_000).toFixed(0)}k`;
  }
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 }).format(value);
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  dates,
  series,
  height = 200,
  formatValue = defaultFormatNumber,
  emptyText = 'Noch zu wenig Quartalsdaten für einen Zeitverlauf.',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(320);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [themeRevision, setThemeRevision] = useState<number>(0);

  // Observe container resize for mobile responsiveness
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = Math.floor(el.getBoundingClientRect().width);
      if (w > 40) {
        setContainerWidth(w);
      }
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => updateSize());
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, []);

  // Re-read computed CSS theme colors whenever [data-era] switches
  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') {
      return;
    }
    const observer = new MutationObserver(() => {
      setThemeRevision((n) => n + 1);
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-era'],
    });
    return () => observer.disconnect();
  }, []);

  const hasEnoughData = dates.length >= 2 && series.length > 0;

  const resolvedSeries = useMemo(
    () =>
      series.map((s) => ({
        ...s,
        resolvedColor: resolveCssColor(s.color, '#162A45'),
        resolvedFill: s.fill ? resolveCssColor(s.fill, 'transparent') : undefined,
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, themeRevision]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !hasEnoughData) {
      if (plotRef.current) {
        plotRef.current.destroy();
        plotRef.current = null;
      }
      return;
    }

    const axisStroke = resolveCssColor('var(--text-secondary)', '#314763');
    const gridStroke = resolveCssColor('var(--chart-grid)', 'rgba(22, 42, 69, 0.16)');
    const monoFont = resolveCssColor('var(--font-mono)', 'monospace');
    const axisFont = `10px ${monoFont}`;

    const xVals = dates.map((_, idx) => idx);
    const alignedData: uPlot.AlignedData = [
      xVals,
      ...resolvedSeries.map((s) =>
        xVals.map((i) => {
          const val = s.values[i];
          return typeof val === 'number' && Number.isFinite(val) ? val : null;
        })
      ),
    ];

    const uSeries: uPlot.Series[] = [
      {},
      ...resolvedSeries.map((s) => ({
        label: s.label,
        stroke: s.resolvedColor,
        fill: s.resolvedFill,
        width: 2.2,
        dash: s.dash,
        points: {
          show: dates.length <= 16,
          size: 4,
          fill: s.resolvedColor,
        },
      })),
    ];

    const opts: uPlot.Options = {
      width: Math.max(200, containerWidth),
      height,
      padding: [10, 34, 4, 10],
      legend: { show: false },
      cursor: {
        drag: { x: false, y: false },
        points: { size: 6 },
      },
      scales: {
        x: { time: false },
        y: {
          auto: true,
        },
      },
      axes: [
        {
          stroke: axisStroke,
          font: axisFont,
          grid: { stroke: gridStroke, width: 1 },
          ticks: { stroke: gridStroke, width: 1 },
          splits: () => {
            if (dates.length <= 4) {
              return dates.map((_, i) => i);
            }
            const maxTicks = Math.max(2, Math.floor((containerWidth - 60) / 68));
            const step = Math.max(1, Math.ceil((dates.length - 1) / (maxTicks - 1)));
            const out: number[] = [];
            for (let i = 0; i < dates.length; i += step) {
              out.push(i);
            }
            if (out[out.length - 1] !== dates.length - 1) {
              out.push(dates.length - 1);
            }
            return out;
          },
          values: (_u, splits) =>
            splits.map((v) => {
              const idx = Math.round(v);
              return idx >= 0 && idx < dates.length && Math.abs(v - idx) < 0.01
                ? dates[idx]
                : '';
            }),
        },
        {
          stroke: axisStroke,
          font: axisFont,
          size: 56,
          grid: { stroke: gridStroke, width: 1 },
          ticks: { stroke: gridStroke, width: 1 },
          values: (_u, splits) => splits.map((v) => formatValue(v)),
        },
      ],
      series: uSeries,
      hooks: {
        setCursor: [
          (u) => {
            const idx = u.cursor.idx;
            setHoverIdx(typeof idx === 'number' ? idx : null);
          },
        ],
      },
    };

    if (plotRef.current) {
      plotRef.current.destroy();
      plotRef.current = null;
    }

    const plot = new uPlot(opts, alignedData, el);
    plotRef.current = plot;

    return () => {
      plot.destroy();
      plotRef.current = null;
    };
  }, [containerWidth, dates, formatValue, hasEnoughData, height, resolvedSeries, themeRevision]);

  const activeIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < dates.length
      ? hoverIdx
      : Math.max(0, dates.length - 1);

  return (
    <div className={`w-full overflow-hidden ${className}`}>
      {/* Custom Mobile-Friendly Live Legend */}
      {series.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
          <span className="font-mono-num text-[11px] font-semibold text-[var(--text-muted)]">
            {dates[activeIdx] ?? '—'}
          </span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {resolvedSeries.map((s) => {
              const rawVal = s.values[activeIdx];
              const valLabel =
                typeof rawVal === 'number' && Number.isFinite(rawVal)
                  ? formatValue(rawVal)
                  : '—';
              return (
                <div key={s.label} className="flex items-center gap-1.5 text-xs">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: s.resolvedColor }}
                  />
                  <span className="font-ui text-[var(--text-secondary)]">{s.label}:</span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {valLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!hasEnoughData ? (
        <div
          style={{ height }}
          className="flex flex-col items-center justify-center rounded-[var(--radius-control)] border border-dashed border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 text-center"
        >
          <p className="font-ui text-xs text-[var(--text-muted)]">{emptyText}</p>
        </div>
      ) : (
        <div
          ref={containerRef}
          className="era-uplot-wrap w-full overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1"
        />
      )}
    </div>
  );
};
