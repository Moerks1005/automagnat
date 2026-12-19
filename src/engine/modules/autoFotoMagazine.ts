import type {
  BuyerSegment,
  EraDefinition,
  StaticGameDataset,
} from '../types/dataSchemas';
import type {
  AnnualAwardWinner,
  AnnualMagazineAwards,
  AutoFotoMagazineState,
  CompanyState,
  GameState,
  MagazineArticleEntry,
  MagazineAwardCategoryId,
  MagazineComparisonParticipant,
  MagazineComparisonTest,
  VehicleModel,
} from '../types/gameState';

const SEGMENT_LABELS: Record<BuyerSegment, string> = {
  economy: 'Klein- & Volksauto',
  family: 'Familien- & Tourenwagen',
  executive: 'Obere Mittelklasse',
  luxury: 'Oberklasse & Luxus',
  sport: 'Sportwagen',
  utility: 'Nutzfahrzeug',
};

const AWARD_LABELS: Record<MagazineAwardCategoryId, string> = {
  car_of_the_year: 'Auto des Jahres („Goldenes Objektiv“)',
  best_economy: 'Bester Klein- & Volkswirtschaftswagen',
  best_family: 'Bester Familien- & Tourenwagen',
  best_luxury: 'Beste Luxus-Limousine',
  best_sport: 'Bester Sportwagen',
  best_utility: 'Bestes Nutzfahrzeug',
  best_value: 'Preis-Leistungs-Sieger',
};

function resolveEraFromDataset(dataset: StaticGameDataset, year: number): EraDefinition {
  const exact = dataset.eras.find((e) => year >= e.startYear && year <= e.endYear);
  if (exact) return exact;
  let fallback = dataset.eras[0];
  for (const e of dataset.eras) {
    if (e.startYear <= year) fallback = e;
  }
  return fallback;
}

function getModelAvgPrice(model: VehicleModel): number {
  const enabledPrices = Object.entries(model.regionalPrices)
    .filter(([rId]) => model.regionalSalesEnabled[rId] !== false)
    .map(([, p]) => p);
  const pool = enabledPrices.length > 0 ? enabledPrices : Object.values(model.regionalPrices);
  if (pool.length === 0) return Math.round(model.unitCostUsd * 1.35);
  return Math.round(pool.reduce((s, p) => s + p, 0) / pool.length);
}

function getCompanyDisplayName(
  company: CompanyState,
  state: GameState,
  dataset: StaticGameDataset
): string {
  if (company.isPlayer) return state.companyName;
  const mfr = dataset.manufacturers.find((m) => m.id === company.id);
  return company.name ?? mfr?.shortName ?? company.id;
}

function formatGradeDe(grade: number): string {
  return grade.toFixed(1).replace('.', ',');
}

function buildArticleHeadline(
  model: VehicleModel,
  companyName: string,
  isFacelift: boolean
): string {
  const grade = model.mediaReview?.overallGrade ?? 3.0;
  if (model.mediaReview?.outlierHighlight?.startsWith('Positive')) {
    return `Überraschung auf der Teststrecke: ${model.name} überzeugt die Redaktion!`;
  }
  if (model.mediaReview?.outlierHighlight?.startsWith('Enttäuschende')) {
    return `Schwächer als erwartet: ${model.name} enttäuscht im Fahrbericht`;
  }
  if (isFacelift) {
    return grade <= 2.3
      ? `Gelungene Modellpflege: ${model.name} im erneuten Test`
      : `Facelift im Prüfstand: Reicht das Update für den ${model.name}?`;
  }
  if (grade <= 1.7) {
    return `Neuer Maßstab von ${companyName}: ${model.name} setzt sich an die Spitze`;
  }
  if (grade <= 2.4) {
    return `Stark im Einzeltest: ${model.name} zeigt kaum Schwächen`;
  }
  if (grade <= 3.3) {
    return `Im Alltagstest: Was leistet der neue ${model.name}?`;
  }
  return `Kritischer Befund: ${model.name} kämpft mit deutlichen Mängeln`;
}

