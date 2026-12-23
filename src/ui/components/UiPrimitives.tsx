import React, { useCallback, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export function formatCurrency(
  amountUsd: number,
  options?: { compact?: boolean; signed?: boolean }
): string {
  const safe = Number.isFinite(amountUsd) ? amountUsd : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : options?.signed && safe > 0 ? '+' : '';

  if (options?.compact) {
    if (abs >= 1_000_000) {
      const val = (abs / 1_000_000).toFixed(2).replace('.', ',');
      return `${sign}$${val}M`;
    }
    if (abs >= 10_000) {
      const val = (abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1).replace('.', ',');
      return `${sign}$${val}k`;
    }
  }

  const formatted = new Intl.NumberFormat('de-DE', {
    maximumFractionDigits: 0,
  }).format(Math.round(abs));

  return `${sign}$${formatted}`;
}

export function formatNumber(
  value: number,
  options?: { decimals?: number; compact?: boolean; suffix?: string }
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const decimals = options?.decimals ?? 0;
  const suffix = options?.suffix ?? '';

  if (options?.compact) {
    const abs = Math.abs(safe);
    const sign = safe < 0 ? '-' : '';
    if (abs >= 1_000_000) {
      return `${sign}${(abs / 1_000_000).toFixed(1).replace('.', ',')}M${suffix}`;
    }
    if (abs >= 10_000) {
      return `${sign}${(abs / 1_000).toFixed(1).replace('.', ',')}k${suffix}`;
    }
  }

  const formatted = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);

  return `${formatted}${suffix}`;
}

