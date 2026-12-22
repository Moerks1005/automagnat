import { z } from 'zod';
import type { StaticGameDataset } from '../engine/types/dataSchemas';

export const SubsystemSlotSchema = z.enum([
  'engine',
  'transmission',
  'chassis',
  'body',
  'safety',
  'emissions',
  'electronics',
  'ev_battery',
]);

export const FactoryTierIdSchema = z.enum([
  'workshop',
  'batch_line',
  'assembly_line',
  'automated_line',
]);

export const BuyerSegmentSchema = z.enum([
  'economy',
  'family',
  'executive',
  'luxury',
  'sport',
  'utility',
]);

export const EraThemeIdSchema = z.enum([
  '1900s',
  '1920s',
  '1930s',
  '1950s',
  '1970s',
  '1980s',
  '2000s',
  '2020s',
]);

export const AttributeKeySchema = z.enum([
  'performance',
  'comfort',
  'reliability',
  'safety',
  'efficiency',
  'style',
]);

export const ImageAxisSchema = z.enum([
  'prestige',
  'sportiness',
  'reliability',
  'innovation',
]);

export const ManagerRoleSchema = z.enum(['sales', 'production', 'rd', 'finance']);

export const CommodityIdSchema = z.enum([
  'steel',
  'rubber',
  'oil_fuel',
  'wood_textile',
  'aluminum',
  'semiconductors',
  'lithium',
]);

export const QuarterSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);

const PartialAttributeStatsSchema = z
  .object({
    performance: z.number(),
    comfort: z.number(),
    reliability: z.number(),
    safety: z.number(),
    efficiency: z.number(),
    style: z.number(),
  })
  .partial();

const PartialImageDeltasSchema = z
  .object({
    prestige: z.number(),
    sportiness: z.number(),
    reliability: z.number(),
    innovation: z.number(),
  })
  .partial();

export const EraDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  themeId: EraThemeIdSchema,
  startYear: z.number().int(),
  endYear: z.number().int(),
  unlockedSubsystems: z.array(SubsystemSlotSchema).min(1),
  unlockedFactoryTiers: z.array(FactoryTierIdSchema).min(1),
  patentDurationQuarters: z.number().int().positive(),
  baseInterestRatePct: z.number().nonnegative(),
  attributeNormalizationCaps: z.object({
    performance: z.number().positive(),
    comfort: z.number().positive(),
    reliability: z.number().positive(),
    safety: z.number().positive(),
    efficiency: z.number().positive(),
    style: z.number().positive(),
  }),
});

export const RegionMacroAnchorSchema = z.object({
  year: z.number().int(),
  populationM: z.number().positive(),
  gdpPerCapitaUsd: z.number().positive(),
  motorizationRate: z.number().nonnegative(),
  roadQuality: z.number().min(0).max(1),
  fuelPriceIndex: z.number().positive(),
  wageIndex: z.number().positive(),
  importTariffPct: z.number().min(0).max(200),
});

export const RegionDefinitionSchema = z.object({
  id: z.string().min(1),
  defaultName: z.string().min(1),
  mapSvgPathId: z.string().min(1),
  currencyLabel: z.string().min(1),
  leftHandTraffic: z.boolean(),
  anchors: z.array(RegionMacroAnchorSchema).min(1),
  segmentDemandWeights: z.object({
    economy: z.number().min(0).max(1),
    family: z.number().min(0).max(1),
    executive: z.number().min(0).max(1),
    luxury: z.number().min(0).max(1),
    sport: z.number().min(0).max(1),
    utility: z.number().min(0).max(1),
  }),
  shippingCostPerUnit: z.record(z.string(), z.number().nonnegative()),
  laborUnionStrength: z.number().min(0).max(1).optional(),
});

export const CommodityDefinitionSchema = z.object({
  id: CommodityIdSchema,
  name: z.string().min(1),
  unitLabel: z.string().min(1),
  availableFromYear: z.number().int(),
  anchors: z
    .array(
      z.object({
        year: z.number().int(),
        priceIndex: z.number().positive(),
      })
    )
    .min(1),
});