export function ensureMagazineState(state: GameState): AutoFotoMagazineState {
  if (!state.magazine) {
    state.magazine = {
      articles: [],
      comparisonTests: [],
      annualAwards: [],
    };
  }
  return state.magazine;
}

export function recordMagazineArticle(
  state: GameState,
  company: CompanyState,
  model: VehicleModel,
  isFacelift: boolean,
  year: number,
  quarter: 1 | 2 | 3 | 4,
  dataset: StaticGameDataset
): MagazineArticleEntry | null {
  if (!model.mediaReview) return null;
  const magazine = ensureMagazineState(state);
  const companyName = getCompanyDisplayName(company, state, dataset);
  const era = resolveEraFromDataset(dataset, model.launchedYear ?? year);

  const entry: MagazineArticleEntry = {
    id: `art_${year}Q${quarter}_${company.id}_${model.id}_${isFacelift ? 'fl' : 'new'}`,
    year,
    quarter,
    modelId: model.id,
    modelName: model.name,
    companyId: company.id,
    companyName,
    isPlayer: company.isPlayer,
    bodyStyleId: model.bodyStyleId,
    eraThemeId: era.themeId,
    visualVariantIndex: model.visualVariantIndex,
    isFacelift,
    headline: buildArticleHeadline(model, companyName, isFacelift),
    avgPriceUsd: getModelAvgPrice(model),
    review: structuredClone(model.mediaReview),
  };

  // Deduplicate exact same id
  magazine.articles = [
    entry,
    ...magazine.articles.filter((a) => a.id !== entry.id),
  ].slice(0, 80);

  return entry;
}

function buildVerdictSnippet(
  rank: number,
  grade: number,
  avgPrice: number,
  winnerPrice: number
): string {
  const gText = formatGradeDe(grade);
  if (rank === 1) {
    return `Testsieger mit Note ${gText}: bestes Gesamtpaket in diesem Vergleich.`;
  }
  if (avgPrice < winnerPrice * 0.9) {
    return `Note ${gText} — starker Preis-Tipp gegenüber dem Testsieger.`;
  }
  if (rank === 2) {
    return `Knapp dahinter (Note ${gText}) mit solider Alltagstauglichkeit.`;
  }
  return `Note ${gText}: verliert im direkten Vergleich wertvolle Punkte.`;
}

function applyImageBonus(company: CompanyState, prestigeDelta: number, innovationDelta = 0): void {
  company.globalImage.prestige = Math.min(
    100,
    Number((company.globalImage.prestige + prestigeDelta).toFixed(2))
  );
  if (innovationDelta > 0) {
    company.globalImage.innovation = Math.min(
      100,
      Number((company.globalImage.innovation + innovationDelta).toFixed(2))
    );
  }
  for (const rImg of Object.values(company.regionalImages)) {
    rImg.prestige = Math.min(100, Number((rImg.prestige + prestigeDelta).toFixed(2)));
    if (innovationDelta > 0) {
      rImg.innovation = Math.min(100, Number((rImg.innovation + innovationDelta).toFixed(2)));
    }
  }
}

