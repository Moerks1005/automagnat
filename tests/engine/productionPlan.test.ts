import { describe, expect, it } from 'vitest';
import { splitUnitsByCapacity, suggestProductionUnits } from '../../src/ui/lib/productionPlan';

describe('Stückzahl nach Absatzvorschau', () => {
  const point = { interestedUnits: { low: 7, high: 13 } };

  it('plans for the optimistic forecast minus stock, within capacity', () => {
    expect(suggestProductionUnits(point, 0, 65)).toBe(13);
    expect(suggestProductionUnits(point, 5, 65)).toBe(8);
    expect(suggestProductionUnits(point, 55, 65)).toBe(0);
    expect(suggestProductionUnits(point, 0, 10)).toBe(10);
  });

  it('spreads units over plants by size without losing any', () => {
    expect(splitUnitsByCapacity(100, [65, 65, 65]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(splitUnitsByCapacity(90, [100, 200])).toEqual([30, 60]);
    expect(splitUnitsByCapacity(5, [])).toEqual([]);
  });
});
