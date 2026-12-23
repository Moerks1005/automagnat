import type { ChassisSpec, ComponentType, EngineSpec } from '../../engine/types/gameState';

/** Picture of the part being designed, relative to the public folder */
export function resolveComponentImage(
  type: ComponentType,
  engine: Pick<EngineSpec, 'cylinders' | 'layout' | 'cooling'>,
  chassis: Pick<ChassisSpec, 'frameType'>
): string {
  if (type === 'chassis') {
    return chassis.frameType === 'unibody'
      ? 'components/chassis_unibody.webp'
      : 'components/chassis_ladder.webp';
  }
  if (type === 'transmission') return 'components/transmission_gearbox.webp';
  if (engine.cylinders >= 8) return 'components/engine_v8_luxury.webp';
  if (engine.cylinders >= 6) return 'components/engine_multi_ohv.webp';
  if (engine.cylinders >= 4) return 'components/engine_inline_sv.webp';
  // A single cylinder looks the same in every layout
  const layout = engine.cylinders === 1 ? 'inline' : engine.layout;
  return `components/engine_${layout}_${engine.cylinders}_${engine.cooling}.webp`;
}
