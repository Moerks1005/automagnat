import { z } from 'zod';
import { STATIC_DATASET } from '../data/index';
import type { NamePack } from '../engine/types/dataSchemas';
import { db } from './db';

export const HISTORICAL_ORIGINALS_PACK_ID = 'historical_originals';
const ACTIVE_NAME_PACK_KEY = 'activeNamePackId';

export const HISTORICAL_ORIGINALS_PACK: NamePack = {
  // The id predates the renaming of all brands and stays for existing saves
  packId: HISTORICAL_ORIGINALS_PACK_ID,
  packName: 'Automagnat-Standard',
  author: 'Automagnat Archiv',
  version: '2.0.0',
  overrides: {
    manufacturers: Object.fromEntries(
      STATIC_DATASET.manufacturers.map((m) => [
        m.id,
        { name: m.defaultName, shortName: m.shortName, brandColor: m.brandColor },
      ])
    ),
    suppliers: Object.fromEntries(
      STATIC_DATASET.suppliers.map((sup) => [sup.id, { name: sup.defaultName }])
    ),
    regions: {
      us_northeast: { name: 'US-Ostküste' },
      us_midwest: { name: 'US-Mittlerer Westen' },
      us_west_south: { name: 'US-Westen & Süden' },
      uk_ireland: { name: 'Großbritannien & Irland' },
      central_europe: { name: 'Mitteleuropa (DACH)' },
      france_benelux: { name: 'Frankreich & Benelux' },
      southern_europe: { name: 'Südeuropa (IT/ES/PT)' },
      nordics: { name: 'Skandinavien' },
      eastern_europe: { name: 'Osteuropa & Balkan' },
      canada: { name: 'Kanada' },
      latin_america: { name: 'Lateinamerika' },
      east_asia: { name: 'Ostasien (JP/CN)' },
      south_se_asia: { name: 'Süd- & Südostasien' },
      oceania_africa: { name: 'Ozeanien & Afrika' },
    },
  },
};

export const NamePackSchema = z.object({
  packId: z.string().trim().min(1),
  packName: z.string().trim().min(1),
  author: z.string().trim().default('Unbekannt'),
  version: z.string().trim().default('1.0.0'),
  overrides: z.object({
    manufacturers: z.record(
      z.string(),
      z.object({
        name: z.string().trim().min(1),
        shortName: z.string().trim().optional(),
        brandColor: z.string().trim().optional(),
      })
    ),
    suppliers: z.record(
      z.string(),
      z.object({
        name: z.string().trim().min(1),
      })
    ),
    regions: z
      .record(
        z.string(),
        z.object({
          name: z.string().trim().min(1),
        })
      )
      .optional(),
  }),
});

export function resolveManufacturerName(
  id: string,
  pack: NamePack | null | undefined,
  fallback: string
): string {
  const override = pack?.overrides?.manufacturers?.[id]?.name;
  // The standard name is no override: a brand renamed by a merger keeps its new name
  if (override === HISTORICAL_ORIGINALS_PACK.overrides.manufacturers[id]?.name) return fallback;
  return override && override.trim().length > 0 ? override : fallback;
}

export function resolveManufacturerShortName(
  id: string,
  pack: NamePack | null | undefined,
  fallback: string
): string {
  const override = pack?.overrides?.manufacturers?.[id]?.shortName;
  return override && override.trim().length > 0 ? override : fallback;
}

export function resolveManufacturerColor(
  id: string,
  pack: NamePack | null | undefined,
  fallback: string
): string {
  const override = pack?.overrides?.manufacturers?.[id]?.brandColor;
  return override && override.trim().length > 0 ? override : fallback;
}

export function resolveSupplierName(
  id: string,
  pack: NamePack | null | undefined,
  fallback: string
): string {
  const override = pack?.overrides?.suppliers?.[id]?.name;
  return override && override.trim().length > 0 ? override : fallback;
}

export function resolveRegionName(
  id: string,
  pack: NamePack | null | undefined,
  fallback: string
): string {
  const override = pack?.overrides?.regions?.[id]?.name;
  return override && override.trim().length > 0 ? override : fallback;
}

