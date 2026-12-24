import React, { useId } from 'react';
import { Clock, Scale, X } from 'lucide-react';
import {
  EXTRA_LINE_FIXED_COST_SHARE,
  FACTORY_TIERS,
} from '../../engine/factoryTiers';
import {
  computeLineSetupCostUsd,
  getFamilyId,
  getMaxLines,
  getPlantOrders,
} from '../../engine/productionLines';
import type { ProductionOrder, VehicleModel } from '../../engine/types/gameState';
import { countUsedLines, type PlannedPlant } from '../lib/plantPlan';
import { Term } from './Term';
import { SliderField, formatCurrency, formatNumber } from './UiPrimitives';

const SELECT_CLASS =
  'font-ui min-h-[44px] w-full min-w-0 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] px-3 text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60';

export function describeModelStatus(model: VehicleModel): string {
  if (model.status === 'in_rd') return ' (in Entwicklung)';
  return model.status === 'facelift' ? ' (wird überarbeitet)' : '';
}

function countQuarters(quarters: number): string {
  return `${quarters} ${quarters === 1 ? 'Quartal' : 'Quartale'}`;
}

function pickSliderStep(capacity: number): number {
  if (capacity >= 1000) return 10;
  return capacity >= 200 ? 5 : 1;
}

export interface PlantOrdersEditorProps {
  planned: PlannedPlant;
  /** All models that can be assigned */
  models: VehicleModel[];
  costDiscount: number;
  availableCashUsd: number;
  onSetUnits: (modelId: string, units: number) => void;
  /** null takes the model off the plant */
  onReplaceModel: (modelId: string, nextModelId: string | null) => void;
  onAddModel: (modelId: string) => void;
  onDistributeByDemand: () => void;
  renderDemandHint: (order: ProductionOrder) => React.ReactNode;
}

