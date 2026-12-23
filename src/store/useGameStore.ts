import { create } from 'zustand';
import { resolveBoardEventChoice } from '../engine/modules/events';
import type { NewGameConfig, PlayerCommand } from '../engine/types/commands';
import type { EraThemeId } from '../engine/types/dataSchemas';
import type { GameState } from '../engine/types/gameState';
import type { HistorySnapshot, QuarterReport } from '../engine/types/report';
import { saveService } from '../storage/saveService';
import { simWorkerClient } from '../worker/client';
import { useNamePackStore } from './useNamePackStore';

function resolveEraThemeIdFromState(state: GameState): EraThemeId {
  switch (state.date.currentEraId) {
    case 'era_pioneer_1900':
      return '1900s';
    case 'era_assembly_1920':
      return '1920s';
    case 'era_streamline_1930':
      return '1930s';
    case 'era_midcentury_1950':
      return '1950s';
    case 'era_modern_2020':
      return '2020s';
    default: {
      const year = state.date.year;
      if (year >= 2020) return '2020s';
      if (year >= 2000) return '2000s';
      if (year >= 1980) return '1980s';
      if (year >= 1970) return '1970s';
      if (year >= 1950) return '1950s';
      if (year >= 1929) return '1930s';
      if (year >= 1914) return '1920s';
      return '1900s';
    }
  }
}

function syncDocumentEraAttribute(state: GameState | null): void {
  if (typeof document === 'undefined' || !state) return;
  const themeId = resolveEraThemeIdFromState(state);
  document.documentElement.setAttribute('data-era', themeId);
}

function buildInitialHistorySnapshot(state: GameState): HistorySnapshot {
  const img = state.playerCompany.globalImage;
  const avgBrandImage = Number(
    ((img.prestige + img.sportiness + img.reliability + img.innovation) / 4).toFixed(1)
  );
  const debtUsd = state.playerCompany.loans.reduce((sum, loan) => sum + loan.remainingUsd, 0);

  return {
    quarterIndex: state.date.totalQuartersElapsed,
    year: state.date.year,
    quarter: state.date.quarter,
    cashUsd: state.playerCompany.cashUsd,
    revenueUsd: 0,
    netProfitUsd: 0,
    globalMarketSharePct: 0,
    unitsProduced: 0,
    unitsSold: 0,
    avgBrandImage,
    debtUsd,
  };
}

export interface GameStoreState {
  gameState: GameState | null;
  lastReport: QuarterReport | null;
  pendingCommands: PlayerCommand[];
  historySnapshots: HistorySnapshot[];
  isProcessing: boolean;
  currentSaveId: string | null;
  error: string | null;
  initStorageAndLoadLatest: () => Promise<boolean>;
  startNewGame: (config: NewGameConfig) => Promise<void>;
  loadSave: (saveId: string) => Promise<void>;
  queueCommand: (cmd: PlayerCommand) => void;
  /** Drops noted commands of the given types and notes the new one instead, if there is one */
  replaceCommands: (types: Array<PlayerCommand['type']>, cmd: PlayerCommand | null) => void;
  removePendingCommand: (index: number) => void;
  clearPendingCommands: () => void;
  advanceQuarter: () => Promise<QuarterReport | null>;
  resolveBoardEventImmediate: (eventId: string, choiceId: string) => Promise<string | null>;
  resetError: () => void;
}

