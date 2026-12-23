import { MARKETING_CAMPAIGN_TYPES } from '../../data/extraFeatures';
import type { ImageAxis, StaticGameDataset } from '../types/dataSchemas';
import type {
  CompanyState,
  DealerNetworkTier,
  DealerServiceLevel,
  GameState,
  RegionalBrandCampaignFocus,
  RegionalDealerNetwork,
  WarrantyPolicyTier,
} from '../types/gameState';

export interface DealerTierConfig {
  id: DealerNetworkTier;
  label: string;
  shortLabel: string;
  description: string;
  minBranches: number;
  maxBranches: number;
  branchScaleFactor: number;
  setupCostPerBranchUsd: number;
  quarterlyCostPerBranchUsd: number;
  baseReachEarly: number; // 1900..1911
  baseReachMid: number;   // 1912..1923
  baseReachLate: number;  // 1924+
  salesCapPerBranchBase: number;
}

export const DEALER_TIER_ORDER: DealerNetworkTier[] = [
  'none',
  'factory_direct',
  'capitals',
  'major_cities',
  'small_towns',
];

export const DEALER_TIER_CONFIG: Record<DealerNetworkTier, DealerTierConfig> = {
  none: {
    id: 'none',
    label: 'Kein Vertrieb',
    shortLabel: 'Inaktiv',
    description: 'Kein Verkauf in dieser Region. Keine Filialkosten.',
    minBranches: 0,
    maxBranches: 0,
    branchScaleFactor: 0,
    setupCostPerBranchUsd: 0,
    quarterlyCostPerBranchUsd: 0,
    baseReachEarly: 0,
    baseReachMid: 0,
    baseReachLate: 0,
    salesCapPerBranchBase: 0,
  },
  factory_direct: {
    id: 'factory_direct',
    label: 'Werksverkauf (ab Werk)',
    shortLabel: 'Werksverkauf',
    description:
      'Direktabholung am Werkstor (erfordert aktives Werk vor Ort). Sehr geringe Reichweite und in späteren Jahren kaum noch konkurrenzfähig.',
    minBranches: 1,
    maxBranches: 1,
    branchScaleFactor: 0,
    setupCostPerBranchUsd: 0,
    quarterlyCostPerBranchUsd: 200,
    baseReachEarly: 0.26,
    baseReachMid: 0.13,
    baseReachLate: 0.06,
    salesCapPerBranchBase: 28,
  },
  capitals: {
    id: 'capitals',
    label: 'Hauptstädte & Metropolen',
    shortLabel: 'Hauptstädte',
    description:
      'Repräsentative Salons in den wichtigsten Metropolen. Solider Einstieg für Luxus- und Pioniermodelle mit moderaten Fixkosten.',
    minBranches: 2,
    maxBranches: 6,
    branchScaleFactor: 0.09,
    setupCostPerBranchUsd: 650,
    quarterlyCostPerBranchUsd: 210,
    baseReachEarly: 0.70,
    baseReachMid: 0.46,
    baseReachLate: 0.30,
    salesCapPerBranchBase: 42,
  },
  major_cities: {
    id: 'major_cities',
    label: 'Großstädte',
    shortLabel: 'Großstädte',
    description:
      'Dichtes Netz in allen großen Industrie- und Handelsstädten. Notwendig für wachsenden Serienabsatz ab den 1910er Jahren.',
    minBranches: 6,
    maxBranches: 18,
    branchScaleFactor: 0.28,
    setupCostPerBranchUsd: 580,
    quarterlyCostPerBranchUsd: 175,
    baseReachEarly: 0.88,
    baseReachMid: 0.78,
    baseReachLate: 0.66,
    salesCapPerBranchBase: 52,
  },
  small_towns: {
    id: 'small_towns',
    label: 'Kleinstädte & Flächendeckend',
    shortLabel: 'Flächendeckend',
    description:
      'Maximale Präsenz bis in Kleinstädte und ländliche Regionen. Höchste Fixkosten, aber unverzichtbar für echte Massenmotorisierung.',
    minBranches: 14,
    maxBranches: 42,
    branchScaleFactor: 0.68,
    setupCostPerBranchUsd: 480,
    quarterlyCostPerBranchUsd: 135,
    baseReachEarly: 1.0,
    baseReachMid: 0.97,
    baseReachLate: 0.95,
    salesCapPerBranchBase: 68,
  },
};

