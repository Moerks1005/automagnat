import type { BodyStyleDefinition, EraDefinition } from '../types/dataSchemas';
import type {
  ChassisSpec,
  ComponentDesign,
  EngineSpec,
  TransmissionSpec,
  VehicleAttributes,
} from '../types/gameState';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export type BlockSizeClass = 'S' | 'M' | 'L' | 'XL';
export type StrokeCharacter = 'short_stroke' | 'square' | 'long_stroke';

export interface EngineLayoutProfile {
  id: EngineSpec['layout'];
  label: string;
  shortTag: string;
  description: string;
  idealBodyStyles: string[];
  idealSegmentLabels: string[];
  pros: string[];
  cons: string[];
}

export const ENGINE_LAYOUT_PROFILES: Record<EngineSpec['layout'], EngineLayoutProfile> = {
  inline: {
    id: 'inline',
    label: 'Reihenmotor',
    shortTag: 'Schmal & wirtschaftlich',
    description:
      'Einfache, zuverlässige Bauweise mit schmaler Breite, aber großer Baulänge bei 6–8 Zylindern.',
    idealBodyStyles: ['runabout', 'phaeton', 'sedan', 'light_truck'],
    idealSegmentLabels: ['Kleinwagen', 'Familien-Sedan', 'Tourenwagen', 'Lieferwagen'],
    pros: ['Geringe Fertigungskosten', 'Schmaler Block (passt in schmale Spur)', 'Hohe Wartungsfreundlichkeit'],
    cons: ['Sehr lang bei 6–8 Zylindern (erfordert langen Radstand)', 'Höherer Schwerpunkt als Boxer'],
  },
  v: {
    id: 'v',
    label: 'V-Motor',
    shortTag: 'Kurz & drehmomentstark',
    description:
      'Zwei geneigte Zylinderbänke verkürzen den Block um ca. 35 % — ideal für große Hubräume in edlen Karosserien.',
    idealBodyStyles: ['touring', 'limousine', 'coupe', 'roadster'],
    idealSegmentLabels: ['Luxus-Limousine', 'Großer Touring', 'Coupé', 'Sport-Roadster'],
    pros: ['Deutlich kürzer als Reihen-6/8', 'Hohe Leistungs- & Drehmomentdichte', 'Prestige- & Laufkultur-Bonus'],
    cons: ['Breiter Block (braucht breitere Spur)', 'Höhere Stückkosten & Entwicklungsaufwand'],
  },
  boxer: {
    id: 'boxer',
    label: 'Boxermotor',
    shortTag: 'Tiefster Schwerpunkt',
    description:
      'Gegenüberliegende Zylinder sorgen für perfekten Massenausgleich, tiefen Schwerpunkt und exzellente Luftkühlung.',
    idealBodyStyles: ['roadster', 'coupe', 'runabout', 'phaeton'],
    idealSegmentLabels: ['Sport-Roadster', 'Coupé', 'Wendiger Zweisitzer'],
    pros: ['Tiefster Schwerpunkt (Handling & Sicherheit)', 'Hervorragende Laufruhe (Komfort)', 'Sehr kurze Baulänge & top Luftkühlung'],
    cons: ['Sehr breiter Block (erfordert breites Fahrgestell)', 'Erhöhte Produktionskosten'],
  },
};

export interface EngineEngineeringMetrics {
  displacementCc: number;
  displacementLiters: number;
  strokeToBoreRatio: number;
  strokeCharacter: StrokeCharacter;
  strokeCharacterLabel: string;
  horsepowerPs: number;
  torqueNm: number;
  maxRpm: number;
  blockLengthCm: number;
  blockWidthCm: number;
  blockSizeClass: BlockSizeClass;
  layoutProfile: EngineLayoutProfile;
}

export interface TransmissionEngineeringMetrics {
  maxTorqueNm: number;
  effectiveMaxTorqueNm: number;
  driveType: 'chain' | 'shaft_rwd' | 'fwd';
  driveTypeLabel: string;
  ratioCharacterLabel: string;
}

export interface ChassisEngineeringMetrics {
  wheelbaseMm: number;
  trackWidthMm: number;
  suspensionStiffness: number;
  maxEngineLengthCm: number;
  maxEngineWidthCm: number;
  maxEngineWeightKg: number;
  baySizeClass: BlockSizeClass;
  maxSafeVehicleWeightKg: number;
  maxSafeHorsepowerPs: number;
  idealBodyStyles: string[];
}

