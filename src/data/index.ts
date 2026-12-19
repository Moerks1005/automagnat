import erasJson from './eras.json';
import regionsJson from './regions.json';
import commoditiesJson from './commodities.json';
import bodyStylesJson from './body_styles.json';
import technologiesJson from './technologies.json';
import regulationsJson from './regulations.json';
import eventsJson from './events.json';
import manufacturersJson from './manufacturers.json';
import suppliersJson from './suppliers.json';
import managersJson from './managers.json';
import { validateStaticDataset } from './schemaValidation';
import type {
  BodyStyleDefinition,
  CommodityDefinition,
  EraDefinition,
  EventDefinition,
  ManagerArchetype,
  ManufacturerDefinition,
  RegionDefinition,
  RegulationDefinition,
  StaticGameDataset,
  SupplierDefinition,
  TechnologyDefinition,
} from '../engine/types/dataSchemas';

export const STATIC_DATASET: StaticGameDataset = validateStaticDataset({
  eras: erasJson,
  regions: regionsJson,
  commodities: commoditiesJson,
  bodyStyles: bodyStylesJson,
  technologies: technologiesJson,
  regulations: regulationsJson,
  events: eventsJson,
  manufacturers: manufacturersJson,
  suppliers: suppliersJson,
  managers: managersJson,
});

export const ERA_MAP: ReadonlyMap<string, EraDefinition> = new Map(
  STATIC_DATASET.eras.map((era) => [era.id, era])
);

export const REGION_MAP: ReadonlyMap<string, RegionDefinition> = new Map(
  STATIC_DATASET.regions.map((region) => [region.id, region])
);

export const COMMODITY_MAP: ReadonlyMap<string, CommodityDefinition> = new Map(
  STATIC_DATASET.commodities.map((commodity) => [commodity.id, commodity])
);

export const BODY_STYLE_MAP: ReadonlyMap<string, BodyStyleDefinition> = new Map(
  STATIC_DATASET.bodyStyles.map((style) => [style.id, style])
);

export const TECH_MAP: ReadonlyMap<string, TechnologyDefinition> = new Map(
  STATIC_DATASET.technologies.map((tech) => [tech.id, tech])
);

export const REGULATION_MAP: ReadonlyMap<string, RegulationDefinition> = new Map(
  STATIC_DATASET.regulations.map((regulation) => [regulation.id, regulation])
);

export const EVENT_MAP: ReadonlyMap<string, EventDefinition> = new Map(
  STATIC_DATASET.events.map((event) => [event.id, event])
);

export const MANUFACTURER_MAP: ReadonlyMap<string, ManufacturerDefinition> = new Map(
  STATIC_DATASET.manufacturers.map((manufacturer) => [manufacturer.id, manufacturer])
);

export const SUPPLIER_MAP: ReadonlyMap<string, SupplierDefinition> = new Map(
  STATIC_DATASET.suppliers.map((supplier) => [supplier.id, supplier])
);

export const MANAGER_MAP: ReadonlyMap<string, ManagerArchetype> = new Map(
  STATIC_DATASET.managers.map((manager) => [manager.id, manager])
);

export function getEraForYear(year: number): EraDefinition {
  const exactMatch = STATIC_DATASET.eras.find(
    (era) => year >= era.startYear && year <= era.endYear
  );
  if (exactMatch) {
    return exactMatch;
  }

  let fallback = STATIC_DATASET.eras[0];
  for (const era of STATIC_DATASET.eras) {
    if (era.startYear <= year) {
      fallback = era;
    }
  }
  return fallback;
}

export {
  EXTRA_FEATURES,
  EXTRA_FEATURE_MAP,
  TUNING_FOCUS_META,
  PAINT_FINISH_META,
  MARKETING_CAMPAIGN_TYPES,
  type ExtraFeatureDefinition,
  type MarketingCampaignTypeMeta,
} from './extraFeatures';

export {
  SKILL_BRANCHES,
  SKILLS,
  SKILL_MAP,
  STAFF_DEPARTMENTS,
  STAFF_DEPARTMENT_MAP,
  STAFF_TIER_CONFIGS,
  VEHICLE_VISUAL_VARIANTS,
  type SkillBranchId,
  type SkillBranchMeta,
  type SkillDefinition,
  type StaffDepartmentId,
  type StaffDepartmentMeta,
  type StaffTier,
  type StaffTierConfig,
  type VehicleVisualVariantMeta,
} from './skills';
