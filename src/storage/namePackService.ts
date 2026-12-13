import { z } from 'zod';
import type { NamePack } from '../engine/types/dataSchemas';
import { db } from './db';

export const HISTORICAL_ORIGINALS_PACK_ID = 'historical_originals';
const ACTIVE_NAME_PACK_KEY = 'activeNamePackId';

export const HISTORICAL_ORIGINALS_PACK: NamePack = {
  packId: HISTORICAL_ORIGINALS_PACK_ID,
  packName: 'Historische Originale',
  author: 'Automagnat Archiv',
  version: '1.0.0',
  overrides: {
    manufacturers: {
      mfr_benz: { name: 'Benz & Cie.', shortName: 'BENZ', brandColor: '#1E3A5F' },
      mfr_daimler: { name: 'Daimler-Motoren-Gesellschaft', shortName: 'DMG', brandColor: '#2B4C7E' },
      mfr_ford: { name: 'Ford Motor Company', shortName: 'FORD', brandColor: '#003478' },
      mfr_gm: { name: 'General Motors', shortName: 'GM', brandColor: '#1B4D3E' },
      mfr_cadillac: { name: 'Cadillac', shortName: 'CAD', brandColor: '#7A2E2E' },
      mfr_renault: { name: 'Renault Frères', shortName: 'REN', brandColor: '#B58900' },
      mfr_peugeot: { name: 'Automobiles Peugeot', shortName: 'PEU', brandColor: '#244A75' },
      mfr_fiat: { name: 'F.I.A.T.', shortName: 'FIAT', brandColor: '#8B2635' },
      mfr_opel: { name: 'Adam Opel KG', shortName: 'OPEL', brandColor: '#A6631B' },
      mfr_austin: { name: 'Austin Motor Company', shortName: 'AUS', brandColor: '#2E5A44' },
      mfr_rolls_royce: { name: 'Rolls-Royce Ltd.', shortName: 'R-R', brandColor: '#3A3A3C' },
      mfr_packard: { name: 'Packard Motor Car Co.', shortName: 'PACK', brandColor: '#5C3A21' },
      mfr_skoda: { name: 'Laurin & Klement / Škoda', shortName: 'L&K', brandColor: '#2D6A4F' },
      mfr_dodge: { name: 'Dodge Brothers', shortName: 'DODGE', brandColor: '#4A5568' },
      mfr_citroen: { name: 'Automobiles Citroën', shortName: 'CIT', brandColor: '#9C6615' },
      mfr_chrysler: { name: 'Chrysler Corporation', shortName: 'CHRY', brandColor: '#2B547E' },
    },
    suppliers: {
      sup_bosch: { name: 'Robert Bosch GmbH' },
      sup_continental: { name: 'Continental AG' },
      sup_michelin: { name: 'Michelin & Cie' },
      sup_delco: { name: 'Delco (Dayton Engineering)' },
      sup_budd: { name: 'Edward G. Budd Mfg. Co.' },
      sup_zf: { name: 'Zahnradfabrik Friedrichshafen (ZF)' },
      sup_lucas: { name: 'Joseph Lucas Ltd.' },
      sup_bendix: { name: 'Bendix Corporation' },
      sup_borgwarner: { name: 'Borg-Warner Corporation' },
    },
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
      throw new Error('Ungültiges JSON im Name-Pack.');
    }
  } else {
    raw = input;
  }

  const parsed = NamePackSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(
      `Name-Pack ungültig: ${parsed.error.issues[0]?.message ?? 'Unbekannter Validierungsfehler'}`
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
    packName: packName.trim() || 'Eigenes Name-Pack',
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
  if (!existing) {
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
    throw new Error('Das Standard-Paket „Historische Originale“ kann nicht gelöscht werden.');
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
