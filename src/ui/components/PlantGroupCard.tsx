import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { FACTORY_TIERS } from '../../engine/factoryTiers';
import type { FactoryTierId } from '../../engine/types/dataSchemas';
import type { FactoryState, VehicleModel } from '../../engine/types/gameState';
import type { PlannedPlant } from '../lib/plantPlan';
import { describeModelStatus } from './PlantOrdersEditor';
import { EraCard, SliderField, TrafficBadge, formatCurrency, formatNumber } from './UiPrimitives';

export interface PlantGroup {
  key: string;
  /** Several plants only share a card when all of them build the same single model */
  models: VehicleModel[];
  plants: PlannedPlant[];
}

const TIER_IMAGES: Record<FactoryTierId, string> = {
  workshop: 'tier_workshop.webp',
  batch_line: 'tier_batch_line.webp',
  assembly_line: 'tier_assembly_line.webp',
  automated_line: 'tier_mega_plant.webp',
};

export function getFactoryImage(factory: FactoryState): string {
  const file = factory.status === 'active' ? TIER_IMAGES[factory.tier] : 'state_construction.webp';
  return `${import.meta.env.BASE_URL}factories/${file}`;
}

export function getFactoryStatusInfo(factory: FactoryState): {
  tone: 'green' | 'yellow' | 'red';
  label: string;
} {
  if (factory.status === 'building') {
    return { tone: 'yellow', label: `Im Bau, noch ${factory.quartersRemaining} Quartal${factory.quartersRemaining === 1 ? '' : 'e'}` };
  }
  if (factory.status === 'retooling') {
    return { tone: 'yellow', label: `Umrüstung, noch ${factory.quartersRemaining} Quartal${factory.quartersRemaining === 1 ? '' : 'e'}` };
  }
  return { tone: 'green', label: 'In Betrieb' };
}

function describePlan(plant: PlannedPlant): string | null {
  const notes: string[] = [];
  if (plant.standstillQuarters > 0) {
    notes.push(
      `Modellwechsel geplant, ${plant.standstillQuarters} ${plant.standstillQuarters === 1 ? 'Quartal' : 'Quartale'} Stillstand`
    );
  } else if (plant.newLines > 0) {
    notes.push(
      `${plant.newLines === 1 ? 'Neue Linie' : `${plant.newLines} neue Linien`} geplant (${formatCurrency(plant.setupCostUsd)})`
    );
  } else if (plant.hasNewModels) {
    notes.push('Neue Zuweisung geplant');
  }
  if (plant.queuedUpgradeTier) {
    notes.push(`Umrüstung auf ${FACTORY_TIERS[plant.queuedUpgradeTier].name} geplant`);
  }
  if (plant.isExpansionQueued) notes.push('Neue Hallen geplant');
  if (plant.base.expansionQuartersRemaining) {
    const quarters = plant.base.expansionQuartersRemaining;
    notes.push(`Neue Hallen in ${quarters} ${quarters === 1 ? 'Quartal' : 'Quartalen'} fertig`);
  }
  return notes.length > 0 ? notes.join(' · ') : null;
}

export interface PlantGroupCardProps {
  group: PlantGroup;
  models: VehicleModel[];
  nameRegion: (regionId: string) => string;
  onSelectPlant: (factoryId: string) => void;
  onSetLoad: (loadPct: number) => void;
  onAssignModel: (modelId: string | null) => void;
  /** Compares planned output with expected buyers */
  demandHint?: React.ReactNode;
  /** Replaces the shared control when the card holds a single plant */
  editor?: React.ReactNode;
}

/** All plants building the same model, with one control for output and model */
export const PlantGroupCard: React.FC<PlantGroupCardProps> = ({
  group,
  models,
  nameRegion,
  onSelectPlant,
  onSetLoad,
  onAssignModel,
  demandHint,
  editor,
}) => {
  const { plants } = group;
  const model = group.models[0] ?? null;
  const capacity = plants.reduce((sum, p) => sum + p.base.capacityPerQuarter, 0);
  const target = plants.reduce((sum, p) => sum + p.plannedUnits, 0);
  const fixedCosts = plants.reduce((sum, p) => sum + p.base.fixedCostPerQuarterUsd, 0);
  const loadPct = capacity > 0 ? Math.round((target / capacity) * 100) : 0;
  const plantCount = `${plants.length} ${plants.length === 1 ? 'Werk' : 'Werke'}`;
  const selectId = `plant-group-model-${model?.id ?? 'idle'}`;

  return (
    <EraCard
      title={model ? group.models.map((m) => m.name).join(' + ') : 'Ohne Auftrag'}
      subtitle={
        model
          ? `${plantCount} · ${formatCurrency(fixedCosts, { compact: true })} Fixkosten pro Quartal`
          : `${plantCount} · kosten ${formatCurrency(fixedCosts, { compact: true })} pro Quartal, ohne etwas zu bauen`
      }
      variant={model ? 'default' : 'accent'}
    >
      <div className="space-y-3">
        {editor ?? (models.length > 0 ? (
          <div>
            <label
              htmlFor={selectId}
              className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
            >
              Alle diese Werke bauen
            </label>
            <select
              id={selectId}
              value={model?.id ?? ''}
              onChange={(e) => onAssignModel(e.target.value || null)}
              className="font-ui min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 text-sm font-semibold text-[var(--text-primary)]"
            >
              <option value="">Nichts (Leerlauf)</option>
              {models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {describeModelStatus(m)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="font-ui text-xs text-[var(--text-secondary)]">
            Sobald Ihr erstes Modell entworfen ist, können Sie es hier zuweisen.
          </p>
        ))}

        {!editor && model && (
          <SliderField
            label="Stückzahl pro Quartal"
            value={loadPct}
            min={0}
            max={100}
            step={5}
            formatValue={() => `${formatNumber(target)} von ${formatNumber(capacity)}`}
            leftLabel="0 %"
            rightLabel="100 %"
            onChange={onSetLoad}
          />
        )}
        {!editor && model && demandHint}

        <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
          {plants.map((plant) => {
            const { base } = plant;
            const status = getFactoryStatusInfo(base);
            const plan = describePlan(plant);
            return (
              <li key={base.id}>
                <button
                  type="button"
                  onClick={() => onSelectPlant(base.id)}
                  className="flex min-h-[60px] w-full cursor-pointer items-center gap-2.5 py-2 text-left"
                >
                  <img
                    src={getFactoryImage(base)}
                    alt=""
                    loading="lazy"
                    className="aspect-video h-auto w-[72px] shrink-0 rounded border border-[var(--border-subtle)] bg-[#F5EFE4] object-contain"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-ui block text-[13px] font-bold leading-tight text-[var(--text-primary)]">
                      {base.name}
                    </span>
                    <span className="font-ui block text-[11px] leading-snug text-[var(--text-muted)]">
                      {nameRegion(base.regionId)} · {FACTORY_TIERS[base.tier].name}
                      {model && base.status === 'active'
                        ? ` · ${formatNumber(plant.plannedUnits)} von ${formatNumber(base.capacityPerQuarter)}`
                        : ''}
                      {(base.shifts ?? 1) > 1 ? ` · ${base.shifts} Schichten` : ''}
                    </span>
                    {plan && (
                      <span className="font-ui block text-[11px] font-semibold leading-snug text-[var(--status-yellow-text)]">
                        {plan}
                      </span>
                    )}
                  </span>
                  {base.status !== 'active' && (
                    <TrafficBadge status={status.tone} label={status.label} size="sm" />
                  )}
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </EraCard>
  );
};