export interface EraCardProps {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  headerRight?: React.ReactNode;
  variant?: 'default' | 'accent' | 'subtle';
  className?: string;
  onClick?: () => void;
  /** Header folds the content away; the subtitle should then say what is inside */
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

export const EraCard: React.FC<EraCardProps> = ({
  title,
  subtitle,
  headerRight,
  variant = 'default',
  className = '',
  onClick,
  collapsible = false,
  defaultOpen = false,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const contentId = useId();
  const variantClass =
    variant === 'accent'
      ? 'era-card-accent'
      : variant === 'subtle'
        ? 'rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
        : 'era-card';

  const interactiveClass = onClick
    ? 'cursor-pointer text-left w-full active:scale-[0.99] transition-transform'
    : '';

  if (collapsible) {
    return (
      <section className={`${variantClass} ${className}`}>
        <div className="flex items-center gap-2 pr-3.5 sm:pr-4">
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={contentId}
            onClick={() => setIsOpen((v) => !v)}
            className="flex min-h-[52px] min-w-0 flex-1 cursor-pointer items-center gap-2 py-2.5 pl-3.5 text-left sm:pl-4"
          >
            <ChevronDown
              aria-hidden="true"
              className={`h-4 w-4 shrink-0 text-[var(--accent-text)] transition-transform ${isOpen ? '' : '-rotate-90'}`}
            />
            <span className="min-w-0 flex-1">
              <span className="font-display block text-[15px] font-bold leading-tight text-[var(--text-primary)]">
                {title}
              </span>
              {subtitle && (
                <span className="font-ui mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
                  {subtitle}
                </span>
              )}
            </span>
          </button>
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </div>
        {isOpen && (
          <div
            id={contentId}
            className="min-w-0 border-t border-[var(--border-subtle)] p-3.5 sm:p-4"
          >
            {children}
          </div>
        )}
      </section>
    );
  }

  const content = (
    <div className="p-3.5 sm:p-4">
      {(title || subtitle || headerRight) && (
        <div className="mb-3 flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="font-display text-base font-bold leading-tight text-[var(--text-primary)]">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="font-ui mt-0.5 text-xs text-[var(--text-muted)]">
                {subtitle}
              </p>
            )}
          </div>
          {headerRight && <div className="shrink-0">{headerRight}</div>}
        </div>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${variantClass} ${interactiveClass} ${className}`}
      >
        {content}
      </button>
    );
  }

  return <section className={`${variantClass} ${className}`}>{content}</section>;
};

export interface SliderFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  formatValue?: (val: number) => string;
  unit?: string;
  hint?: string;
  leftLabel?: string;
  rightLabel?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

function quantizeSliderValue(raw: number, min: number, max: number, step: number): number {
  const safeStep = step > 0 ? step : 1;
  const clamped = Math.max(min, Math.min(max, raw));
  const steps = Math.round((clamped - min) / safeStep);
  const snapped = Math.max(min, Math.min(max, min + steps * safeStep));
  const decimals = (safeStep.toString().split('.')[1] ?? '').length;
  return decimals > 0 ? Number(snapped.toFixed(decimals)) : Math.round(snapped);
}

export const SliderField: React.FC<SliderFieldProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  formatValue,
  unit = '',
  hint,
  leftLabel,
  rightLabel,
  disabled = false,
  id,
  className = '',
}) => {
  const autoId = useId();
  const inputId = id ?? autoId;
  const labelId = `${inputId}-label`;
  const trackRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    intent: 'undecided' | 'drag' | 'scroll';
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const safeSpan = Math.max(1e-9, max - min);
  const clampedVal = Math.max(min, Math.min(max, value));
  const pct = ((clampedVal - min) / safeSpan) * 100;
  const displayValue = formatValue ? formatValue(clampedVal) : `${formatNumber(clampedVal)}${unit}`;

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const next = quantizeSliderValue(min + ratio * (max - min), min, max, step);
      if (next !== value) {
        onChange(next);
      }
    },
    [min, max, step, value, onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    if (e.pointerType === 'mouse') {
      e.currentTarget.setPointerCapture(e.pointerId);
      gestureRef.current = {
        pointerId: e.pointerId,
        pointerType: 'mouse',
        startX: e.clientX,
        startY: e.clientY,
        intent: 'drag',
      };
      setIsDragging(true);
      updateFromClientX(e.clientX);
    } else {
      // Touch / pen: do NOT mutate on pointerdown so vertical scrolling never shifts sliders
      gestureRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        intent: 'undecided',
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId || disabled) return;

    if (g.intent === 'scroll') return;

    if (g.intent === 'undecided') {
      const dx = Math.abs(e.clientX - g.startX);
      const dy = Math.abs(e.clientY - g.startY);
      if (dy >= 6 && dy >= dx) {
        g.intent = 'scroll';
        return;
      }
      if (dx >= 10 && dx > dy * 1.25) {
        g.intent = 'drag';
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture is unavailable
        }
        setIsDragging(true);
        updateFromClientX(e.clientX);
      }
      return;
    }

    updateFromClientX(e.clientX);
  };

  const endGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    if (g.intent === 'drag') {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore release errors
      }
    }
    gestureRef.current = null;
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    let delta = 0;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else if (e.key === 'PageUp') delta = step * 10;
    else if (e.key === 'PageDown') delta = -step * 10;
    else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
      return;
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
      return;
    } else {
      return;
    }
    e.preventDefault();
    const next = quantizeSliderValue(clampedVal + delta, min, max, step);
    if (next !== value) onChange(next);
  };

  const nudge = (dir: -1 | 1) => {
    if (disabled) return;
    const next = quantizeSliderValue(clampedVal + dir * step, min, max, step);
    if (next !== value) onChange(next);
  };

  return (
    <div className={`w-full select-none ${disabled ? 'opacity-55' : ''} ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label
          id={labelId}
          htmlFor={inputId}
          className="font-ui text-sm font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
        <span className="font-mono-num shrink-0 rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] border border-[var(--border-subtle)]">
          {displayValue}
        </span>
      </div>

      <div className="mt-1 flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || clampedVal <= min}
          onClick={() => nudge(-1)}
          aria-label={`${label} verringern`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono-num text-sm font-bold text-[var(--text-primary)] active:scale-95 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          −
        </button>

        <div
          id={inputId}
          ref={trackRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={labelId}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={clampedVal}
          aria-valuetext={displayValue}
          aria-disabled={disabled}
          data-vaul-no-drag=""
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onKeyDown={handleKeyDown}
          style={{ touchAction: isDragging ? 'none' : 'pan-y' }}
          className={`relative flex h-11 flex-1 items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] ${
            disabled ? 'cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          {/* Track background */}
          <div className="relative h-2 w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
            {/* Filled track */}
            <div
              style={{
                width: `${pct}%`,
                backgroundColor: 'var(--accent-primary)',
              }}
              className="h-full rounded-full opacity-80"
            />
          </div>

          {/* Thumb */}
          <div
            style={{
              left: `${pct}%`,
              backgroundColor: 'var(--accent-primary)',
              borderColor: 'var(--bg-elevated)',
            }}
            className={`pointer-events-none absolute top-1/2 h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 shadow-md transition-transform ${
              isDragging ? 'scale-110' : ''
            }`}
          />
        </div>

        <button
          type="button"
          disabled={disabled || clampedVal >= max}
          onClick={() => nudge(1)}
          aria-label={`${label} erhöhen`}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono-num text-sm font-bold text-[var(--text-primary)] active:scale-95 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          +
        </button>
      </div>

      {(leftLabel || rightLabel || hint) && (
        <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] font-ui text-[var(--text-muted)]">
          <span>{leftLabel ?? ''}</span>
          {hint && !leftLabel && !rightLabel && <span>{hint}</span>}
          <span className="text-right">{rightLabel ?? ''}</span>
        </div>
      )}
      {hint && (leftLabel || rightLabel) && (
        <p className="mt-1 font-ui text-[11px] leading-snug text-[var(--text-muted)]">{hint}</p>
      )}
    </div>
  );
};

export type TrafficStatus = 'green' | 'yellow' | 'red';

export interface TrafficBadgeProps {
  status: TrafficStatus;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

const DEFAULT_TRAFFIC_LABELS: Record<TrafficStatus, string> = {
  green: 'Zugelassen',
  yellow: 'Strafsteuer',
  red: 'Gesperrt',
};

export const TrafficBadge: React.FC<TrafficBadgeProps> = ({
  status,
  label,
  size = 'md',
  className = '',
}) => {
  const palette =
    status === 'green'
      ? {
          bg: 'var(--status-green-bg)',
          border: 'var(--status-green-border)',
          text: 'var(--status-green-text)',
          dotShape: 'rounded-full',
        }
      : status === 'yellow'
        ? {
            bg: 'var(--status-yellow-bg)',
            border: 'var(--status-yellow-border)',
            text: 'var(--status-yellow-text)',
            dotShape: 'rotate-45 rounded-[2px]',
          }
        : {
            bg: 'var(--status-red-bg)',
            border: 'var(--status-red-border)',
            text: 'var(--status-red-text)',
            dotShape: 'rounded-[2px]',
          };

  const sizeClass =
    size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      style={{
        backgroundColor: palette.bg,
        borderColor: palette.border,
        color: palette.text,
      }}
      className={`font-ui inline-flex items-center gap-1.5 rounded-full border font-semibold leading-none whitespace-nowrap ${sizeClass} ${className}`}
    >
      <span
        aria-hidden="true"
        style={{ backgroundColor: palette.border }}
        className={`inline-block h-2 w-2 shrink-0 ${palette.dotShape}`}
      />
      <span>{label ?? DEFAULT_TRAFFIC_LABELS[status]}</span>
    </span>
  );
};

export interface StatPillProps {
  label: React.ReactNode;
  value: string | number;
  trend?: 'up' | 'down' | 'neutral';
  tone?: 'default' | 'good' | 'warn' | 'bad' | 'accent';
  icon?: React.ReactNode;
  className?: string;
}

export const StatPill: React.FC<StatPillProps> = ({
  label,
  value,
  trend,
  tone = 'default',
  icon,
  className = '',
}) => {
  let style: React.CSSProperties = {
    backgroundColor: 'var(--bg-elevated)',
    borderColor: 'var(--border-subtle)',
    color: 'var(--text-primary)',
  };

  if (tone === 'good') {
    style = {
      backgroundColor: 'var(--status-green-bg)',
      borderColor: 'var(--status-green-border)',
      color: 'var(--status-green-text)',
    };
  } else if (tone === 'warn') {
    style = {
      backgroundColor: 'var(--status-yellow-bg)',
      borderColor: 'var(--status-yellow-border)',
      color: 'var(--status-yellow-text)',
    };
  } else if (tone === 'bad') {
    style = {
      backgroundColor: 'var(--status-red-bg)',
      borderColor: 'var(--status-red-border)',
      color: 'var(--status-red-text)',
    };
  } else if (tone === 'accent') {
    style = {
      backgroundColor: 'var(--accent-soft)',
      borderColor: 'var(--border-primary)',
      color: 'var(--text-primary)',
    };
  }

  const trendGlyph = trend === 'up' ? '▲' : trend === 'down' ? '▼' : '';

  return (
    <div
      style={style}
      className={`inline-flex flex-col justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 min-w-0 ${className}`}
    >
      <div className="font-ui flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-80 truncate">
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="truncate">{label}</span>
      </div>
      <div className="font-mono-num mt-0.5 flex items-baseline gap-1 text-sm font-bold leading-tight truncate">
        <span className="truncate">{value}</span>
        {trendGlyph && (
          <span aria-hidden="true" className="text-[10px]">
            {trendGlyph}
          </span>
        )}
      </div>
    </div>
  );
};

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
  disabled?: boolean;
}

export interface SegmentedTabsProps<T extends string> {
  options: Array<SegmentedTabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>): React.ReactElement {
  return (
    <div
      role="tablist"
      className={`grid w-full gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 ${className}`}
      style={{
        // Five equal tabs would break long words on a narrow phone
        gridTemplateColumns: `repeat(${Math.max(1, options.length)}, ${
          options.length >= 5 ? 'auto' : 'minmax(0, 1fr)'
        })`,
      }}
    >
      {options.map((opt) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={isActive}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={`font-ui relative flex min-h-[44px] min-w-0 items-center justify-center rounded-[calc(var(--radius-control)-2px)] px-0.5 text-center font-semibold leading-tight transition-colors ${
              options.length >= 4
                ? 'text-[11px] tracking-tight sm:text-xs'
                : size === 'sm'
                  ? 'text-xs'
                  : 'text-xs sm:text-sm'
            } ${
              isActive
                ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
            } ${opt.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`font-mono-num absolute right-0.5 top-0.5 rounded-full border border-[var(--border-subtle)] px-1 py-0.5 text-[9px] leading-none ${
                  isActive
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