export interface DealerServiceConfig {
  level: DealerServiceLevel;
  label: string;
  shortLabel: string;
  description: string;
  setupCostPerBranchUsd: number;
  quarterlyCostPerBranchUsd: number;
  warrantyCostDiscount: number; // 0..0.35
  reliabilityImageBonusPerQ: number;
  reachBonus: number;
}

export const DEALER_SERVICE_CONFIG: Record<DealerServiceLevel, DealerServiceConfig> = {
  0: {
    level: 0,
    label: 'Nur Verkauf (Basis)',
    shortLabel: 'Basis',
    description: 'Keine eigenen Vertragswerkstätten. Garantiereparaturen werden teuer extern abgewickelt.',
    setupCostPerBranchUsd: 0,
    quarterlyCostPerBranchUsd: 0,
    warrantyCostDiscount: 0,
    reliabilityImageBonusPerQ: 0,
    reachBonus: 0,
  },
  1: {
    level: 1,
    label: 'Vertragswerkstätten & Teilelager',
    shortLabel: 'Werkstätten',
    description: 'Senkt Garantiereparaturkosten um 16 % und stärkt das Zuverlässigkeits-Image vor Ort.',
    setupCostPerBranchUsd: 210,
    quarterlyCostPerBranchUsd: 55,
    warrantyCostDiscount: 0.16,
    reliabilityImageBonusPerQ: 0.4,
    reachBonus: 0.04,
  },
  2: {
    level: 2,
    label: 'Meister-Servicezentren',
    shortLabel: 'Meister-Service',
    description: 'Senkt Garantiereparaturkosten um 30 %, steigert Reichweite (+8 %) und Zuverlässigkeits-Image stark.',
    setupCostPerBranchUsd: 460,
    quarterlyCostPerBranchUsd: 115,
    warrantyCostDiscount: 0.30,
    reliabilityImageBonusPerQ: 0.9,
    reachBonus: 0.08,
  },
};

export interface StatutoryWarrantyInfo {
  quarters: number;
  label: string;
  shortLabel: string;
  description: string;
  effectiveFromYear: number;
}

export function getStatutoryWarrantyInfo(year: number): StatutoryWarrantyInfo {
  if (year < 1908) {
    return {
      quarters: 0,
      label: 'Keine gesetzliche Gewährleistung (Pionierzeit)',
      shortLabel: '0 Q (Pionierzeit)',
      description:
        'Vor 1908 galt meist „gekauft wie besehen“. Freiwillige Herstellergarantien sind jedoch ein starkes Qualitätsversprechen.',
      effectiveFromYear: 1900,
    };
  }
  if (year < 1920) {
    return {
      quarters: 1,
      label: '3 Monate / 1 Quartal (Frühe Mängelhaftung)',
      shortLabel: '1 Q (90 Tage)',
      description:
        'Ab 1908 setzen sich branchenweite 90-Tage-Mängelhaftungen (u. a. NACC/ALAM-Standard) gegen Material- und Montagefehler durch.',
      effectiveFromYear: 1908,
    };
  }
  if (year < 1930) {
    return {
      quarters: 2,
      label: '6 Monate / 2 Quartale (Gesetzliche Gewährleistung)',
      shortLabel: '2 Q (6 Monate)',
      description:
        'In den 1920er Jahren verlangen Verbraucherschutz und Rechtsprechung eine halbjährige Sachmängelhaftung.',
      effectiveFromYear: 1920,
    };
  }
  return {
    quarters: 4,
    label: '12 Monate / 4 Quartale (Moderne Gewährleistung)',
    shortLabel: '4 Q (1 Jahr)',
    description:
      'Ab 1930 gilt eine vollwertige 1-Jahres-Gewährleistung als Markt- und Rechtsstandard für Neufahrzeuge.',
    effectiveFromYear: 1930,
  };
}

export interface WarrantyPolicyConfig {
  id: WarrantyPolicyTier;
  label: string;
  shortLabel: string;
  description: string;
  extraQuarters: number;
  reliabilityImageBoostPerQ: number;
  prestigeImageBoostPerQ: number;
  buyerUtilityBonus: number;
}

export const WARRANTY_POLICY_ORDER: WarrantyPolicyTier[] = [
  'statutory',
  'extended_1y',
  'extended_2y',
  'lifetime_powertrain',
];

