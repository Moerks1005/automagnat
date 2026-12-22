export type TechApplicationScope =
  | 'engine_component'
  | 'transmission_component'
  | 'chassis_component'
  | 'body_trim'
  | 'company_production'
  | 'vehicle_equipment';

export interface TechApplicationInfo {
  scope: TechApplicationScope;
  badgeLabel: string;
  usageHint: string;
}

const TECH_APPLICATION_MAP: Record<string, TechApplicationInfo> = {
  // Engine component techs
  tech_magneto_ignition: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Verbessert automatisch die Magnetzündung bei der Motorentwicklung.',
  },
  tech_water_cooling: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet Wasser- & Wabenkühlung direkt im Motor-Baukasten frei.',
  },
  tech_boxer_engine: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet Boxermotoren direkt im Motor-Baukasten frei.',
  },
  tech_ohv_valvetrain: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet OHV-Ventiltrieb direkt im Motor-Baukasten frei.',
  },
  tech_small_bore_long_stroke: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Wirkt automatisch bei Langhuber-Motoren (Hub/Bohrung ≥ 1,2).',
  },
  tech_electric_starter: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet E-Anlasser & Spulenzündung direkt im Motor-Baukasten frei.',
  },
  tech_v_engine: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet V-Motoren direkt im Motor-Baukasten frei.',
  },
  tech_ohc_valvetrain: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet OHC-Nockenwelle direkt im Motor-Baukasten frei.',
  },
  tech_high_compression_head: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet den Hochverdichtungs-Zylinderkopf im Motor-Baukasten frei.',
  },
  tech_supercharger: {
    scope: 'engine_component',
    badgeLabel: 'Motor-Baukasten',
    usageHint: 'Schaltet den mechanischen Kompressor im Motor-Baukasten frei.',
  },

  // Transmission component techs
  tech_sliding_mesh_3spd: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet 3-Gang-Getriebe direkt im Getriebe-Baukasten frei.',
  },
  tech_shaft_drive: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet den Kardanwellen-Endantrieb im Getriebe-Baukasten frei.',
  },
  tech_planetary_gearbox: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet Planetengetriebe direkt im Getriebe-Baukasten frei.',
  },
  tech_synchromesh_gearbox: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet Synchrongetriebe direkt im Getriebe-Baukasten frei.',
  },
  tech_front_wheel_drive: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet Frontantrieb direkt im Getriebe-Baukasten frei.',
  },
  tech_overdrive_4spd: {
    scope: 'transmission_component',
    badgeLabel: 'Getriebe-Baukasten',
    usageHint: 'Schaltet 4-Gang-Overdrive-Getriebe direkt im Getriebe-Baukasten frei.',
  },

  // Chassis component techs
  tech_pressed_steel_frame: {
    scope: 'chassis_component',
    badgeLabel: 'Fahrgestell-Baukasten',
    usageHint: 'Schaltet Stahl-Leiterrahmen direkt im Fahrgestell-Baukasten frei.',
  },
  tech_four_wheel_brakes: {
    scope: 'chassis_component',
    badgeLabel: 'Fahrgestell-Baukasten',
    usageHint: 'Schaltet mechanische Vierradbremsen im Fahrgestell-Baukasten frei.',
  },
  tech_hydraulic_brakes: {
    scope: 'chassis_component',
    badgeLabel: 'Fahrgestell-Baukasten',
    usageHint: 'Schaltet hydraulische Vierradbremsen im Fahrgestell-Baukasten frei.',
  },
  tech_independent_suspension: {
    scope: 'chassis_component',
    badgeLabel: 'Fahrgestell-Baukasten',
    usageHint: 'Schaltet Einzelradaufhängung direkt im Fahrgestell-Baukasten frei.',
  },
  tech_unibody_construction: {
    scope: 'chassis_component',
    badgeLabel: 'Fahrgestell-Baukasten',
    usageHint: 'Schaltet selbsttragende Karosserie im Fahrgestell-Baukasten frei.',
  },

  // Body & Paint trim techs (Vehicle Wizard Step 1)
  tech_all_steel_body: {
    scope: 'body_trim',
    badgeLabel: 'Karosserie (Schritt 1)',
    usageHint: 'Schaltet Ganzstahl-Karosserie in Schritt 1 der Fahrzeugerstellung frei.',
  },
  tech_cellulose_lacquer: {
    scope: 'body_trim',
    badgeLabel: 'Lackierung (Schritt 1)',
    usageHint: 'Schaltet Zweifarben-/Nitro-Lack frei (+Stil, geringere Lackkosten).',
  },

  // Company & Production techs
  tech_modular_variants: {
    scope: 'company_production',
    badgeLabel: 'Unternehmensweit',
    usageHint: 'Schaltet die Varianten-Fertigung auf bestehenden Modellplattformen frei.',
  },
  tech_assembly_line_methods: {
    scope: 'company_production',
    badgeLabel: 'Unternehmensweit (Werk)',
    usageHint: 'Senkt Fertigungs- & Stückkosten automatisch unternehmensweit um 8 %.',
  },

  // Vehicle Equipment techs (ONLY these appear as checkboxes in Step 3)
  tech_pneumatic_cord_tires: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
  tech_electric_headlights: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar (erfüllt Lichtpflicht).',
  },
  tech_bumpers_wipers: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
  tech_balloon_tires: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
  tech_safety_glass: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar (erfüllt Sicherheitsglas-Pflicht).',
  },
  tech_streamline_aero: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
  tech_abs_braking: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
  tech_euro7_aftertreatment: {
    scope: 'vehicle_equipment',
    badgeLabel: 'Fahrzeug-Ausstattung',
    usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
  },
};

const DEFAULT_INFO: TechApplicationInfo = {
  scope: 'vehicle_equipment',
  badgeLabel: 'Fahrzeug-Ausstattung',
  usageHint: 'In Schritt 3 der Fahrzeugerstellung wählbar.',
};

export function getTechApplicationInfo(techId: string): TechApplicationInfo {
  return TECH_APPLICATION_MAP[techId] ?? DEFAULT_INFO;
}

export function isVehicleEquipmentTech(techId: string): boolean {
  return getTechApplicationInfo(techId).scope === 'vehicle_equipment';
}