/** What one plant builds: any number of models by hand, or one model family per line */
export const PlantOrdersEditor: React.FC<PlantOrdersEditorProps> = ({
  planned,
  models,
  costDiscount,
  availableCashUsd,
  onSetUnits,
  onReplaceModel,
  onAddModel,
  onDistributeByDemand,
  renderDemandHint,
}) => {
  const idPrefix = useId();
  const { base, plant, orders, plannedUnits } = planned;

  if (models.length === 0) {
    return (
      <p className="font-ui text-xs text-[var(--text-secondary)]">
        Sobald Ihr erstes Modell entworfen ist, können Sie es hier zuweisen.
      </p>
    );
  }

  const tier = FACTORY_TIERS[base.tier];
  const capacity = base.capacityPerQuarter;
  const freeUnits = capacity - plannedUnits;
  const maxLines = getMaxLines(base);
  const hasLines = maxLines !== Infinity;
  const usedLines = countUsedLines(orders, models);
  const familyOf = (modelId: string) => getFamilyId(modelId, models);
  const equippedFamilies = getPlantOrders(plant).map((order) => familyOf(order.modelId));
  const plannedFamilies = orders.map((order) => familyOf(order.modelId));

  const unusedModels = models.filter((m) => !orders.some((order) => order.modelId === m.id));
  const needsRetooling = (model: VehicleModel) =>
    base.status === 'active' &&
    tier.retoolQuarters > 0 &&
    equippedFamilies.length > 0 &&
    !equippedFamilies.includes(familyOf(model.id));

  // A line given up this quarter can be reused, so only lines beyond those are bought
  const nextLineCostUsd =
    usedLines >= Math.max(1, new Set(equippedFamilies).size)
      ? Math.round(computeLineSetupCostUsd(base) * (1 - costDiscount))
      : 0;
  const canAffordLine = nextLineCostUsd <= availableCashUsd;
  const addableModels = unusedModels.filter(
    (m) =>
      plannedFamilies.includes(familyOf(m.id)) || (usedLines < maxLines && canAffordLine)
  );

  const renderOptions = (choices: VehicleModel[]) =>
    choices.map((m) => (
      <option key={m.id} value={m.id}>
        {m.name}
        {describeModelStatus(m)}
        {needsRetooling(m) && unusedModels.includes(m)
          ? ` · ${countQuarters(tier.retoolQuarters)} Umrüstung` : ''}
      </option>
    ));

  if (orders.length === 0) {
    return (
      <div>
        <label
          htmlFor={`${idPrefix}-first`}
          className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
        >
          Dieses Werk baut
        </label>
        <select
          id={`${idPrefix}-first`}
          value=""
          onChange={(e) => e.target.value && onAddModel(e.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">Nichts (Leerlauf)</option>
          {renderOptions(unusedModels)}
        </select>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {orders.map((order, index) => {
          const model = models.find((m) => m.id === order.modelId);
          if (!model) return null;
          const selectId = `${idPrefix}-model-${index}`;
          const wait = planned.standstillQuarters + (order.setupQuarters ?? 0);
          return (
            <li
              key={order.modelId}
              className={
                orders.length > 1
                  ? 'space-y-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-2.5'
                  : 'space-y-2'
              }
            >
              <div>
                <label
                  htmlFor={selectId}
                  className="font-ui mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  {orders.length > 1 ? `Modell ${index + 1}` : 'Dieses Werk baut'}
                </label>
                <div className="flex gap-2">
                  <select
                    id={selectId}
                    value={order.modelId}
                    onChange={(e) => onReplaceModel(order.modelId, e.target.value || null)}
                    className={SELECT_CLASS}
                  >
                    {orders.length === 1 && <option value="">Nichts (Leerlauf)</option>}
                    {renderOptions(
                      models.filter((m) => m.id === order.modelId || unusedModels.includes(m))
                    )}
                  </select>
                  {orders.length > 1 && (
                    <button
                      type="button"
                      aria-label={`${model.name} nicht mehr in diesem Werk bauen`}
                      onClick={() => onReplaceModel(order.modelId, null)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              {wait > 0 && (
                <p className="font-ui flex items-center gap-1.5 text-xs font-semibold text-[var(--status-yellow-text)]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {planned.standstillQuarters > 0
                      ? `Umrüstung: Das Werk steht ${countQuarters(wait)} still.`
                      : `Linie wird eingerichtet, erste Autos nach ${wait === 1 ? 'einem Quartal' : `${wait} Quartalen`}.`}
                  </span>
                </p>
              )}
              <SliderField
                label="Stückzahl pro Quartal"
                value={order.units}
                min={0}
                max={capacity}
                step={pickSliderStep(capacity)}
                formatValue={() => `${formatNumber(order.units)} von ${formatNumber(capacity)}`}
                onChange={(units) =>
                  onSetUnits(order.modelId, Math.min(units, order.units + freeUnits))
                }
              />
              {renderDemandHint(order)}
            </li>
          );
        })}
      </ul>

      {orders.length > 1 && (
        <>
          <p className="font-ui text-xs text-[var(--text-secondary)]">
            {freeUnits > 0
              ? `Zusammen ${formatNumber(plannedUnits)} von ${formatNumber(capacity)} Autos, ${formatNumber(freeUnits)} sind noch frei.`
              : `Das Werk ist mit ${formatNumber(capacity)} Autos voll. Für mehr von einem Modell bauen Sie zuerst weniger von einem anderen.`}
          </p>
          <button
            type="button"
            onClick={onDistributeByDemand}
            className="era-btn era-btn-secondary w-full text-xs"
          >
            <Scale className="h-4 w-4" />
            <span>Nach Nachfrage aufteilen</span>
          </button>
        </>
      )}

      {unusedModels.length > 0 && (
        <div>
          <select
            aria-label="Weiteres Modell in diesem Werk bauen"
            value=""
            disabled={addableModels.length === 0}
            onChange={(e) => e.target.value && onAddModel(e.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">+ Weiteres Modell bauen</option>
            {renderOptions(addableModels)}
          </select>
          <p className="font-ui mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
            {!hasLines ? (
              'In der Manufaktur bauen Ihre Leute jedes Modell von Hand, ohne Umrüstung.'
            ) : (
              <>
                <Term id="line" />: {usedLines} von {maxLines} belegt.{' '}
                {usedLines >= maxLines
                  ? 'Neue Hallen schaffen Platz für eine weitere.'
                  : nextLineCostUsd > 0
                    ? canAffordLine
                      ? `Eine weitere kostet ${formatCurrency(nextLineCostUsd)}, braucht ${countQuarters(tier.retoolQuarters)} und erhöht die Fixkosten um ${Math.round(EXTRA_LINE_FIXED_COST_SHARE * 100)} %.`
                      : `Eine weitere kostet ${formatCurrency(nextLineCostUsd)}. So viel ist nicht in der Kasse.`
                    : 'Die frei gewordene Linie wird ohne Kosten umgerüstet.'}
              </>
            )}
          </p>
        </div>
      )}
    </div>
  );
};
