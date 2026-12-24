import React, { useState } from 'react';
import { STATIC_DATASET } from '../../data/index';
import {
  RACE_EFFORTS,
  RACE_EFFORT_ORDER,
  RACE_KINDS,
  canRace,
  computeRaceCostUsd,
  computeRaceFitness,
  estimateRaceOutlook,
  getRace,
} from '../../engine/modules/motorsport';
import { useGameStore } from '../../store/useGameStore';
import { useUiStore } from '../../store/useUiStore';
import { BottomSheet } from '../components/BottomSheet';
import { OptionRow } from '../components/OptionRow';
import { formatCurrency } from '../components/UiPrimitives';
import { findPlanned, planCommand } from '../lib/planCommand';

/** Enter one of your cars in the race of the coming quarter */
export const RaceEntrySheet: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const open = useUiStore((s) => s.showRaceSheet);
  const setOpen = useUiStore((s) => s.setShowRaceSheet);
  const [chosenModelId, setChosenModelId] = useState<string | null>(null);

  if (!gameState) return null;
  const { playerCompany: company, date } = gameState;
  const race = getRace(company.homeRegionId, date.year, date.quarter);
  if (!race) return null;

  const kind = RACE_KINDS[race.kind];
  const models = company.models
    .filter(canRace)
    .sort((a, b) => computeRaceFitness(b, race.kind) - computeRaceFitness(a, race.kind));
  const entry = findPlanned(pendingCommands, 'enterRace')?.payload;
  const model =
    models.find((m) => m.id === entry?.modelId) ??
    models.find((m) => m.id === chosenModelId) ??
    models[0];

  return (
    <BottomSheet
      open={open}
      onOpenChange={setOpen}
      title={race.name}
      subtitle={`${kind.label}, ${date.quarter}. Quartal ${date.year}`}
      footer={
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="era-btn era-btn-primary mb-3 w-full min-h-[48px]"
        >
          Fertig
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        <img
          src={`${import.meta.env.BASE_URL}magazine/proving_ground.webp`}
          alt="Zwei Rennwagen auf der Strecke"
          loading="lazy"
          className="block h-auto w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)]"
        />
        <p className="font-ui text-[13px] leading-snug text-[var(--text-secondary)]">
          {kind.description} Unter den ersten drei steigt das Interesse an diesem Auto ein Jahr lang,
          dazu gibt es Bekanntheit, ein besseres Markenbild und Preisgeld. Sonst ist das Geld weg.
        </p>

        {!model ? (
          <p className="font-ui text-[13px] font-semibold text-[var(--text-primary)]">
            Sie brauchen zuerst ein fertiges Auto.
          </p>
        ) : (
          <>
            {models.length > 1 && (
              <label className="font-ui flex flex-col gap-1 text-[13px] font-semibold text-[var(--text-primary)]">
                Auto
                <select
                  value={model.id}
                  onChange={(e) => {
                    setChosenModelId(e.target.value);
                    if (entry) {
                      planCommand('enterRace', {
                        type: 'enterRace',
                        payload: { ...entry, modelId: e.target.value },
                      });
                    }
                  }}
                  className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] px-2.5 text-[13px] text-[var(--text-primary)]"
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} (Eignung {Math.round(computeRaceFitness(m, race.kind))} von 100)
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="flex flex-col gap-1.5" role="radiogroup" aria-label="Teilnahme">
              <OptionRow
                selected={!entry}
                onSelect={() => planCommand('enterRace', null)}
                title="Nicht teilnehmen"
                value=""
                detail="Die Rivalen fahren ohne Sie"
              />
              {RACE_EFFORT_ORDER.map((effort) => {
                const cfg = RACE_EFFORTS[effort];
                const costUsd = computeRaceCostUsd(effort, date.year);
                const outlook = estimateRaceOutlook(gameState, model, effort, STATIC_DATASET);
                return (
                  <OptionRow
                    key={effort}
                    selected={entry?.effort === effort}
                    disabled={company.cashUsd < costUsd}
                    onSelect={() =>
                      planCommand('enterRace', {
                        type: 'enterRace',
                        payload: { modelId: model.id, effort },
                      })
                    }
                    title={cfg.label}
                    value={formatCurrency(costUsd)}
                    detail={
                      company.cashUsd < costUsd
                        ? 'Dafür reicht die Kasse nicht'
                        : `Platz 1 bis 3: etwa ${outlook?.podiumPct ?? 0} % · Ausfall: ${outlook?.dropoutPct ?? 0} %`
                    }
                    description={entry?.effort === effort ? cfg.description : undefined}
                  />
                );
              })}
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
};