export interface EngineeringDiagnosticItem {
  severity: 'good' | 'warn' | 'error';
  area: 'motorraum' | 'getriebe' | 'bremsen' | 'leistungsgewicht' | 'bauform' | 'radstand';
  title: string;
  detail: string;
}

export interface VehicleEngineeringReport {
  horsepowerPs: number;
  torqueNm: number;
  displacementCc: number;
  powerToWeightKgPerPs: number;
  psPerTon: number;
  powerToWeightLabel: string;
  powerToWeightTone: 'good' | 'warn' | 'bad';
  engineFitment: {
    fits: boolean;
    lengthOk: boolean;
    widthOk: boolean;
    weightOk: boolean;
    engineLengthCm: number;
    maxLengthCm: number;
    engineWidthCm: number;
    maxWidthCm: number;
    engineWeightKg: number;
    maxWeightKg: number;
  };
  transmissionMatch: {
    status: 'underloaded' | 'optimal' | 'overloaded' | 'critical';
    loadPct: number;
    engineTorqueNm: number;
    maxTorqueNm: number;
  };
  brakeMatch: {
    status: 'optimal' | 'marginal' | 'underbraked';
    weightLoadPct: number;
    powerLoadPct: number;
  };
  attributeDeltas: VehicleAttributes;
  diagnostics: EngineeringDiagnosticItem[];
  componentBreakdown: {
    engine: Partial<VehicleAttributes>;
    transmission: Partial<VehicleAttributes>;
    chassis: Partial<VehicleAttributes>;
    bodyAndTrim: Partial<VehicleAttributes>;
    synergyAndWeight: Partial<VehicleAttributes>;
  };
}

function classifyBlockSize(lengthCm: number, widthCm: number): BlockSizeClass {
  const area = lengthCm * widthCm;
  if (area <= 1550 && lengthCm <= 45) return 'S';
  if (area <= 2850 && lengthCm <= 64) return 'M';
  if (area <= 4300 && lengthCm <= 84) return 'L';
  return 'XL';
}

