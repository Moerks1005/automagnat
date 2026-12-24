import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveComponentImage, type ComponentImageSpecs } from '../../src/ui/lib/componentImages';

const base: ComponentImageSpecs = {
  engine: { cylinders: 2, layout: 'boxer', cooling: 'air' },
  transmission: { shiftType: 'planetary', driveType: 'shaft_rwd' },
  chassis: { frameType: 'backbone', suspensionType: 'coil_independent' },
};

function expectFile(file: string) {
  expect(existsSync(join(process.cwd(), 'public', file)), file).toBe(true);
}

describe('Bauteilbilder', () => {
  it('hat für jeden Motor eine vorhandene Bilddatei', () => {
    for (const cylinders of [1, 2, 4, 6, 8] as const) {
      for (const layout of ['inline', 'v', 'boxer'] as const) {
        for (const cooling of ['air', 'water'] as const) {
          expectFile(
            resolveComponentImage('engine', { ...base, engine: { cylinders, layout, cooling } })
          );
        }
      }
    }
  });

  it('hat für jedes Getriebe und jedes Fahrgestell eine vorhandene Bilddatei', () => {
    for (const shiftType of ['sliding_mesh', 'planetary', 'synchromesh'] as const) {
      for (const driveType of ['chain', 'shaft_rwd', 'fwd', undefined] as const) {
        expectFile(
          resolveComponentImage('transmission', { ...base, transmission: { shiftType, driveType } })
        );
      }
    }
    for (const frameType of ['wood_ladder', 'steel_ladder', 'backbone', 'unibody'] as const) {
      for (const suspensionType of ['leaf_solid', 'coil_independent'] as const) {
        expectFile(
          resolveComponentImage('chassis', { ...base, chassis: { frameType, suspensionType } })
        );
      }
    }
  });

  it('zeigt das Bauteil in der gewählten Ausführung', () => {
    expect(resolveComponentImage('engine', base)).toBe('components/engine_boxer_2_air.webp');
    expect(
      resolveComponentImage('engine', {
        ...base,
        engine: { cylinders: 1, layout: 'v', cooling: 'water' },
      })
    ).toBe('components/engine_inline_1_water.webp');
    expect(resolveComponentImage('transmission', base)).toBe(
      'components/transmission_planetary_shaft_rwd.webp'
    );
    expect(resolveComponentImage('chassis', base)).toBe(
      'components/chassis_backbone_coil_independent.webp'
    );
  });
});
