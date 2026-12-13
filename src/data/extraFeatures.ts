import type { AttributeKey } from '../engine/types/dataSchemas';
import type {
  MarketingCampaignType,
  PaintFinish,
  TuningFocus,
} from '../engine/types/gameState';

export interface ExtraFeatureDefinition {
  id: string;
  name: string;
  description: string;
  availableFromYear: number;
  unitCostUsd: number;
  optionPriceUsd: number;
  optionTakeRate: number; // 0..1 base buyer take rate when offered as paid option
  attributeEffects: Partial<Record<AttributeKey, number>>;
  pressAppeal: number; // extra weight for media review equipment impression
}

export const EXTRA_FEATURES: ExtraFeatureDefinition[] = [
  {
    id: 'feat_spare_wheel_kit',
    name: 'Reserverad & Bordwerkzeug',
    description: 'Mitgeführtes vollwertiges Ersatzrad samt Wagenheber und Werkzeugsatz für Überlandfahrten.',
    availableFromYear: 1900,
    unitCostUsd: 12,
    optionPriceUsd: 28,
    optionTakeRate: 0.45,
    attributeEffects: { reliability: 4, comfort: 1 },
    pressAppeal: 1.0,
  },
  {
    id: 'feat_weather_curtains',
    name: 'Wetterverdeck & Seitenplanen',
    description: 'Klappbares Stoffverdeck mit abknöpfbaren Seitenvorhängen gegen Regen und Fahrtwind.',
    availableFromYear: 1900,
    unitCostUsd: 16,
    optionPriceUsd: 36,
    optionTakeRate: 0.42,
    attributeEffects: { comfort: 4, safety: 1 },
    pressAppeal: 1.0,
  },
  {
    id: 'feat_speedometer_gauges',
    name: 'Tachometer & Instrumententafel',
    description: 'Präzisions-Geschwindigkeitsmesser, Kilometerzähler und Öldruckmanometer im Armaturenbrett.',
    availableFromYear: 1902,
    unitCostUsd: 14,
    optionPriceUsd: 34,
    optionTakeRate: 0.4,
    attributeEffects: { style: 2, safety: 2, comfort: 2 },
    pressAppeal: 1.1,
  },
  {
    id: 'feat_luggage_rack',
    name: 'Gepäckbrücke & Reisekoffer',
    description: 'Verchromte Heck-Gepäckbrücke inklusive passgenauem Leder-Reisekoffer für Langstrecken.',
    availableFromYear: 1904,
    unitCostUsd: 18,
    optionPriceUsd: 42,
    optionTakeRate: 0.34,
    attributeEffects: { comfort: 3, style: 4 },
    pressAppeal: 1.0,
  },
  {
    id: 'feat_folding_windshield',
    name: 'Klappbare Windschutzscheibe',
    description: 'Verstellbare Glas-Frontscheibe im Messing- oder Chromrahmen mit Belüftungsstellung.',
    availableFromYear: 1905,
    unitCostUsd: 20,
    optionPriceUsd: 48,
    optionTakeRate: 0.44,
    attributeEffects: { comfort: 4, safety: 3 },
    pressAppeal: 1.2,
  },
  {
    id: 'feat_cabin_heater',
    name: 'Innenraum-Heizung',
    description: 'Abgas- oder Kühlwasser-Wärmetauscher für ganzjährigen Fahrbetrieb bei Kälte.',
    availableFromYear: 1910,
    unitCostUsd: 24,
    optionPriceUsd: 58,
    optionTakeRate: 0.36,
    attributeEffects: { comfort: 6, safety: 1 },
    pressAppeal: 1.3,
  },
  {
    id: 'feat_electric_horn_wipers',
    name: 'Elektrische Hupe & Scheibenwischer',
    description: 'Zuverlässiges elektrisches Signalhorn und motorbetriebener Frontscheibenwischer.',
    availableFromYear: 1914,
    unitCostUsd: 16,
    optionPriceUsd: 38,
    optionTakeRate: 0.46,
    attributeEffects: { safety: 5, reliability: 2 },
    pressAppeal: 1.2,
  },
  {
    id: 'feat_chrome_whitewalls',
    name: 'Chromzierrat & Weißwandreifen',
    description: 'Hochglanz-Zierleisten, verchromter Kühlergrill und repräsentative Weißwand-Bereifung.',
    availableFromYear: 1920,
    unitCostUsd: 32,
    optionPriceUsd: 82,
    optionTakeRate: 0.32,
    attributeEffects: { style: 8, comfort: 1 },
    pressAppeal: 1.3,
  },
  {
    id: 'feat_dual_sidemounts',
    name: 'Doppel-Ersatzräder & Stoßfänger-Paket',
    description: 'Seitlich in den Kotflügeln eingelassene Reserveräder und verstärkte Federstahl-Stoßfänger.',
    availableFromYear: 1924,
    unitCostUsd: 36,
    optionPriceUsd: 90,
    optionTakeRate: 0.28,
    attributeEffects: { style: 5, safety: 4, reliability: 3 },
    pressAppeal: 1.2,
  },
  {
    id: 'feat_clock_lighter_trim',
    name: 'Borduhr, Edelholz & Zigarettenanzünder',
    description: 'Aufziehbare Borduhr, furnierte Armaturenleiste und elektrischer Zigarrenanzünder.',
    availableFromYear: 1925,
    unitCostUsd: 28,
    optionPriceUsd: 72,
    optionTakeRate: 0.3,
    attributeEffects: { comfort: 4, style: 6 },
    pressAppeal: 1.2,
  },
  {
    id: 'feat_adjustable_seats',
    name: 'Verstellbare Komfortsitze & Armlehnen',
    description: 'In der Neigung verstellbare Polstersitze mit Mittelarmlehne und Federkern.',
    availableFromYear: 1928,
    unitCostUsd: 30,
    optionPriceUsd: 75,
    optionTakeRate: 0.35,
    attributeEffects: { comfort: 7, safety: 2 },
    pressAppeal: 1.4,
  },
  {
    id: 'feat_car_radio',
    name: 'Röhren-Autoradio',
    description: 'Hochmodernes Einbau-Rundfunkgerät mit entstörter Zündanlage und Dachantenne.',
    availableFromYear: 1930,
    unitCostUsd: 55,
    optionPriceUsd: 135,
    optionTakeRate: 0.22,
    attributeEffects: { comfort: 8, style: 6 },
    pressAppeal: 1.6,
  },
];