export const WARRANTY_POLICY_CONFIG: Record<WarrantyPolicyTier, WarrantyPolicyConfig> = {
  statutory: {
    id: 'statutory',
    label: 'Nur gesetzliche Gewährleistung',
    shortLabel: 'Gesetzlich',
    description: 'Deckt exakt den gesetzlichen Mindeststandard ab. Niedrigste Reparaturkosten, kein Image-Bonus.',
    extraQuarters: 0,
    reliabilityImageBoostPerQ: 0,
    prestigeImageBoostPerQ: 0,
    buyerUtilityBonus: 0,
  },
  extended_1y: {
    id: 'extended_1y',
    label: '+1 Jahr Herstellergarantie',
    shortLabel: '+1 Jahr',
    description:
      '4 zusätzliche Quartale Werksgarantie über die gesetzliche Pflicht hinaus. Starker Schub für das Zuverlässigkeits-Image.',
    extraQuarters: 4,
    reliabilityImageBoostPerQ: 1.9,
    prestigeImageBoostPerQ: 0.25,
    buyerUtilityBonus: 0.16,
  },
  extended_2y: {
    id: 'extended_2y',
    label: '+2 Jahre Vollgarantie',
    shortLabel: '+2 Jahre',
    description:
      '8 zusätzliche Quartale umfassende Vollgarantie. Sehr starker Image-Boost für Zuverlässigkeit – aber teuer bei mangelhafter Qualität!',
    extraQuarters: 8,
    reliabilityImageBoostPerQ: 3.6,
    prestigeImageBoostPerQ: 0.5,
    buyerUtilityBonus: 0.30,
  },
  lifetime_powertrain: {
    id: 'lifetime_powertrain',
    label: '+3 Jahre Premium- & Kulanzgarantie',
    shortLabel: '+3 J. Premium',
    description:
      '12 zusätzliche Quartale Komplett- und Antriebsgarantie inkl. großzügiger Kulanz. Macht zuverlässige Marken legendär!',
    extraQuarters: 12,
    reliabilityImageBoostPerQ: 5.4,
    prestigeImageBoostPerQ: 0.9,
    buyerUtilityBonus: 0.45,
  },
};

export interface RegionalCampaignFocusMeta {
  id: RegionalBrandCampaignFocus;
  label: string;
  description: string;
  minBudgetUsd: number;
  maxBudgetUsd: number;
  defaultBudgetUsd: number;
}

export const REGIONAL_CAMPAIGN_FOCUS_META: Record<
  RegionalBrandCampaignFocus,
  RegionalCampaignFocusMeta
> = {
  awareness: {
    id: 'awareness',
    label: 'Markenbekanntheit & Markteintritt',
    description:
      'Plakate, Zeitungsanzeigen und Händler-Eröffnungsfeiern machen Ihre Marke in dieser Region schnell bekannt.',
    minBudgetUsd: 500,
    maxBudgetUsd: 10000,
    defaultBudgetUsd: 1800,
  },
  reliability: {
    id: 'reliability',
    label: 'Image: Zuverlässigkeit',
    description:
      'Langstreckenfahrten, Qualitätsberichte und Werkstatt-Garantiewerbung stärken das Vertrauen in Ihre Technik.',
    minBudgetUsd: 600,
    maxBudgetUsd: 10000,
    defaultBudgetUsd: 2000,
  },
  prestige: {
    id: 'prestige',
    label: 'Image: Prestige & Luxus',
    description:
      'Exklusive Salon-Präsentationen, Concours d’Élégance und Gesellschaftsmagazine heben den Markenstatus.',
    minBudgetUsd: 800,
    maxBudgetUsd: 12000,
    defaultBudgetUsd: 2500,
  },
  sportiness: {
    id: 'sportiness',
    label: 'Image: Sportlichkeit',
    description:
      'Bergrennen, Zuverlässigkeitsrallyes und dynamische Plakatmotive schärfen das sportliche Profil.',
    minBudgetUsd: 600,
    maxBudgetUsd: 10000,
    defaultBudgetUsd: 2000,
  },
  innovation: {
    id: 'innovation',
    label: 'Image: Innovation & Fortschritt',
    description:
      'Technische Fachbeiträge, Schnittmodelle im Schaufenster und Ingenieurs-Demonstrationen.',
    minBudgetUsd: 600,
    maxBudgetUsd: 10000,
    defaultBudgetUsd: 2000,
  },
};

