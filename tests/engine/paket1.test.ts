import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { FACTORY_TIERS } from '../../src/engine/factoryTiers';
import { PLAYER_STARTING_CASH, createInitialGameState } from '../../src/engine/initGame';
import { computeFoundingQuarterIndex } from '../../src/engine/modules/ai';
import { computeAvailableCreditUsd } from '../../src/engine/modules/finance';
import { forecastModelSales } from '../../src/engine/modules/forecast';
import { computeFairValuePriceUsd } from '../../src/engine/modules/carValue';
import {
  computePatentLicenseFeeUsd,
  getMissingPrerequisites,
} from '../../src/engine/modules/patents';
import { normalizeGameState } from '../../src/engine/normalizeState';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { GameState } from '../../src/engine/types/gameState';

function newGame(seed = 5): GameState {
  return createInitialGameState(
    { companyName: 'Prüfwerke', homeRegionId: 'central_europe', difficulty: 'realistic', seed },
    STATIC_DATASET
  );
}

/** Gives the player a rival's car that is ready to sell in the home market */
function withSellableModel(priceFactor = 1): GameState {
  let state = newGame();
  // A few quarters let the rival cars and markets settle
  state = stepQuarter(state, [], STATIC_DATASET).nextState;
  const player = state.playerCompany;
  const template = state.aiCompanies
    .flatMap((c) => c.models.map((m) => ({ m, c })))
    .find(({ m, c }) => m.status === 'active' && c.homeRegionId === player.homeRegionId);
  if (!template) throw new Error('Kein KI-Modell gefunden');
  const model = structuredClone(template.m);
  model.id = 'mdl_player';
  model.name = 'Prüfwagen';
  player.components.push(...structuredClone(template.c.components));
  const price = Math.round(
    computeFairValuePriceUsd(player, model, player.homeRegionId, state, STATIC_DATASET) * priceFactor
  );
  for (const region of STATIC_DATASET.regions) {
    model.regionalPrices[region.id] = price;
    model.regionalSalesEnabled[region.id] = region.id === player.homeRegionId;
  }
  player.models = [model];
  return state;
}

describe('Neue Automarken im Spielverlauf', () => {
  it('founds brands around their dated year, spread by the seed, and reports them', () => {
    const late = STATIC_DATASET.manufacturers.filter((m) => m.foundedYear > 1900);
    expect(late.length).toBeGreaterThan(30);
    for (const mfr of late) {
      for (const seed of [1, 2, 3]) {
        const idx = computeFoundingQuarterIndex(mfr, seed);
        const start = (mfr.foundedYear - 1900) * 4 + ((mfr.foundedQuarter ?? 1) - 1);
        expect(idx).toBeGreaterThanOrEqual(start);
        expect(idx).toBeLessThanOrEqual(start + 2);
      }
    }

    let state = newGame();
    const before = new Set(state.aiCompanies.map((c) => c.id));
    const founded: string[] = [];
    for (let q = 0; q < 24; q++) {
      const res = stepQuarter(state, [], STATIC_DATASET);
      state = res.nextState;
      founded.push(
        ...(res.report.brandNews ?? []).filter((n) => n.kind === 'founded').map((n) => n.companyId)
      );
    }
    expect(founded.length).toBeGreaterThan(5);
    expect(new Set(founded).size).toBe(founded.length);
    expect(founded.some((id) => before.has(id))).toBe(false);
    for (const id of founded) expect(state.aiCompanies.some((c) => c.id === id)).toBe(true);
  });

  it('uses no real car brand or supplier names', () => {
    const real =
      /\b(benz|daimler|mercedes|ford|cadillac|renault|peugeot|fiat|opel|austin|rolls|royce|packard|škoda|skoda|laurin|klement|dodge|citro[eë]n|chrysler|general motors|buick|chevrolet|oldsmobile|bmw|audi|horch|dkw|wanderer|auto union|adler|nag|steyr|tatra|volvo|toyota|nissan|datsun|honda|jaguar|bentley|morris|lancia|alfa|bugatti|hispano|studebaker|nash|hudson|maxwell|bosch|continental|michelin|delco|budd|lucas|bendix|borg)\b/i;
    const names = [
      ...STATIC_DATASET.manufacturers.flatMap((m) => [
        m.defaultName,
        m.shortName,
        m.foundingStory ?? '',
        m.mergerRule?.resultingName ?? '',
      ]),
      ...STATIC_DATASET.suppliers.map((s) => s.defaultName),
    ];
    expect(names.filter((n) => real.test(n))).toEqual([]);
  });

  it('renames brands of older saves and lets missing brands arrive gradually', () => {
    let state = newGame();
    state.date = { ...state.date, year: 1925, quarter: 1, totalQuartersElapsed: 100 };
    state.aiCompanies[0].name = 'Benz & Cie.';
    state.aiCompanies[0].models[0].name = 'BENZ Grand 1900';
    state = normalizeGameState(state, STATIC_DATASET);
    expect(state.aiCompanies[0].models[0].name).toBe('BEHR Grand 1900');
    expect(state.aiCompanies[0].name).toBe(
      STATIC_DATASET.manufacturers.find((m) => m.id === state.aiCompanies[0].id)?.defaultName
    );
    const { report } = stepQuarter(state, [], STATIC_DATASET);
    expect((report.brandNews ?? []).filter((n) => n.kind === 'founded')).toHaveLength(3);
  });
});

