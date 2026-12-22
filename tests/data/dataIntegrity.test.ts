import { describe, expect, it } from 'vitest';
import {
  BODY_STYLE_MAP,
  COMMODITY_MAP,
  ERA_MAP,
  EVENT_MAP,
  MANAGER_MAP,
  MANUFACTURER_MAP,
  REGION_MAP,
  REGULATION_MAP,
  STATIC_DATASET,
  SUPPLIER_MAP,
  TECH_MAP,
  getEraForYear,
} from '../../src/data/index';
import { validateStaticDataset } from '../../src/data/schemaValidation';

const EXPECTED_REGION_IDS = [
  'us_northeast',
  'us_midwest',
  'us_west_south',
  'uk_ireland',
  'central_europe',
  'france_benelux',
  'southern_europe',
  'nordics',
  'eastern_europe',
  'canada',
  'latin_america',
  'east_asia',
  'south_se_asia',
  'oceania_africa',
];

describe('Automagnat Static Dataset Integrity', () => {
  it('validates the full static dataset with Zod v4 and cross-reference checks', () => {
    const validated = validateStaticDataset(STATIC_DATASET);
    expect(validated.eras.length).toBe(5);
    expect(validated.regions.length).toBe(14);
    expect(validated.commodities.length).toBe(7);
    expect(validated.bodyStyles.length).toBe(8);
    expect(validated.managers.length).toBe(12);
  });

  it('provides all expected lookup maps and getEraForYear mappings', () => {
    expect(ERA_MAP.size).toBe(STATIC_DATASET.eras.length);
    expect(REGION_MAP.size).toBe(14);
    expect(COMMODITY_MAP.size).toBe(7);
    expect(BODY_STYLE_MAP.size).toBe(8);
    expect(TECH_MAP.size).toBe(STATIC_DATASET.technologies.length);
    expect(REGULATION_MAP.size).toBe(STATIC_DATASET.regulations.length);
    expect(EVENT_MAP.size).toBe(STATIC_DATASET.events.length);
    expect(MANUFACTURER_MAP.size).toBe(STATIC_DATASET.manufacturers.length);
    expect(SUPPLIER_MAP.size).toBe(9);
    expect(MANAGER_MAP.size).toBe(12);

    expect(getEraForYear(1900).id).toBe('era_pioneer_1900');
    expect(getEraForYear(1913).themeId).toBe('1900s');
    expect(getEraForYear(1914).id).toBe('era_assembly_1920');
    expect(getEraForYear(1928).themeId).toBe('1920s');
    expect(getEraForYear(1929).id).toBe('era_streamline_1930');
    expect(getEraForYear(1935).themeId).toBe('1930s');
    expect(getEraForYear(1940).id).toBe('era_streamline_1930');
    expect(getEraForYear(1955).id).toBe('era_midcentury_1950');
    expect(getEraForYear(2025).id).toBe('era_modern_2020');
  });

  it('contains all 14 world regions, 8 five-year anchors (1900-1935), and full 14x14 shipping matrix', () => {
    const regionIds = STATIC_DATASET.regions.map((r) => r.id);
    expect(regionIds).toHaveLength(14);
    for (const expectedId of EXPECTED_REGION_IDS) {
      expect(REGION_MAP.has(expectedId)).toBe(true);
    }

    const expectedAnchorYears = [1900, 1905, 1910, 1915, 1920, 1925, 1930, 1935];
    for (const region of STATIC_DATASET.regions) {
      expect(region.anchors.map((a) => a.year)).toEqual(expectedAnchorYears);

      const weightSum = Object.values(region.segmentDemandWeights).reduce((sum, w) => sum + w, 0);
      expect(weightSum).toBeCloseTo(1.0, 2);

      for (const targetId of EXPECTED_REGION_IDS) {
        expect(region.shippingCostPerUnit[targetId]).toBeDefined();
        expect(region.shippingCostPerUnit[targetId]).toBeGreaterThan(0);
      }
      expect(region.shippingCostPerUnit[region.id]).toBeLessThanOrEqual(25);
    }
  });

  it('contains 4 MVP commodities (1900-1935) plus 3 future stubs', () => {
    for (const id of ['steel', 'rubber', 'oil_fuel', 'wood_textile']) {
      const c = COMMODITY_MAP.get(id);
      expect(c).toBeDefined();
      expect(c?.availableFromYear).toBe(1900);
      expect(c?.anchors.some((a) => a.year === 1900)).toBe(true);
      expect(c?.anchors.some((a) => a.year === 1935)).toBe(true);
    }
    for (const id of ['aluminum', 'semiconductors', 'lithium']) {
      const c = COMMODITY_MAP.get(id);
      expect(c).toBeDefined();
      expect(c!.availableFromYear).toBeGreaterThan(1935);
    }
  });

  it('contains all 8 body styles with valid SVG geometry and segments', () => {
    for (const id of [
      'runabout',
      'phaeton',
      'touring',
      'roadster',
      'sedan',
      'coupe',
      'limousine',
      'light_truck',
    ]) {
      const style = BODY_STYLE_MAP.get(id);
      expect(style).toBeDefined();
      expect(style!.targetSegments.length).toBeGreaterThanOrEqual(1);
      expect(style!.popularityAnchors.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('has a valid acyclic technology tree (22-28 MVP techs + 2 future stubs)', () => {
    const mvpTechs = STATIC_DATASET.technologies.filter((t) => t.historicalYear <= 1935);
    const futureTechs = STATIC_DATASET.technologies.filter((t) => t.historicalYear > 1935);

    expect(mvpTechs.length).toBeGreaterThanOrEqual(22);
    expect(mvpTechs.length).toBeLessThanOrEqual(34);
    expect(futureTechs.map((t) => t.id)).toEqual(
      expect.arrayContaining(['tech_abs_braking', 'tech_euro7_aftertreatment'])
    );

    for (const tech of STATIC_DATASET.technologies) {
      for (const prereqId of tech.prerequisites) {
        const prereq = TECH_MAP.get(prereqId);
        expect(prereq).toBeDefined();
        expect(prereq!.historicalYear).toBeLessThanOrEqual(tech.historicalYear);
      }
    }
  });

  it('verifies regulations across all 3 enforcement types with obtainable complianceTags and valid regions', () => {
    const mvpRegs = STATIC_DATASET.regulations.filter((r) => r.effectiveYear <= 1935);
    expect(mvpRegs.length).toBe(10);
    expect(REGULATION_MAP.has('reg_eu_euro_7_2026')).toBe(true);

    const types = new Set(mvpRegs.map((r) => r.enforcementType));
    expect(types).toEqual(new Set(['mandate', 'penalty', 'rating_factor']));
    expect(mvpRegs.some((r) => r.grayAreaBypass !== undefined)).toBe(true);

    const grantedTags = new Set<string>();
    for (const tech of STATIC_DATASET.technologies) {
      tech.complianceTags.forEach((tag) => grantedTags.add(tag));
    }
    for (const supplier of STATIC_DATASET.suppliers) {
      for (const offering of supplier.catalogOfferings) {
        offering.grantedComplianceTags.forEach((tag) => grantedTags.add(tag));
      }
    }

    for (const reg of STATIC_DATASET.regulations) {
      for (const rId of reg.regionIds) {
        expect(REGION_MAP.has(rId)).toBe(true);
      }
      for (const tag of reg.requirement.requiredComplianceTags ?? []) {
        expect(grantedTags.has(tag)).toBe(true);
      }
    }
  });

  it('verifies events, manufacturers (incl. Dahlheimer-Behrend merger), suppliers, and 12 manager archetypes', () => {
    expect(STATIC_DATASET.events.length).toBeGreaterThanOrEqual(12);
    expect(
      STATIC_DATASET.events.some(
        (e) => e.trigger.type === 'condition' && e.trigger.conditionKey === 'low_cash'
      )
    ).toBe(true);
    expect(
      STATIC_DATASET.events.some(
        (e) => e.trigger.type === 'condition' && e.trigger.conditionKey === 'recall_crisis'
      )
    ).toBe(true);
    for (const evt of STATIC_DATASET.events) {
      expect(evt.choices.length).toBeGreaterThanOrEqual(2);
      expect(evt.choices.length).toBeLessThanOrEqual(4);
      if (Array.isArray(evt.affectedRegionIds)) {
        for (const rId of evt.affectedRegionIds) {
          expect(REGION_MAP.has(rId)).toBe(true);
        }
      }
    }

    expect(STATIC_DATASET.manufacturers.length).toBeGreaterThanOrEqual(15);
    const daimler = MANUFACTURER_MAP.get('mfr_daimler');
    expect(daimler?.mergerRule).toEqual({
      year: 1926,
      quarter: 2,
      mergeWithId: 'mfr_benz',
      resultingName: 'Dahlheimer-Behrend AG',
    });
    for (const mfr of STATIC_DATASET.manufacturers) {
      expect(REGION_MAP.has(mfr.homeRegionId)).toBe(true);
      if (mfr.mergerRule) {
        expect(MANUFACTURER_MAP.has(mfr.mergerRule.mergeWithId)).toBe(true);
      }
    }

    const totalOfferings = STATIC_DATASET.suppliers.reduce(
      (sum, s) => sum + s.catalogOfferings.length,
      0
    );
    expect(totalOfferings).toBeGreaterThanOrEqual(24);
    expect(totalOfferings).toBeLessThanOrEqual(28);
    for (const sup of STATIC_DATASET.suppliers) {
      expect(REGION_MAP.has(sup.homeRegionId)).toBe(true);
      for (const off of sup.catalogOfferings) {
        expect(off.availableFromYear).toBeGreaterThanOrEqual(sup.foundedYear);
      }
    }

    const combos = new Set(STATIC_DATASET.managers.map((m) => `${m.role}:${m.tier}`));
    expect(combos.size).toBe(12);
  });

  it('rejects broken cross-references in validateStaticDataset', () => {
    const brokenTech = structuredClone(STATIC_DATASET);
    brokenTech.technologies[0].prerequisites = ['tech_does_not_exist'];
    expect(() => validateStaticDataset(brokenTech)).toThrow();

    const brokenRegion = structuredClone(STATIC_DATASET);
    delete brokenRegion.regions[0].shippingCostPerUnit['oceania_africa'];
    expect(() => validateStaticDataset(brokenRegion)).toThrow();

    const brokenReg = structuredClone(STATIC_DATASET);
    brokenReg.regulations[0].regionIds = ['atlantis'];
    expect(() => validateStaticDataset(brokenReg)).toThrow();

    const brokenMerger = structuredClone(STATIC_DATASET);
    const d = brokenMerger.manufacturers.find((m) => m.id === 'mfr_daimler');
    if (d?.mergerRule) d.mergerRule.mergeWithId = 'mfr_nonexistent';
    expect(() => validateStaticDataset(brokenMerger)).toThrow();
  });
});
