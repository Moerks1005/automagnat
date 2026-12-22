import React, { useEffect, useState } from 'react';
import { VEHICLE_VISUAL_VARIANTS } from '../../data/skills';
import type { BodyStyleSvgGeometry, EraThemeId } from '../../engine/types/dataSchemas';
import type { BodyMaterial } from '../../engine/types/gameState';

export interface VehicleSilhouetteProps {
  bodyStyleId: string;
  wheelbaseMm?: number;
  cylinders?: number;
  eraThemeId?: EraThemeId;
  bodyMaterial?: BodyMaterial;
  visualVariantIndex?: number;
  compact?: boolean;
  svgGeometry?: BodyStyleSvgGeometry;
  className?: string;
}

export function resolveVehicleIllustrationFilename(
  bodyStyleId: string,
  eraThemeId: EraThemeId = '1900s'
): string {
  const is1900s = eraThemeId === '1900s';
  const is1920s = eraThemeId === '1920s';

  switch (bodyStyleId) {
    case 'runabout':
      // No own drawings after 1914: the open two-seaters of the time come closest
      return is1900s
        ? 'runabout_1900s.webp'
        : is1920s
          ? 'roadster_1900s.webp'
          : 'roadster_1930s.webp';
    case 'phaeton':
      return is1900s ? 'phaeton_1900s.webp' : 'phaeton_1920s.webp';
    case 'touring':
      return is1900s ? 'touring_1900s.webp' : 'touring_1920s.webp';
    case 'roadster':
      return is1900s || is1920s ? 'roadster_1900s.webp' : 'roadster_1930s.webp';
    case 'sedan':
      return is1900s || is1920s ? 'sedan_1920s.webp' : 'sedan_1930s.webp';
    case 'coupe':
      return is1900s || is1920s ? 'coupe_1920s.webp' : 'coupe_1930s.webp';
    case 'limousine':
      return is1900s || is1920s ? 'limousine_1900s.webp' : 'limousine_1930s.webp';
    case 'light_truck':
      return 'light_truck_1900s.webp';
    default:
      return is1900s ? 'phaeton_1900s.webp' : is1920s ? 'sedan_1920s.webp' : 'sedan_1930s.webp';
  }
}

export function resolveVehicleVariantFilename(
  bodyStyleId: string,
  eraThemeId: EraThemeId = '1900s',
  visualVariantIndex?: number
): string | null {
  if (!visualVariantIndex || visualVariantIndex < 1 || visualVariantIndex > 10) {
    return null;
  }
  const normalizedEra =
    eraThemeId === '1900s' || eraThemeId === '1920s' || eraThemeId === '1930s'
      ? eraThemeId
      : '1930s';
  const padded = String(Math.round(visualVariantIndex)).padStart(2, '0');
  return `${bodyStyleId}_${normalizedEra}_v${padded}.webp`;
}

export const VehicleSilhouette: React.FC<VehicleSilhouetteProps> = ({
  bodyStyleId,
  wheelbaseMm = 2650,
  cylinders = 4,
  eraThemeId = '1900s',
  bodyMaterial = 'wood_steel',
  visualVariantIndex,
  compact = false,
  className = '',
}) => {
  const baseFilename = resolveVehicleIllustrationFilename(bodyStyleId, eraThemeId);
  const variantFilename = resolveVehicleVariantFilename(
    bodyStyleId,
    eraThemeId,
    visualVariantIndex
  );
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    setUseFallback(false);
  }, [bodyStyleId, eraThemeId, visualVariantIndex]);

  const activeFilename = !useFallback && variantFilename ? variantFilename : baseFilename;
  const src = `${import.meta.env.BASE_URL}vehicles/${activeFilename}`;
  const materialLabel = bodyMaterial === 'all_steel' ? 'Ganzstahl' : 'Holz/Stahl';
  const variantMeta = visualVariantIndex
    ? VEHICLE_VISUAL_VARIANTS.find((v) => v.index === visualVariantIndex)
    : undefined;

  return (
    <div
      className={`w-full overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4] select-none ${className}`}
    >
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden bg-[#F5EFE4] ${
          compact ? 'h-[78px]' : 'h-[136px]'
        }`}
      >
        <img
          src={src}
          alt={`Katalogabbildung ${bodyStyleId} (${eraThemeId})${variantMeta ? ` · ${variantMeta.label}` : ''}`}
          loading="lazy"
          draggable={false}
          onError={() => {
            if (!useFallback && variantFilename) {
              setUseFallback(true);
            }
          }}
          className="h-full w-full object-contain object-center"
        />
        {variantMeta && !compact && (
          <span
            style={{
              backgroundColor: 'rgba(239, 230, 213, 0.92)',
              color: '#2F4663',
              borderColor: 'rgba(22, 42, 69, 0.16)',
            }}
            className="font-mono-num absolute right-1.5 top-1.5 rounded border px-1.5 py-0.5 text-[9px] font-bold"
          >
            Design #{variantMeta.index} · {variantMeta.label}
          </span>
        )}
      </div>
      {!compact && (
        <div
          style={{
            borderColor: 'rgba(22, 42, 69, 0.14)',
            color: '#2F4663',
            backgroundColor: '#EFE6D5',
          }}
          className="flex items-center justify-between border-t px-2.5 py-1 font-mono-num text-[10px] font-semibold"
        >
          <span>Radstand {Math.round(wheelbaseMm)} mm</span>
          <span>
            {Math.max(1, cylinders)} Zyl. · {materialLabel}
          </span>
        </div>
      )}
    </div>
  );
};
