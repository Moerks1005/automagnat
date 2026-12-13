import Dexie, { type Table } from 'dexie';
import type { NamePack } from '../engine/types/dataSchemas';
import type { HistorySnapshot } from '../engine/types/report';

export interface SaveRecord {
  id: string;
  companyName: string;
  updatedAt: number;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  stateJson: string;
}

export interface QuarterHistoryRecord {
  id: string;
  saveId: string;
  quarterIndex: number;
  snapshot: HistorySnapshot;
}

export interface NamePackRecord {
  packId: string;
  packName: string;
  pack: NamePack;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}

export class AutomagnatDB extends Dexie {
  saves!: Table<SaveRecord, string>;
  quarterHistory!: Table<QuarterHistoryRecord, string>;
  namePacks!: Table<NamePackRecord, string>;
  settings!: Table<SettingRecord, string>;

  constructor(name = 'AutomagnatDB') {
    super(name);
    this.version(1).stores({
      saves: 'id, companyName, updatedAt, year, quarter',
      quarterHistory: 'id, saveId, quarterIndex, [saveId+quarterIndex]',
      namePacks: 'packId, packName',
      settings: 'key',
    });
  }
}

export const db = new AutomagnatDB();