describe('Prüfungen vor Ausgaben', () => {
  it('rejects plants the company cannot pay and names the reason', () => {
    const state = newGame();
    state.playerCompany.cashUsd = FACTORY_TIERS.workshop.buildCostUsd - 1;
    const { nextState, report } = stepQuarter(
      state,
      [
        {
          type: 'buildFactory',
          payload: { name: 'Werk 2', regionId: 'central_europe', tier: 'workshop' },
        },
      ],
      STATIC_DATASET
    );
    expect(nextState.playerCompany.factories).toHaveLength(1);
    expect(report.rejectedCommands).toHaveLength(1);
  });

  it('limits loans to the credit line', () => {
    const state = newGame();
    const available = computeAvailableCreditUsd(state.playerCompany);
    expect(available).toBeGreaterThan(20000);
    expect(available).toBeLessThan(PLAYER_STARTING_CASH.realistic * 3);
    const { nextState, report } = stepQuarter(
      state,
      [
        {
          type: 'takeLoan',
          payload: { loanType: 'bank_loan', principalUsd: 5_000_000, termQuarters: 20 },
        },
      ],
      STATIC_DATASET
    );
    const debt = nextState.playerCompany.loans.reduce((s, l) => s + l.principalUsd, 0);
    expect(debt).toBeLessThanOrEqual(available);
    expect(report.rejectedCommands?.length).toBe(1);
  });

  it('asks a fee and the prerequisites for a patent licence', () => {
    const state = newGame();
    const player = state.playerCompany;
    const tech = STATIC_DATASET.technologies.find((t) => t.prerequisites.length > 0);
    if (!tech) throw new Error('Keine Technik mit Voraussetzung');
    expect(computePatentLicenseFeeUsd(tech)).toBeGreaterThanOrEqual(500);
    expect(
      getMissingPrerequisites(tech, player.unlockedTechIds, STATIC_DATASET)
    ).toHaveLength(tech.prerequisites.length);
    const { nextState } = stepQuarter(
      state,
      [{ type: 'licensePatent', payload: { techId: tech.id } }],
      STATIC_DATASET
    );
    expect(nextState.playerCompany.unlockedTechIds).not.toContain(tech.id);
  });
});

describe('Verkaufsgründe und Absatzvorschau', () => {
  const run = (state: GameState) => {
    const { report } = stepQuarter(state, [], STATIC_DATASET);
    const region = report.modelSummaries[0].diagnostics?.regions.find(
      (r) => r.regionId === state.playerCompany.homeRegionId
    );
    if (!region) throw new Error('Keine Diagnose');
    return region;
  };

  it('names empty stock, busy dealers and missing demand as the bottleneck', () => {
    const empty = withSellableModel();
    expect(run(empty).bottleneck).toBe('stock');

    const busy = withSellableModel(0.5);
    const dealerships = busy.playerCompany.regionalDealerships!;
    dealerships.central_europe = {
      ...dealerships.central_europe,
      tier: 'capitals',
    };
    busy.playerCompany.regionalInventory.central_europe = { mdl_player: 5000 };
    busy.playerCompany.regionalBrandAwareness = Object.fromEntries(
      STATIC_DATASET.regions.map((r) => [r.id, 100])
    );
    const busyRegion = run(busy);
    expect(busyRegion.soldUnits).toBe(busyRegion.dealerCapacity);
    expect(busyRegion.bottleneck).toBe('dealers');

    const pricey = withSellableModel(4);
    pricey.playerCompany.regionalInventory.central_europe = { mdl_player: 5000 };
    const priceyRegion = run(pricey);
    expect(priceyRegion.bottleneck).toBe('demand');
    expect(priceyRegion.drivers.price).toBeLessThan(-2);
  });

  it('forecasts a range that contains the actual result and shrinks with a sales manager', () => {
    const state = withSellableModel();
    state.playerCompany.regionalInventory.central_europe = { mdl_player: 60 };
    const request = { state, commands: [], modelId: 'mdl_player', priceFactors: [0.9, 1, 1.3] };
    const forecast = forecastModelSales(request, STATIC_DATASET);
    const { report } = stepQuarter(state, [], STATIC_DATASET);
    const planned = forecast.points[1];
    expect(planned.soldUnits.low).toBeLessThanOrEqual(report.unitsSold);
    expect(planned.soldUnits.high).toBeGreaterThanOrEqual(report.unitsSold);
    expect(forecast.points[0].interestedUnits.high).toBeGreaterThan(
      forecast.points[2].interestedUnits.high
    );

    state.playerCompany.managers.sales = {
      archetypeId: STATIC_DATASET.managers.find((m) => m.id.includes('veteran'))!.id,
    } as never;
    expect(forecastModelSales(request, STATIC_DATASET).uncertaintyPct).toBeLessThan(
      forecast.uncertaintyPct
    );
  });
});