export function computeEngineEngineering(
  spec: EngineSpec,
  era?: EraDefinition,
  unlockedTechIds: string[] = [],
  weightKgOverride?: number,
): EngineEngineeringMetrics {
  const boreMm = clamp(spec.boreMm, 45, 150);
  const strokeMm = clamp(spec.strokeMm, 50, 160);
  const cylinders = spec.cylinders;
  const displacementCc = Math.round(
    (Math.PI / 4) * Math.pow(boreMm / 10, 2) * (strokeMm / 10) * cylinders,
  );
  const displacementLiters = displacementCc / 1000;
  const strokeToBoreRatio = Number((strokeMm / boreMm).toFixed(2));

  const strokeCharacter: StrokeCharacter =
    strokeToBoreRatio < 0.94
      ? 'short_stroke'
      : strokeToBoreRatio > 1.12
        ? 'long_stroke'
        : 'square';

  const strokeCharacterLabel =
    strokeCharacter === 'short_stroke'
      ? 'Kurzhuber (Drehzahl & PS)'
      : strokeCharacter === 'long_stroke'
        ? 'Langhuber (Drehmoment & RAC-günstig)'
        : 'Quadratisch (Ausgewogen)';

  const eraStartYear = era?.startYear ?? 1900;
  const eraYears = Math.max(0, eraStartYear - 1900);
  const eraTechFactor =
    1 + Math.min(0.65, eraYears * 0.016) + Math.min(0.32, unlockedTechIds.length * 0.016);

  const valvetrainPowerMult =
    spec.valvetrain === 'ohc' ? 1.38 : spec.valvetrain === 'ohv' ? 1.22 : 1.0;
  const valvetrainTorqueMult =
    spec.valvetrain === 'ohc' ? 1.12 : spec.valvetrain === 'ohv' ? 1.08 : 1.0;

  const hasSupercharger = Boolean(spec.hasSupercharger);
  const hasHighCompression = Boolean(spec.hasHighCompression);
  const superchargerPsMult = hasSupercharger ? 1.24 : 1.0;
  const superchargerTorqueMult = hasSupercharger ? 1.20 : 1.0;
  const highCompressionPsMult = hasHighCompression ? 1.10 : 1.0;
  const highCompressionTorqueMult = hasHighCompression ? 1.08 : 1.0;

  const powerFocus = clamp(spec.powerFocus, 0, 100);
  const shortStrokePsMult = clamp(1 + (1.02 - strokeToBoreRatio) * 0.24, 0.85, 1.18);
  const longStrokeTorqueMult = clamp(1 + (strokeToBoreRatio - 1.0) * 0.34, 0.84, 1.28);

  const layoutPsMult = spec.layout === 'v' ? 1.06 : spec.layout === 'boxer' ? 1.03 : 1.0;
  const layoutTorqueMult = spec.layout === 'v' ? 1.07 : spec.layout === 'boxer' ? 1.01 : 1.0;

  const horsepowerPs = Math.max(
    4,
    Math.round(
      displacementLiters *
        10.5 *
        eraTechFactor *
        valvetrainPowerMult *
        superchargerPsMult *
        highCompressionPsMult *
        (0.72 + 0.56 * (powerFocus / 100)) *
        shortStrokePsMult *
        layoutPsMult,
    ),
  );

  const torqueNm = Math.max(
    18,
    Math.round(
      displacementLiters *
        44 *
        (0.86 + Math.min(0.45, eraYears * 0.01)) *
        valvetrainTorqueMult *
        superchargerTorqueMult *
        highCompressionTorqueMult *
        (0.86 + 0.24 * (powerFocus / 100)) *
        longStrokeTorqueMult *
        layoutTorqueMult,
    ),
  );

  const baseRpm =
    1800 +
    eraYears * 45 +
    (spec.valvetrain === 'ohc' ? 950 : spec.valvetrain === 'ohv' ? 450 : 0) +
    powerFocus * 8;
  const maxRpm = Math.round(clamp(baseRpm * (1.05 / Math.pow(strokeToBoreRatio, 0.7)), 1400, 6200) / 50) * 50;

  // Physical block dimensions (cm)
  const boreCm = boreMm / 10;
  const strokeCm = strokeMm / 10;
  let blockLengthCm: number;
  let blockWidthCm: number;

  if (spec.layout === 'v') {
    const bankCyls = Math.ceil(cylinders / 2);
    blockLengthCm = Math.round(16 + bankCyls * (boreCm + 2.1));
    blockWidthCm = Math.round(24 + (boreCm + strokeCm) * 1.45);
  } else if (spec.layout === 'boxer') {
    const bankCyls = Math.ceil(cylinders / 2);
    blockLengthCm = Math.round(14 + bankCyls * (boreCm + 1.9));
    blockWidthCm = Math.round(22 + strokeCm * 2.5 + boreCm * 1.15);
  } else {
    // inline
    blockLengthCm = Math.round(14 + cylinders * (boreCm + 1.8));
    blockWidthCm = Math.round(19 + boreCm * 1.4);
  }

  // Slight cooling / accessory overhead
  if (spec.cooling === 'water') {
    blockLengthCm += 3;
    blockWidthCm += 2;
  }

  // Keep reference to weightKgOverride unused if not needed, or ensure consistency
  void weightKgOverride;

  return {
    displacementCc,
    displacementLiters: Number(displacementLiters.toFixed(2)),
    strokeToBoreRatio,
    strokeCharacter,
    strokeCharacterLabel,
    horsepowerPs,
    torqueNm,
    maxRpm,
    blockLengthCm,
    blockWidthCm,
    blockSizeClass: classifyBlockSize(blockLengthCm, blockWidthCm),
    layoutProfile: ENGINE_LAYOUT_PROFILES[spec.layout],
  };
}

export function getDefaultTransmissionTorqueNm(spec: TransmissionSpec): number {
  const gearBase = spec.gears === 2 ? 150 : spec.gears === 3 ? 165 : 265;
  const shiftBonus = spec.shiftType === 'synchromesh' ? 35 : spec.shiftType === 'planetary' ? 10 : 0;
  return gearBase + shiftBonus;
}

