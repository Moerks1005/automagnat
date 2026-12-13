import {
  EXTRA_FEATURE_MAP,
  PAINT_FINISH_META,
  TUNING_FOCUS_META,
} from '../../data/extraFeatures';
import type {
  BodyStyleDefinition,
  BuyerSegment,
  EraDefinition,
  RegionMacroAnchor,
  StaticGameDataset,
} from '../types/dataSchemas';
import type {
  CompanyState,
  GameState,
  MediaReview,
  MediaReviewSubGrades,
  VehicleModel,
} from '../types/gameState';

const SEGMENT_PRICE_MULT: Record<BuyerSegment, number> = {
  economy: 0.22,
  family: 0.34,
  executive: 0.55,
  luxury: 0.95,
  sport: 0.65,
  utility: 0.32,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

export function scoreToGermanGrade(score: number): number {
  const s = clamp(score, 0, 100);
  return clamp(round1(5.8 - (s / 100) * 4.8), 1.0, 6.0);
}

export function getGradeVerdictLabel(grade: number): string {
  if (grade <= 1.5) return 'Herausragend';
  if (grade <= 2.2) return 'Sehr gut';
  if (grade <= 3.0) return 'Gut';
  if (grade <= 3.8) return 'Befriedigend';
  if (grade <= 4.6) return 'Ausreichend';
  if (grade <= 5.4) return 'Mangelhaft';
  return 'Ungenügend';
}

function getPublicationName(homeRegionId: string, year: number): string {
  switch (homeRegionId) {
    case 'central_europe':
      return year >= 1924 ? 'Motor-Kritik & AAZ' : 'Allgemeine Automobil-Zeitung';
    case 'uk_ireland':
      return 'The Autocar';
    case 'france_benelux':
      return 'La Vie Automobile';
    case 'southern_europe':
      return 'La Stampa Motore';
    case 'us_northeast':
    case 'us_midwest':
    case 'us_west_south':
    case 'canada':
      return year >= 1920 ? 'Motor Age & Automotive Industries' : 'The Horseless Age';
    default:
      return 'Auto-Motor-Rundschau International';
  }
}

export interface MediaReviewContext {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  era: EraDefinition;
  homeMacro?: RegionMacroAnchor;
  dataset: StaticGameDataset;
  isPreview?: boolean;
}

export function evaluateModelMediaReview(
  model: VehicleModel,
  company: CompanyState,
  ctx: MediaReviewContext
): MediaReview {
  const body: BodyStyleDefinition | undefined = ctx.dataset.bodyStyles.find(
    (b) => b.id === model.bodyStyleId
  );
  const primarySegment: BuyerSegment = body?.targetSegments[0] ?? 'family';
  const engine = company.components.find((c) => c.id === model.engineId);

  const materialQuality = clamp(model.materialQuality ?? 50, 0, 100);
  const workmanshipQuality = clamp(model.workmanshipQuality ?? 50, 0, 100);
  const tuningFocus = model.tuningFocus ?? 'balanced';
  const paintFinish = model.paintFinish ?? 'standard_color';
  const extraFeatures = model.extraFeatures ?? [];
  const standardExtras = extraFeatures.filter((f) => f.mode === 'standard');
  const optionalExtras = extraFeatures.filter((f) => f.mode === 'optional');

  // 1. Powertrain sub-grade
  let powertrainScore =
    0.62 * model.attributes.performance + 0.38 * model.attributes.efficiency;
  if (engine?.engineSpec) {
    if (engine.engineSpec.valvetrain === 'ohc') powertrainScore += 7;
    else if (engine.engineSpec.valvetrain === 'ohv') powertrainScore += 4;
    if (engine.engineSpec.hasElectricStarter) powertrainScore += 3;
    if (engine.engineSpec.cylinders >= 4) powertrainScore += 3;
  }
  if (
    (tuningFocus === 'sport' && primarySegment === 'sport') ||
    (tuningFocus === 'comfort' && (primarySegment === 'luxury' || primarySegment === 'family')) ||
    (tuningFocus === 'utility' && primarySegment === 'utility')
  ) {
    powertrainScore += 4;
  }

  // 2. Comfort & Style sub-grade
  const interiorBonus = {
    basic: -4,
    standard: 1,
    comfort: 4,
    luxury: 8,
  }[model.interiorLevel];
  const paintBonus =
    paintFinish === 'coachbuilt_gloss'
      ? 6
      : paintFinish === 'two_tone_lacquer'
        ? 3
        : paintFinish === 'basic_black'
          ? -2
          : 0;
  const standardAppeal = standardExtras.reduce((sum, cfg) => {
    const def = EXTRA_FEATURE_MAP.get(cfg.featureId);
    return sum + (def ? def.pressAppeal * 2.2 : 1.5);
  }, 0);
  const isBodyObsolete =
    body?.obsoleteAfterYear !== undefined && ctx.year > body.obsoleteAfterYear;

  let comfortStyleScore =
    0.52 * model.attributes.comfort +
    0.48 * model.attributes.style +
    interiorBonus +
    paintBonus +
    Math.min(10, standardAppeal) -
    (isBodyObsolete ? 18 : 0);

  // 3. Quality & Reliability sub-grade
  const qualityScore =
    model.attributes.reliability * 0.6 +
    materialQuality * 0.2 +
    workmanshipQuality * 0.2 +
    (model.qaLevel - 1.0) * 28;
  let qualityGrade = scoreToGermanGrade(qualityScore);
  if (model.cutCornersActive) {
    qualityGrade = clamp(round1(qualityGrade + 0.8), 1.0, 6.0);
  }

  // 4. Safety & Technology sub-grade
  const safetyScore =
    model.attributes.safety * 0.65 +
    ((model.safetyStars - 1.0) / 4.0) * 100 * 0.25 +
    Math.min(12, model.subsystemTechIds.length * 3.5 + model.supplierKitIds.length * 2.5);
  let safetyTechGrade = scoreToGermanGrade(safetyScore);
  const homeCompliance = model.complianceByRegion[company.homeRegionId];
  if (homeCompliance?.status === 'banned') {
    safetyTechGrade = clamp(round1(safetyTechGrade + 0.8), 1.0, 6.0);
  } else if (homeCompliance?.status === 'penalized') {
    safetyTechGrade = clamp(round1(safetyTechGrade + 0.3), 1.0, 6.0);
  }

  // 5. Value for Money sub-grade
  const enabledRegionPrices = Object.entries(model.regionalPrices)
    .filter(([rId]) => model.regionalSalesEnabled[rId] !== false)
    .map(([, p]) => p);
  const homePrice =
    model.regionalPrices[company.homeRegionId] ??
    (enabledRegionPrices.length > 0
      ? enabledRegionPrices.reduce((a, b) => a + b, 0) / enabledRegionPrices.length
      : Math.round(model.unitCostUsd * 1.35));

  const gdp = ctx.homeMacro?.gdpPerCapitaUsd ?? 2400;
  const segs = body?.targetSegments ?? ['family'];
  const avgSegMult =
    segs.reduce((s, seg) => s + (SEGMENT_PRICE_MULT[seg] ?? 0.34), 0) /
    Math.max(1, segs.length);
  const refPrice = Math.max(380, gdp * avgSegMult);

  const avgAttr =
    (model.attributes.performance +
      model.attributes.comfort +
      model.attributes.reliability +
      model.attributes.safety +
      model.attributes.efficiency +
      model.attributes.style) /
    6;
  const fairValuePrice = Math.max(400, model.unitCostUsd * (1.28 + (avgAttr / 100) * 0.65));
  const priceRatioRef = homePrice / refPrice;
  const priceRatioFair = homePrice / fairValuePrice;

  let vfmScore = 62;
  if (priceRatioRef <= 1.0) {
    vfmScore += Math.min(18, (1.0 - priceRatioRef) * 35);
    if ((primarySegment === 'luxury' || primarySegment === 'executive') && priceRatioRef < 0.45) {
      vfmScore -= (0.45 - priceRatioRef) * 20;
    }
  } else {
    const over = priceRatioRef - 1.0;
    vfmScore -= over * 68 + over * over * 35;
  }
  if (priceRatioFair > 1.12) {
    vfmScore -= (priceRatioFair - 1.12) * 58;
  }
  vfmScore += Math.min(14, standardExtras.length * 3.8);
  if (optionalExtras.length >= 3 && standardExtras.length === 0) {
    vfmScore -= 4;
  }

  const subGrades: MediaReviewSubGrades = {
    powertrain: scoreToGermanGrade(powertrainScore),
    comfortStyle: scoreToGermanGrade(comfortStyleScore),
    quality: qualityGrade,
    safetyTech: safetyTechGrade,
    valueForMoney: scoreToGermanGrade(vfmScore),
  };

  // Weighted overall grade per segment
  let weights: Record<keyof MediaReviewSubGrades, number>;
  switch (primarySegment) {
    case 'sport':
      weights = { powertrain: 0.3, comfortStyle: 0.22, quality: 0.16, safetyTech: 0.14, valueForMoney: 0.18 };
      break;
    case 'luxury':
    case 'executive':
      weights = { powertrain: 0.18, comfortStyle: 0.3, quality: 0.24, safetyTech: 0.16, valueForMoney: 0.12 };
      break;
    case 'economy':
      weights = { powertrain: 0.16, comfortStyle: 0.14, quality: 0.24, safetyTech: 0.16, valueForMoney: 0.3 };
      break;
    case 'utility':
      weights = { powertrain: 0.22, comfortStyle: 0.1, quality: 0.3, safetyTech: 0.14, valueForMoney: 0.24 };
      break;
    default:
      weights = { powertrain: 0.18, comfortStyle: 0.2, quality: 0.22, safetyTech: 0.2, valueForMoney: 0.2 };
      break;
  }

  const weightedOverall =
    subGrades.powertrain * weights.powertrain +
    subGrades.comfortStyle * weights.comfortStyle +
    subGrades.quality * weights.quality +
    subGrades.safetyTech * weights.safetyTech +
    subGrades.valueForMoney * weights.valueForMoney;

  const overallGrade = clamp(round1(weightedOverall), 1.0, 6.0);
  const verdictLabel = getGradeVerdictLabel(overallGrade);
  const salesImpactPct = Math.round((Math.exp((3.0 - overallGrade) * 0.28) - 1) * 100);

  // Build concrete pros & cons in German
  const pros: string[] = [];
  const cons: string[] = [];

  if (materialQuality >= 68 || workmanshipQuality >= 68) {
    pros.push('Hochwertige Materialanmutung und saubere Verarbeitungsqualität');
  }
  if (model.qaLevel >= 1.1) {
    pros.push('Gründliche Endabnahme sorgt für hohes Vertrauen im Alltag');
  }
  if (standardExtras.length >= 2) {
    pros.push(`Umfangreiche Serienausstattung ab Werk (${standardExtras.length} kostenlose Extras)`);
  } else if (optionalExtras.length >= 2) {
    pros.push(`Attraktive Aufpreisliste (${optionalExtras.length} Wunsch-Extras wählbar)`);
  }
  if (paintFinish === 'coachbuilt_gloss' || paintFinish === 'two_tone_lacquer') {
    pros.push(`Repräsentatives Finish (${PAINT_FINISH_META[paintFinish].label})`);
  }
  if (model.safetyStars >= 3.5) {
    pros.push(`Überdurchschnittlicher Sicherheitsstandard (${model.safetyStars.toFixed(1)} ★)`);
  }
  if (subGrades.powertrain <= 2.3) {
    pros.push('Überzeugende Motorisierung und stimmige Kraftübertragung');
  }
  if (subGrades.valueForMoney <= 2.2) {
    pros.push('Sehr faires Preis-Leistungs-Verhältnis im Marktsegment');
  }
  if (tuningFocus !== 'balanced' && pros.length < 3) {
    pros.push(`Klare Charakterabstimmung: ${TUNING_FOCUS_META[tuningFocus].label}`);
  }

  // Fallback pro if none matched strongly
  if (pros.length === 0) {
    if (subGrades.quality <= 3.2) {
      pros.push('Solide Alltagstauglichkeit ohne grobe Schwächen');
    } else {
      pros.push('Zweckmäßige Grundkonstruktion für Einsteiger');
    }
  }

  // Cons
  if (model.cutCornersActive) {
    cons.push('Spar-Risiko spürbar: dünne Materialreserven und erhöhte Pannenanfälligkeit');
  }
  if (materialQuality < 40 || workmanshipQuality < 40) {
    cons.push('Sparsame Material- oder Verarbeitungsqualität mit Klappergeräuschen');
  }
  if (model.qaLevel < 0.85) {
    cons.push('Schwache Qualitätskontrolle birgt Rückrufrisiken');
  }
  if (priceRatioRef > 1.12 || priceRatioFair > 1.18) {
    cons.push('Für das Gebotene und die regionale Kaufkraft spürbar zu teuer');
  }
  if (homeCompliance?.status === 'banned') {
    cons.push('Verfehlt gesetzliche Zulassungsnormen im Heimatmarkt');
  } else if (homeCompliance?.status === 'penalized') {
    cons.push('Hohe Steuer-/Strafabgabe belastet den Endkundenpreis');
  }
  if (isBodyObsolete) {
    cons.push('Karosserieform wirkt im Vergleich zur Konkurrenz veraltet');
  }
  if (subGrades.safetyTech >= 3.8 && cons.length < 3) {
    cons.push('Sicherheitsausstattung und Technikpaket liegen hinter dem Zeitstandard');
  }
  if (subGrades.powertrain >= 3.8 && cons.length < 3) {
    cons.push('Antrieb wirkt zäh oder wenig effizient');
  }
  if (cons.length === 0 && overallGrade > 1.7) {
    cons.push('Im Detail noch Luft nach oben bei Komfort- und Sicherheitsreserven');
  }

  const gradeText = overallGrade.toFixed(1).replace('.', ',');
  const bodyLabel = body?.name ?? model.bodyStyleId;
  const summary =
    overallGrade <= 2.2
      ? `Die Fachpresse vergibt für den ${model.name} (${bodyLabel}) die starke Note ${gradeText} („${verdictLabel}“). ${pros[0]} überzeugt die Tester auf ganzer Linie.`
      : overallGrade <= 3.4
        ? `Im Test erzielt der ${model.name} (${bodyLabel}) die ordentliche Note ${gradeText} („${verdictLabel}“). Positiv fällt ${pros[0].toLowerCase()} auf${cons[0] ? `, während „${cons[0]}“ Punkte kostet` : ''}.`
        : `Der ${model.name} (${bodyLabel}) enttäuscht im Testbericht mit Note ${gradeText} („${verdictLabel}“). Hauptkritikpunkt: ${cons[0] ?? 'schwaches Gesamtpaket im Vergleich zur Konkurrenz'}.`;

  return {
    overallGrade,
    verdictLabel,
    publicationName: getPublicationName(company.homeRegionId, ctx.year),
    reviewedYear: ctx.year,
    reviewedQuarter: ctx.quarter,
    subGrades,
    summary,
    pros: pros.slice(0, 3),
    cons: cons.slice(0, 3),
    salesImpactPct,
  };
}

export interface SalesDiagnosticItem {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
  detail: string;
}

export function buildModelSalesDiagnostics(
  model: VehicleModel,
  company: CompanyState,
  state: GameState,
  dataset: StaticGameDataset,
  targetRegionId?: string
): SalesDiagnosticItem[] {
  const regionId = targetRegionId ?? company.homeRegionId;
  const rState = state.regionStates[regionId];
  const macro = rState?.macro;
  const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
  const items: SalesDiagnosticItem[] = [];

  // 1. Media review impact
  if (model.mediaReview) {
    const g = model.mediaReview.overallGrade;
    const impact = model.mediaReview.salesImpactPct;
    items.push({
      label: 'Fachpresse-Note',
      tone: g <= 2.4 ? 'good' : g <= 3.5 ? 'warn' : 'bad',
      detail: `Note ${g.toFixed(1).replace('.', ',')} (${model.mediaReview.verdictLabel}) → Nachfrageeffekt ${impact >= 0 ? `+${impact}` : impact} %`,
    });
  } else {
    items.push({
      label: 'Fachpresse-Note',
      tone: 'neutral',
      detail: 'Testbericht erscheint mit Abschluss der Entwicklung.',
    });
  }

  // 2. Price vs purchasing power
  const price = model.regionalPrices[regionId] ?? model.unitCostUsd * 1.35;
  const gdp = macro?.gdpPerCapitaUsd ?? 2400;
  const segs = body?.targetSegments ?? ['family'];
  const avgMult =
    segs.reduce((s, seg) => s + (SEGMENT_PRICE_MULT[seg] ?? 0.34), 0) /
    Math.max(1, segs.length);
  const refPrice = Math.max(380, Math.round(gdp * avgMult));
  const ratio = price / refPrice;
  items.push({
    label: 'Preis vs. Kaufkraft',
    tone: ratio <= 1.02 ? 'good' : ratio <= 1.18 ? 'warn' : 'bad',
    detail:
      ratio <= 1.02
        ? `$${Math.round(price)} liegt im Zielkorridor (Richtwert $${refPrice}).`
        : `$${Math.round(price)} liegt ${Math.round((ratio - 1) * 100)} % über dem Markt-Richtwert ($${refPrice}) — bremst Absatz.`,
  });

  // 3. Body style trend & aging
  const trendWeight = rState?.activeBodyStyleWeights[model.bodyStyleId] ?? 0.25;
  if (model.ageQuarters > 8) {
    items.push({
      label: 'Modellalter',
      tone: model.ageQuarters > 14 ? 'bad' : 'warn',
      detail: `${model.ageQuarters} Quartale am Markt — Käufer verlangen ein Facelift oder Nachfolger.`,
    });
  } else {
    items.push({
      label: 'Karosserie-Trend',
      tone: trendWeight >= 0.3 ? 'good' : trendWeight >= 0.14 ? 'neutral' : 'warn',
      detail: `${body?.name ?? model.bodyStyleId}: Marktbeliebtheit ${Math.round(trendWeight * 100)} % (Alter ${model.ageQuarters} Q).`,
    });
  }

  // 4. Compliance & dealer presence
  const comp = model.complianceByRegion[regionId];
  const dealerPct = Math.round((company.dealerPresence[regionId] ?? 0) * 100);
  if (comp?.status === 'banned') {
    items.push({
      label: 'Zulassung',
      tone: 'bad',
      detail: 'In dieser Region gesperrt — kein Verkauf möglich! Nachrüstung per Facelift nötig.',
    });
  } else if (comp?.status === 'penalized') {
    items.push({
      label: 'Steuer / Händler',
      tone: 'warn',
      detail: `Strafabgabe +$${comp.penaltyPerUnitUsd}/Fzg. · Händlernetz ${dealerPct} %.`,
    });
  } else {
    items.push({
      label: 'Händlernetz & Vertrieb',
      tone: dealerPct >= 35 ? 'good' : dealerPct >= 15 ? 'neutral' : 'warn',
      detail: `Händlerabdeckung ${dealerPct} % · ${Object.values(model.regionalSalesEnabled).filter(Boolean).length} Märkte freigeschaltet.`,
    });
  }

  // 5. Marketing campaigns & stock/production
  const activeCampaigns = (company.marketingCampaigns ?? []).filter(
    (c) =>
      c.quartersRemaining > 0 &&
      (c.modelId === model.id || (model.parentModelId && c.modelId === model.parentModelId)) &&
      (c.scope === 'global' || c.targetRegionId === regionId)
  );
  if (activeCampaigns.length > 0) {
    items.push({
      label: 'Aktive Kampagnen',
      tone: 'good',
      detail: `${activeCampaigns.length} aktive Marketingkampagne(n) steigern Nachfrage & Präsenz.`,
    });
  } else {
    items.push({
      label: 'Marketing',
      tone: 'neutral',
      detail: 'Keine laufende Modell-Kampagne (kann bei Bedarf jederzeit gestartet werden).',
    });
  }

  const totalStock = Object.values(company.regionalInventory).reduce(
    (s, rInv) => s + (rInv[model.id] ?? 0),
    0
  );
  const rootId = model.parentModelId ?? model.id;
  const hasProducingFactory = company.factories.some((f) => {
    if (f.status !== 'active' || !f.assignedModelId || f.targetProductionUnits <= 0) return false;
    const assigned = company.models.find((m) => m.id === f.assignedModelId);
    if (!assigned) return false;
    return assigned.id === model.id || (assigned.parentModelId ?? assigned.id) === rootId;
  });
  if (model.status === 'active' && !hasProducingFactory && totalStock === 0) {
    items.push({
      label: 'Lieferfähigkeit',
      tone: 'bad',
      detail: 'Kein Bestand und kein Werk zugewiesen — bitte unter „Produktion“ einplanen!',
    });
  } else {
    items.push({
      label: 'Lagerbestand',
      tone: totalStock > 0 ? 'good' : 'neutral',
      detail: `${totalStock} Fahrzeuge weltweit auf Lager.`,
    });
  }

  return items;
}
