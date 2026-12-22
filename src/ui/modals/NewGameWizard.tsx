import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Dices,
  Factory,
  FolderOpen,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { STATIC_DATASET } from '../../data/index';
import { PLAYER_STARTING_CASH } from '../../engine/initGame';
import { getRegionMacroAtDate } from '../../engine/interpolator';
import type { DifficultyPreset } from '../../engine/types/gameState';
import { resolveRegionName } from '../../storage/namePackService';
import { saveService, type SaveSlotSummary } from '../../storage/saveService';
import { useGameStore } from '../../store/useGameStore';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore } from '../../store/useUiStore';
import pkg from '../../../package.json';
import { EraCard, formatCurrency } from '../components/UiPrimitives';

export interface NewGameWizardProps {
  canCancel?: boolean;
  onCancel?: () => void;
  onComplete?: () => void;
}

interface DifficultyOption {
  id: DifficultyPreset;
  title: string;
  subtitle: string;
  startCashLabel: string;
  badge?: string;
}

const DIFFICULTY_OPTIONS: DifficultyOption[] = [
  {
    id: 'realistic',
    title: 'Realistisch',
    subtitle: 'Scharfer Wettbewerb und spürbare Krisen.',
    startCashLabel: `${formatCurrency(PLAYER_STARTING_CASH.realistic)} Startkapital`,
    badge: 'Standard',
  },
  {
    id: 'hardcore',
    title: 'Schwer',
    subtitle: 'Stärkere Rivalen, strengere Banken, weniger Geld.',
    startCashLabel: `${formatCurrency(PLAYER_STARTING_CASH.hardcore)} Startkapital`,
  },
  {
    id: 'pioneer',
    title: 'Leicht',
    subtitle: 'Mehr Geld und etwas schwächere Rivalen.',
    startCashLabel: `${formatCurrency(PLAYER_STARTING_CASH.pioneer)} Startkapital`,
  },
];

function difficultyLabel(diff?: DifficultyPreset): string {
  switch (diff) {
    case 'hardcore':
      return 'Schwer';
    case 'pioneer':
      return 'Leicht';
    default:
      return 'Realistisch';
  }
}