export function computeRegionBranchCount(
  regionId: string,
  tier: DealerNetworkTier,
  dataset: StaticGameDataset
): number {
  const cfg = DEALER_TIER_CONFIG[tier];
  if (!cfg || tier === 'none') return 0;
  if (tier === 'factory_direct') return 1;

  const region = dataset.regions.find((r) => r.id === regionId);
  const basePop = region?.anchors[0]?.populationM ?? 25;
  const scaled = Math.round(Math.sqrt(Math.max(4, basePop)) * cfg.branchScaleFactor * 5.2);
  return Math.max(cfg.minBranches, Math.min(cfg.maxBranches, scaled));
}

export function getCompanyRegionDealership(
  company: CompanyState,
  regionId: string,
  _dataset?: StaticGameDataset
): RegionalDealerNetwork {
  const existing = company.regionalDealerships?.[regionId];
  if (existing) {
    return existing;
  }
  const hasActiveFactory = company.factories.some(
    (f) => f.regionId === regionId && f.status === 'active'
  );
  if (regionId === company.homeRegionId && hasActiveFactory) {
    return {
      tier: 'factory_direct',
      branchCount: 1,
      serviceLevel: 0,
    };
  }
  return {
    tier: 'none',
    branchCount: 0,
    serviceLevel: 0,
  };
}

export function computeEffectiveDealerReach(
  network: RegionalDealerNetwork,
  year: number,
  hasActiveFactory: boolean
): number {
  if (network.tier === 'none') return 0;
  if (network.tier === 'factory_direct' && !hasActiveFactory) return 0;

  const cfg = DEALER_TIER_CONFIG[network.tier];
  const baseReach =
    year < 1912 ? cfg.baseReachEarly : year < 1924 ? cfg.baseReachMid : cfg.baseReachLate;
  const serviceBonus =
    network.tier === 'factory_direct'
      ? 0
      : DEALER_SERVICE_CONFIG[network.serviceLevel]?.reachBonus ?? 0;

  return Math.max(0, Math.min(1.0, Number((baseReach + serviceBonus).toFixed(3))));
}

/** Cars a dealer can handle compared with 1908; grows as motoring turns into a mass market */
const DEALER_SALES_ANCHORS: Array<[year: number, scale: number]> = [
  [1900, 0.85],
  [1908, 1],
  [1914, 3],
  [1920, 11],
  [1925, 34],
  [1930, 56],
  [1935, 64],
];

function computeDealerSalesScale(year: number): number {
  const next = DEALER_SALES_ANCHORS.findIndex(([y]) => y >= year);
  if (next === 0) return DEALER_SALES_ANCHORS[0][1];
  if (next === -1) return DEALER_SALES_ANCHORS[DEALER_SALES_ANCHORS.length - 1][1];
  const [fromYear, from] = DEALER_SALES_ANCHORS[next - 1];
  const [toYear, to] = DEALER_SALES_ANCHORS[next];
  return from + ((to - from) * (year - fromYear)) / (toYear - fromYear);
}

export function computeRegionalDealerThroughputCap(
  network: RegionalDealerNetwork,
  year: number,
  hasActiveFactory: boolean
): number {
  if (network.tier === 'none') return 0;
  if (network.tier === 'factory_direct') {
    if (!hasActiveFactory) return 0;
    // Factory direct stays small and ineffective even in later decades
    return year < 1912 ? 24 : year < 1924 ? 20 : 16;
  }
  const cfg = DEALER_TIER_CONFIG[network.tier];
  const eraScale = computeDealerSalesScale(year);
  const serviceMult = network.serviceLevel === 2 ? 1.15 : network.serviceLevel === 1 ? 1.07 : 1.0;
  return Math.max(10, Math.round(network.branchCount * cfg.salesCapPerBranchBase * eraScale * serviceMult));
}