export function generateQuarterlyComparisonTests(
  state: GameState,
  year: number,
  quarter: 1 | 2 | 3 | 4,
  dataset: StaticGameDataset
): MagazineComparisonTest[] {
  const magazine = ensureMagazineState(state);
  const companies = [state.playerCompany, ...state.aiCompanies];

  interface Candidate {
    company: CompanyState;
    model: VehicleModel;
    segment: BuyerSegment;
    avgPrice: number;
  }

  const bySegment = new Map<BuyerSegment, Candidate[]>();
  for (const company of companies) {
    for (const model of company.models) {
      if (model.status !== 'active' || !model.mediaReview) continue;
      const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
      const seg: BuyerSegment = body?.targetSegments[0] ?? 'family';
      const list = bySegment.get(seg) ?? [];
      list.push({
        company,
        model,
        segment: seg,
        avgPrice: getModelAvgPrice(model),
      });
      bySegment.set(seg, list);
    }
  }

  const eligibleSegments = (Array.from(bySegment.entries()) as Array<[BuyerSegment, Candidate[]]>)
    .filter(([, list]) => list.length >= 2)
    .sort(([segA, listA], [segB, listB]) => {
      const aHasPlayer = listA.some((c) => c.company.isPlayer) ? 1 : 0;
      const bHasPlayer = listB.some((c) => c.company.isPlayer) ? 1 : 0;
      if (aHasPlayer !== bHasPlayer) return bHasPlayer - aHasPlayer;
      if (listA.length !== listB.length) return listB.length - listA.length;
      return segA.localeCompare(segB);
    });

  if (eligibleSegments.length === 0) return [];

  // Rotate slightly by quarter so different segments get spotlighted
  const created: MagazineComparisonTest[] = [];
  const primaryIdx = quarter % eligibleSegments.length;
  const chosenSegments: Array<[BuyerSegment, Candidate[]]> = [];

  // Always include a player-model segment first if available
  const firstPlayerSeg = eligibleSegments.find(([, list]) =>
    list.some((c) => c.company.isPlayer)
  );
  if (firstPlayerSeg) {
    chosenSegments.push(firstPlayerSeg);
    const otherSeg = eligibleSegments.find(([seg]) => seg !== firstPlayerSeg[0]);
    if (otherSeg) chosenSegments.push(otherSeg);
  } else {
    chosenSegments.push(eligibleSegments[primaryIdx]);
    if (eligibleSegments.length > 1) {
      chosenSegments.push(eligibleSegments[(primaryIdx + 1) % eligibleSegments.length]);
    }
  }

  for (const [segment, candidates] of chosenSegments.slice(0, 2)) {
    const sorted = [...candidates].sort((a, b) => {
      const ga = a.model.mediaReview?.overallGrade ?? 6;
      const gb = b.model.mediaReview?.overallGrade ?? 6;
      if (ga !== gb) return ga - gb;
      return (b.model.lastQuarterUnitsSold ?? 0) - (a.model.lastQuarterUnitsSold ?? 0);
    });

    // Build lineup of up to 4 cars, prioritizing 1 player car + diverse rivals
    const selected: Candidate[] = [];
    const playerCar = sorted.find((c) => c.company.isPlayer);
    if (playerCar) selected.push(playerCar);

    const usedCompanies = new Set(selected.map((s) => s.company.id));
    for (const cand of sorted) {
      if (selected.length >= 4) break;
      if (selected.some((s) => s.model.id === cand.model.id && s.company.id === cand.company.id)) {
        continue;
      }
      if (!usedCompanies.has(cand.company.id)) {
        selected.push(cand);
        usedCompanies.add(cand.company.id);
      }
    }
    for (const cand of sorted) {
      if (selected.length >= 4) break;
      if (selected.some((s) => s.model.id === cand.model.id && s.company.id === cand.company.id)) {
        continue;
      }
      selected.push(cand);
    }

    if (selected.length < 2) continue;

    selected.sort((a, b) => {
      const ga = a.model.mediaReview?.overallGrade ?? 6;
      const gb = b.model.mediaReview?.overallGrade ?? 6;
      if (ga !== gb) return ga - gb;
      return a.model.id.localeCompare(b.model.id);
    });

    const winner = selected[0];
    const winnerName = winner.model.name;
    const winnerCompanyName = getCompanyDisplayName(winner.company, state, dataset);

    const participants: MagazineComparisonParticipant[] = selected.map((c, idx) => {
      const era = resolveEraFromDataset(dataset, c.model.launchedYear ?? year);
      const rev = c.model.mediaReview!;
      return {
        modelId: c.model.id,
        modelName: c.model.name,
        companyId: c.company.id,
        companyName: getCompanyDisplayName(c.company, state, dataset),
        isPlayer: c.company.isPlayer,
        bodyStyleId: c.model.bodyStyleId,
        eraThemeId: era.themeId,
        visualVariantIndex: c.model.visualVariantIndex,
        avgPriceUsd: c.avgPrice,
        rank: idx + 1,
        overallGrade: rev.overallGrade,
        subGrades: { ...rev.subGrades },
        verdictSnippet: buildVerdictSnippet(
          idx + 1,
          rev.overallGrade,
          c.avgPrice,
          winner.avgPrice
        ),
      };
    });

    // Small reputation boost for winning a comparison test
    applyImageBonus(winner.company, 0.8, 0.4);

    const compTest: MagazineComparisonTest = {
      id: `cmp_${year}Q${quarter}_${segment}`,
      year,
      quarter,
      title: `Großer Vergleichstest ${SEGMENT_LABELS[segment]} (${year} Q${quarter})`,
      segment,
      introText: `Die Auto-Foto-Testredaktion schickt ${participants.length} aktuelle Vertreter der Klasse „${SEGMENT_LABELS[segment]}“ auf eine anspruchsvolle Vergleichsfahrt über Landstraße, Kopfsteinpflaster und Steigungen.`,
      winnerSummary: `Testsieger wird der ${winnerName} von ${winnerCompanyName} mit Note ${formatGradeDe(
        winner.model.mediaReview!.overallGrade
      )}.`,
      participants,
    };

    created.push(compTest);
  }

  if (created.length > 0) {
    const newIds = new Set(created.map((c) => c.id));
    magazine.comparisonTests = [
      ...created,
      ...magazine.comparisonTests.filter((c) => !newIds.has(c.id)),
    ].slice(0, 40);
  }

  return created;
}