export function computeTransmissionEngineering(
  spec: TransmissionSpec,
): TransmissionEngineeringMetrics {
  const maxTorqueNm = clamp(
    Math.round(spec.torqueRatingNm ?? getDefaultTransmissionTorqueNm(spec)),
    50,
    450,
  );
  const driveType = spec.driveType ?? 'shaft_rwd';
  const effectiveMaxTorqueNm = Math.round(
    driveType === 'chain' ? maxTorqueNm * 1.12 : driveType === 'fwd' ? maxTorqueNm * 0.94 : maxTorqueNm,
  );

  const driveTypeLabel =
    driveType === 'chain'
      ? 'Kettenantrieb'
      : driveType === 'fwd'
        ? 'Frontantrieb'
        : 'Kardanwelle (Heck)';

  const ratioCharacterLabel =
    spec.ratioFocus < 35
      ? 'Kurz übersetzt (Berg & Anzug)'
      : spec.ratioFocus > 65
        ? 'Lang übersetzt (Reisetempo & Sparfahrt)'
        : 'Ausgewogen übersetzt';

  return {
    maxTorqueNm,
    effectiveMaxTorqueNm,
    driveType,
    driveTypeLabel,
    ratioCharacterLabel,
  };
}

export function getDefaultChassisTrackWidthMm(wheelbaseMm: number): number {
  const norm = clamp((wheelbaseMm - 1700) / 2300, 0, 1);
  return Math.round((1180 + norm * 350) / 25) * 25;
}

export function computeChassisEngineering(spec: ChassisSpec): ChassisEngineeringMetrics {
  const wheelbaseMm = clamp(spec.wheelbaseMm, 1700, 4000);
  const trackWidthMm = clamp(
    spec.trackWidthMm ?? getDefaultChassisTrackWidthMm(wheelbaseMm),
    1150,
    1600,
  );
  const suspensionStiffness = clamp(spec.suspensionStiffness ?? 50, 0, 100);
  const ruggedness = clamp(spec.ruggednessFocus, 0, 100);

  const wbNorm = (wheelbaseMm - 1700) / 2300;
  const trackNorm = (trackWidthMm - 1150) / 450;

  const frameLenMod =
    spec.frameType === 'steel_ladder'
      ? 5
      : spec.frameType === 'backbone'
        ? -2
        : spec.frameType === 'unibody'
          ? -3
          : 0;
  const frameWidthMod =
    spec.frameType === 'backbone'
      ? -4
      : spec.frameType === 'steel_ladder' || spec.frameType === 'unibody'
        ? 3
        : 0;

  const maxEngineLengthCm = Math.round(36 + wbNorm * 72 + frameLenMod);
  const maxEngineWidthCm = Math.round(38 + trackNorm * 44 + frameWidthMod);

  const frameWeightBase =
    spec.frameType === 'wood_ladder'
      ? 165 + ruggedness * 0.85
      : spec.frameType === 'steel_ladder'
        ? 235 + ruggedness * 1.55
        : spec.frameType === 'backbone'
          ? 210 + ruggedness * 1.15
          : 200 + ruggedness * 1.05;
  const maxEngineWeightKg = Math.round(frameWeightBase);

  const maxSafeVehicleWeightKg =
    spec.brakeType === 'four_wheel_hydraulic'
      ? Math.round(2600 + ruggedness * 5)
      : spec.brakeType === 'four_wheel_mechanical'
        ? Math.round(1750 + ruggedness * 3.5)
        : Math.round(1300 + ruggedness * 3.0);

  const maxSafeHorsepowerPs =
    spec.brakeType === 'four_wheel_hydraulic'
      ? 200
      : spec.brakeType === 'four_wheel_mechanical'
        ? 100
        : 48;

  const idealBodyStyles: string[] = [];
  if (wheelbaseMm <= 2350) idealBodyStyles.push('runabout', 'roadster');
  if (wheelbaseMm >= 2200 && wheelbaseMm <= 2950) idealBodyStyles.push('phaeton', 'coupe', 'sedan');
  if (wheelbaseMm >= 2750) idealBodyStyles.push('touring', 'limousine');
  if (spec.frameType === 'steel_ladder' && ruggedness >= 50) idealBodyStyles.push('light_truck');

  return {
    wheelbaseMm,
    trackWidthMm,
    suspensionStiffness,
    maxEngineLengthCm,
    maxEngineWidthCm,
    maxEngineWeightKg,
    baySizeClass: classifyBlockSize(maxEngineLengthCm, maxEngineWidthCm),
    maxSafeVehicleWeightKg,
    maxSafeHorsepowerPs,
    idealBodyStyles: Array.from(new Set(idealBodyStyles)),
  };
}