export function computeDealerTierChangeCost(
  current: RegionalDealerNetwork,
  targetTier: DealerNetworkTier,
  regionId: string,
  dataset: StaticGameDataset,
  wageIndex = 1.0
): { setupCostUsd: number; newBranchCount: number } {
  const newBranchCount = computeRegionBranchCount(regionId, targetTier, dataset);
  const targetCfg = DEALER_TIER_CONFIG[targetTier];
  const currentBranches = current.tier === 'factory_direct' ? 0 : current.branchCount;
  const targetBranches = targetTier === 'factory_direct' ? 0 : newBranchCount;

  if (targetBranches > currentBranches) {
    const added = targetBranches - currentBranches;
    const wageFactor = 0.75 + 0.25 * Math.max(0.5, wageIndex);
    const serviceUpgradeCost =
      current.serviceLevel > 0
        ? added * DEALER_SERVICE_CONFIG[current.serviceLevel].setupCostPerBranchUsd
        : 0;
    const setupCostUsd = Math.round(
      (added * targetCfg.setupCostPerBranchUsd + serviceUpgradeCost) * wageFactor
    );
    return { setupCostUsd, newBranchCount };
  }

  // Downsizing or closing incurs a small contract termination fee (0 if factory_direct or already none)
  if (targetBranches < currentBranches) {
    const closed = currentBranches - targetBranches;
    const severance = Math.round(closed * 90);
    return { setupCostUsd: severance, newBranchCount };
  }

  return { setupCostUsd: 0, newBranchCount };
}

export function computeServiceLevelChangeCost(
  current: RegionalDealerNetwork,
  targetLevel: DealerServiceLevel,
  wageIndex = 1.0
): number {
  if (current.tier === 'none' || current.tier === 'factory_direct' || current.branchCount <= 0) {
    return 0;
  }
  if (targetLevel <= current.serviceLevel) {
    return 0;
  }
  const prevSetup = DEALER_SERVICE_CONFIG[current.serviceLevel].setupCostPerBranchUsd;
  const nextSetup = DEALER_SERVICE_CONFIG[targetLevel].setupCostPerBranchUsd;
  const deltaPerBranch = Math.max(0, nextSetup - prevSetup);
  const wageFactor = 0.75 + 0.25 * Math.max(0.5, wageIndex);
  return Math.round(current.branchCount * deltaPerBranch * wageFactor);
}

export function computeRegionDealerQuarterlyCost(
  network: RegionalDealerNetwork,
  wageIndex = 1.0
): number {
  if (network.tier === 'none') return 0;
  const cfg = DEALER_TIER_CONFIG[network.tier];
  const wageFactor = 0.72 + 0.28 * Math.max(0.5, wageIndex);
  if (network.tier === 'factory_direct') {
    return Math.round(cfg.quarterlyCostPerBranchUsd * wageFactor);
  }
  const srvCfg = DEALER_SERVICE_CONFIG[network.serviceLevel] ?? DEALER_SERVICE_CONFIG[0];
  const perBranch = cfg.quarterlyCostPerBranchUsd + srvCfg.quarterlyCostPerBranchUsd;
  return Math.round(network.branchCount * perBranch * wageFactor);
}

export function computeCompanyDealerNetworkQuarterlyCost(
  company: CompanyState,
  state: GameState,
  dataset: StaticGameDataset
): number {
  let total = 0;
  for (const region of dataset.regions) {
    const net = getCompanyRegionDealership(company, region.id, dataset);
    if (net.tier === 'none') continue;
    const hasFactory = company.factories.some(
      (f) => f.regionId === region.id && f.status === 'active'
    );
    if (net.tier === 'factory_direct' && !hasFactory) continue;
    const wageIndex = state.regionStates[region.id]?.macro.wageIndex ?? 1.0;
    total += computeRegionDealerQuarterlyCost(net, wageIndex);
  }
  return Math.round(total);
}

export function syncCompanyDealerPresence(
  company: CompanyState,
  year: number,
  dataset: StaticGameDataset
): void {
  if (!company.regionalDealerships) {
    company.regionalDealerships = {};
  }
  for (const region of dataset.regions) {
    const net = company.regionalDealerships[region.id];
    const hasFactory = company.factories.some(
      (f) => f.regionId === region.id && f.status === 'active'
    );
    if (!net) {
      company.regionalDealerships[region.id] = {
        tier: 'none',
        branchCount: 0,
        serviceLevel: 0,
      };
      company.dealerPresence[region.id] = 0;
    } else {
      company.dealerPresence[region.id] = computeEffectiveDealerReach(net, year, hasFactory);
    }
  }
}

