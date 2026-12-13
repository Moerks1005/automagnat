import React from 'react';
import type { BodyStyleSvgGeometry, EraThemeId } from '../../engine/types/dataSchemas';
import type { BodyMaterial } from '../../engine/types/gameState';

export interface VehicleSilhouetteProps {
  bodyStyleId: string;
  wheelbaseMm?: number;
  cylinders?: number;
  eraThemeId?: EraThemeId;
  bodyMaterial?: BodyMaterial;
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
      return 'runabout_1900s.webp';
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

export const VehicleSilhouette: React.FC<VehicleSilhouetteProps> = ({
  bodyStyleId,
  wheelbaseMm = 2650,
  cylinders = 4,
  eraThemeId = '1900s',
  bodyMaterial = 'wood_steel',
  compact = false,
  className = '',
}) => {
  const filename = resolveVehicleIllustrationFilename(bodyStyleId, eraThemeId);
  const src = `${import.meta.env.BASE_URL}vehicles/${filename}`;
  const materialLabel = bodyMaterial === 'all_steel' ? 'Ganzstahl' : 'Holz/Stahl';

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
          alt={`Katalogabbildung ${bodyStyleId} (${eraThemeId})`}
          loading="lazy"
          draggable={false}
          className="h-full w-full object-contain object-center"
        />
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
