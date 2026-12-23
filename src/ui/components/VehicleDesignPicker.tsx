import React, { useState } from 'react';
import { VEHICLE_VISUAL_VARIANTS } from '../../data/skills';
import type { EraThemeId } from '../../engine/types/dataSchemas';
import {
  resolveVehicleIllustrationFilename,
  resolveVehicleVariantFilename,
} from './VehicleSilhouette';

interface VehicleDesignPickerProps {
  bodyStyleId: string;
  eraThemeId: EraThemeId;
  value: number;
  onChange: (variantIndex: number) => void;
}

const imageUrl = (filename: string) => `${import.meta.env.BASE_URL}vehicles/${filename}`;

export const VehicleDesignPicker: React.FC<VehicleDesignPickerProps> = ({
  bodyStyleId,
  eraThemeId,
  value,
  onChange,
}) => {
  // Not every body has its own drawings in every era; the first missing one tells
  const [missingSet, setMissingSet] = useState<string | null>(null);
  const setKey = `${bodyStyleId}_${eraThemeId}`;
  const selected = VEHICLE_VISUAL_VARIANTS.find((v) => v.index === value);

  return (
    <div>
      <div className="font-ui mb-1 flex items-baseline justify-between gap-2 text-xs text-[var(--text-primary)]">
        <span className="font-semibold">Aussehen</span>
        {missingSet !== setKey && (
          <span className="text-[var(--text-secondary)]">{selected?.label}</span>
        )}
      </div>
      {missingSet === setKey ? (
        <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
          <img
            src={imageUrl(resolveVehicleIllustrationFilename(bodyStyleId, eraThemeId))}
            alt=""
            className="aspect-video w-28 shrink-0 rounded bg-[#F5EFE4] object-contain"
          />
          <p className="font-ui text-xs leading-snug text-[var(--text-secondary)]">
            Für diese Karosserieform gibt es in dieser Zeit nur ein Bild.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5" role="radiogroup" aria-label="Aussehen">
          {VEHICLE_VISUAL_VARIANTS.map((variant) => {
            const active = value === variant.index;
            const filename = resolveVehicleVariantFilename(bodyStyleId, eraThemeId, variant.index);
            return (
              <button
                key={variant.index}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={variant.label}
                onClick={() => onChange(variant.index)}
                className={`cursor-pointer overflow-hidden rounded-[var(--radius-control)] border-2 bg-[#F5EFE4] ${
                  active ? 'border-[var(--accent-primary)]' : 'border-[var(--border-subtle)]'
                }`}
              >
                <img
                  src={imageUrl(filename ?? '')}
                  alt=""
                  onError={() => setMissingSet(setKey)}
                  className="aspect-video w-full object-contain"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
