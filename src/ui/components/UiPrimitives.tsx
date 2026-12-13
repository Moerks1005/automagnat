import React, { useId } from 'react';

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
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  variant?: 'default' | 'accent' | 'subtle';
  className?: string;
  onClick?: () => void;
  children: React.ReactNode;
}

export const EraCard: React.FC<EraCardProps> = ({
  title,
  subtitle,
  headerRight,
  variant = 'default',
  className = '',
  onClick,
  children,
}) => {
  const variantClass =
    variant === 'accent'
      ? 'era-card-accent'
      : variant === 'subtle'
        ? 'rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]'
        : 'era-card';

  const interactiveClass = onClick
    ? 'cursor-pointer text-left w-full active:scale-[0.99] transition-transform'
    : '';

  const content = (
    <div className="p-3.5 sm:p-4">
      {(title || subtitle || headerRight) && (
        <div className="mb-3 flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
          <div className="min-w-0 flex-1">
            {title && (
              <h3 className="font-display text-base font-bold leading-tight text-[var(--text-primary)] truncate">
                {title}
              </h3>
            )}
            {subtitle && (
              <p className="font-ui mt-0.5 text-xs text-[var(--text-muted)] line-clamp-2">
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
  const displayValue = formatValue ? formatValue(value) : `${formatNumber(value)}${unit}`;

  return (
    <div className={`w-full select-none ${disabled ? 'opacity-55' : ''} ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="font-ui text-sm font-semibold text-[var(--text-primary)]"
        >
          {label}
        </label>
        <span className="font-mono-num shrink-0 rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)] border border-[var(--border-subtle)]">
          {displayValue}
        </span>
      </div>

      <input
        id={inputId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={displayValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className="era-slider mt-1"
      />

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
  label: string;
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
        gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))`,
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
            className={`font-ui flex min-h-[44px] items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2 font-semibold transition-colors ${
              size === 'sm' ? 'text-xs' : 'text-xs sm:text-sm'
            } ${
              isActive
                ? 'bg-[var(--accent-primary)] text-[var(--text-on-accent)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]'
            } ${opt.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span className="truncate">{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`font-mono-num rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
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
