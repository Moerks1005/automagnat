import { create } from 'zustand';
import type { NamePack } from '../engine/types/dataSchemas';
import {
  deleteNamePack,
  getActiveNamePackId,
  HISTORICAL_ORIGINALS_PACK,
  listNamePacks,
  parseAndValidateNamePack,
  saveNamePack,
  setActiveNamePackId,
} from '../storage/namePackService';

export interface NamePackStoreState {
  activePack: NamePack;
  savedPacks: NamePack[];
  isLoading: boolean;
  error: string | null;
  loadPacks: () => Promise<void>;
  selectPack: (packId: string) => Promise<void>;
  saveCustomPack: (pack: NamePack) => Promise<NamePack>;
  deletePack: (packId: string) => Promise<void>;
  importPackJson: (json: string) => Promise<NamePack>;
  resetError: () => void;
}

export const useNamePackStore = create<NamePackStoreState>((set, get) => ({
  activePack: HISTORICAL_ORIGINALS_PACK,
  savedPacks: [HISTORICAL_ORIGINALS_PACK],
  isLoading: false,
  error: null,

  loadPacks: async () => {
    set({ isLoading: true, error: null });
    try {
      const packs = await listNamePacks();
      const activeId = await getActiveNamePackId();
      const active =
        packs.find((p) => p.packId === activeId) ??
        packs.find((p) => p.packId === HISTORICAL_ORIGINALS_PACK.packId) ??
        HISTORICAL_ORIGINALS_PACK;
      set({ savedPacks: packs, activePack: active, isLoading: false });
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Name-Packs konnten nicht geladen werden.',
      });
    }
  },

  selectPack: async (packId) => {
    set({ error: null });
    try {
      const packs = get().savedPacks;
      const found = packs.find((p) => p.packId === packId);
      if (!found) {
        const freshPacks = await listNamePacks();
        const reloaded = freshPacks.find((p) => p.packId === packId);
        if (!reloaded) {
          throw new Error(`Name-Pack "${packId}" nicht gefunden.`);
        }
        await setActiveNamePackId(packId);
        set({ savedPacks: freshPacks, activePack: reloaded });
        return;
      }
      await setActiveNamePackId(packId);
      set({ activePack: found });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Name-Pack konnte nicht aktiviert werden.',
      });
    }
  },

  saveCustomPack: async (pack) => {
    set({ error: null });
    try {
      const saved = await saveNamePack(pack);
      const packs = await listNamePacks();
      const isCurrentlyActive = get().activePack.packId === saved.packId;
      set({
        savedPacks: packs,
        activePack: isCurrentlyActive ? saved : get().activePack,
      });
      return saved;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Name-Pack konnte nicht gespeichert werden.';
      set({ error: message });
      throw err;
    }
  },

  deletePack: async (packId) => {
    set({ error: null });
    try {
      await deleteNamePack(packId);
      const packs = await listNamePacks();
      const activeId = await getActiveNamePackId();
      const active =
        packs.find((p) => p.packId === activeId) ?? HISTORICAL_ORIGINALS_PACK;
      set({ savedPacks: packs, activePack: active });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Name-Pack konnte nicht gelöscht werden.',
      });
    }
  },

  importPackJson: async (json) => {
    set({ error: null });
    try {
      const parsed = parseAndValidateNamePack(json);
      const saved = await saveNamePack(parsed);
      await setActiveNamePackId(saved.packId);
      const packs = await listNamePacks();
      set({ savedPacks: packs, activePack: saved });
      return saved;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Name-Pack JSON-Import fehlgeschlagen.';
      set({ error: message });
      throw err;
    }
  },

  resetError: () => set({ error: null }),
}));