export const BodyStyleSvgGeometrySchema = z.object({
  roofHeightRatio: z.number().min(0).max(1),
  cabinLengthRatio: z.number().min(0.1).max(0.95),
  trunkLengthRatio: z.number().min(0).max(0.8),
  hasOpenCabin: z.boolean(),
  hasRunningBoards: z.boolean(),
  wheelStyle: z.enum(['spoke', 'artillery', 'disc', 'alloy']),
  fenderCurvature: z.number().min(0).max(1),
});

export const BodyStyleDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  availableFromYear: z.number().int(),
  obsoleteAfterYear: z.number().int().optional(),
  costMultiplier: z.number().positive(),
  weightKgBase: z.number().positive(),
  dragCdBase: z.number().positive(),
  targetSegments: z.array(BuyerSegmentSchema).min(1),
  popularityAnchors: z
    .array(
      z.object({
        year: z.number().int(),
        weight: z.number().nonnegative(),
      })
    )
    .min(1),
  svgGeometry: BodyStyleSvgGeometrySchema,
});

export const TechnologyDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  category: SubsystemSlotSchema,
  subsystemSlot: SubsystemSlotSchema,
  historicalYear: z.number().int(),
  prerequisites: z.array(z.string().min(1)),
  rdPointsCost: z.number().positive(),
  patentable: z.boolean(),
  supplierAvailableYear: z.number().int().optional(),
  unitCostDeltaUsd: z.number(),
  attributeEffects: PartialAttributeStatsSchema,
  complianceTags: z.array(z.string().min(1)),
});

export const RegulationDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  regionIds: z.array(z.string().min(1)).min(1),
  announceYear: z.number().int(),
  announceQuarter: QuarterSchema,
  effectiveYear: z.number().int(),
  effectiveQuarter: QuarterSchema,
  enforcementType: z.enum(['mandate', 'penalty', 'rating_factor']),
  requirement: z.object({
    requiredComplianceTags: z.array(z.string().min(1)).optional(),
    maxDisplacementTaxFormula: z
      .object({
        type: z.enum(['rac_hp', 'fleet_co2']),
        threshold: z.number().positive(),
        penaltyPerPointUsd: z.number().positive(),
      })
      .optional(),
    minSafetyScore: z.number().positive().optional(),
  }),
  grayAreaBypass: z
    .object({
      label: z.string().min(1),
      costReductionOrAvoidancePct: z.number().min(0).max(1),
      quarterlyDetectionChance: z.number().min(0).max(1),
      scandalFineUsd: z.number().nonnegative(),
      imagePenaltyReliability: z.number().max(0),
    })
    .optional(),
});

export const BoardEventChoiceSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1),
  isRisky: z.boolean().optional(),
  immediateCashDeltaUsd: z.number().optional(),
  imageDeltas: PartialImageDeltasSchema.optional(),
  playerModifiers: z
    .object({
      durationQuarters: z.number().int().positive(),
      productionCostMultiplier: z.number().positive().optional(),
      demandMultiplier: z.number().positive().optional(),
      rdSpeedMultiplier: z.number().positive().optional(),
      restrictedExportRegions: z.array(z.string().min(1)).optional(),
      guaranteedRevenuePerQuarterUsd: z.number().nonnegative().optional(),
    })
    .optional(),
  riskCheck: z
    .object({
      quarterlyDetectionChance: z.number().min(0).max(1),
      scandalCashPenaltyUsd: z.number().nonnegative(),
      scandalImagePenalty: z.number().max(0),
    })
    .optional(),
});

