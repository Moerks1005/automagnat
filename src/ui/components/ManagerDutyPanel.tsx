import React from 'react';
import { DEFAULT_INVESTMENT_PCT } from '../../engine/modules/managerSkill';
import type { ManagerState } from '../../engine/types/gameState';
import { SliderField } from './UiPrimitives';

type Rules = ManagerState['rules'];

interface Duty {
  rule: string;
  label: string;
  hint: string;
  /** Duties that existed from the start count as on when a save does not mention them */
  isOnByDefault?: boolean;
}

const DUTIES: Record<'sales' | 'production', Duty[]> = {
  sales: [
    {
      rule: 'autoPriceEnabled',
      label: 'Preise festlegen',
      hint: 'Richtet sich danach, was Kunden für Ihr Auto zahlen würden.',
    },
    {
      rule: 'autoMarkets',
      label: 'Länder öffnen und schließen',
      hint: 'Verkauft nur dort, wo nach Fracht und Zoll Gewinn bleibt.',
    },
    {
      rule: 'autoDealers',
      label: 'Händlernetz ausbauen',
      hint: 'Höchstens ein Schritt pro Quartal, wenn er sich in zwei Jahren bezahlt macht.',
    },
    {
      rule: 'autoAdvertising',
      label: 'Werbung planen',
      hint: 'Etwa 3 % des Umsatzes, dazu Kampagnen für Ihren Schwerpunkt im Markenbild.',
    },
  ],
  production: [
    {
      rule: 'autoAdjustVolume',
      label: 'Stückzahlen planen',
      hint: 'Baut, was voraussichtlich gekauft wird, abzüglich der Autos im Lager.',
      isOnByDefault: true,
    },
    {
      rule: 'autoAssignModels',
      label: 'Modelle auf Werke verteilen',
      hint: 'Gibt neuen Modellen einen Platz und kauft dafür nötige Linien.',
    },
    {
      rule: 'autoExpand',
      label: 'Hallen und Schichten anpassen',
      hint: 'Baut aus, wenn mehr Autos gefragt sind, und streicht Schichten bei Flaute.',
    },
    {
      rule: 'autoOptimizeExportRouting',
      label: 'Autos auf Länder verteilen',
      hint: 'Schickt sie dorthin, wo sich Käufer finden.',
      isOnByDefault: true,
    },
  ],
};

const STAYS_WITH_PLAYER: Record<'sales' | 'production', string> = {
  sales: 'Bei Ihnen bleiben Garantie, Ratenkauf und der Schwerpunkt im Markenbild.',
  production:
    'Bei Ihnen bleiben neue Werke, der Umbau auf eine modernere Fertigung und die Belegschaft.',
};

function isOn(rules: Rules, duty: Duty): boolean {
  const value = rules[duty.rule];
  return value === undefined ? duty.isOnByDefault === true : value === true;
}

interface ManagerDutyPanelProps {
  role: 'sales' | 'production';
  rules: Rules;
  onChange: (rules: Rules) => void;
}

export const ManagerDutyPanel: React.FC<ManagerDutyPanelProps> = ({ role, rules, onChange }) => {
  const duties = DUTIES[role];
  const hasAll = duties.every((duty) => isOn(rules, duty));
  const setAll = () =>
    onChange({ ...rules, ...Object.fromEntries(duties.map((duty) => [duty.rule, true])) });

  return (
    <>
      {!hasAll && (
        <button type="button" onClick={setAll} className="era-btn era-btn-primary w-full text-xs">
          Alle Aufgaben übergeben
        </button>
      )}
      <div className="space-y-2">
        {duties.map((duty) => {
          const on = isOn(rules, duty);
          return (
            <button
              key={duty.rule}
              type="button"
              role="switch"
              aria-checked={on}
              onClick={() => onChange({ ...rules, [duty.rule]: !on })}
              className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-left font-ui"
            >
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-[var(--text-primary)]">
                  {duty.label}
                </span>
                <span className="block text-[11px] leading-snug text-[var(--text-secondary)]">
                  {duty.hint}
                </span>
              </span>
              <span
                className={`font-mono-num shrink-0 rounded px-2 py-0.5 text-xs font-bold ${
                  on
                    ? 'bg-[var(--status-green-bg)] text-[var(--status-green-text)]'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {on ? 'An' : 'Aus'}
              </span>
            </button>
          );
        })}
      </div>

      <SliderField
        label="Darf pro Quartal ausgeben (Anteil der Kasse)"
        value={Number(rules.investmentPct ?? DEFAULT_INVESTMENT_PCT)}
        min={0}
        max={50}
        step={5}
        unit=" %"
        onChange={(val) => onChange({ ...rules, investmentPct: val })}
      />

      {role === 'sales' ? (
        <>
          <SliderField
            label="Mindestgewinn pro Auto"
            value={Number(rules.minTargetMarginPct ?? 14)}
            min={5}
            max={40}
            step={1}
            unit=" %"
            onChange={(val) => onChange({ ...rules, minTargetMarginPct: val })}
          />
          <SliderField
            label="Rabatt auf Lagerautos nach"
            value={Number(rules.clearanceDiscountThresholdQuarters ?? 2)}
            min={1}
            max={6}
            step={1}
            unit=" Quartalen"
            onChange={(val) => onChange({ ...rules, clearanceDiscountThresholdQuarters: val })}
          />
        </>
      ) : (
        <SliderField
          label="Reserve über der Nachfrage"
          value={Number(rules.safetyBufferPct ?? 15)}
          min={0}
          max={50}
          step={5}
          unit=" %"
          onChange={(val) => onChange({ ...rules, safetyBufferPct: val })}
        />
      )}
      <p className="font-ui text-[11px] leading-snug text-[var(--text-muted)]">
        {STAYS_WITH_PLAYER[role]} Was Sie selbst ändern, gilt für dieses Quartal. Danach entscheidet
        wieder die Leitung, außer Sie schalten die Aufgabe aus.
      </p>
    </>
  );
};