export function buildInitialRegionalDealerships(
  homeRegionId: string,
  dataset: StaticGameDataset,
  isPlayer: boolean,
  isEstablishedAi = false
): Record<string, RegionalDealerNetwork> {
  const result: Record<string, RegionalDealerNetwork> = {};
  const homeRegion = dataset.regions.find((r) => r.id === homeRegionId) ?? dataset.regions[0];

  for (const region of dataset.regions) {
    if (region.id === homeRegionId) {
      if (isPlayer) {
        // Player starts with humble Factory Direct sales (Werksverkauf) at their home workshop!
        result[region.id] = {
          tier: 'factory_direct',
          branchCount: 1,
          serviceLevel: 0,
        };
      } else {
        // AI starts with capitals dealership in home region (or factory_direct if newly founded)
        const tier: DealerNetworkTier = isEstablishedAi ? 'capitals' : 'factory_direct';
        result[region.id] = {
          tier,
          branchCount: computeRegionBranchCount(region.id, tier, dataset),
          serviceLevel: 0,
        };
      }
      continue;
    }

    const shipCost = homeRegion?.shippingCostPerUnit[region.id] ?? 150;
    if (!isPlayer && isEstablishedAi && shipCost <= 75) {
      result[region.id] = {
        tier: 'capitals',
        branchCount: computeRegionBranchCount(region.id, 'capitals', dataset),
        serviceLevel: 0,
      };
    } else {
      result[region.id] = {
        tier: 'none',
        branchCount: 0,
        serviceLevel: 0,
      };
    }
  }

  return result;
}

export function buildInitialBrandAwareness(
  homeRegionId: string,
  dataset: StaticGameDataset,
  isPlayer: boolean,
  isEstablishedAi = false
): Record<string, number> {
  const result: Record<string, number> = {};
  const homeRegion = dataset.regions.find((r) => r.id === homeRegionId) ?? dataset.regions[0];

  for (const region of dataset.regions) {
    if (region.id === homeRegionId) {
      // Player starts barely known even in their home country!
      result[region.id] = isPlayer ? 12 : isEstablishedAi ? 26 : 16;
      continue;
    }
    const shipCost = homeRegion?.shippingCostPerUnit[region.id] ?? 150;
    if (isPlayer) {
      result[region.id] = shipCost <= 75 ? 2 : 0;
    } else if (isEstablishedAi) {
      result[region.id] = shipCost <= 75 ? 12 : shipCost <= 130 ? 4 : 1;
    } else {
      result[region.id] = shipCost <= 75 ? 4 : 0;
    }
  }
  return result;
}

export function computeAwarenessDemandFactor(awareness: number): number {
  const clamped = Math.max(0, Math.min(100, awareness));
  // At 0% awareness: 0.24; at 12% (player start): ~0.44; at 50%: ~0.73; at 100%: 1.00
  return Number((0.24 + 0.76 * Math.pow(clamped / 100, 0.66)).toFixed(4));
}

export interface WarrantyCostSummary {
  totalCostUsd: number;
  coveredUnits: number;
  estimatedClaims: number;
  statutoryQuarters: number;
  extraQuarters: number;
  totalWarrantyQuarters: number;
  avgServiceDiscountPct: number;
}