export const EventDefinitionSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  trigger: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('date'),
      year: z.number().int(),
      quarter: QuarterSchema,
    }),
    z.object({
      type: z.literal('condition'),
      minYear: z.number().int(),
      conditionKey: z.enum(['low_cash', 'high_market_share', 'recall_crisis']),
    }),
  ]),
  durationQuarters: z.number().int().positive(),
  affectedRegionIds: z.union([z.literal('global'), z.array(z.string().min(1)).min(1)]),
  macroModifiers: z.object({
    demandMultiplier: z.number().positive().optional(),
    steelPriceMultiplier: z.number().positive().optional(),
    rubberPriceMultiplier: z.number().positive().optional(),
    fuelPriceMultiplier: z.number().positive().optional(),
    interestRateDeltaPct: z.number().optional(),
  }),
  choices: z.array(BoardEventChoiceSchema).min(2),
});

export const ManufacturerDefinitionSchema = z.object({
  id: z.string().min(1),
  defaultName: z.string().min(1),
  shortName: z.string().min(1).max(10),
  foundedYear: z.number().int(),
  foundedQuarter: QuarterSchema.optional(),
  foundingStory: z.string().min(1).optional(),
  homeRegionId: z.string().min(1),
  brandColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  startingCashUsd: z.number().positive(),
  personality: z.object({
    massMarket: z.number().min(0).max(1),
    luxuryFocus: z.number().min(0).max(1),
    innovation: z.number().min(0).max(1),
    aggressiveness: z.number().min(0).max(1),
    riskAppetite: z.number().min(0).max(1),
  }),
  startingImage: z.object({
    prestige: z.number().min(0).max(100),
    sportiness: z.number().min(0).max(100),
    reliability: z.number().min(0).max(100),
    innovation: z.number().min(0).max(100),
  }),
  mergerRule: z
    .object({
      year: z.number().int(),
      quarter: QuarterSchema,
      mergeWithId: z.string().min(1),
      resultingName: z.string().min(1),
    })
    .optional(),
  parentCompanyId: z.string().min(1).optional(),
});

export const SupplierOfferingSchema = z.object({
  offeringId: z.string().min(1),
  name: z.string().min(1),
  componentType: z.enum(['engine', 'transmission', 'chassis', 'subsystem_kit']),
  availableFromYear: z.number().int(),
  availableUntilYear: z.number().int().optional(),
  unitPriceUsd: z.number().positive(),
  grantedComplianceTags: z.array(z.string().min(1)),
  baseStats: PartialAttributeStatsSchema,
});

export const SupplierDefinitionSchema = z.object({
  id: z.string().min(1),
  defaultName: z.string().min(1),
  foundedYear: z.number().int(),
  homeRegionId: z.string().min(1),
  specialtyCategories: z
    .array(z.enum(['engine', 'transmission', 'chassis', 'body', 'safety', 'electronics']))
    .min(1),
  catalogOfferings: z.array(SupplierOfferingSchema).min(1),
  qualityScore: z.number().min(0).max(1),
  supplyRiskBase: z.number().min(0).max(1),
});

export const ManagerArchetypeSchema = z.object({
  id: z.string().min(1),
  role: ManagerRoleSchema,
  tier: z.enum(['junior', 'senior', 'veteran']),
  title: z.string().min(1),
  availableFromYear: z.number().int(),
  quarterlySalaryUsd: z.number().positive(),
  perkDescription: z.string().min(1),
  perkEffect: z.object({
    metric: z.enum(['sales_velocity', 'retooling_discount', 'rd_speed', 'loan_spread_bps']),
    value: z.number(),
  }),
  defaultRules: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])),
});

function ensureUniqueIds(
  items: Array<{ id: string }>,
  collectionName: string,
  ctx: z.RefinementCtx
): Set<string> {
  const ids = new Set<string>();
  items.forEach((item, index) => {
    if (ids.has(item.id)) {
      ctx.addIssue({
        code: 'custom',
        path: [collectionName, index, 'id'],
        message: `Duplicate id "${item.id}" in ${collectionName}`,
      });
    }
    ids.add(item.id);
  });
  return ids;
}