export const NewGameWizard: React.FC<NewGameWizardProps> = ({
  canCancel = false,
  onCancel,
  onComplete,
}) => {
  const startNewGame = useGameStore((s) => s.startNewGame);
  const loadSave = useGameStore((s) => s.loadSave);
  const isProcessing = useGameStore((s) => s.isProcessing);
  const error = useGameStore((s) => s.error);
  const resetError = useGameStore((s) => s.resetError);

  const savedPacks = useNamePackStore((s) => s.savedPacks);
  const activePack = useNamePackStore((s) => s.activePack);
  const loadPacks = useNamePackStore((s) => s.loadPacks);
  const selectPack = useNamePackStore((s) => s.selectPack);

  const setActiveTab = useUiStore((s) => s.setActiveTab);

  const [companyName, setCompanyName] = useState('Automagnat Motorenwerke');
  const [homeRegionId, setHomeRegionId] = useState('central_europe');
  const [difficulty, setDifficulty] = useState<DifficultyPreset>('realistic');
  const [seedInput, setSeedInput] = useState('190001');
  const [selectedPackId, setSelectedPackId] = useState(activePack.packId);
  const [saves, setSaves] = useState<SaveSlotSummary[]>([]);
  const [loadingSaves, setLoadingSaves] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    void loadPacks();
    let mounted = true;
    saveService
      .listSaves()
      .then((list) => {
        if (mounted) {
          setSaves(list);
          setLoadingSaves(false);
        }
      })
      .catch(() => {
        if (mounted) setLoadingSaves(false);
      });
    return () => {
      mounted = false;
    };
  }, [loadPacks]);

  useEffect(() => {
    if (savedPacks.some((p) => p.packId === activePack.packId)) {
      setSelectedPackId(activePack.packId);
    }
  }, [activePack.packId, savedPacks]);

  const currentPack =
    savedPacks.find((p) => p.packId === selectedPackId) ?? activePack;

  const handleRandomSeed = () => {
    const nextSeed = Math.floor(100000 + Math.random() * 899999);
    setSeedInput(String(nextSeed));
  };

  const handleStartNewGame = async (e: React.FormEvent) => {
    e.preventDefault();
    resetError();
    const parsedSeed = Number.parseInt(seedInput.trim(), 10);
    const finalSeed =
      Number.isFinite(parsedSeed) && parsedSeed !== 0
        ? Math.abs(parsedSeed)
        : 190001;

    await startNewGame({
      companyName: companyName.trim() || 'Automagnat Motorenwerke',
      homeRegionId,
      difficulty,
      seed: finalSeed,
      namePackId: selectedPackId,
    });

    if (!useGameStore.getState().error && useGameStore.getState().gameState) {
      setActiveTab('hq');
      onComplete?.();
    }
  };

  const handleLoadSave = async (saveId: string) => {
    resetError();
    await loadSave(saveId);
    if (!useGameStore.getState().error && useGameStore.getState().gameState) {
      setActiveTab('hq');
      onComplete?.();
    }
  };

  const handleDeleteSave = async (saveId: string) => {
    await saveService.deleteSave(saveId);
    const updated = await saveService.listSaves();
    setSaves(updated);
    setConfirmDeleteId(null);
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-3.5 px-3 py-4 pb-8 overflow-x-hidden">
      {/* Kopfzeile */}
      <EraCard variant="accent">
        <div className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-mono-num text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-text)]">
                1900 – 1935 · Wirtschaftssimulation · v{pkg.version}
              </div>
              <h1 className="font-display text-2xl font-bold leading-tight text-[var(--text-primary)]">
                Automagnat
              </h1>
              <p className="font-ui mt-1 text-xs text-[var(--text-secondary)]">
                Gründen Sie Ihren eigenen Automobilkonzern, konstruieren Sie Motoren und meistern Sie Weltkriege, Wirtschaftskrisen und strenge Zulassungsgesetze.
              </p>
            </div>

            {canCancel && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="era-btn era-btn-secondary shrink-0 text-xs"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Zurück</span>
              </button>
            )}
          </div>
        </div>
      </EraCard>

      {error && (
        <div
          role="alert"
          style={{
            backgroundColor: 'var(--status-red-bg)',
            borderColor: 'var(--status-red-border)',
            color: 'var(--status-red-text)',
          }}
          className="flex items-center justify-between gap-2 rounded-[var(--radius-card)] border px-3 py-2.5 text-xs font-ui"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="break-words">{error}</span>
          </div>
          <button
            type="button"
            onClick={resetError}
            className="min-h-[44px] min-w-[44px] shrink-0 px-2 font-bold underline cursor-pointer"
          >
            OK
          </button>
        </div>
      )}

      {/* Vorhandene Spielstände */}
      {!loadingSaves && saves.length > 0 && (
        <EraCard
          title={`Vorhandene Spielstände (${saves.length})`}
          subtitle="Gespeichertes Werk sofort fortsetzen"
          headerRight={<FolderOpen className="h-4 w-4 text-[var(--accent-text)]" />}
        >
          <div className="flex flex-col gap-2">
            {saves.map((save) => {
              const isConfirming = confirmDeleteId === save.id;
              return (
                <div
                  key={save.id}
                  className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-[var(--text-primary)] truncate">
                        {save.companyName}
                      </span>
                      <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                        {save.year} Q{save.quarter}
                      </span>
                    </div>
                    <div className="font-ui mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
                      {typeof save.cashUsd === 'number' && (
                        <span className="font-mono-num font-semibold text-[var(--text-secondary)]">
                          {formatCurrency(save.cashUsd, { compact: true })}
                        </span>
                      )}
                      <span>{difficultyLabel(save.difficulty)}</span>
                      <span>
                        {new Date(save.updatedAt).toLocaleDateString('de-DE', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {isConfirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSave(save.id)}
                          style={{
                            backgroundColor: 'var(--status-red-border)',
                            color: '#FFFFFF',
                          }}
                          className="era-btn text-xs"
                        >
                          Endgültig löschen
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="era-btn era-btn-secondary text-xs"
                        >
                          Abbruch
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() => void handleLoadSave(save.id)}
                          className="era-btn era-btn-primary flex-1 text-xs sm:flex-initial"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Laden</span>
                        </button>
                        <button
                          type="button"
                          disabled={isProcessing}
                          aria-label={`Spielstand ${save.companyName} löschen`}
                          onClick={() => setConfirmDeleteId(save.id)}
                          className="era-btn era-btn-secondary px-2.5 text-xs"
                        >
                          <Trash2 className="h-4 w-4 text-[var(--status-red-text)]" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </EraCard>
      )}

      {/* Neues Spiel konfigurieren */}
      <form onSubmit={(e) => void handleStartNewGame(e)} className="flex flex-col gap-3.5">
        {/* 1. Firmenname & Seed */}
        <EraCard
          title="1. Ihre Firma"
          subtitle="So heißt Ihre Marke im Spiel"
          headerRight={<Factory className="h-4 w-4 text-[var(--accent-text)]" />}
        >
          <div className="flex flex-col gap-3">
            <div>
              <label
                htmlFor="wizard-company-name"
                className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
              >
                Firmenname
              </label>
              <input
                id="wizard-company-name"
                type="text"
                maxLength={48}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Automagnat Motorenwerke"
                className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-2 focus:outline-[var(--accent-primary)]"
              />
            </div>

            <details>
              <summary className="font-ui flex min-h-[44px] cursor-pointer items-center text-xs font-semibold text-[var(--accent-text)]">
                Weitere Einstellungen
              </summary>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="wizard-seed"
                    className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Startzahl: Gleiche Zahl ergibt den gleichen Spielverlauf
                  </label>
                  <div className="mt-1 flex items-center gap-1.5">
                    <input
                      id="wizard-seed"
                      type="number"
                      inputMode="numeric"
                      value={seedInput}
                      onChange={(e) => setSeedInput(e.target.value)}
                      placeholder="z.B. 190001"
                      className="font-mono-num min-h-[44px] min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                    />
                    <button
                      type="button"
                      onClick={handleRandomSeed}
                      aria-label="Zufällige Startzahl"
                      title="Zufällige Startzahl"
                      className="era-btn era-btn-secondary shrink-0 px-3 text-xs"
                    >
                      <Dices className="h-4 w-4" />
                      <span>Zufall</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="wizard-namepack"
                    className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Namen der Hersteller und Zulieferer
                  </label>
                  <select
                    id="wizard-namepack"
                    value={selectedPackId}
                    onChange={(e) => {
                      setSelectedPackId(e.target.value);
                      void selectPack(e.target.value);
                    }}
                    className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                  >
                    {savedPacks.map((pack) => (
                      <option key={pack.packId} value={pack.packId}>
                        {pack.packName} ({pack.author})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </details>
          </div>
        </EraCard>

        {/* 2. Schwierigkeitsgrad */}
        <EraCard
          title="2. Schwierigkeitsgrad"
          subtitle="Bestimmt Startkapital, Kreditwürdigkeit und Stärke der Rivalen"
          headerRight={<Sparkles className="h-4 w-4 text-[var(--accent-text)]" />}
        >
          <div className="flex flex-col gap-2">
            {DIFFICULTY_OPTIONS.map((opt) => {
              const selected = difficulty === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDifficulty(opt.id)}
                  aria-pressed={selected}
                  className={`flex min-h-[44px] w-full items-start justify-between gap-3 rounded-[var(--radius-control)] border p-3 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                        {opt.title}
                      </span>
                      {opt.badge && (
                        <span
                          style={{
                            backgroundColor: 'var(--accent-primary)',
                            color: 'var(--text-on-accent)',
                          }}
                          className="font-ui rounded-full px-2 py-0.5 text-[10px] font-bold"
                        >
                          {opt.badge}
                        </span>
                      )}
                    </div>
                    <p className="font-ui mt-0.5 text-xs text-[var(--text-secondary)]">
                      {opt.subtitle}
                    </p>
                    <p className="font-mono-num mt-1 text-xs font-bold text-[var(--accent-text)]">
                      {opt.startCashLabel}
                    </p>
                  </div>
                  <div className="mt-0.5 shrink-0">
                    {selected ? (
                      <CheckCircle2 className="h-5 w-5 text-[var(--accent-primary)]" />
                    ) : (
                      <span className="inline-block h-5 w-5 rounded-full border-2 border-[var(--border-subtle)]" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </EraCard>

        {/* 3. Alle 14 Startregionen */}
        <EraCard
          title="3. Wo steht Ihr erstes Werk?"
          subtitle="Hier verkaufen Sie zuerst. Hohe Kaufkraft und gute Straßen machen den Start leichter."
        >
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STATIC_DATASET.regions.map((region) => {
              const selected = homeRegionId === region.id;
              const macro = getRegionMacroAtDate(region, 1900, 1);
              const displayName = resolveRegionName(
                region.id,
                currentPack,
                region.defaultName
              );

              return (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => setHomeRegionId(region.id)}
                  aria-pressed={selected}
                  className={`flex min-h-[44px] flex-col justify-between gap-1.5 rounded-[var(--radius-control)] border p-2.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] shadow-xs'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-sm font-bold leading-snug text-[var(--text-primary)] truncate">
                        {displayName}
                      </div>
                    </div>
                    {selected && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                    )}
                  </div>

                  <div className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
                    Kaufkraft {formatCurrency(macro.gdpPerCapitaUsd)} · Straßen{' '}
                    {Math.round(macro.roadQuality * 100)} % · Zoll{' '}
                    {Math.round(macro.importTariffPct)} %
                  </div>
                </button>
              );
            })}
          </div>
        </EraCard>

        {/* Launch CTA */}
        <div className="sticky bottom-2 z-20 rounded-[var(--radius-card)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-elevated)]">
          <button
            type="submit"
            disabled={isProcessing}
            className="era-btn era-btn-primary w-full min-h-[48px] text-base"
          >
            <Play className="h-5 w-5" />
            <span>
              {isProcessing
                ? 'Werk wird aufgebaut...'
                : 'Firma gründen und 1900 starten'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