export function computeCompanyWarrantyCosts(
  company: CompanyState,
  year: number,
  dataset: StaticGameDataset
): WarrantyCostSummary {
  const statutory = getStatutoryWarrantyInfo(year);
  const policyId: WarrantyPolicyTier = company.warrantyPolicy ?? 'statutory';
  const policy = WARRANTY_POLICY_CONFIG[policyId] ?? WARRANTY_POLICY_CONFIG.statutory;
  const totalWarrantyQuarters = statutory.quarters + policy.extraQuarters;

  if (totalWarrantyQuarters <= 0) {
    return {
      totalCostUsd: 0,
      coveredUnits: 0,
      estimatedClaims: 0,
      statutoryQuarters: statutory.quarters,
      extraQuarters: policy.extraQuarters,
      totalWarrantyQuarters: 0,
      avgServiceDiscountPct: 0,
    };
  }

  // Average service workshop discount weighted by active dealer branches
  let weightedDiscount = 0;
  let totalBranches = 0;
  for (const region of dataset.regions) {
    const net = getCompanyRegionDealership(company, region.id, dataset);
    if (net.tier !== 'none' && net.tier !== 'factory_direct' && net.branchCount > 0) {
      const disc = DEALER_SERVICE_CONFIG[net.serviceLevel]?.warrantyCostDiscount ?? 0;
      weightedDiscount += disc * net.branchCount;
      totalBranches += net.branchCount;
    }
  }
  const avgDiscount = totalBranches > 0 ? weightedDiscount / totalBranches : 0;

  // Exact portion of fleetOnRoad still within warranty period (road fleet has 2.5%/Q attrition)
  const coveredFleetFraction = Math.min(0.65, 1 - Math.pow(0.975, totalWarrantyQuarters));

  let totalCost = 0;
  let coveredUnits = 0;
  let estimatedClaims = 0;

  for (const model of company.models) {
    if (model.fleetOnRoad <= 0 || model.status === 'in_rd') continue;
    const modelCovered = model.fleetOnRoad * coveredFleetFraction;
    coveredUnits += modelCovered;

    const rel = Math.max(5, Math.min(99, model.attributes.reliability));
    // Low reliability (25) -> ~14% claims/Q; mid (55) -> ~5.5%/Q; high (85) -> ~1.4%/Q
    let claimRate = Math.max(0.012, Math.pow((100 - rel) / 100, 1.85) * 0.23);

    if (model.qaLevel < 0.95) {
      claimRate *= 1 + (0.95 - model.qaLevel) * 0.7;
    } else if (model.qaLevel > 1.05) {
      claimRate *= Math.max(0.75, 1 - (model.qaLevel - 1.05) * 0.35);
    }
    if (model.cutCornersActive) {
      claimRate *= 1.48;
    }

    const claims = modelCovered * claimRate;
    estimatedClaims += claims;

    const repairCostPerClaim = Math.max(22, model.unitCostUsd * 0.095);
    totalCost += claims * repairCostPerClaim * (1 - avgDiscount);
  }

  return {
    totalCostUsd: Math.round(totalCost),
    coveredUnits: Math.round(coveredUnits),
    estimatedClaims: Number(estimatedClaims.toFixed(1)),
    statutoryQuarters: statutory.quarters,
    extraQuarters: policy.extraQuarters,
    totalWarrantyQuarters,
    avgServiceDiscountPct: Math.round(avgDiscount * 100),
  };
}

export function computeActiveRegionalBrandCampaignSpendUsd(company: CompanyState): number {
  return (company.regionalBrandCampaigns ?? [])
    .filter((c) => c.quartersRemaining > 0)
    .reduce((sum, c) => sum + Math.max(0, c.quarterlyBudgetUsd), 0);
}

export function computeRegionalBrandCampaignEffects(
  company: CompanyState,
  regionId: string
): { awarenessBoost: number; imageBoost: Partial<Record<ImageAxis, number>> } {
  const campaigns = company.regionalBrandCampaigns ?? [];
  let awarenessBoost = 0;
  const imageBoost: Partial<Record<ImageAxis, number>> = {};

  for (const camp of campaigns) {
    if (camp.regionId !== regionId || camp.quartersRemaining <= 0) continue;
    const budgetScale = Math.min(2.4, Math.sqrt(Math.max(0, camp.quarterlyBudgetUsd) / 1500));

    if (camp.focus === 'awareness') {
      awarenessBoost += 6.5 * budgetScale;
      // Small broad image familiarity lift
      imageBoost.prestige = (imageBoost.prestige ?? 0) + 0.35 * budgetScale;
      imageBoost.reliability = (imageBoost.reliability ?? 0) + 0.35 * budgetScale;
    } else {
      awarenessBoost += 2.6 * budgetScale;
      imageBoost[camp.focus] = (imageBoost[camp.focus] ?? 0) + 2.8 * budgetScale;
    }
  }

  return {
    awarenessBoost: Math.min(18, awarenessBoost),
    imageBoost,
  };
}

const MAX_ADVERTISING_UTILITY = 0.65;

/**
 * Pull of the general advertising budget on buyers. The larger the markets a company serves, the
 * more it takes to be noticed, and doubling the budget never doubles the effect.
 */
