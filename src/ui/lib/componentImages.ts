import type {
  ChassisSpec,
  ComponentType,
  EngineSpec,
  TransmissionSpec,
} from '../../engine/types/gameState';

export interface ComponentImageSpecs {
  engine: Pick<EngineSpec, 'cylinders' | 'layout' | 'cooling'>;
  transmission: Pick<TransmissionSpec, 'shiftType' | 'driveType'>;
  chassis: Pick<ChassisSpec, 'frameType' | 'suspensionType'>;
}

/** Picture of the part being designed, relative to the public folder */
export function resolveComponentImage(type: ComponentType, specs: ComponentImageSpecs): string {
  const { engine, transmission, chassis } = specs;
  if (type === 'chassis') {
    return `components/chassis_${chassis.frameType}_${chassis.suspensionType}.webp`;
  }
  if (type === 'transmission') {
    const driveType = transmission.driveType ?? 'chain';
    return `components/transmission_${transmission.shiftType}_${driveType}.webp`;
  }
  // A single cylinder looks the same in every layout
  const layout = engine.cylinders === 1 ? 'inline' : engine.layout;
  return `components/engine_${layout}_${engine.cylinders}_${engine.cooling}.webp`;
}
