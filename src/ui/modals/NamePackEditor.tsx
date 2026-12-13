import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { STATIC_DATASET } from '../../data/index';
import type { NamePack } from '../../engine/types/dataSchemas';
import {
  createCustomPackTemplate,
  exportNamePackJson,
  HISTORICAL_ORIGINALS_PACK,
  HISTORICAL_ORIGINALS_PACK_ID,
} from '../../storage/namePackService';
import { useNamePackStore } from '../../store/useNamePackStore';
import { BottomSheet } from '../components/BottomSheet';
import { EraCard, SegmentedTabs } from '../components/UiPrimitives';

type EditorCategory = 'manufacturers' | 'suppliers' | 'regions';

export interface NamePackEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function buildEditableDraftFromPack(source: NamePack): NamePack {
  const manufacturers: NamePack['overrides']['manufacturers'] = {};
  for (const mfr of STATIC_DATASET.manufacturers) {
    const existing = source.overrides.manufacturers?.[mfr.id];
    manufacturers[mfr.id] = {
      name: existing?.name?.trim() || mfr.defaultName,
      shortName: existing?.shortName?.trim() || mfr.shortName,
      brandColor: existing?.brandColor?.trim() || mfr.brandColor,
    };
  }

  const suppliers: NamePack['overrides']['suppliers'] = {};
  for (const sup of STATIC_DATASET.suppliers) {
    const existing = source.overrides.suppliers?.[sup.id];
    suppliers[sup.id] = {
      name: existing?.name?.trim() || sup.defaultName,
    };
  }

  const regions: NonNullable<NamePack['overrides']['regions']> = {};
  for (const reg of STATIC_DATASET.regions) {
    const existing = source.overrides.regions?.[reg.id];
    regions[reg.id] = {
      name: existing?.name?.trim() || reg.defaultName,
    };
  }

  return {
    packId: source.packId,
    packName: source.packName,
    author: source.author || 'Unbekannt',
    version: source.version || '1.0.0',
    overrides: {
      manufacturers,
      suppliers,
      regions,
    },
  };
}

function normalizeDraftForSave(draft: NamePack): NamePack {
  const manufacturers: NamePack['overrides']['manufacturers'] = {};
  for (const mfr of STATIC_DATASET.manufacturers) {
    const entry = draft.overrides.manufacturers?.[mfr.id];
    manufacturers[mfr.id] = {
      name: entry?.name?.trim() || mfr.defaultName,
      shortName: entry?.shortName?.trim() || mfr.shortName,
      brandColor: entry?.brandColor?.trim() || mfr.brandColor,
    };
  }

  const suppliers: NamePack['overrides']['suppliers'] = {};
  for (const sup of STATIC_DATASET.suppliers) {
    const entry = draft.overrides.suppliers?.[sup.id];
    suppliers[sup.id] = {
      name: entry?.name?.trim() || sup.defaultName,
    };
  }

  const regions: NonNullable<NamePack['overrides']['regions']> = {};
  for (const reg of STATIC_DATASET.regions) {
    const entry = draft.overrides.regions?.[reg.id];
    regions[reg.id] = {
      name: entry?.name?.trim() || reg.defaultName,
    };
  }

  return {
    packId: draft.packId.trim(),
    packName: draft.packName.trim() || 'Eigenes Name-Pack',
    author: draft.author.trim() || 'Spieler',
    version: draft.version.trim() || '1.0.0',
    overrides: {
      manufacturers,
      suppliers,
      regions,
    },
  };
}