export function computeAdvertisingUtility(
  company: CompanyState,
  state: GameState,
  dataset: StaticGameDataset
): number {
  if (company.marketingBudgetUsd <= 0) return 0;
  const audience = dataset.regions.reduce((sum, region) => {
    const served = getCompanyRegionDealership(company, region.id, dataset).tier !== 'none';
    return served ? sum + (state.regionStates[region.id]?.totalMarketSizeUnits ?? 0) : sum;
  }, 0);
  const noticeableBudgetUsd = 1800 + audience * 0.6;
  return (
    MAX_ADVERTISING_UTILITY *
    (1 - Math.exp(-company.marketingBudgetUsd / noticeableBudgetUsd))
  );
}

export function updateRegionalBrandAwareness(
  state: GameState,
  dataset: StaticGameDataset,
  salesByCompanyRegion: Map<string, Record<string, number>>
): void {
  const companies = [state.playerCompany, ...state.aiCompanies];

  for (const company of companies) {
    if (!company.regionalBrandAwareness) {
      company.regionalBrandAwareness = buildInitialBrandAwareness(
        company.homeRegionId,
        dataset,
        company.isPlayer,
        !company.isPlayer
      );
    }

    const salesMap = salesByCompanyRegion.get(company.id) ?? {};
    const activeRegionsCount = Math.max(
      1,
      dataset.regions.filter(
        (r) => getCompanyRegionDealership(company, r.id, dataset).tier !== 'none'
      ).length
    );

    for (const region of dataset.regions) {
      const regionId = region.id;
      const prev = company.regionalBrandAwareness[regionId] ?? 0;
      const net = getCompanyRegionDealership(company, regionId, dataset);
      const unitsSold = salesMap[regionId] ?? 0;

      // 1. Word-of-mouth growth from cars actually sold in this region
      const salesGain =
        unitsSold > 0 ? Math.min(8.0, Math.log10(unitsSold + 1) * 2.85) : 0;

      // 2. Dealership showroom visibility
      let dealerGain = 0;
      if (net.tier === 'factory_direct') dealerGain = 0.35;
      else if (net.tier === 'capitals') dealerGain = 0.85;
      else if (net.tier === 'major_cities') dealerGain = 1.65;
      else if (net.tier === 'small_towns') dealerGain = 2.55;
      if (net.serviceLevel === 1) dealerGain += 0.25;
      else if (net.serviceLevel === 2) dealerGain += 0.55;

      // 3. Dedicated Regional Brand Campaigns
      const regCampFx = computeRegionalBrandCampaignEffects(company, regionId);

      // 4. Model marketing campaigns targeting this region
      let modelCampGain = 0;
      for (const camp of company.marketingCampaigns ?? []) {
        if (camp.quartersRemaining <= 0) continue;
        if (camp.scope === 'region' && camp.targetRegionId !== regionId) continue;
        const meta = MARKETING_CAMPAIGN_TYPES[camp.type];
        if (!meta) continue;
        const scale = Math.min(1.8, Math.sqrt(Math.max(0, camp.quarterlyBudgetUsd) / 1500));
        modelCampGain += (camp.scope === 'region' ? 3.2 : 0.8) * scale;
      }

      // 5. General corporate marketing budget (modest spill-over into regions where you have dealers)
      const corpMktGain =
        net.tier !== 'none' && company.marketingBudgetUsd > 0
          ? Math.min(
              1.6,
              (Math.sqrt(company.marketingBudgetUsd / 2000) * 0.75) / Math.sqrt(activeRegionsCount)
            )
          : 0;

      // Diminishing returns as awareness approaches 100
      const headroom = Math.max(0.08, (100 - prev) / 100);
      const totalGain =
        (salesGain + dealerGain + regCampFx.awarenessBoost + Math.min(7, modelCampGain) + corpMktGain) *
        Math.pow(headroom, 0.55);

      // Natural forgetting/decay when completely absent from a region
      let decay = 0;
      if (net.tier === 'none' && unitsSold === 0 && regCampFx.awarenessBoost <= 0 && modelCampGain <= 0) {
        decay = prev > 5 ? 0.85 : 0.3;
      } else if (prev > 40 && unitsSold === 0 && regCampFx.awarenessBoost <= 0) {
        decay = 0.45;
      }

      const floor = regionId === company.homeRegionId ? 8 : 0;
      const next = Math.max(floor, Math.min(100, Number((prev + totalGain - decay).toFixed(1))));
      company.regionalBrandAwareness[regionId] = next;
    }
  }
}
