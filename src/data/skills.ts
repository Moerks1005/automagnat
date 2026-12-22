import type { EraThemeId } from '../engine/types/dataSchemas';

export type SkillBranchId =
  | 'manufacturing'
  | 'powertrain'
  | 'chassis_design'
  | 'organization';

export type StaffDepartmentId =
  | 'powertrain_eng'
  | 'body_design'
  | 'production_craft'
  | 'testing_qa';

export type StaffTier = 1 | 2 | 3 | 4;

export interface SkillDefinition {
  id: string;
  name: string;
  description: string;
  branch: SkillBranchId;
  tier: 1 | 2 | 3 | 4;
  availableFromYear: number;
  prerequisites: string[];
  kpCost: number;
  cashCostUsd: number;
  effectsSummary: string[];
}

export interface SkillBranchMeta {
  id: SkillBranchId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SKILL_BRANCHES: SkillBranchMeta[] = [
  {
    id: 'manufacturing',
    label: 'Fertigungsverfahren',
    shortLabel: 'Fertigung',
    description: 'Präzision, Stückkosten, Blechpressen, Lackierung & Serien-Qualitätssicherung.',
  },
  {
    id: 'powertrain',
    label: 'Motorenbau & Antrieb',
    shortLabel: 'Antrieb',
    description: 'Zylinderzahl, Bauformen, Ventilsteuerung, Getriebe & Hochleistungs-Metallurgie.',
  },
  {
    id: 'chassis_design',
    label: 'Fahrwerk, Karosserie & Design',
    shortLabel: 'Fahrwerk',
    description: 'Stellmacherei, Interieur-Klassen, Rahmen, Bremsdynamik & Leichtbau.',
  },
  {
    id: 'organization',
    label: 'Personal, Forschung & Versuch',
    shortLabel: 'Personal',
    description: 'Ausbildung, qualifizierte Fachkräfte, Prüfstand, Teststrecke & Entwicklungstempo.',
  },
];

export const SKILLS: SkillDefinition[] = [
  // ==================== BRANCH 1: FERTIGUNGSVERFAHREN ====================
  {
    id: 'skill_handcraft_jigs',
    name: 'Lehren & Schablonenbau',
    description:
      'Einfache Bohrlehren und Messschablonen ersetzen freihändige Anpassung und senken Ausschuss in der Werkstatt.',
    branch: 'manufacturing',
    tier: 1,
    availableFromYear: 1900,
    prerequisites: [],
    kpCost: 20,
    cashCostUsd: 3500,
    effectsSummary: ['Verarbeitungs-Limit +12 (→ 60)', '−3 % Fertigungskosten'],
  },
  {
    id: 'skill_interchangeable_parts',
    name: 'Austauschbare Präzisionsteile',
    description:
      'Standardisierte Toleranzen ermöglichen schnelle Montage ohne individuelles Nachfeilen jedes Einzelteils.',
    branch: 'manufacturing',
    tier: 2,
    availableFromYear: 1904,
    prerequisites: ['skill_handcraft_jigs'],
    kpCost: 35,
    cashCostUsd: 11000,
    effectsSummary: [
      'Verarbeitungs-Limit +13 (→ 73)',
      '−4 % Fertigungskosten',
      '−15 % Rückruf-Risiko',
    ],
  },
  {
    id: 'skill_stamping_presses',
    name: 'Blechpresswerk & Umformtechnik',
    description:
      'Schwere Exzenter- und Tiefziehpressen formen verwindungssteife Stahlbleche für geschlossene Ganzstahl-Karosserien.',
    branch: 'manufacturing',
    tier: 2,
    availableFromYear: 1908,
    prerequisites: ['skill_handcraft_jigs'],
    kpCost: 40,
    cashCostUsd: 15000,
    effectsSummary: ['Schaltet Ganzstahl-Karosserie frei', 'Material-Limit +10'],
  },
  {
    id: 'skill_flow_assembly',
    name: 'Takt- & Fließfertigung',
    description:
      'Arbeitsteilige Taktstraßen und Zubringerbänder heben den Durchsatz großer Gruppen- und Fließbandwerke.',
    branch: 'manufacturing',
    tier: 3,
    availableFromYear: 1913,
    prerequisites: ['skill_interchangeable_parts'],
    kpCost: 55,
    cashCostUsd: 22000,
    effectsSummary: [
      '−7 % Kosten auf Gruppen- & Fließband',
      'Verarbeitungs-Limit +12 (→ 85)',
    ],
  },
  {
    id: 'skill_precision_lacquer',
    name: 'Spritz- & Einbrennlackierung',
    description:
      'Schnelltrocknende Lacksysteme und staubarme Trockenkammern ermöglichen makellose Oberflächen in Großserie.',
    branch: 'manufacturing',
    tier: 3,
    availableFromYear: 1916,
    prerequisites: ['skill_stamping_presses'],
    kpCost: 45,
    cashCostUsd: 17000,
    effectsSummary: [
      'Schaltet Zweifarben- & Hochglanz-Lack frei',
      '+4 Stil-Bonus auf Modelle',
    ],
  },
  {
    id: 'skill_modern_tolerance_control',
    name: 'Feinmesstechnik & Serien-Prüfung',
    description:
      'Endmaße, Lehrdorne und systematische Stichproben bringen Verarbeitungsqualität auf Weltklasseniveau.',
    branch: 'manufacturing',
    tier: 4,
    availableFromYear: 1924,
    prerequisites: ['skill_flow_assembly'],
    kpCost: 75,
    cashCostUsd: 36000,
    effectsSummary: [
      'Verarbeitungs-Limit → 100',
      'Obergrenze der Prüfung +15 %',
      '−25 % Rückruf-Risiko',
    ],
  },

  // ==================== BRANCH 2: MOTORENBAU & ANTRIEB ====================
  {
    id: 'skill_multi_cylinder_casting',
    name: 'Mehrzylinder-Gussverfahren',
    description:
      'Verbesserte Formkerne und Grauguss-Legierungen erlauben laufruhige Vierzylinder-Motorblöcke.',
    branch: 'powertrain',
    tier: 1,
    availableFromYear: 1900,
    prerequisites: [],
    kpCost: 20,
    cashCostUsd: 4000,
    effectsSummary: ['Schaltet 4-Zylinder-Motoren frei'],
  },
  {
    id: 'skill_precision_valvetrain',
    name: 'Präzisions-Ventilsteuerung',
    description:
      'Gehärtete Nocken und Kipphebel erschließen hängende Ventile (OHV) mit deutlich besserem Gaswechsel.',
    branch: 'powertrain',
    tier: 2,
    availableFromYear: 1905,
    prerequisites: ['skill_multi_cylinder_casting'],
    kpCost: 35,
    cashCostUsd: 12000,
    effectsSummary: ['Schaltet OHV-Ventilsteuerung frei', '+5 % Motor-Effizienz'],
  },
  {
    id: 'skill_six_cylinder_balancing',
    name: 'Sechszylinder-Massenausgleich',
    description:
      'Dynamisch ausgewuchtete Kurbelwellen ermöglichen seidige Reihensechser sowie kompakte V- und Boxermotoren.',
    branch: 'powertrain',
    tier: 2,
    availableFromYear: 1910,
    prerequisites: ['skill_multi_cylinder_casting'],
    kpCost: 45,
    cashCostUsd: 16000,
    effectsSummary: [
      'Schaltet 6-Zylinder, V- & Boxer-Bauform frei',
      '+4 Motor-Komfort',
    ],
  },
  {
    id: 'skill_high_rev_metallurgy',
    name: 'Hochleistungs-Metallurgie',
    description:
      'Chrom-Nickel-Stähle und Leichtmetall-Kolben tragen OHC-Steuerung, Achtzylinder und 4-Gang-Getriebe.',
    branch: 'powertrain',
    tier: 3,
    availableFromYear: 1918,
    prerequisites: ['skill_precision_valvetrain'],
    kpCost: 60,
    cashCostUsd: 24000,
    effectsSummary: [
      'Schaltet OHC, 8-Zylinder & 4-Gang-Getriebe frei',
      '+6 % Motor-Leistung',
    ],
  },
  {
    id: 'skill_synchro_drivetrain',
    name: 'Feinverzahnung & Synchron-Antrieb',
    description:
      'Schrägverzahnte Räder und Synchronringe sorgen für leises, ruckfreies Schalten auf modernem Niveau.',
    branch: 'powertrain',
    tier: 4,
    availableFromYear: 1925,
    prerequisites: ['skill_high_rev_metallurgy'],
    kpCost: 70,
    cashCostUsd: 34000,
    effectsSummary: [
      'Schaltet Synchrongetriebe frei',
      '+5 % Antriebs-Zuverlässigkeit & Komfort',
    ],
  },

  // ==================== BRANCH 3: FAHRWERK, KAROSSERIE & DESIGN ====================
  {
    id: 'skill_coachbuilding_craft',
    name: 'Stellmacher- & Sattlerkunst',
    description:
      'Geschulte Polsterer und Stellmacher fertigen wetterfeste Aufbauten und bequeme Komfort-Interieurs.',
    branch: 'chassis_design',
    tier: 1,
    availableFromYear: 1900,
    prerequisites: [],
    kpCost: 20,
    cashCostUsd: 3500,
    effectsSummary: ['Schaltet Komfort-Innenraum frei', 'Material-Limit +12 (→ 62)'],
  },
  {
    id: 'skill_chassis_metallurgy',
    name: 'Rahmen- & Federungsbau',
    description:
      'Warmgeformte Rahmenprofile und abgestimmte Blattfedern erschließen Zentralrohrrahmen und Zweifarben-Lack.',
    branch: 'chassis_design',
    tier: 2,
    availableFromYear: 1904,
    prerequisites: ['skill_coachbuilding_craft'],
    kpCost: 35,
    cashCostUsd: 11500,
    effectsSummary: [
      'Schaltet Zentralrohrrahmen & Zweifarben-Lack frei',
      '+4 Fahrwerk-Zuverlässigkeit & Komfort',
    ],
  },
  {
    id: 'skill_bespoke_luxury',
    name: 'Edelkarosserie & Maßausstattung',
    description:
      'Handverlesene Edelhölzer, feinstes Leder und polierte Mehrschichtlacke für die anspruchsvollste Kundschaft.',
    branch: 'chassis_design',
    tier: 2,
    availableFromYear: 1908,
    prerequisites: ['skill_coachbuilding_craft'],
    kpCost: 45,
    cashCostUsd: 18000,
    effectsSummary: [
      'Schaltet Luxus-Innenraum & Hochglanz-Lack frei',
      'Material-Limit +18 (→ 80)',
    ],
  },
  {
    id: 'skill_four_wheel_dynamics',
    name: 'Mehrkreis-Brems- & Fahrwerksdynamik',
    description:
      'Moderne Bremskraftverteilung an allen vier Rädern erlaubt höhere Reisetempi und gezieltere Fahrwerksabstimmung.',
    branch: 'chassis_design',
    tier: 3,
    availableFromYear: 1918,
    prerequisites: ['skill_chassis_metallurgy'],
    kpCost: 55,
    cashCostUsd: 22000,
    effectsSummary: [
      'Schaltet Vierrad- & Hydraulikbremsen (ab 1925/Tech) frei',
      '+20 % Abstimmungs-Effekt',
    ],
  },
  {
    id: 'skill_wind_tunnel_unibody',
    name: 'Windkanal & Leichtbau-Struktur',
    description:
      'Selbsttragende Schalenbauweise und Einzelradaufhängung markieren die Avantgarde der Stromlinien-Ära.',
    branch: 'chassis_design',
    tier: 4,
    availableFromYear: 1928,
    prerequisites: ['skill_four_wheel_dynamics'],
    kpCost: 75,
    cashCostUsd: 38000,
    effectsSummary: [
      'Schaltet Selbsttragend & Einzelradaufhängung frei',
      'Material-Limit → 100',
    ],
  },

  // ==================== BRANCH 4: PERSONAL, FORSCHUNG & VERSUCH ====================
  {
    id: 'skill_apprenticeship_program',
    name: 'Werksschule & Facharbeiter-Ausbildung',
    description:
      'Systematische Lehrlingsausbildung und Meisterkurse machen qualifizierte Facharbeiter & Ingenieure verfügbar.',
    branch: 'organization',
    tier: 1,
    availableFromYear: 1900,
    prerequisites: [],
    kpCost: 20,
    cashCostUsd: 3000,
    effectsSummary: ['Schaltet Personal-Stufe 2 (Facharbeiter & Ingenieure) frei'],
  },
  {
    id: 'skill_test_track_proving',
    name: 'Werks-Prüfstand & Teststrecke',
    description:
      'Eigene Versuchsfahrten vor Serienstart reduzieren Überraschungen in den Auto-Foto-Testberichten spürbar.',
    branch: 'organization',
    tier: 1,
    availableFromYear: 1903,
    prerequisites: [],
    kpCost: 25,
    cashCostUsd: 6000,
    effectsSummary: [
      'Schätz-Range der Testnote −25 % schmaler',
      'Geringeres negatives Ausreißer-Risiko',
    ],
  },
  {
    id: 'skill_engineering_bureau',
    name: 'Zentrales Konstruktionsbüro',
    description:
      'Fest angestellte Diplom-Ingenieure und Zeichner beschleunigen die gesamte Fahrzeugentwicklung.',
    branch: 'organization',
    tier: 2,
    availableFromYear: 1908,
    prerequisites: ['skill_apprenticeship_program'],
    kpCost: 45,
    cashCostUsd: 16000,
    effectsSummary: [
      'Schaltet Personal-Stufe 3 (Meister & Diplom-Ing.) frei',
      '+10 % Entwicklungstempo',
    ],
  },
  {
    id: 'skill_quality_assurance_lab',
    name: 'Werkstoffprüfung & Dauerlauf-Labor',
    description:
      'Zugprüfmaschinen, Röntgenkontrollen und 10.000-km-Dauerläufe präzisieren Prognosen und Endabnahme.',
    branch: 'organization',
    tier: 3,
    availableFromYear: 1914,
    prerequisites: ['skill_test_track_proving'],
    kpCost: 55,
    cashCostUsd: 20000,
    effectsSummary: [
      'Schätz-Range gesamt −45 % schmaler',
      'Obergrenze der Prüfung +20 %',
      'Bessere Test-Ausreißer-Balance',
    ],
  },
  {
    id: 'skill_industrial_academy',
    name: 'Konzern-Forschungszentrum',
    description:
      'Weltklasse-Chefkonstrukteure und eigene Grundlagenforschung machen den Konzern zum Technologieführer.',
    branch: 'organization',
    tier: 4,
    availableFromYear: 1922,
    prerequisites: ['skill_engineering_bureau'],
    kpCost: 75,
    cashCostUsd: 36000,
    effectsSummary: [
      'Schaltet Personal-Stufe 4 (Weltklasse-Chefkonstrukteure) frei',
      '+15 % Entwicklungstempo · +15 % KP-Gewinn',
    ],
  },
];

export const SKILL_MAP: ReadonlyMap<string, SkillDefinition> = new Map(
  SKILLS.map((s) => [s.id, s])
);

export interface StaffDepartmentMeta {
  id: StaffDepartmentId;
  label: string;
  shortLabel: string;
  description: string;
  governedStatsLabel: string;
}

export const STAFF_DEPARTMENTS: StaffDepartmentMeta[] = [
  {
    id: 'powertrain_eng',
    label: 'Motoren- & Antriebsingenieure',
    shortLabel: 'Antrieb',
    description: 'Verantwortlich für Leistungsausbeute, Wirkungsgrad und Laufkultur der Aggregate.',
    governedStatsLabel: 'Leistung · Effizienz',
  },
  {
    id: 'body_design',
    label: 'Karosserie- & Designspezialisten',
    shortLabel: 'Design',
    description: 'Formgebung, Ergonomie, Innenraum und Materialauswahl auf dem Stand der Zeit.',
    governedStatsLabel: 'Komfort · Stil · Material-Limit',
  },
  {
    id: 'production_craft',
    label: 'Fertigungsmeister & Facharbeiter',
    shortLabel: 'Fertigung',
    description: 'Präzision in der Montage, Spaltmaße, Zuverlässigkeit und Rückrufvermeidung.',
    governedStatsLabel: 'Zuverlässigkeit · Verarbeitung · Rückrufe',
  },
  {
    id: 'testing_qa',
    label: 'Versuchs- & Prüfingenieure',
    shortLabel: 'Prüfung',
    description: 'Sicherheitserprobung, Endabnahme und Genauigkeit der Auto-Foto-Testprognose.',
    governedStatsLabel: 'Sicherheit · Obergrenze der Prüfung · Prognose-Genauigkeit',
  },
];

export const STAFF_DEPARTMENT_MAP: ReadonlyMap<StaffDepartmentId, StaffDepartmentMeta> =
  new Map(STAFF_DEPARTMENTS.map((d) => [d.id, d]));

export interface StaffTierConfig {
  tier: StaffTier;
  label: string;
  shortLabel: string;
  description: string;
  quarterlyWageUsd: number;
  hiringFeeUsd: number;
  requiredSkillId: string | null;
  eraExecutionByTheme: Record<EraThemeId, number>;
}

export const STAFF_TIER_CONFIGS: Record<StaffTier, StaffTierConfig> = {
  1: {
    tier: 1,
    label: 'Werkstatthelfer & Lehrlinge',
    shortLabel: 'Stufe 1',
    description: 'Günstige Hilfskräfte mit solider Handarbeit, aber begrenzter Präzision.',
    quarterlyWageUsd: 250,
    hiringFeeUsd: 0,
    requiredSkillId: null,
    eraExecutionByTheme: {
      '1900s': 0.88,
      '1920s': 0.74,
      '1930s': 0.64,
      '1950s': 0.56,
      '1970s': 0.5,
      '1980s': 0.48,
      '2000s': 0.44,
      '2020s': 0.4,
    },
  },
  2: {
    tier: 2,
    label: 'Facharbeiter & Ingenieure',
    shortLabel: 'Stufe 2',
    description: 'Ausgebildetes Fachpersonal für verlässliche Serienqualität.',
    quarterlyWageUsd: 600,
    hiringFeeUsd: 1500,
    requiredSkillId: 'skill_apprenticeship_program',
    eraExecutionByTheme: {
      '1900s': 1.0,
      '1920s': 0.91,
      '1930s': 0.82,
      '1950s': 0.72,
      '1970s': 0.65,
      '1980s': 0.6,
      '2000s': 0.56,
      '2020s': 0.52,
    },
  },
  3: {
    tier: 3,
    label: 'Meister & Diplom-Ingenieure',
    shortLabel: 'Stufe 3',
    description: 'Erfahrene Spezialisten für anspruchsvolle Konstruktionen und Großserie.',
    quarterlyWageUsd: 1200,
    hiringFeeUsd: 3800,
    requiredSkillId: 'skill_engineering_bureau',
    eraExecutionByTheme: {
      '1900s': 1.1,
      '1920s': 1.03,
      '1930s': 0.96,
      '1950s': 0.88,
      '1970s': 0.82,
      '1980s': 0.78,
      '2000s': 0.74,
      '2020s': 0.7,
    },
  },
  4: {
    tier: 4,
    label: 'Weltklasse-Chefkonstrukteure',
    shortLabel: 'Stufe 4',
    description: 'Absolute Spitzenkräfte der Branche — teuer im Lohn, unübertroffen im Ergebnis.',
    quarterlyWageUsd: 2100,
    hiringFeeUsd: 7500,
    requiredSkillId: 'skill_industrial_academy',
    eraExecutionByTheme: {
      '1900s': 1.18,
      '1920s': 1.14,
      '1930s': 1.1,
      '1950s': 1.05,
      '1970s': 1.02,
      '1980s': 1.0,
      '2000s': 0.98,
      '2020s': 0.96,
    },
  },
};

export interface VehicleVisualVariantMeta {
  index: number;
  label: string;
  shortDesc: string;
}

export const VEHICLE_VISUAL_VARIANTS: VehicleVisualVariantMeta[] = [
  { index: 1, label: 'Klassik', shortDesc: 'Ausgewogene Grundlinie' },
  { index: 2, label: 'Touren-Linie', shortDesc: 'Betonte Reisetauglichkeit' },
  { index: 3, label: 'Sport-Kontur', shortDesc: 'Dynamische Proportionen' },
  { index: 4, label: 'Elegance', shortDesc: 'Feine Linien & Zierleisten' },
  { index: 5, label: 'Zweifarb-Chic', shortDesc: 'Kontrastlack-Optik' },
  { index: 6, label: 'Kompakt-Profil', shortDesc: 'Schlank & wendig' },
  { index: 7, label: 'Robust-Expedition', shortDesc: 'Kräftige Ausführung' },
  { index: 8, label: 'Chrom-Spezial', shortDesc: 'Glanzpaket & Akzente' },
  { index: 9, label: 'Aerodynamik', shortDesc: 'Stromlinien-Anmutung' },
  { index: 10, label: 'Meister-Sondermodell', shortDesc: 'Repräsentative Edition' },
];