export const EXTRA_FEATURE_MAP: ReadonlyMap<string, ExtraFeatureDefinition> = new Map(
  EXTRA_FEATURES.map((f) => [f.id, f])
);

export const TUNING_FOCUS_META: Record<
  TuningFocus,
  {
    label: string;
    shortDesc: string;
    deltas: Partial<Record<AttributeKey, number>>;
  }
> = {
  comfort: {
    label: 'Komfort',
    shortDesc: '+Komfort, +Effizienz, etwas ruhigere Abstimmung',
    deltas: { comfort: 5, efficiency: 2, performance: -3 },
  },
  balanced: {
    label: 'Ausgewogen',
    shortDesc: 'Neutrale Werksabstimmung ohne Kompromisse',
    deltas: {},
  },
  sport: {
    label: 'Sportlich',
    shortDesc: '+Leistung, +Stil, straffere Federung',
    deltas: { performance: 6, style: 3, comfort: -3, efficiency: -3 },
  },
  utility: {
    label: 'Nutzwert',
    shortDesc: '+Zuverlässigkeit, +Effizienz, robust & schlicht',
    deltas: { reliability: 5, efficiency: 4, style: -3, comfort: -2 },
  },
};

export const PAINT_FINISH_META: Record<
  PaintFinish,
  {
    label: string;
    costUsd: number;
    styleDelta: number;
    reliabilityDelta: number;
    hint: string;
  }
> = {
  basic_black: {
    label: 'Einfach-Schwarz',
    costUsd: -12,
    styleDelta: -3,
    reliabilityDelta: 0,
    hint: '-$12 Kosten · schlichter Einheitslack',
  },
  standard_color: {
    label: 'Standard-Farbe',
    costUsd: 0,
    styleDelta: 0,
    reliabilityDelta: 0,
    hint: 'Serienlackierung ohne Aufpreis',
  },
  two_tone_lacquer: {
    label: 'Zweifarben-Lack',
    costUsd: 22,
    styleDelta: 7,
    reliabilityDelta: 0,
    hint: '+$22 Kosten · eleganter Stil-Bonus',
  },
  coachbuilt_gloss: {
    label: 'Handpoliert-Hochglanz',
    costUsd: 55,
    styleDelta: 13,
    reliabilityDelta: 3,
    hint: '+$55 Kosten · bester Korrosionsschutz & Prestige',
  },
};

export interface MarketingCampaignTypeMeta {
  id: MarketingCampaignType;
  label: string;
  description: string;
  minBudgetUsd: number;
  maxBudgetUsd: number;
  defaultBudgetUsd: number;
  demandScoreBase: number;
  dealerBoostFactor: number;
  imageEffects: Partial<Record<'prestige' | 'sportiness' | 'reliability' | 'innovation', number>>;
}

export const MARKETING_CAMPAIGN_TYPES: Record<
  MarketingCampaignType,
  MarketingCampaignTypeMeta
> = {
  print_posters: {
    id: 'print_posters',
    label: 'Zeitungs- & Plakatwerbung',
    description: 'Breite Markenpräsenz in Tagespresse und Schaufenstern; ideal für Volumen und Bekanntheit.',
    minBudgetUsd: 500,
    maxBudgetUsd: 8000,
    defaultBudgetUsd: 1500,
    demandScoreBase: 1.0,
    dealerBoostFactor: 0.4,
    imageEffects: { prestige: 0.4, reliability: 0.35 },
  },
  auto_show: {
    id: 'auto_show',
    label: 'Automesse & Händler-Offensive',
    description: 'Präsentationen auf Automobil-Salons und bei Vertragshändlern; baut das Händlernetz zügig aus.',
    minBudgetUsd: 800,
    maxBudgetUsd: 10000,
    defaultBudgetUsd: 2200,
    demandScoreBase: 0.85,
    dealerBoostFactor: 1.0,
    imageEffects: { prestige: 0.65, innovation: 0.55 },
  },
  reliability_trial: {
    id: 'reliability_trial',
    label: 'Zuverlässigkeits- & Fernfahrt',
    description: 'Öffentlichkeitswirksame Langstrecken- und Bergfahrten stärken Technik-Image und Vertrauen.',
    minBudgetUsd: 1000,
    maxBudgetUsd: 12000,
    defaultBudgetUsd: 2500,
    demandScoreBase: 0.9,
    dealerBoostFactor: 0.25,
    imageEffects: { reliability: 0.85, sportiness: 0.65 },
  },
  price_promo: {
    id: 'price_promo',
    label: 'Einführungs- & Preisaktion',
    description: 'Aggressive Kaufanreize und Inzahlungnahme-Rabatte für schnellen Abverkauf (senkt Prestige im Luxussegment leicht).',
    minBudgetUsd: 600,
    maxBudgetUsd: 8000,
    defaultBudgetUsd: 1800,
    demandScoreBase: 1.35,
    dealerBoostFactor: 0.15,
    imageEffects: { prestige: -0.2 },
  },
};
