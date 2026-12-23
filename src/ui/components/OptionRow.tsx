import React from 'react';

export interface OptionRowProps {
  selected: boolean;
  disabled?: boolean;
  title: string;
  value: string;
  detail: string;
  /** Only shown for the chosen option, so the list stays short */
  description?: string;
  onSelect: () => void;
}

/** One choice in a list of alternatives, use inside an element with role="radiogroup" */
export const OptionRow: React.FC<OptionRowProps> = ({
  selected,
  disabled,
  title,
  value,
  detail,
  description,
  onSelect,
}) => (
  <button
    type="button"
    role="radio"
    aria-checked={selected}
    disabled={disabled}
    onClick={onSelect}
    className={`font-ui min-h-[52px] w-full rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left ${
      selected
        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
    } ${disabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'}`}
  >
    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span className="text-[13px] font-bold text-[var(--text-primary)]">{title}</span>
      <span className="font-mono-num text-xs font-bold text-[var(--accent-text)]">{value}</span>
    </span>
    <span className="block text-xs leading-snug text-[var(--text-secondary)]">{detail}</span>
    {description && (
      <span className="mt-1 block text-xs leading-snug text-[var(--text-secondary)]">
        {description}
      </span>
    )}
  </button>
);
