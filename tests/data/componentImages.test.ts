import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveComponentImage } from '../../src/ui/lib/componentImages';

const chassis = { frameType: 'steel_ladder' } as const;

describe('Bauteilbilder', () => {
  it('hat für jeden Motor eine vorhandene Bilddatei', () => {
    for (const cylinders of [1, 2, 4, 6, 8] as const) {
      for (const layout of ['inline', 'v', 'boxer'] as const) {
        for (const cooling of ['air', 'water'] as const) {
          const file = resolveComponentImage('engine', { cylinders, layout, cooling }, chassis);
          expect(existsSync(join(process.cwd(), 'public', file)), file).toBe(true);
        }
      }
    }
  });

  it('zeigt kleine Motoren mit passender Bauform und Kühlung', () => {
    expect(
      resolveComponentImage('engine', { cylinders: 2, layout: 'boxer', cooling: 'air' }, chassis)
    ).toBe('components/engine_boxer_2_air.webp');
    expect(
      resolveComponentImage('engine', { cylinders: 1, layout: 'v', cooling: 'water' }, chassis)
    ).toBe('components/engine_inline_1_water.webp');
  });
});
