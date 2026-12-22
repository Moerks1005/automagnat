import { z } from 'zod';
import { STATIC_DATASET } from '../data/index';
import { normalizeGameState } from '../engine/normalizeState';
import type { DifficultyPreset, GameState } from '../engine/types/gameState';
import type { PlayerCommand } from '../engine/types/commands';
import type { HistorySnapshot, QuarterReport } from '../engine/types/report';
import { db, type QuarterHistoryRecord, type SaveRecord } from './db';

const LAST_ACTIVE_SAVE_KEY = 'lastActiveSaveId';

/** Open decisions and the last report of a save, valid only for the quarter they were made in */
export interface SaveSession {
  quarterIndex: number;
  pendingCommands: PlayerCommand[];
  lastReport: QuarterReport | null;
}

function sessionKey(saveId: string): string {
  return `session:${saveId}`;
}

export interface SaveSlotSummary {
  id: string;
  companyName: string;
  updatedAt: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  cashUsd?: number;
  difficulty?: DifficultyPreset;
  eraId?: string;
  totalQuartersElapsed?: number;
}

export interface SaveBundle {
  format: 'automagnat-save-bundle';
  version: 1;
  exportedAt: number;
  save: {
    id: string;
    companyName: string;
    updatedAt: number;
    year: number;
    quarter: 1 | 2 | 3 | 4;
    state: GameState;
  };
  history: HistorySnapshot[];
}

const HistorySnapshotSchema = z.object({
  quarterIndex: z.number().int().nonnegative(),
  year: z.number().int().min(1880).max(2200),
  quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  cashUsd: z.number(),
  revenueUsd: z.number(),
  netProfitUsd: z.number(),
  globalMarketSharePct: z.number(),
  unitsProduced: z.number(),
  unitsSold: z.number(),
  avgBrandImage: z.number(),
  debtUsd: z.number(),
});

const SaveBundleSchema = z.object({
  format: z.literal('automagnat-save-bundle'),
  version: z.literal(1),
  exportedAt: z.number(),
  save: z.object({
    id: z.string().min(1),
    companyName: z.string().min(1),
    updatedAt: z.number(),
    year: z.number().int().min(1880).max(2200),
    quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    state: z
      .object({
        schemaVersion: z.number().int().positive(),
        companyName: z.string().min(1),
        date: z.object({
          year: z.number().int(),
          quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
          totalQuartersElapsed: z.number().int().nonnegative(),
          currentEraId: z.string().min(1),
        }),
        playerCompany: z.object({
          id: z.string().min(1),
          cashUsd: z.number(),
        }).passthrough(),
      })
      .passthrough(),
  }),
  history: z.array(HistorySnapshotSchema),
});

export function generateSaveId(companyName?: string): string {
  const slug = (companyName ?? 'automagnat')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20) || 'save';
  const rand = Math.random().toString(36).slice(2, 8);
  return `save_${slug}_${Date.now()}_${rand}`;
}

export async function getLastActiveSaveId(): Promise<string | null> {
  const row = await db.settings.get(LAST_ACTIVE_SAVE_KEY);
  return typeof row?.value === 'string' && row.value.length > 0 ? row.value : null;
}

export async function setLastActiveSaveId(saveId: string | null): Promise<void> {
  if (!saveId) {
    await db.settings.delete(LAST_ACTIVE_SAVE_KEY);
    return;
  }
  await db.settings.put({ key: LAST_ACTIVE_SAVE_KEY, value: saveId });
}

export async function saveGame(saveId: string, state: GameState): Promise<SaveRecord> {
  const record: SaveRecord = {
    id: saveId,
    companyName: state.companyName,
    updatedAt: Date.now(),
    year: state.date.year,
    quarter: state.date.quarter,
    stateJson: JSON.stringify(state),
  };

  await db.transaction('rw', db.saves, db.settings, async () => {
    await db.saves.put(record);
    await db.settings.put({ key: LAST_ACTIVE_SAVE_KEY, value: saveId });
  });

  return record;
}

export async function loadGame(saveId: string): Promise<GameState | null> {
  const record = await db.saves.get(saveId);
  if (!record) return null;

  const parsed = normalizeGameState(JSON.parse(record.stateJson) as GameState, STATIC_DATASET);
  await db.settings.put({ key: LAST_ACTIVE_SAVE_KEY, value: saveId });
  return parsed;
}

export async function loadLatestGame(): Promise<{ saveId: string; state: GameState } | null> {
  const preferredId = await getLastActiveSaveId();
  if (preferredId) {
    const preferredState = await loadGame(preferredId);
    if (preferredState) {
      return { saveId: preferredId, state: preferredState };
    }
  }

  const latest = await db.saves.orderBy('updatedAt').reverse().first();
  if (!latest) return null;

  const parsed = normalizeGameState(JSON.parse(latest.stateJson) as GameState, STATIC_DATASET);
  await setLastActiveSaveId(latest.id);
  return { saveId: latest.id, state: parsed };
}

export async function listSaves(): Promise<SaveSlotSummary[]> {
  const records = await db.saves.orderBy('updatedAt').reverse().toArray();
  return records.map((rec) => {
    const summary: SaveSlotSummary = {
      id: rec.id,
      companyName: rec.companyName,
      updatedAt: rec.updatedAt,
      year: rec.year,
      quarter: rec.quarter,
    };

    try {
      const state = JSON.parse(rec.stateJson) as Partial<GameState>;
      summary.cashUsd = state.playerCompany?.cashUsd;
      summary.difficulty = state.difficulty;
      summary.eraId = state.date?.currentEraId;
      summary.totalQuartersElapsed = state.date?.totalQuartersElapsed;
    } catch {
      // Ignore optional metadata parsing issues on legacy/corrupted slots
    }

    return summary;
  });
}