export const StaticGameDatasetSchema = z
  .object({
    eras: z.array(EraDefinitionSchema).min(1),
    regions: z.array(RegionDefinitionSchema).min(1),
    commodities: z.array(CommodityDefinitionSchema).min(1),
    bodyStyles: z.array(BodyStyleDefinitionSchema).min(1),
    technologies: z.array(TechnologyDefinitionSchema).min(1),
    regulations: z.array(RegulationDefinitionSchema).min(1),
    events: z.array(EventDefinitionSchema).min(1),
    manufacturers: z.array(ManufacturerDefinitionSchema).min(1),
    suppliers: z.array(SupplierDefinitionSchema).min(1),
    managers: z.array(ManagerArchetypeSchema).min(1),
  })
  .superRefine((data, ctx) => {
    ensureUniqueIds(data.eras, 'eras', ctx);
    const regionIds = ensureUniqueIds(data.regions, 'regions', ctx);
    ensureUniqueIds(data.commodities, 'commodities', ctx);
    ensureUniqueIds(data.bodyStyles, 'bodyStyles', ctx);
    const techMap = new Map<string, (typeof data.technologies)[number]>();
    data.technologies.forEach((tech, index) => {
      if (techMap.has(tech.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['technologies', index, 'id'],
          message: `Duplicate technology id "${tech.id}"`,
        });
      }
      techMap.set(tech.id, tech);
    });
    ensureUniqueIds(data.regulations, 'regulations', ctx);
    ensureUniqueIds(data.events, 'events', ctx);
    const manufacturerIds = ensureUniqueIds(data.manufacturers, 'manufacturers', ctx);
    ensureUniqueIds(data.suppliers, 'suppliers', ctx);
    ensureUniqueIds(data.managers, 'managers', ctx);

    // Check eras ordering & bounds
    for (let i = 0; i < data.eras.length; i++) {
      const era = data.eras[i];
      if (era.endYear < era.startYear) {
        ctx.addIssue({
          code: 'custom',
          path: ['eras', i, 'endYear'],
          message: `Era "${era.id}" endYear (${era.endYear}) < startYear (${era.startYear})`,
        });
      }
      if (i > 0 && era.startYear <= data.eras[i - 1].endYear) {
        ctx.addIssue({
          code: 'custom',
          path: ['eras', i, 'startYear'],
          message: `Era "${era.id}" overlaps with "${data.eras[i - 1].id}"`,
        });
      }
    }

    // Check regions: 14x14 shipping matrix, segment weight sum, sorted anchors
    data.regions.forEach((region, rIdx) => {
      const weightSum = Object.values(region.segmentDemandWeights).reduce((acc, v) => acc + v, 0);
      if (Math.abs(weightSum - 1.0) > 0.015) {
        ctx.addIssue({
          code: 'custom',
          path: ['regions', rIdx, 'segmentDemandWeights'],
          message: `Region "${region.id}" segmentDemandWeights sum to ${weightSum.toFixed(4)}, expected ~1.0`,
        });
      }

      for (let aIdx = 1; aIdx < region.anchors.length; aIdx++) {
        if (region.anchors[aIdx].year <= region.anchors[aIdx - 1].year) {
          ctx.addIssue({
            code: 'custom',
            path: ['regions', rIdx, 'anchors', aIdx, 'year'],
            message: `Region "${region.id}" anchors must be strictly ascending by year`,
          });
        }
      }

      for (const targetRegionId of regionIds) {
        if (region.shippingCostPerUnit[targetRegionId] === undefined) {
          ctx.addIssue({
            code: 'custom',
            path: ['regions', rIdx, 'shippingCostPerUnit'],
            message: `Region "${region.id}" missing shippingCostPerUnit entry for "${targetRegionId}"`,
          });
        }
      }
    });

    // Check commodities sorted anchors
    data.commodities.forEach((commodity, cIdx) => {
      for (let aIdx = 1; aIdx < commodity.anchors.length; aIdx++) {
        if (commodity.anchors[aIdx].year <= commodity.anchors[aIdx - 1].year) {
          ctx.addIssue({
            code: 'custom',
            path: ['commodities', cIdx, 'anchors', aIdx, 'year'],
            message: `Commodity "${commodity.id}" anchors must be strictly ascending by year`,
          });
        }
      }
    });

    // Check bodyStyles sorted anchors & obsoleteAfterYear
    data.bodyStyles.forEach((style, bIdx) => {
      if (style.obsoleteAfterYear !== undefined && style.obsoleteAfterYear <= style.availableFromYear) {
        ctx.addIssue({
          code: 'custom',
          path: ['bodyStyles', bIdx, 'obsoleteAfterYear'],
          message: `BodyStyle "${style.id}" obsoleteAfterYear must be > availableFromYear`,
        });
      }
      for (let aIdx = 1; aIdx < style.popularityAnchors.length; aIdx++) {
        if (style.popularityAnchors[aIdx].year <= style.popularityAnchors[aIdx - 1].year) {
          ctx.addIssue({
            code: 'custom',
            path: ['bodyStyles', bIdx, 'popularityAnchors', aIdx, 'year'],
            message: `BodyStyle "${style.id}" popularityAnchors must be strictly ascending by year`,
          });
        }
      }
    });

    // Collect all obtainable compliance tags from technologies & suppliers
    const obtainableTags = new Set<string>();
    data.technologies.forEach((tech, tIdx) => {
      tech.complianceTags.forEach((tag) => obtainableTags.add(tag));
      tech.prerequisites.forEach((prereqId, pIdx) => {
        const prereq = techMap.get(prereqId);
        if (!prereq) {
          ctx.addIssue({
            code: 'custom',
            path: ['technologies', tIdx, 'prerequisites', pIdx],
            message: `Technology "${tech.id}" references unknown prerequisite "${prereqId}"`,
          });
        } else {
          if (prereqId === tech.id) {
            ctx.addIssue({
              code: 'custom',
              path: ['technologies', tIdx, 'prerequisites', pIdx],
              message: `Technology "${tech.id}" cannot depend on itself`,
            });
          }
          if (prereq.historicalYear > tech.historicalYear) {
            ctx.addIssue({
              code: 'custom',
              path: ['technologies', tIdx, 'prerequisites', pIdx],
              message: `Technology "${tech.id}" (${tech.historicalYear}) prerequisite "${prereqId}" (${prereq.historicalYear}) is in the future`,
            });
          }
        }
      });
    });

    const offeringIds = new Set<string>();
    data.suppliers.forEach((supplier, sIdx) => {
      if (!regionIds.has(supplier.homeRegionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['suppliers', sIdx, 'homeRegionId'],
          message: `Supplier "${supplier.id}" references unknown homeRegionId "${supplier.homeRegionId}"`,
        });
      }
      supplier.catalogOfferings.forEach((offering, oIdx) => {
        if (offeringIds.has(offering.offeringId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['suppliers', sIdx, 'catalogOfferings', oIdx, 'offeringId'],
            message: `Duplicate supplier offeringId "${offering.offeringId}"`,
          });
        }
        offeringIds.add(offering.offeringId);
        if (offering.availableFromYear < supplier.foundedYear) {
          ctx.addIssue({
            code: 'custom',
            path: ['suppliers', sIdx, 'catalogOfferings', oIdx, 'availableFromYear'],
            message: `Offering "${offering.offeringId}" predates supplier "${supplier.id}" foundedYear (${supplier.foundedYear})`,
          });
        }
        offering.grantedComplianceTags.forEach((tag) => obtainableTags.add(tag));
      });
    });

    // Check regulations: regionIds, announce < effective, requiredComplianceTags obtainable
    data.regulations.forEach((reg, regIdx) => {
      reg.regionIds.forEach((rId, rPos) => {
        if (!regionIds.has(rId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['regulations', regIdx, 'regionIds', rPos],
            message: `Regulation "${reg.id}" references unknown regionId "${rId}"`,
          });
        }
      });

      const announceIdx = reg.announceYear * 4 + (reg.announceQuarter - 1);
      const effectiveIdx = reg.effectiveYear * 4 + (reg.effectiveQuarter - 1);
      if (effectiveIdx <= announceIdx) {
        ctx.addIssue({
          code: 'custom',
          path: ['regulations', regIdx, 'effectiveYear'],
          message: `Regulation "${reg.id}" effective date must be strictly after announce date`,
        });
      }

      reg.requirement.requiredComplianceTags?.forEach((tag, tagIdx) => {
        if (!obtainableTags.has(tag)) {
          ctx.addIssue({
            code: 'custom',
            path: ['regulations', regIdx, 'requirement', 'requiredComplianceTags', tagIdx],
            message: `Regulation "${reg.id}" requires compliance tag "${tag}" not granted by any tech or supplier`,
          });
        }
      });
    });

    // Check events: regionIds, choice IDs, restrictedExportRegions
    data.events.forEach((evt, eIdx) => {
      if (Array.isArray(evt.affectedRegionIds)) {
        evt.affectedRegionIds.forEach((rId, rPos) => {
          if (!regionIds.has(rId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['events', eIdx, 'affectedRegionIds', rPos],
              message: `Event "${evt.id}" references unknown regionId "${rId}"`,
            });
          }
        });
      }

      const choiceIds = new Set<string>();
      evt.choices.forEach((choice, cIdx) => {
        if (choiceIds.has(choice.id)) {
          ctx.addIssue({
            code: 'custom',
            path: ['events', eIdx, 'choices', cIdx, 'id'],
            message: `Duplicate choice id "${choice.id}" in event "${evt.id}"`,
          });
        }
        choiceIds.add(choice.id);

        choice.playerModifiers?.restrictedExportRegions?.forEach((rId, rPos) => {
          if (!regionIds.has(rId)) {
            ctx.addIssue({
              code: 'custom',
              path: ['events', eIdx, 'choices', cIdx, 'playerModifiers', 'restrictedExportRegions', rPos],
              message: `Event "${evt.id}" choice "${choice.id}" references unknown regionId "${rId}"`,
            });
          }
        });
      });
    });

    // Check manufacturers: homeRegionId, mergerRule.mergeWithId, parentCompanyId
    data.manufacturers.forEach((mfr, mIdx) => {
      if (!regionIds.has(mfr.homeRegionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['manufacturers', mIdx, 'homeRegionId'],
          message: `Manufacturer "${mfr.id}" references unknown homeRegionId "${mfr.homeRegionId}"`,
        });
      }
      if (mfr.mergerRule) {
        if (!manufacturerIds.has(mfr.mergerRule.mergeWithId)) {
          ctx.addIssue({
            code: 'custom',
            path: ['manufacturers', mIdx, 'mergerRule', 'mergeWithId'],
            message: `Manufacturer "${mfr.id}" mergerRule references unknown mergeWithId "${mfr.mergerRule.mergeWithId}"`,
          });
        } else if (mfr.mergerRule.mergeWithId === mfr.id) {
          ctx.addIssue({
            code: 'custom',
            path: ['manufacturers', mIdx, 'mergerRule', 'mergeWithId'],
            message: `Manufacturer "${mfr.id}" cannot merge with itself`,
          });
        }
      }
      if (mfr.parentCompanyId && !manufacturerIds.has(mfr.parentCompanyId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['manufacturers', mIdx, 'parentCompanyId'],
          message: `Manufacturer "${mfr.id}" references unknown parentCompanyId "${mfr.parentCompanyId}"`,
        });
      }
    });
  });

export function validateStaticDataset(dataset: unknown): StaticGameDataset {
  return StaticGameDatasetSchema.parse(dataset);
}