/** Keeps open decisions and the last report across reloads; losing them must never block play */
function persistSession(state: GameStoreState): void {
  if (!state.gameState || !state.currentSaveId) return;
  saveService
    .saveSession(state.currentSaveId, {
      quarterIndex: state.gameState.date.totalQuartersElapsed,
      pendingCommands: state.pendingCommands,
      lastReport: state.lastReport,
    })
    .catch((err: unknown) => console.warn('Sitzung konnte nicht gespeichert werden', err));
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  gameState: null,
  lastReport: null,
  pendingCommands: [],
  historySnapshots: [],
  isProcessing: false,
  currentSaveId: null,
  error: null,

  initStorageAndLoadLatest: async () => {
    set({ isProcessing: true, error: null });
    try {
      await useNamePackStore.getState().loadPacks();
      const loaded = await saveService.loadLatestGame();
      if (!loaded) {
        set({ isProcessing: false, gameState: null, currentSaveId: null, historySnapshots: [] });
        return false;
      }

      const historySnapshots = await saveService.getHistorySnapshots(loaded.saveId);
      const session = await saveService.loadSession(loaded.saveId, loaded.state);
      syncDocumentEraAttribute(loaded.state);
      set({
        gameState: loaded.state,
        currentSaveId: loaded.saveId,
        historySnapshots,
        lastReport: session.lastReport,
        pendingCommands: session.pendingCommands,
        isProcessing: false,
      });
      return true;
    } catch (err) {
      set({
        isProcessing: false,
        error:
          err instanceof Error
            ? err.message
            : 'Initialisierung des lokalen Speichers fehlgeschlagen.',
      });
      return false;
    }
  },

  startNewGame: async (config) => {
    set({ isProcessing: true, error: null });
    try {
      if (config.namePackId) {
        await useNamePackStore.getState().selectPack(config.namePackId);
      }

      const initialState = await simWorkerClient.initGame(config);
      const saveId = saveService.generateSaveId(config.companyName);
      const initialSnapshot = buildInitialHistorySnapshot(initialState);

      await saveService.saveGame(saveId, initialState);
      await saveService.appendHistorySnapshot(saveId, initialSnapshot);

      syncDocumentEraAttribute(initialState);
      set({
        gameState: initialState,
        lastReport: null,
        pendingCommands: [],
        historySnapshots: [initialSnapshot],
        currentSaveId: saveId,
        isProcessing: false,
      });
    } catch (err) {
      set({
        isProcessing: false,
        error:
          err instanceof Error
            ? err.message
            : 'Neues Spiel konnte nicht gestartet werden.',
      });
    }
  },

  loadSave: async (saveId) => {
    set({ isProcessing: true, error: null });
    try {
      const state = await saveService.loadGame(saveId);
      if (!state) {
        throw new Error(`Spielstand "${saveId}" existiert nicht mehr.`);
      }
      const historySnapshots = await saveService.getHistorySnapshots(saveId);
      const session = await saveService.loadSession(saveId, state);
      syncDocumentEraAttribute(state);
      set({
        gameState: state,
        lastReport: session.lastReport,
        pendingCommands: session.pendingCommands,
        historySnapshots,
        currentSaveId: saveId,
        isProcessing: false,
      });
    } catch (err) {
      set({
        isProcessing: false,
        error:
          err instanceof Error ? err.message : 'Spielstand konnte nicht geladen werden.',
      });
    }
  },

  queueCommand: (cmd) => {
    set((state) => ({
      pendingCommands: [...state.pendingCommands, cmd],
    }));
  },

  replaceCommands: (types, cmd) => {
    set((state) => {
      const kept = state.pendingCommands.filter((c) => !types.includes(c.type));
      return { pendingCommands: cmd ? [...kept, cmd] : kept };
    });
  },

  removePendingCommand: (index) => {
    set((state) => ({
      pendingCommands: state.pendingCommands.filter((_, i) => i !== index),
    }));
  },

  clearPendingCommands: () => {
    set({ pendingCommands: [] });
  },

  advanceQuarter: async () => {
    const { gameState, pendingCommands, currentSaveId, isProcessing } = get();
    if (!gameState || isProcessing) return null;

    set({ isProcessing: true, error: null });
    try {
      const commandsToExecute = [...pendingCommands];
      const { state: nextState, report } = await simWorkerClient.stepQuarter(
        gameState,
        commandsToExecute
      );

      const saveId = currentSaveId ?? saveService.generateSaveId(nextState.companyName);
      await saveService.saveGame(saveId, nextState);
      await saveService.appendHistorySnapshot(saveId, report.historySnapshot);

      const existingHistory = get().historySnapshots;
      const filteredHistory = existingHistory.filter(
        (h) => h.quarterIndex !== report.historySnapshot.quarterIndex
      );
      const updatedHistory = [...filteredHistory, report.historySnapshot].sort(
        (a, b) => a.quarterIndex - b.quarterIndex
      );

      syncDocumentEraAttribute(nextState);
      set({
        gameState: nextState,
        lastReport: report,
        pendingCommands: [],
        historySnapshots: updatedHistory,
        currentSaveId: saveId,
        isProcessing: false,
      });

      return report;
    } catch (err) {
      set({
        isProcessing: false,
        error:
          err instanceof Error
            ? err.message
            : 'Quartalssimulation konnte nicht durchgeführt werden.',
      });
      return null;
    }
  },

  resolveBoardEventImmediate: async (eventId, choiceId) => {
    const { gameState, currentSaveId } = get();
    if (!gameState) return null;

    set({ error: null });
    try {
      const clonedState = structuredClone(gameState);
      const result = resolveBoardEventChoice(clonedState, eventId, choiceId, true);

      const saveId = currentSaveId ?? saveService.generateSaveId(clonedState.companyName);
      await saveService.saveGame(saveId, clonedState);

      set((state) => ({
        gameState: clonedState,
        currentSaveId: saveId,
        pendingCommands: state.pendingCommands.filter(
          (cmd) => !(cmd.type === 'resolveBoardEvent' && cmd.payload.eventId === eventId)
        ),
      }));

      return result.log;
    } catch (err) {
      set({
        error:
          err instanceof Error
            ? err.message
            : 'Vorstands-Entscheidung konnte nicht angewendet werden.',
      });
      return null;
    }
  },

  resetError: () => set({ error: null }),
}));

let persistTimer: number | undefined;

useGameStore.subscribe((state, prev) => {
  if (state.isProcessing) return;
  if (
    state.pendingCommands !== prev.pendingCommands ||
    state.lastReport !== prev.lastReport ||
    state.gameState !== prev.gameState
  ) {
    // Dragging a slider changes the orders many times per second
    window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => persistSession(useGameStore.getState()), 150);
  }
});