export function evaluateVehicleEngineering(params: {
  engine?: ComponentDesign;
  transmission?: ComponentDesign;
  chassis?: ComponentDesign;
  bodyStyle?: BodyStyleDefinition;
  totalWeightKg: number;
  era: EraDefinition;
  unlockedTechIds?: string[];
  bodyAndTrimRaw?: Partial<VehicleAttributes>;
}): VehicleEngineeringReport {
  const {
    engine,
    transmission,
    chassis,
    bodyStyle,
    totalWeightKg,
    era,
    unlockedTechIds = [],
    bodyAndTrimRaw = {},
  } = params;

  const engSpec: EngineSpec = engine?.engineSpec ?? {
    cylinders: 2,
    layout: 'inline',
    boreMm: 82,
    strokeMm: 95,
    displacementCc: 1003,
    valvetrain: 'sv',
    cooling: 'water',
    ignition: 'magneto',
    hasElectricStarter: false,
    powerFocus: 45,
    durabilityFocus: 55,
    costFocus: 45,
  };
  const transSpec: TransmissionSpec = transmission?.transmissionSpec ?? {
    gears: 3,
    shiftType: 'sliding_mesh',
    ratioFocus: 50,
  };
  const chSpec: ChassisSpec = chassis?.chassisSpec ?? {
    frameType: 'steel_ladder',
    wheelbaseMm: 2500,
    suspensionType: 'leaf_solid',
    brakeType: 'rear_mechanical',
    ruggednessFocus: 50,
  };

  const engMetrics = computeEngineEngineering(engSpec, era, unlockedTechIds, engine?.weightKg);
  const transMetrics = computeTransmissionEngineering(transSpec);
  const chMetrics = computeChassisEngineering(chSpec);

  const engineWeightKg = engine?.weightKg ?? 120;
  const safeWeight = Math.max(300, totalWeightKg);
  const powerToWeightKgPerPs = Number((safeWeight / Math.max(1, engMetrics.horsepowerPs)).toFixed(1));
  const psPerTon = Number(((engMetrics.horsepowerPs / safeWeight) * 1000).toFixed(1));

  // Era-adjusted baseline for power-to-weight (1900 ~9.5 PS/t, 1920 Model T ~22.5 PS/t, 1935 ~32 PS/t)
  const eraYears = Math.max(0, era.startYear - 1900);
  const eraRefPsPerTon = 9.5 + eraYears * 0.65;
  const pwrRatio = psPerTon / Math.max(8, eraRefPsPerTon);

  let powerToWeightLabel: string;
  let powerToWeightTone: 'good' | 'warn' | 'bad';
  if (pwrRatio >= 1.25) {
    powerToWeightLabel = 'Spritzig / Sportlich';
    powerToWeightTone = 'good';
  } else if (pwrRatio >= 0.82) {
    powerToWeightLabel = 'Ausgewogen';
    powerToWeightTone = 'good';
  } else if (pwrRatio >= 0.58) {
    powerToWeightLabel = 'Behäbig';
    powerToWeightTone = 'warn';
  } else {
    powerToWeightLabel = 'Untermotorisiert';
    powerToWeightTone = 'bad';
  }

  const deltas: VehicleAttributes = {
    performance: 0,
    comfort: 0,
    reliability: 0,
    safety: 0,
    efficiency: 0,
    style: 0,
  };
  const diagnostics: EngineeringDiagnosticItem[] = [];

  // 1. Power-to-weight & Engine Weight impact on performance and efficiency
  const pwrPerfDelta = clamp((pwrRatio - 0.95) * 5.0, -5.0, 6.5);
  // Very heavy engine relative to car hurts agility & efficiency (nose-heavy)
  const engineMassShare = engineWeightKg / safeWeight;
  const noseHeavyPenalty = Math.max(0, (engineMassShare - 0.25) * 18);
  const pwrEffDelta =
    pwrRatio < 0.65
      ? -(0.65 - pwrRatio) * 5.5 // Strained underpowered engine burns more fuel
      : pwrRatio > 1.75
        ? -Math.min(3.0, (pwrRatio - 1.75) * 2.0) // High-power thirsty setup
        : 1.2; // Sweet spot efficiency

  deltas.performance += pwrPerfDelta - noseHeavyPenalty * 0.7;
  deltas.efficiency += pwrEffDelta - noseHeavyPenalty * 0.5;
  deltas.safety -= noseHeavyPenalty * 0.4;

  diagnostics.push({
    severity: powerToWeightTone === 'bad' ? 'error' : powerToWeightTone === 'warn' ? 'warn' : 'good',
    area: 'leistungsgewicht',
    title: `Leistungsgewicht: ${powerToWeightKgPerPs.toFixed(1)} kg/PS (${psPerTon.toFixed(0)} PS/t)`,
    detail:
      powerToWeightTone === 'bad'
        ? `Motor zu schwach oder Fahrzeug zu schwer (${safeWeight} kg) — träge Beschleunigung und hoher Verbrauch unter Last.`
        : noseHeavyPenalty > 1.2
          ? `Hohes Motorgewicht (${engineWeightKg} kg, ${Math.round(engineMassShare * 100)} % Anteil) belastet Agilität und Verbrauch.`
          : `${powerToWeightLabel} für die Epoche (${engMetrics.horsepowerPs} PS auf ${safeWeight} kg).`,
  });

  // 2. Chassis Engine Bay Fitment Check
  const lengthOk = engMetrics.blockLengthCm <= chMetrics.maxEngineLengthCm;
  const widthOk = engMetrics.blockWidthCm <= chMetrics.maxEngineWidthCm;
  const weightOk = engineWeightKg <= chMetrics.maxEngineWeightKg;
  const fits = lengthOk && widthOk && weightOk;

  if (!fits) {
    const reasons: string[] = [];
    if (!lengthOk) {
      reasons.push(`Länge ${engMetrics.blockLengthCm} cm > max. ${chMetrics.maxEngineLengthCm} cm`);
    }
    if (!widthOk) {
      reasons.push(`Breite ${engMetrics.blockWidthCm} cm > max. ${chMetrics.maxEngineWidthCm} cm`);
    }
    if (!weightOk) {
      reasons.push(`Gewicht ${engineWeightKg} kg > Traglast ${chMetrics.maxEngineWeightKg} kg`);
    }
    deltas.reliability -= 10;
    deltas.safety -= 8;
    deltas.performance -= 5;
    deltas.comfort -= 4;
    diagnostics.push({
      severity: 'error',
      area: 'motorraum',
      title: 'Motorblock passt nicht ins Fahrgestell!',
      detail: `${reasons.join(' · ')}. ${
        !lengthOk && engSpec.layout === 'inline'
          ? 'Tipp: Kürzeren V-Motor oder Fahrgestell mit längerem Radstand wählen.'
          : !widthOk
            ? 'Tipp: Fahrgestell mit größerer Spurweite oder schmaleren Reihenmotor wählen.'
            : 'Tipp: Stabileren Stahlrahmen oder höhere Robustheit wählen.'
      }`,
    });
  } else {
    const lengthMargin = chMetrics.maxEngineLengthCm - engMetrics.blockLengthCm;
    const widthMargin = chMetrics.maxEngineWidthCm - engMetrics.blockWidthCm;
    diagnostics.push({
      severity: lengthMargin < 5 || widthMargin < 4 ? 'warn' : 'good',
      area: 'motorraum',
      title:
        lengthMargin < 5 || widthMargin < 4
          ? `Motorraum knapp bemessen (Block ${engMetrics.blockSizeClass})`
          : `Motorraum passend (Block ${engMetrics.blockSizeClass} in Bay ${chMetrics.baySizeClass})`,
      detail: `Block ${engMetrics.blockLengthCm}×${engMetrics.blockWidthCm} cm (${engineWeightKg} kg) in Fahrgestell max. ${chMetrics.maxEngineLengthCm}×${chMetrics.maxEngineWidthCm} cm (bis ${chMetrics.maxEngineWeightKg} kg).`,
    });
  }

  // 3. Engine Torque <-> Transmission Capacity Matching
  const loadRatio = engMetrics.torqueNm / Math.max(1, transMetrics.effectiveMaxTorqueNm);
  const loadPct = Math.round(loadRatio * 100);
  let transStatus: 'underloaded' | 'optimal' | 'overloaded' | 'critical';

  if (loadRatio > 1.25) {
    transStatus = 'critical';
    deltas.reliability -= 11;
    deltas.performance -= 4.5;
    deltas.safety -= 3;
    diagnostics.push({
      severity: 'error',
      area: 'getriebe',
      title: `Getriebe massiv überlastet (${loadPct} %)!`,
      detail: `Motor liefert ${engMetrics.torqueNm} Nm, Getriebe verträgt nur ${transMetrics.effectiveMaxTorqueNm} Nm — hohe Bruchgefahr und gedrosselte Kraftübertragung.`,
    });
  } else if (loadRatio > 1.0) {
    transStatus = 'overloaded';
    deltas.reliability -= 5.5;
    deltas.performance -= 1.8;
    diagnostics.push({
      severity: 'warn',
      area: 'getriebe',
      title: `Getriebe leicht überlastet (${loadPct} %)`,
      detail: `Motor liefert ${engMetrics.torqueNm} Nm bei ${transMetrics.effectiveMaxTorqueNm} Nm Getriebe-Limit — erhöhter Verschleiß.`,
    });
  } else if (loadRatio >= 0.4) {
    transStatus = 'optimal';
    deltas.reliability += 2.2;
    deltas.efficiency += 1.5;
    diagnostics.push({
      severity: 'good',
      area: 'getriebe',
      title: `Getriebe optimal auf Drehmoment abgestimmt (${loadPct} %)`,
      detail: `${engMetrics.torqueNm} Nm Motor an ${transMetrics.effectiveMaxTorqueNm} Nm Getriebe (+Zuverlässigkeit & Effizienz).`,
    });
  } else {
    transStatus = 'underloaded';
    deltas.efficiency -= 0.3;
    diagnostics.push({
      severity: 'warn',
      area: 'getriebe',
      title: `Getriebe überdimensioniert (${loadPct} % Auslastung)`,
      detail: `${transMetrics.effectiveMaxTorqueNm} Nm Kapazität für nur ${engMetrics.torqueNm} Nm Motor — unnötiges Gewicht und Mehrkosten.`,
    });
  }

  // 4. Brake Sizing vs Vehicle Weight & Horsepower
  const weightLoadPct = Math.round((safeWeight / Math.max(1, chMetrics.maxSafeVehicleWeightKg)) * 100);
  const powerLoadPct = Math.round((engMetrics.horsepowerPs / Math.max(1, chMetrics.maxSafeHorsepowerPs)) * 100);
  const maxBrakeLoad = Math.max(weightLoadPct, powerLoadPct);
  let brakeStatus: 'optimal' | 'marginal' | 'underbraked' = 'optimal';

  if (maxBrakeLoad > 120) {
    brakeStatus = 'underbraked';
    deltas.safety -= 7.5;
    deltas.performance -= 1.5;
    diagnostics.push({
      severity: 'error',
      area: 'bremsen',
      title: 'Bremsen unterdimensioniert!',
      detail: `${safeWeight} kg / ${engMetrics.horsepowerPs} PS überfordern die gewählte Bremsanlage — deutlicher Sicherheitsabzug.`,
    });
  } else if (maxBrakeLoad > 100) {
    brakeStatus = 'marginal';
    deltas.safety -= 3.0;
    diagnostics.push({
      severity: 'warn',
      area: 'bremsen',
      title: 'Bremsanlage am Limit',
      detail: `Fahrzeuggewicht (${safeWeight} kg) oder Leistung (${engMetrics.horsepowerPs} PS) reizen die Bremsen voll aus.`,
    });
  } else {
    diagnostics.push({
      severity: 'good',
      area: 'bremsen',
      title: 'Bremsanlage sicher dimensioniert',
      detail: `Auslastung ${maxBrakeLoad} % (bis ${chMetrics.maxSafeVehicleWeightKg} kg / ${chMetrics.maxSafeHorsepowerPs} PS).`,
    });
  }

  // 5. Engine Layout <-> Body Style Synergy
  if (bodyStyle) {
    const isIdealLayout = engMetrics.layoutProfile.idealBodyStyles.includes(bodyStyle.id);
    if (isIdealLayout) {
      if (engSpec.layout === 'boxer') {
        deltas.performance += 2.2;
        deltas.safety += 1.5;
        deltas.comfort += 1.2;
      } else if (engSpec.layout === 'v') {
        deltas.style += 2.4;
        deltas.comfort += 1.8;
        deltas.performance += 1.5;
      } else {
        deltas.efficiency += 1.4;
        deltas.reliability += 1.5;
      }
      diagnostics.push({
        severity: 'good',
        area: 'bauform',
        title: `${engMetrics.layoutProfile.label} harmoniert mit ${bodyStyle.name}`,
        detail: `Bauform-Synergie aktiv: ${engMetrics.layoutProfile.shortTag}.`,
      });
    } else if (
      (bodyStyle.id === 'limousine' && engSpec.cylinders <= 2) ||
      (bodyStyle.id === 'light_truck' && engSpec.layout === 'boxer')
    ) {
      deltas.style -= 1.5;
      deltas.comfort -= 1.0;
      diagnostics.push({
        severity: 'warn',
        area: 'bauform',
        title: `Motor-Konzept unüblich für ${bodyStyle.name}`,
        detail: `Für ${bodyStyle.name} eignen sich ${
          bodyStyle.id === 'limousine' ? '4–8-Zylinder V- oder Reihenmotoren' : 'robuste Langhuber-Reihenmotoren'
        } besser.`,
      });
    }

    // 6. Wheelbase <-> Body Style Harmony
    const wb = chMetrics.wheelbaseMm;
    if ((bodyStyle.id === 'limousine' || bodyStyle.id === 'touring') && wb < 2550) {
      deltas.comfort -= 3.0;
      deltas.style -= 2.0;
      diagnostics.push({
        severity: 'warn',
        area: 'radstand',
        title: `Radstand (${wb} mm) zu kurz für ${bodyStyle.name}`,
        detail: 'Lange Tourenwagen und Limousinen benötigen ab 2.600 mm Radstand für vollwertigen Fond-Komfort.',
      });
    } else if ((bodyStyle.id === 'runabout' || bodyStyle.id === 'roadster') && wb > 3100) {
      deltas.performance -= 2.5;
      deltas.style -= 1.5;
      diagnostics.push({
        severity: 'warn',
        area: 'radstand',
        title: `Radstand (${wb} mm) sehr träge für ${bodyStyle.name}`,
        detail: 'Kompakte Zweisitzer und Roadster wirken mit 1.900–2.800 mm Radstand deutlich agiler.',
      });
    }
  }

  return {
    horsepowerPs: engMetrics.horsepowerPs,
    torqueNm: engMetrics.torqueNm,
    displacementCc: engMetrics.displacementCc,
    powerToWeightKgPerPs,
    psPerTon,
    powerToWeightLabel,
    powerToWeightTone,
    engineFitment: {
      fits,
      lengthOk,
      widthOk,
      weightOk,
      engineLengthCm: engMetrics.blockLengthCm,
      maxLengthCm: chMetrics.maxEngineLengthCm,
      engineWidthCm: engMetrics.blockWidthCm,
      maxWidthCm: chMetrics.maxEngineWidthCm,
      engineWeightKg,
      maxWeightKg: chMetrics.maxEngineWeightKg,
    },
    transmissionMatch: {
      status: transStatus,
      loadPct,
      engineTorqueNm: engMetrics.torqueNm,
      maxTorqueNm: transMetrics.effectiveMaxTorqueNm,
    },
    brakeMatch: {
      status: brakeStatus,
      weightLoadPct,
      powerLoadPct,
    },
    attributeDeltas: {
      performance: Number(deltas.performance.toFixed(1)),
      comfort: Number(deltas.comfort.toFixed(1)),
      reliability: Number(deltas.reliability.toFixed(1)),
      safety: Number(deltas.safety.toFixed(1)),
      efficiency: Number(deltas.efficiency.toFixed(1)),
      style: Number(deltas.style.toFixed(1)),
    },
    diagnostics,
    componentBreakdown: {
      engine: engine?.stats ? { ...engine.stats } : {},
      transmission: transmission?.stats ? { ...transmission.stats } : {},
      chassis: chassis?.stats ? { ...chassis.stats } : {},
      bodyAndTrim: { ...bodyAndTrimRaw },
      synergyAndWeight: {
        performance: Number(deltas.performance.toFixed(1)),
        comfort: Number(deltas.comfort.toFixed(1)),
        reliability: Number(deltas.reliability.toFixed(1)),
        safety: Number(deltas.safety.toFixed(1)),
        efficiency: Number(deltas.efficiency.toFixed(1)),
        style: Number(deltas.style.toFixed(1)),
      },
    },
  };
}