export const NamePackEditor: React.FC<NamePackEditorProps> = ({ open, onOpenChange }) => {
  const {
    activePack,
    savedPacks,
    error: storeError,
    selectPack,
    saveCustomPack,
    deletePack,
    importPackJson,
    resetError,
  } = useNamePackStore();

  const [selectedPackId, setSelectedPackId] = useState<string>(activePack.packId);
  const [draft, setDraft] = useState<NamePack>(() => buildEditableDraftFromPack(activePack));
  const [category, setCategory] = useState<EditorCategory>('manufacturers');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'good' | 'bad';
    text: string;
  } | null>(null);
  const [showJsonTools, setShowJsonTools] = useState<boolean>(false);
  const [importJsonText, setImportJsonText] = useState<string>('');
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [copiedJson, setCopiedJson] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedPackId(activePack.packId);
      setDraft(buildEditableDraftFromPack(activePack));
      setStatusMessage(null);
      setConfirmDelete(false);
      resetError();
    }
  }, [open, activePack, resetError]);

  const isBuiltInReadOnly = draft.packId === HISTORICAL_ORIGINALS_PACK_ID;

  const handleSelectPackToEdit = (packId: string) => {
    setSelectedPackId(packId);
    setConfirmDelete(false);
    setStatusMessage(null);
    const found = savedPacks.find((p) => p.packId === packId) ?? HISTORICAL_ORIGINALS_PACK;
    setDraft(buildEditableDraftFromPack(found));
  };

  const handleCreateCustomClone = (basePack?: NamePack) => {
    const source = basePack ?? draft;
    const baseLabel =
      source.packId === HISTORICAL_ORIGINALS_PACK_ID
        ? 'Eigenes Name-Pack'
        : `${source.packName} (Kopie)`;
    const template = createCustomPackTemplate(baseLabel, 'Spieler');
    template.overrides = buildEditableDraftFromPack(source).overrides;
    setSelectedPackId(template.packId);
    setDraft(template);
    setConfirmDelete(false);
    setStatusMessage({
      tone: 'good',
      text: 'Neuer Entwurf angelegt. Namen bearbeiten und anschließend speichern.',
    });
  };

  const handleSavePack = async () => {
    setStatusMessage(null);
    if (isBuiltInReadOnly) {
      handleCreateCustomClone(draft);
      return;
    }
    if (!draft.packName.trim()) {
      setStatusMessage({ tone: 'bad', text: 'Bitte einen Namen für das Name-Pack eingeben.' });
      return;
    }

    setIsSaving(true);
    try {
      const normalized = normalizeDraftForSave(draft);
      const saved = await saveCustomPack(normalized);
      await selectPack(saved.packId);
      setDraft(buildEditableDraftFromPack(saved));
      setSelectedPackId(saved.packId);
      setStatusMessage({
        tone: 'good',
        text: `„${saved.packName}“ in IndexedDB gespeichert und aktiviert.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Speichern fehlgeschlagen.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleActivateSelected = async () => {
    if (!savedPacks.some((p) => p.packId === draft.packId)) {
      await handleSavePack();
      return;
    }
    await selectPack(draft.packId);
    setStatusMessage({
      tone: 'good',
      text: `Name-Pack „${draft.packName}“ ist jetzt aktiv.`,
    });
  };

  const handleDeletePack = async () => {
    if (isBuiltInReadOnly) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const isSaved = savedPacks.some((p) => p.packId === draft.packId);
    if (isSaved) {
      await deletePack(draft.packId);
    }
    setConfirmDelete(false);
    setSelectedPackId(HISTORICAL_ORIGINALS_PACK_ID);
    setDraft(buildEditableDraftFromPack(HISTORICAL_ORIGINALS_PACK));
    setStatusMessage({
      tone: 'good',
      text: 'Benutzerdefiniertes Name-Pack gelöscht.',
    });
  };

  const handleExportJsonFile = () => {
    const normalized = normalizeDraftForSave(draft);
    const json = exportNamePackJson(normalized);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `automagnat-namepack-${normalized.packId}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setStatusMessage({ tone: 'good', text: 'JSON-Datei heruntergeladen.' });
  };

  const handleCopyJson = async () => {
    const normalized = normalizeDraftForSave(draft);
    const json = exportNamePackJson(normalized);
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(json);
        setCopiedJson(true);
        setTimeout(() => setCopiedJson(false), 2000);
      }
    } catch {
      setShowJsonTools(true);
    }
  };

  const handleImportJsonText = async () => {
    if (!importJsonText.trim()) {
      setStatusMessage({ tone: 'bad', text: 'Bitte zuerst gültiges Name-Pack-JSON einfügen.' });
      return;
    }
    try {
      const imported = await importPackJson(importJsonText);
      setSelectedPackId(imported.packId);
      setDraft(buildEditableDraftFromPack(imported));
      setImportJsonText('');
      setShowJsonTools(false);
      setStatusMessage({
        tone: 'good',
        text: `Importiert & aktiviert: „${imported.packName}“.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'JSON-Import fehlgeschlagen.',
      });
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const imported = await importPackJson(content);
      setSelectedPackId(imported.packId);
      setDraft(buildEditableDraftFromPack(imported));
      setShowJsonTools(false);
      setStatusMessage({
        tone: 'good',
        text: `Datei importiert & aktiviert: „${imported.packName}“.`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'bad',
        text: err instanceof Error ? err.message : 'Datei-Import fehlgeschlagen.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredManufacturers = useMemo(
    () =>
      STATIC_DATASET.manufacturers.filter((m) => {
        if (!normalizedQuery) return true;
        const current = draft.overrides.manufacturers?.[m.id];
        return (
          m.defaultName.toLowerCase().includes(normalizedQuery) ||
          m.shortName.toLowerCase().includes(normalizedQuery) ||
          (current?.name ?? '').toLowerCase().includes(normalizedQuery) ||
          (current?.shortName ?? '').toLowerCase().includes(normalizedQuery)
        );
      }),
    [draft.overrides.manufacturers, normalizedQuery]
  );

  const filteredSuppliers = useMemo(
    () =>
      STATIC_DATASET.suppliers.filter((s) => {
        if (!normalizedQuery) return true;
        const current = draft.overrides.suppliers?.[s.id];
        return (
          s.defaultName.toLowerCase().includes(normalizedQuery) ||
          (current?.name ?? '').toLowerCase().includes(normalizedQuery)
        );
      }),
    [draft.overrides.suppliers, normalizedQuery]
  );

  const filteredRegions = useMemo(
    () =>
      STATIC_DATASET.regions.filter((r) => {
        if (!normalizedQuery) return true;
        const current = draft.overrides.regions?.[r.id];
        return (
          r.defaultName.toLowerCase().includes(normalizedQuery) ||
          (current?.name ?? '').toLowerCase().includes(normalizedQuery)
        );
      }),
    [draft.overrides.regions, normalizedQuery]
  );

  const updateManufacturer = (
    id: string,
    patch: Partial<{ name: string; shortName: string; brandColor: string }>
  ) => {
    setDraft((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        manufacturers: {
          ...prev.overrides.manufacturers,
          [id]: {
            name: prev.overrides.manufacturers[id]?.name ?? '',
            shortName: prev.overrides.manufacturers[id]?.shortName ?? '',
            brandColor: prev.overrides.manufacturers[id]?.brandColor ?? '#162A45',
            ...patch,
          },
        },
      },
    }));
  };

  const updateSupplier = (id: string, name: string) => {
    setDraft((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        suppliers: {
          ...prev.overrides.suppliers,
          [id]: { name },
        },
      },
    }));
  };

  const updateRegion = (id: string, name: string) => {
    setDraft((prev) => ({
      ...prev,
      overrides: {
        ...prev.overrides,
        regions: {
          ...(prev.overrides.regions ?? {}),
          [id]: { name },
        },
      },
    }));
  };

  const footer = (
    <div className="flex flex-wrap items-center gap-2">
      {isBuiltInReadOnly ? (
        <button
          type="button"
          onClick={() => handleCreateCustomClone(draft)}
          className="era-btn era-btn-primary flex-1 text-sm"
        >
          <Plus className="h-4 w-4" />
          <span>Als eigenes Pack klonen & bearbeiten</span>
        </button>
      ) : (
        <>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSavePack()}
            className="era-btn era-btn-primary flex-1 text-sm"
          >
            <Save className="h-4 w-4" />
            <span>{isSaving ? 'Speichere...' : 'Speichern & Aktivieren'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleDeletePack()}
            className="era-btn era-btn-secondary text-sm"
            style={
              confirmDelete
                ? {
                    backgroundColor: 'var(--status-red-bg)',
                    borderColor: 'var(--status-red-border)',
                    color: 'var(--status-red-text)',
                  }
                : undefined
            }
          >
            <Trash2 className="h-4 w-4" />
            <span>{confirmDelete ? 'Wirklich löschen?' : 'Löschen'}</span>
          </button>
        </>
      )}
    </div>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Name-Pack-Editor"
      subtitle="KI-Marken, Zulieferer & Regionen personalisieren — kompatibel mit jedem Spielstand"
      footer={footer}
    >
      <div className="space-y-4">
        {/* Status / Error Banner */}
        {(statusMessage || storeError) && (
          <div
            role="status"
            style={{
              backgroundColor:
                statusMessage?.tone === 'good'
                  ? 'var(--status-green-bg)'
                  : 'var(--status-red-bg)',
              borderColor:
                statusMessage?.tone === 'good'
                  ? 'var(--status-green-border)'
                  : 'var(--status-red-border)',
              color:
                statusMessage?.tone === 'good'
                  ? 'var(--status-green-text)'
                  : 'var(--status-red-text)',
            }}
            className="rounded-[var(--radius-control)] border px-3 py-2 font-ui text-xs font-semibold"
          >
            {statusMessage?.text ?? storeError}
          </div>
        )}

        {/* Pack Selection & New Pack */}
        <EraCard variant="subtle" className="p-0">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="namepack-select"
                className="font-ui text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Vorhandenes Pack wählen
              </label>
              <button
                type="button"
                onClick={() => handleCreateCustomClone(HISTORICAL_ORIGINALS_PACK)}
                className="era-btn era-btn-secondary px-3 py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Neues Pack</span>
              </button>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="namepack-select"
                value={
                  savedPacks.some((p) => p.packId === selectedPackId)
                    ? selectedPackId
                    : HISTORICAL_ORIGINALS_PACK_ID
                }
                onChange={(e) => handleSelectPackToEdit(e.target.value)}
                className="min-h-[44px] flex-1 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 py-2 font-ui text-sm text-[var(--text-primary)]"
              >
                {savedPacks.map((pack) => (
                  <option key={pack.packId} value={pack.packId}>
                    {pack.packName}
                    {pack.packId === activePack.packId ? ' (Aktiv)' : ''}
                    {pack.packId === HISTORICAL_ORIGINALS_PACK_ID ? ' [Standard]' : ''}
                  </option>
                ))}
              </select>

              {draft.packId !== activePack.packId &&
                savedPacks.some((p) => p.packId === draft.packId) && (
                  <button
                    type="button"
                    onClick={() => void handleActivateSelected()}
                    className="era-btn era-btn-secondary text-xs"
                  >
                    <Check className="h-4 w-4" />
                    <span>Aktivieren</span>
                  </button>
                )}
            </div>

            {/* JSON Import / Export Bar */}
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleExportJsonFile}
                className="era-btn era-btn-secondary flex-1 text-xs"
              >
                <Download className="h-4 w-4" />
                <span>JSON-Export</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="era-btn era-btn-secondary text-xs"
                aria-label="JSON kopieren"
              >
                {copiedJson ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedJson ? 'Kopiert' : 'Kopieren'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowJsonTools((prev) => !prev)}
                className="era-btn era-btn-secondary flex-1 text-xs"
              >
                <Upload className="h-4 w-4" />
                <span>JSON-Import</span>
              </button>
            </div>

            {showJsonTools && (
              <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                    Name-Pack JSON importieren
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="era-btn era-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <FileJson className="h-4 w-4" />
                    <span>Datei wählen</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleImportJsonFile(e)}
                    className="hidden"
                  />
                </div>
                <textarea
                  rows={4}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"packId": "...", "packName": "...", "overrides": {...}}'
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 font-mono-num text-xs text-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={() => void handleImportJsonText()}
                  className="era-btn era-btn-primary w-full text-xs"
                >
                  <Upload className="h-4 w-4" />
                  <span>JSON validieren & importieren</span>
                </button>
              </div>
            )}
          </div>
        </EraCard>

        {/* Pack Metadata */}
        <EraCard title="Paket-Metadaten">
          {isBuiltInReadOnly && (
            <p className="mb-3 rounded-[var(--radius-control)] border border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] px-3 py-2 font-ui text-xs text-[var(--status-yellow-text)]">
              „Historische Originale“ ist das schreibgeschützte Standard-Paket. Klonen Sie es
              unten, um eigene Namen zu speichern.
            </p>
          )}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="np-name"
                className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Pack-Name
              </label>
              <input
                id="np-name"
                type="text"
                disabled={isBuiltInReadOnly}
                value={draft.packName}
                onChange={(e) => setDraft((p) => ({ ...p, packName: e.target.value }))}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-ui text-sm text-[var(--text-primary)] disabled:opacity-60"
              />
            </div>
            <div>
              <label
                htmlFor="np-version"
                className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Version
              </label>
              <input
                id="np-version"
                type="text"
                disabled={isBuiltInReadOnly}
                value={draft.version}
                onChange={(e) => setDraft((p) => ({ ...p, version: e.target.value }))}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-mono-num text-sm text-[var(--text-primary)] disabled:opacity-60"
              />
            </div>
            <div className="sm:col-span-3">
              <label
                htmlFor="np-author"
                className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
              >
                Autor / Ersteller
              </label>
              <input
                id="np-author"
                type="text"
                disabled={isBuiltInReadOnly}
                value={draft.author}
                onChange={(e) => setDraft((p) => ({ ...p, author: e.target.value }))}
                className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-ui text-sm text-[var(--text-primary)] disabled:opacity-60"
              />
            </div>
          </div>
        </EraCard>

        {/* Category Switcher + Search */}
        <div className="space-y-2.5">
          <SegmentedTabs<EditorCategory>
            value={category}
            onChange={setCategory}
            size="sm"
            options={[
              {
                value: 'manufacturers',
                label: 'Marken',
                badge: STATIC_DATASET.manufacturers.length,
              },
              {
                value: 'suppliers',
                label: 'Zulieferer',
                badge: STATIC_DATASET.suppliers.length,
              },
              {
                value: 'regions',
                label: 'Regionen',
                badge: STATIC_DATASET.regions.length,
              },
            ]}
          />

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Einträge filtern..."
              aria-label="Name-Pack-Einträge filtern"
              className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 font-ui text-sm text-[var(--text-primary)]"
            />
          </div>
        </div>

        {/* 16 AI Manufacturers */}
        {category === 'manufacturers' && (
          <div className="space-y-2.5">
            {filteredManufacturers.map((mfr) => {
              const entry = draft.overrides.manufacturers?.[mfr.id] ?? {
                name: mfr.defaultName,
                shortName: mfr.shortName,
                brandColor: mfr.brandColor,
              };
              return (
                <div
                  key={mfr.id}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {mfr.id} · ab {mfr.foundedYear}
                      </span>
                      <p className="font-ui text-xs text-[var(--text-muted)] truncate">
                        Original: {mfr.defaultName} ({mfr.shortName})
                      </p>
                    </div>
                    {!isBuiltInReadOnly && (
                      <button
                        type="button"
                        aria-label={`${mfr.defaultName} zurücksetzen`}
                        onClick={() =>
                          updateManufacturer(mfr.id, {
                            name: mfr.defaultName,
                            shortName: mfr.shortName,
                            brandColor: mfr.brandColor,
                          })
                        }
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <div className="sm:col-span-6">
                      <label className="font-ui mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Markenname
                      </label>
                      <input
                        type="text"
                        disabled={isBuiltInReadOnly}
                        value={entry.name}
                        onChange={(e) => updateManufacturer(mfr.id, { name: e.target.value })}
                        className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-ui text-sm text-[var(--text-primary)] disabled:opacity-60"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="font-ui mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Kürzel
                      </label>
                      <input
                        type="text"
                        maxLength={8}
                        disabled={isBuiltInReadOnly}
                        value={entry.shortName ?? mfr.shortName}
                        onChange={(e) =>
                          updateManufacturer(mfr.id, { shortName: e.target.value })
                        }
                        className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 font-mono-num text-sm uppercase text-[var(--text-primary)] disabled:opacity-60"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="font-ui mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">
                        Farbe
                      </label>
                      <div className="flex min-h-[44px] items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2">
                        <input
                          type="color"
                          disabled={isBuiltInReadOnly}
                          value={entry.brandColor ?? mfr.brandColor}
                          onChange={(e) =>
                            updateManufacturer(mfr.id, { brandColor: e.target.value })
                          }
                          aria-label={`Farbe für ${entry.name || mfr.defaultName}`}
                          className="h-8 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                        <span className="font-mono-num text-[11px] text-[var(--text-secondary)] truncate">
                          {entry.brandColor ?? mfr.brandColor}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 9 Suppliers */}
        {category === 'suppliers' && (
          <div className="space-y-2.5">
            {filteredSuppliers.map((sup) => {
              const entry = draft.overrides.suppliers?.[sup.id] ?? { name: sup.defaultName };
              return (
                <div
                  key={sup.id}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {sup.id} · ab {sup.foundedYear}
                      </span>
                      <p className="font-ui text-xs text-[var(--text-muted)] truncate">
                        Original: {sup.defaultName}
                      </p>
                    </div>
                    {!isBuiltInReadOnly && (
                      <button
                        type="button"
                        aria-label={`${sup.defaultName} zurücksetzen`}
                        onClick={() => updateSupplier(sup.id, sup.defaultName)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    disabled={isBuiltInReadOnly}
                    value={entry.name}
                    onChange={(e) => updateSupplier(sup.id, e.target.value)}
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-ui text-sm text-[var(--text-primary)] disabled:opacity-60"
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* 14 Regions */}
        {category === 'regions' && (
          <div className="space-y-2.5">
            {filteredRegions.map((reg) => {
              const entry = draft.overrides.regions?.[reg.id] ?? { name: reg.defaultName };
              return (
                <div
                  key={reg.id}
                  className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                        {reg.id} · {reg.currencyLabel}
                      </span>
                      <p className="font-ui text-xs text-[var(--text-muted)] truncate">
                        Original: {reg.defaultName}
                      </p>
                    </div>
                    {!isBuiltInReadOnly && (
                      <button
                        type="button"
                        aria-label={`${reg.defaultName} zurücksetzen`}
                        onClick={() => updateRegion(reg.id, reg.defaultName)}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    disabled={isBuiltInReadOnly}
                    value={entry.name}
                    onChange={(e) => updateRegion(reg.id, e.target.value)}
                    className="min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 font-ui text-sm text-[var(--text-primary)] disabled:opacity-60"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </BottomSheet>
  );
};