export async function deleteSave(saveId: string): Promise<void> {
  await db.transaction('rw', db.saves, db.quarterHistory, db.settings, async () => {
    await db.saves.delete(saveId);
    await db.quarterHistory.where('saveId').equals(saveId).delete();
    await db.settings.delete(sessionKey(saveId));
    const lastIdRow = await db.settings.get(LAST_ACTIVE_SAVE_KEY);
    if (lastIdRow?.value === saveId) {
      await db.settings.delete(LAST_ACTIVE_SAVE_KEY);
    }
  });
}

export async function appendHistorySnapshot(
  saveId: string,
  snapshot: HistorySnapshot
): Promise<void> {
  const record: QuarterHistoryRecord = {
    id: `${saveId}::q${snapshot.quarterIndex}`,
    saveId,
    quarterIndex: snapshot.quarterIndex,
    snapshot,
  };
  await db.quarterHistory.put(record);
}

export async function saveSession(saveId: string, session: SaveSession): Promise<void> {
  await db.settings.put({ key: sessionKey(saveId), value: session });
}

export async function loadSession(saveId: string, state: GameState): Promise<SaveSession> {
  const row = await db.settings.get(sessionKey(saveId));
  const stored = row?.value as Partial<SaveSession> | undefined;
  const quarterIndex = state.date.totalQuartersElapsed;
  if (stored?.quarterIndex !== quarterIndex || !Array.isArray(stored.pendingCommands)) {
    return { quarterIndex, pendingCommands: [], lastReport: null };
  }
  return {
    quarterIndex,
    pendingCommands: stored.pendingCommands,
    lastReport: stored.lastReport ?? null,
  };
}

export async function getHistorySnapshots(saveId: string): Promise<HistorySnapshot[]> {
  const rows = await db.quarterHistory
    .where('saveId')
    .equals(saveId)
    .sortBy('quarterIndex');
  return rows.map((row) => row.snapshot);
}

export async function exportSaveBundle(saveId: string): Promise<string> {
  const record = await db.saves.get(saveId);
  if (!record) {
    throw new Error(`Spielstand "${saveId}" wurde nicht gefunden.`);
  }

  const state = JSON.parse(record.stateJson) as GameState;
  const history = await getHistorySnapshots(saveId);

  const bundle: SaveBundle = {
    format: 'automagnat-save-bundle',
    version: 1,
    exportedAt: Date.now(),
    save: {
      id: record.id,
      companyName: record.companyName,
      updatedAt: record.updatedAt,
      year: record.year,
      quarter: record.quarter,
      state,
    },
    history,
  };

  return JSON.stringify(bundle, null, 2);
}

export async function importSaveBundle(
  bundleInput: string | unknown,
  options?: { overwriteExisting?: boolean; targetSaveId?: string }
): Promise<{ saveId: string; state: GameState; historyCount: number }> {
  let raw: unknown;
  if (typeof bundleInput === 'string') {
    try {
      raw = JSON.parse(bundleInput);
    } catch {
      throw new Error('Ungültiges JSON-Format beim Import des Spielstands.');
    }
  } else {
    raw = bundleInput;
  }

  const parsedResult = SaveBundleSchema.safeParse(raw);
  if (!parsedResult.success) {
    throw new Error(
      `Spielstand-Bundle ungültig: ${parsedResult.error.issues[0]?.message ?? 'Unbekannter Strukturfehler'}`
    );
  }

  const bundle = parsedResult.data;
  const state = normalizeGameState(
    bundle.save.state as unknown as GameState,
    STATIC_DATASET
  );

  let finalSaveId = options?.targetSaveId ?? bundle.save.id;
  if (!options?.overwriteExisting && !options?.targetSaveId) {
    const existing = await db.saves.get(finalSaveId);
    if (existing) {
      finalSaveId = generateSaveId(state.companyName);
    }
  }

  const saveRecord: SaveRecord = {
    id: finalSaveId,
    companyName: state.companyName,
    updatedAt: Date.now(),
    year: state.date.year,
    quarter: state.date.quarter,
    stateJson: JSON.stringify(state),
  };

  const historyRecords: QuarterHistoryRecord[] = bundle.history.map((snapshot) => ({
    id: `${finalSaveId}::q${snapshot.quarterIndex}`,
    saveId: finalSaveId,
    quarterIndex: snapshot.quarterIndex,
    snapshot,
  }));

  await db.transaction('rw', db.saves, db.quarterHistory, db.settings, async () => {
    await db.saves.put(saveRecord);
    await db.quarterHistory.where('saveId').equals(finalSaveId).delete();
    if (historyRecords.length > 0) {
      await db.quarterHistory.bulkPut(historyRecords);
    }
    await db.settings.delete(sessionKey(finalSaveId));
    await db.settings.put({ key: LAST_ACTIVE_SAVE_KEY, value: finalSaveId });
  });

  return {
    saveId: finalSaveId,
    state,
    historyCount: historyRecords.length,
  };
}

export const saveService = {
  generateSaveId,
  getLastActiveSaveId,
  setLastActiveSaveId,
  saveGame,
  loadGame,
  loadLatestGame,
  listSaves,
  deleteSave,
  appendHistorySnapshot,
  getHistorySnapshots,
  saveSession,
  loadSession,
  exportSaveBundle,
  importSaveBundle,
};
