import {
  EXTRA_FEATURE_MAP,
  PAINT_FINISH_META,
  TUNING_FOCUS_META,
} from '../../data/extraFeatures';
import { computeCompanyCapabilities } from './skillsWorkforce';
import { nextRandom, randomChance, randomRange } from '../prng';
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
  GradeRange,
  MediaReview,
  MediaReviewEstimate,
  MediaReviewSubGrades,
  MediaReviewSubGradeRanges,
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

const SUBGRADE_LABELS: Record<keyof MediaReviewSubGrades, string> = {
  powertrain: 'Antrieb & Fahrleistung',
  comfortStyle: 'Komfort & Design',
  quality: 'Material & Verarbeitung',
  safetyTech: 'Sicherheit & Technik',
  valueForMoney: 'Preis-Leistungs-Verhältnis',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function hashStringToSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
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

export function getAutoFotoTagline(year: number): string {
  if (year < 1914) return 'Illustrirte Zeitschrift für Automobilismus & Technik';
  if (year < 1929) return 'Das große Fachmagazin für Test, Wirtschaft & Motorsport';
  return 'Moderne Automobil-Rundschau · Testberichte & Jahrespreise';
}

export const AUTO_FOTO_PUBLICATION_NAME = 'Auto Foto';

export interface MediaReviewContext {
  year: number;
  quarter: 1 | 2 | 3 | 4;
  era: EraDefinition;
  homeMacro?: RegionMacroAnchor;
  dataset: StaticGameDataset;
  isPreview?: boolean;
}

interface BaselineMediaComputation {
  subGrades: MediaReviewSubGrades;
  weights: Record<keyof MediaReviewSubGrades, number>;
  body: BodyStyleDefinition | undefined;
  primarySegment: BuyerSegment;
  materialQuality: number;
  workmanshipQuality: number;
  tuningFocus: NonNullable<VehicleModel['tuningFocus']>;
  paintFinish: NonNullable<VehicleModel['paintFinish']>;
  standardExtras: NonNullable<VehicleModel['extraFeatures']>;
  optionalExtras: NonNullable<VehicleModel['extraFeatures']>;
  isBodyObsolete: boolean;
  homeCompliance: VehicleModel['complianceByRegion'][string] | undefined;
  priceRatioRef: number;
  priceRatioFair: number;
}

function computeBaselineMediaScores(
  model: VehicleModel,
  company: CompanyState,
  ctx: MediaReviewContext
): BaselineMediaComputation {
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

  const comfortStyleScore =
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

  return {
    subGrades,
    weights,
    body,
    primarySegment,
    materialQuality,
    workmanshipQuality,
    tuningFocus,
    paintFinish,
    standardExtras,
    optionalExtras,
    isBodyObsolete,
    homeCompliance,
    priceRatioRef,
    priceRatioFair,
  };
}

function buildRange(baseGrade: number, offset: number, halfWidth: number): GradeRange {
  const center = clamp(baseGrade + offset, 1.0, 6.0);
  const min = clamp(round1(center - halfWidth), 1.0, 5.9);
  const max = clamp(round1(Math.max(min + 0.1, center + halfWidth)), 1.1, 6.0);
  return { min, max };
}

function computeConfidenceLabel(halfWidth: number): MediaReviewEstimate['confidenceLabel'] {
  if (halfWidth <= 0.28) return 'Sehr hoch';
  if (halfWidth <= 0.4) return 'Hoch';
  if (halfWidth <= 0.54) return 'Mittel';
  return 'Gering';
}

export function estimateModelMediaReviewRange(
  model: VehicleModel,
  company: CompanyState,
  ctx: MediaReviewContext
): MediaReviewEstimate {
  const base = computeBaselineMediaScores(model, company, ctx);
  const caps = computeCompanyCapabilities(company, ctx.era, ctx.year);
  const halfWidth = caps.reviewRangeHalfWidth;

  const specSig = [
    model.bodyStyleId,
    model.engineId,
    model.transmissionId,
    model.chassisId,
    model.interiorLevel,
    model.bodyMaterial,
    Math.round(model.qaLevel * 100),
    model.cutCornersActive ? 1 : 0,
    Math.round(base.materialQuality),
    Math.round(base.workmanshipQuality),
    base.tuningFocus,
    base.paintFinish,
    Math.round(model.regionalPrices[company.homeRegionId] ?? model.unitCostUsd * 1.35),
    model.subsystemTechIds.length,
    model.supplierKitIds.length,
    (model.extraFeatures ?? []).length,
  ].join('|');

  let offsetRng = hashStringToSeed(specSig);
  const nextOffset = () => {
    const r = randomRange(offsetRng, -0.14, 0.14);
    offsetRng = r.nextState;
    return r.value;
  };

  const subGradeRanges: MediaReviewSubGradeRanges = {
    powertrain: buildRange(base.subGrades.powertrain, nextOffset(), halfWidth),
    comfortStyle: buildRange(base.subGrades.comfortStyle, nextOffset(), halfWidth),
    quality: buildRange(
      base.subGrades.quality,
      nextOffset(),
      model.cutCornersActive ? clamp(halfWidth + 0.15, 0.3, 0.85) : halfWidth
    ),
    safetyTech: buildRange(base.subGrades.safetyTech, nextOffset(), halfWidth),
    valueForMoney: buildRange(base.subGrades.valueForMoney, nextOffset(), clamp(halfWidth * 0.9, 0.2, 0.65)),
  };

  const keys = Object.keys(base.weights) as Array<keyof MediaReviewSubGrades>;
  const weightedMin = keys.reduce((s, k) => s + subGradeRanges[k].min * base.weights[k], 0);
  const weightedMax = keys.reduce((s, k) => s + subGradeRanges[k].max * base.weights[k], 0);

  // Overall range is slightly tighter than the extreme sum of sub-grade edges, realistic for combined tests
  const mid = (weightedMin + weightedMax) / 2;
  const overallHalf = Math.max(0.2, ((weightedMax - weightedMin) / 2) * 0.82);
  const overallRange: GradeRange = {
    min: clamp(round1(mid - overallHalf), 1.0, 5.9),
    max: clamp(round1(Math.max(mid - overallHalf + 0.2, mid + overallHalf)), 1.2, 6.0),
  };

  const effectiveOutlierChance = model.cutCornersActive
    ? clamp(caps.outlierChance + 0.08, 0.12, 0.32)
    : caps.outlierChance;

  return {
    overallRange,
    subGradeRanges,
    confidenceLabel: computeConfidenceLabel(halfWidth),
    outlierChancePct: Math.round(effectiveOutlierChance * 100),
    publicationName: AUTO_FOTO_PUBLICATION_NAME,
  };
}

function finalizeReviewTexts(
  model: VehicleModel,
  base: BaselineMediaComputation,
  subGrades: MediaReviewSubGrades,
  overallGrade: number,
  outlierNotes: string[],
  ctx: MediaReviewContext,
  estimatedRange: GradeRange
): MediaReview {
  const verdictLabel = getGradeVerdictLabel(overallGrade);
  const salesImpactPct = Math.round((Math.exp((3.0 - overallGrade) * 0.28) - 1) * 100);

  const pros: string[] = [];
  const cons: string[] = [];

  if (base.materialQuality >= 68 || base.workmanshipQuality >= 68) {
    pros.push('Hochwertige Materialanmutung und saubere Verarbeitungsqualität');
  }
  if (model.qaLevel >= 1.1) {
    pros.push('Gründliche Endabnahme sorgt für hohes Vertrauen im Alltag');
  }
  if (base.standardExtras.length >= 2) {
    pros.push(`Umfangreiche Serienausstattung ab Werk (${base.standardExtras.length} kostenlose Extras)`);
  } else if (base.optionalExtras.length >= 2) {
    pros.push(`Attraktive Aufpreisliste (${base.optionalExtras.length} Wunsch-Extras wählbar)`);
  }
  if (base.paintFinish === 'coachbuilt_gloss' || base.paintFinish === 'two_tone_lacquer') {
    pros.push(`Repräsentatives Finish (${PAINT_FINISH_META[base.paintFinish].label})`);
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
  if (base.tuningFocus !== 'balanced' && pros.length < 3) {
    pros.push(`Klare Charakterabstimmung: ${TUNING_FOCUS_META[base.tuningFocus].label}`);
  }
  if (pros.length === 0) {
    if (subGrades.quality <= 3.2) {
      pros.push('Solide Alltagstauglichkeit ohne grobe Schwächen');
    } else {
      pros.push('Zweckmäßige Grundkonstruktion für Einsteiger');
    }
  }

  if (model.cutCornersActive) {
    cons.push('Spar-Risiko spürbar: dünne Materialreserven und erhöhte Pannenanfälligkeit');
  }
  if (base.materialQuality < 40 || base.workmanshipQuality < 40) {
    cons.push('Sparsame Material- oder Verarbeitungsqualität mit Klappergeräuschen');
  }
  if (model.qaLevel < 0.85) {
    cons.push('Schwache Qualitätskontrolle birgt Rückrufrisiken');
  }
  if (base.priceRatioRef > 1.12 || base.priceRatioFair > 1.18) {
    cons.push('Für das Gebotene und die regionale Kaufkraft spürbar zu teuer');
  }
  if (base.homeCompliance?.status === 'banned') {
    cons.push('Verfehlt gesetzliche Zulassungsnormen im Heimatmarkt');
  } else if (base.homeCompliance?.status === 'penalized') {
    cons.push('Hohe Abgabe belastet den Endkundenpreis');
  }
  if (base.isBodyObsolete) {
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

  let outlierHighlight: string | undefined;
  if (overallGrade < estimatedRange.min) {
    outlierHighlight = `Positive Test-Überraschung: Note ${overallGrade.toFixed(1).replace('.', ',')} übertrifft die Vorab-Prognose (${estimatedRange.min.toFixed(1).replace('.', ',')}–${estimatedRange.max.toFixed(1).replace('.', ',')}).`;
  } else if (overallGrade > estimatedRange.max) {
    outlierHighlight = `Enttäuschende Abweichung: Note ${overallGrade.toFixed(1).replace('.', ',')} fällt schlechter als prognostiziert (${estimatedRange.min.toFixed(1).replace('.', ',')}–${estimatedRange.max.toFixed(1).replace('.', ',')}) aus.`;
  } else if (outlierNotes.length > 0) {
    outlierHighlight = `Ausreißer im Einzelkriterium: ${outlierNotes[0]}`;
  }

  const gradeText = overallGrade.toFixed(1).replace('.', ',');
  const bodyLabel = base.body?.name ?? model.bodyStyleId;
  const summary =
    overallGrade <= 2.2
      ? `Die Auto-Foto-Redaktion vergibt für den ${model.name} (${bodyLabel}) die starke Note ${gradeText} („${verdictLabel}“). ${pros[0]} überzeugt die Tester auf ganzer Linie.`
      : overallGrade <= 3.4
        ? `Im Auto-Foto-Test erzielt der ${model.name} (${bodyLabel}) die ordentliche Note ${gradeText} („${verdictLabel}“). Positiv fällt ${pros[0].toLowerCase()} auf${cons[0] ? `, während „${cons[0]}“ Punkte kostet` : ''}.`
        : `Der ${model.name} (${bodyLabel}) enttäuscht im Auto-Foto-Testbericht mit Note ${gradeText} („${verdictLabel}“). Hauptkritikpunkt: ${cons[0] ?? 'schwaches Gesamtpaket im Vergleich zur Konkurrenz'}.`;

  return {
    overallGrade,
    verdictLabel,
    publicationName: AUTO_FOTO_PUBLICATION_NAME,
    reviewedYear: ctx.year,
    reviewedQuarter: ctx.quarter,
    subGrades,
    estimatedRange,
    outlierHighlight,
    summary,
    pros: pros.slice(0, 3),
    cons: cons.slice(0, 3),
    salesImpactPct,
  };
}

export function evaluateModelMediaReviewWithRng(
  model: VehicleModel,
  company: CompanyState,
  ctx: MediaReviewContext,
  initialPrngState: number
): { review: MediaReview; nextPrngState: number } {
  const base = computeBaselineMediaScores(model, company, ctx);
  const estimate = estimateModelMediaReviewRange(model, company, ctx);
  const caps = computeCompanyCapabilities(company, ctx.era, ctx.year);

  let rng = initialPrngState >>> 0;
  const outlierNotes: string[] = [];
  const realizedSubGrades: MediaReviewSubGrades = { ...base.subGrades };

  const keys = Object.keys(base.subGrades) as Array<keyof MediaReviewSubGrades>;
  for (const key of keys) {
    const range = estimate.subGradeRanges[key];
    const outlierProb = model.cutCornersActive
      ? clamp(caps.outlierChance + (key === 'quality' ? 0.16 : 0.06), 0.1, 0.42)
      : caps.outlierChance;

    const rollOutlier = randomChance(rng, outlierProb);
    rng = rollOutlier.nextState;

    if (rollOutlier.hit) {
      const positiveBias = model.cutCornersActive && key === 'quality'
        ? 0.1
        : caps.positiveOutlierBias;
      const rollDir = randomChance(rng, positiveBias);
      rng = rollDir.nextState;

      if (rollDir.hit && range.min > 1.0) {
        const deltaRoll = randomRange(rng, 0.3, 0.8);
        rng = deltaRoll.nextState;
        const val = clamp(round1(range.min - deltaRoll.value), 1.0, 6.0);
        realizedSubGrades[key] = val;
        if (val < range.min) {
          outlierNotes.push(
            `${SUBGRADE_LABELS[key]} besser als geschätzt (${val.toFixed(1).replace('.', ',')} statt ${range.min.toFixed(1).replace('.', ',')}–${range.max.toFixed(1).replace('.', ',')})`
          );
        }
      } else if (range.max < 6.0) {
        const deltaRoll = randomRange(rng, 0.35, 0.95);
        rng = deltaRoll.nextState;
        const val = clamp(round1(range.max + deltaRoll.value), 1.0, 6.0);
        realizedSubGrades[key] = val;
        if (val > range.max) {
          outlierNotes.push(
            `${SUBGRADE_LABELS[key]} schlechter als geschätzt (${val.toFixed(1).replace('.', ',')} statt ${range.min.toFixed(1).replace('.', ',')}–${range.max.toFixed(1).replace('.', ',')})`
          );
        }
      }
    } else {
      // Bell-like draw inside the estimated range (avg of 2 uniform draws)
      const u1 = nextRandom(rng);
      rng = u1.nextState;
      const u2 = nextRandom(rng);
      rng = u2.nextState;
      const t = (u1.value + u2.value) / 2;
      const insideVal = range.min + t * (range.max - range.min);
      realizedSubGrades[key] = clamp(round1(insideVal), range.min, range.max);
    }
  }

  const weightedOverall =
    realizedSubGrades.powertrain * base.weights.powertrain +
    realizedSubGrades.comfortStyle * base.weights.comfortStyle +
    realizedSubGrades.quality * base.weights.quality +
    realizedSubGrades.safetyTech * base.weights.safetyTech +
    realizedSubGrades.valueForMoney * base.weights.valueForMoney;

  const overallGrade = clamp(round1(weightedOverall), 1.0, 6.0);
  const review = finalizeReviewTexts(
    model,
    base,
    realizedSubGrades,
    overallGrade,
    outlierNotes,
    ctx,
    estimate.overallRange
  );

  return { review, nextPrngState: rng };
}

export function evaluateModelMediaReview(
  model: VehicleModel,
  company: CompanyState,
  ctx: MediaReviewContext
): MediaReview {
  const seed = hashStringToSeed(`${company.id}:${model.id}:${ctx.year}:Q${ctx.quarter}`);
  return evaluateModelMediaReviewWithRng(model, company, ctx, seed).review;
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

  if (model.mediaReview) {
    const g = model.mediaReview.overallGrade;
    const impact = model.mediaReview.salesImpactPct;
    items.push({
      label: 'Auto-Foto-Testnote',
      tone: g <= 2.4 ? 'good' : g <= 3.5 ? 'warn' : 'bad',
      detail: `Note ${g.toFixed(1).replace('.', ',')} (${model.mediaReview.verdictLabel}) → Nachfrageeffekt ${impact >= 0 ? `+${impact}` : impact} %`,
    });
  } else {
    items.push({
      label: 'Auto-Foto-Testnote',
      tone: 'neutral',
      detail: 'Testbericht erscheint mit Abschluss der Entwicklung im Magazin Auto Foto.',
    });
  }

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

  const trendWeight = rState?.activeBodyStyleWeights[model.bodyStyleId] ?? 0.25;
  if (model.ageQuarters > 8) {
    items.push({
      label: 'Modellalter',
      tone: model.ageQuarters > 14 ? 'bad' : 'warn',
      detail: `${model.ageQuarters} Quartale am Markt — Käufer erwarten eine Überarbeitung oder einen Nachfolger.`,
    });
  } else {
    items.push({
      label: 'Karosserie-Trend',
      tone: trendWeight >= 0.3 ? 'good' : trendWeight >= 0.14 ? 'neutral' : 'warn',
      detail: `${body?.name ?? model.bodyStyleId}: Marktbeliebtheit ${Math.round(trendWeight * 100)} % (Alter ${model.ageQuarters} Q).`,
    });
  }

  const comp = model.complianceByRegion[regionId];
  const dealerPct = Math.round((company.dealerPresence[regionId] ?? 0) * 100);
  if (comp?.status === 'banned') {
    items.push({
      label: 'Zulassung',
      tone: 'bad',
      detail: 'In dieser Region gesperrt — kein Verkauf möglich! das Modell muss überarbeitet werden.',
    });
  } else if (comp?.status === 'penalized') {
    items.push({
      label: 'Steuer / Händler',
      tone: 'warn',
      detail: `Strafabgabe +$${comp.penaltyPerUnitUsd} pro Auto · Händlernetz ${dealerPct} %.`,
    });
  } else {
    items.push({
      label: 'Händlernetz & Vertrieb',
      tone: dealerPct >= 35 ? 'good' : dealerPct >= 15 ? 'neutral' : 'warn',
      detail: `Händlerabdeckung ${dealerPct} % · ${Object.values(model.regionalSalesEnabled).filter(Boolean).length} Märkte freigeschaltet.`,
    });
  }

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