export function generateAnnualMagazineAwards(
  state: GameState,
  year: number,
  dataset: StaticGameDataset
): AnnualMagazineAwards {
  const magazine = ensureMagazineState(state);
  const companies = [state.playerCompany, ...state.aiCompanies];

  interface Entry {
    company: CompanyState;
    model: VehicleModel;
    segment: BuyerSegment;
    yearUnits: number;
    avgPrice: number;
    overallGrade: number;
    valueGrade: number;
  }

  const pool: Entry[] = [];
  for (const company of companies) {
    for (const model of company.models) {
      if (model.status === 'in_rd' || !model.mediaReview) continue;
      if (model.status === 'discontinued' && (model.currentYearUnitsSold ?? 0) <= 0) continue;
      const body = dataset.bodyStyles.find((b) => b.id === model.bodyStyleId);
      const segment: BuyerSegment = body?.targetSegments[0] ?? 'family';
      pool.push({
        company,
        model,
        segment,
        yearUnits: model.currentYearUnitsSold ?? model.lastQuarterUnitsSold ?? 0,
        avgPrice: getModelAvgPrice(model),
        overallGrade: model.mediaReview.overallGrade,
        valueGrade: model.mediaReview.subGrades.valueForMoney,
      });
    }
  }

  const sortBestOverall = (a: Entry, b: Entry) => {
    if (a.overallGrade !== b.overallGrade) return a.overallGrade - b.overallGrade;
    if (b.yearUnits !== a.yearUnits) return b.yearUnits - a.yearUnits;
    return b.model.safetyStars - a.model.safetyStars;
  };

  const toWinner = (
    categoryId: MagazineAwardCategoryId,
    entry: Entry,
    laudatio: string
  ): AnnualAwardWinner => {
    const era = resolveEraFromDataset(dataset, entry.model.launchedYear ?? year);
    return {
      categoryId,
      categoryLabel: AWARD_LABELS[categoryId],
      modelId: entry.model.id,
      modelName: entry.model.name,
      companyId: entry.company.id,
      companyName: getCompanyDisplayName(entry.company, state, dataset),
      isPlayer: entry.company.isPlayer,
      bodyStyleId: entry.model.bodyStyleId,
      eraThemeId: era.themeId,
      visualVariantIndex: entry.model.visualVariantIndex,
      overallGrade: entry.overallGrade,
      yearUnitsSold: entry.yearUnits,
      avgPriceUsd: entry.avgPrice,
      laudatio,
    };
  };

  const winners: AnnualAwardWinner[] = [];

  if (pool.length > 0) {
    const sortedAll = [...pool].sort(sortBestOverall);
    const coty = sortedAll[0];
    applyImageBonus(coty.company, 3.0, 2.0);
    winners.push(
      toWinner(
        'car_of_the_year',
        coty,
        `Mit einer Jahresbestnote von ${formatGradeDe(coty.overallGrade)} setzt sich der ${coty.model.name} gegen alle Wettbewerber durch und gewinnt das Goldene Objektiv ${year}.`
      )
    );

    const segMap: Array<[BuyerSegment, MagazineAwardCategoryId]> = [
      ['economy', 'best_economy'],
      ['family', 'best_family'],
      ['luxury', 'best_luxury'],
      ['sport', 'best_sport'],
      ['utility', 'best_utility'],
    ];
    for (const [seg, catId] of segMap) {
      const segPool = pool
        .filter((e) => e.segment === seg)
        .sort(sortBestOverall);
      if (segPool.length > 0) {
        const w = segPool[0];
        applyImageBonus(w.company, 1.4, 0.6);
        winners.push(
          toWinner(
            catId,
            w,
            `Klassensieger im Segment „${SEGMENT_LABELS[seg]}“ mit Note ${formatGradeDe(w.overallGrade)} und ${w.yearUnits} verkauften Einheiten im Jahr ${year}.`
          )
        );
      }
    }

    const sortedValue = [...pool].sort((a, b) => {
      if (a.valueGrade !== b.valueGrade) return a.valueGrade - b.valueGrade;
      return sortBestOverall(a, b);
    });
    const bestVal = sortedValue[0];
    winners.push(
      toWinner(
        'best_value',
        bestVal,
        `Unübertroffene Preis-Leistungs-Teilnote ${formatGradeDe(bestVal.valueGrade)} bei einem Durchschnittspreis von $${bestVal.avgPrice.toLocaleString('en-US')}.`
      )
    );
  }

  const cotyWinner = winners.find((w) => w.categoryId === 'car_of_the_year');
  const awards: AnnualMagazineAwards = {
    year,
    editorialSummary: cotyWinner
      ? `Die Auto-Foto-Jury kürt ${cotyWinner.modelName} (${cotyWinner.companyName}) zum Auto des Jahres ${year}. Insgesamt wurden ${winners.length} Auszeichnungen in den wichtigsten Klassen vergeben.`
      : `Im Jahr ${year} lagen nicht genügend getestete Serienfahrzeuge für die Preisverleihung vor.`,
    winners,
  };

  magazine.annualAwards = [
    awards,
    ...magazine.annualAwards.filter((a) => a.year !== year),
  ].sort((a, b) => b.year - a.year);

  return awards;
}

export function createInitialMagazineState(
  state: GameState,
  dataset: StaticGameDataset
): AutoFotoMagazineState {
  state.magazine = {
    articles: [],
    comparisonTests: [],
    annualAwards: [],
  };

  for (const ai of state.aiCompanies) {
    for (const model of ai.models) {
      if (model.mediaReview) {
        recordMagazineArticle(
          state,
          ai,
          model,
          false,
          state.date.year,
          state.date.quarter,
          dataset
        );
      }
    }
  }

  generateQuarterlyComparisonTests(
    state,
    state.date.year,
    state.date.quarter,
    dataset
  );

  return state.magazine;
}