export function parseAndValidateNamePack(input: string | unknown): NamePack {
  let raw: unknown;
  if (typeof input === 'string') {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new Error('Ungültiges JSON im Namenspaket.');
    }
  } else {
    raw = input;
  }

  const parsed = NamePackSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Namenspaket ungültig: ${parsed.error.issues[0]?.message ?? 'Unbekannter Validierungsfehler'}`
    );
  }
  return parsed.data;
}

export function exportNamePackJson(pack: NamePack): string {
  return JSON.stringify(pack, null, 2);
}

export function createCustomPackTemplate(
  packName: string,
  author = 'Eigener Entwurf'
): NamePack {
  const slug =
    packName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'custom_pack';

  return {
    packId: `custom_${slug}_${Date.now().toString(36)}`,
    packName: packName.trim() || 'Eigenes Namenspaket',
    author,
    version: '1.0.0',
    overrides: {
      manufacturers: structuredClone(HISTORICAL_ORIGINALS_PACK.overrides.manufacturers),
      suppliers: structuredClone(HISTORICAL_ORIGINALS_PACK.overrides.suppliers),
      regions: HISTORICAL_ORIGINALS_PACK.overrides.regions
        ? structuredClone(HISTORICAL_ORIGINALS_PACK.overrides.regions)
        : {},
    },
  };
}

export async function ensureDefaultNamePacks(): Promise<void> {
  const existing = await db.namePacks.get(HISTORICAL_ORIGINALS_PACK_ID);
  // The default pack ships with the game: replace copies stored by older versions
  if (!existing || existing.pack.version !== HISTORICAL_ORIGINALS_PACK.version) {
    await db.namePacks.put({
      packId: HISTORICAL_ORIGINALS_PACK.packId,
      packName: HISTORICAL_ORIGINALS_PACK.packName,
      pack: HISTORICAL_ORIGINALS_PACK,
    });
  }
}

export async function listNamePacks(): Promise<NamePack[]> {
  await ensureDefaultNamePacks();
  const rows = await db.namePacks.toArray();
  const packs = rows.map((row) => row.pack);
  packs.sort((a, b) => {
    if (a.packId === HISTORICAL_ORIGINALS_PACK_ID) return -1;
    if (b.packId === HISTORICAL_ORIGINALS_PACK_ID) return 1;
    return a.packName.localeCompare(b.packName, 'de');
  });
  return packs;
}

export async function getNamePack(packId: string): Promise<NamePack | null> {
  await ensureDefaultNamePacks();
  const row = await db.namePacks.get(packId);
  return row ? row.pack : null;
}

export async function saveNamePack(pack: NamePack): Promise<NamePack> {
  const validated = parseAndValidateNamePack(pack);
  await db.namePacks.put({
    packId: validated.packId,
    packName: validated.packName,
    pack: validated,
  });
  return validated;
}

export async function deleteNamePack(packId: string): Promise<void> {
  if (packId === HISTORICAL_ORIGINALS_PACK_ID) {
    throw new Error('Das Standard-Paket „Automagnat-Standard“ kann nicht gelöscht werden.');
  }
  await db.transaction('rw', db.namePacks, db.settings, async () => {
    await db.namePacks.delete(packId);
    const activeRow = await db.settings.get(ACTIVE_NAME_PACK_KEY);
    if (activeRow?.value === packId) {
      await db.settings.put({
        key: ACTIVE_NAME_PACK_KEY,
        value: HISTORICAL_ORIGINALS_PACK_ID,
      });
    }
  });
}

export async function getActiveNamePackId(): Promise<string> {
  const row = await db.settings.get(ACTIVE_NAME_PACK_KEY);
  return typeof row?.value === 'string' && row.value.length > 0
    ? row.value
    : HISTORICAL_ORIGINALS_PACK_ID;
}

export async function setActiveNamePackId(packId: string): Promise<void> {
  await db.settings.put({ key: ACTIVE_NAME_PACK_KEY, value: packId });
}

export const namePackService = {
  HISTORICAL_ORIGINALS_PACK_ID,
  HISTORICAL_ORIGINALS_PACK,
  resolveManufacturerName,
  resolveManufacturerShortName,
  resolveManufacturerColor,
  resolveSupplierName,
  resolveRegionName,
  parseAndValidateNamePack,
  exportNamePackJson,
  createCustomPackTemplate,
  ensureDefaultNamePacks,
  listNamePacks,
  getNamePack,
  saveNamePack,
  deleteNamePack,
  getActiveNamePackId,
  setActiveNamePackId,
};
