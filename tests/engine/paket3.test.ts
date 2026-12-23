import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import {
  FINANCE_COMPANY_COST_USD,
  computeCreditDemandShare,
  computeCreditUtility,
  computeDefaultRate,
  settleCarFinance,
  sumReceivablesUsd,
} from '../../src/engine/modules/carFinance';
import { computeCreditLimitUsd } from '../../src/engine/modules/finance';
import {
  computeDropoutChance,
  computeRaceCostUsd,
  estimateRaceOutlook,
  getRace,
} from '../../src/engine/modules/motorsport';
import {
  DEFAULT_WORKFORCE_POLICY,
  computeCrewCostFactors,
  computeSettledCrew,
  computeStrikeChance,
  computeTurnoverRate,
} from '../../src/engine/modules/workforce';
import { normalizeGameState } from '../../src/engine/normalizeState';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { CarFinancePolicy, GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';
import { buildCashSteps, buildLedgerRows } from '../../src/ui/lib/quarterResult';

const HOME = 'central_europe';

function step(
  state: GameState,
  commands: PlayerCommand[] = []
): { state: GameState; report: QuarterReport } {
  const { nextState, report } = stepQuarter(state, commands, STATIC_DATASET);
  return { state: nextState, report };
}

/** A well-funded company with a large plant that builds a finished car */
function gameWithPlant({ seed = 7, year = 1900, units = 200 } = {}): GameState {
  const state = createInitialGameState(
    { companyName: 'Prüfwerke', homeRegionId: HOME, difficulty: 'realistic', seed },
    STATIC_DATASET
  );
  const player = state.playerCompany;
  player.cashUsd = 2_000_000;
  const rival = state.aiCompanies[0];
  const model = structuredClone(rival.models[0]);
  model.id = 'player_car';
  model.status = 'active';
  model.ageQuarters = 0;
  model.regionalSalesEnabled = { [HOME]: true };
  player.components.push(...structuredClone(rival.components));
  player.models.push(model);
  const plant = player.factories[0];
  Object.assign(plant, {
    tier: 'batch_line',
    capacityPerQuarter: 260,
    assignedModelId: model.id,
    targetProductionUnits: units,
  });
  state.date.year = year;
  return step(state).state;
}

const setPolicy = (patch: Partial<typeof DEFAULT_WORKFORCE_POLICY>): PlayerCommand => ({
  type: 'setWorkforcePolicy',
  payload: { ...DEFAULT_WORKFORCE_POLICY, ...patch },
});

/** The company's own books must explain every dollar the cash has moved */
function expectCashToAddUp(report: QuarterReport): void {
  const steps = buildCashSteps(report)!;
  const moved = steps.reduce((sum, s) => sum + s.amountUsd, 0);
  expect(report.startingCashUsd! + moved).toBeCloseTo(report.financialSummary.endingCashUsd, -1);
  const rows = buildLedgerRows(report).reduce((sum, r) => sum + r.amountUsd, 0);
  expect(Math.abs(rows - report.financialSummary.netProfitUsd)).toBeLessThan(5);
}

describe('Belegschaft', () => {
  it('starts with an experienced crew and keeps rivals out of it', () => {
    const state = gameWithPlant();
    const crew = state.playerCompany.factories[0].workforce!;
    expect(crew.workers).toBe(120);
    expect(crew.lastWagesUsd).toBeGreaterThan(0);
    expect(state.aiCompanies.every((c) => c.factories.every((f) => !f.workforce))).toBe(true);
  });

  it('wins people over with higher wages, but every further raise helps less', () => {
    const plant = { tier: 'batch_line', shifts: 1 } as const;
    const moodAt = (wagePct: number) =>
      computeSettledCrew(plant, { ...DEFAULT_WORKFORCE_POLICY, wagePct }, false).mood;
    expect(moodAt(80)).toBeLessThan(moodAt(100));
    expect(moodAt(120)).toBeGreaterThan(moodAt(100));
    expect(moodAt(140) - moodAt(120)).toBeLessThan(moodAt(120) - moodAt(100));
    expect(computeTurnoverRate(moodAt(120))).toBeLessThan(computeTurnoverRate(moodAt(100)));
  });

  it('makes a cut in wages cheap at first and expensive later', () => {
    const plant = { tier: 'assembly_line', shifts: 2 } as const;
    const stingy = { ...DEFAULT_WORKFORCE_POLICY, wagePct: 80 };
    const before = computeSettledCrew(plant, DEFAULT_WORKFORCE_POLICY, false);
    const after = computeSettledCrew(plant, stingy, false);
    const usual = computeCrewCostFactors(before, DEFAULT_WORKFORCE_POLICY);
    expect(computeCrewCostFactors(before, stingy).labor).toBeCloseTo(usual.labor * 0.8, 5);
    expect(computeCrewCostFactors(after, stingy).labor).toBeGreaterThan(usual.labor * 0.88);
    expect(computeCrewCostFactors(after, stingy).material).toBeGreaterThan(usual.material);
  });

  it('reacts at once to a wage cut', () => {
    const state = gameWithPlant();
    const moodAfter = (commands: PlayerCommand[]) =>
      step(state, commands).state.playerCompany.factories[0].workforce!.mood;
    expect(moodAfter([setPolicy({ wagePct: 80 })])).toBeLessThan(moodAfter([]) - 8);
  });

  it('lays people off when production drops and pays for training when it grows', () => {
    const state = gameWithPlant();
    const { id } = state.playerCompany.factories[0];
    const produce = (targetUnits: number) =>
      step(state, [{ type: 'setFactoryProduction', payload: { factoryId: id, targetUnits } }]);
    const less = produce(80).state.playerCompany.factories[0].workforce!;
    expect(less.lastLaidOff).toBeGreaterThan(0);
    const more = produce(260);
    const steady = produce(200);
    expect(more.state.playerCompany.factories[0].workforce!.lastHired).toBeGreaterThan(20);
    expect(more.report.financialSummary.workforceCostsUsd!).toBeGreaterThan(
      steady.report.financialSummary.workforceCostsUsd!
    );
    expectCashToAddUp(more.report);
  });

  it('raises a demand in an unhappy plant and settles it by agreement', () => {
    let state = gameWithPlant({ year: 1919 });
    state.playerCompany.factories[0].workforce!.mood = 5;
    for (let q = 0; q < 12 && !state.playerCompany.wageDemand; q += 1) {
      state = step(state, [setPolicy({ wagePct: 80 })]).state;
    }
    const demand = state.playerCompany.wageDemand!;
    expect(demand.raisePct).toBeGreaterThan(3);
    expect(computeStrikeChance(state, 'accept', STATIC_DATASET)).toBe(0);
    expect(computeStrikeChance(state, 'compromise', STATIC_DATASET)).toBeLessThan(
      computeStrikeChance(state, 'refuse', STATIC_DATASET)
    );
    const agreed = step(state, [{ type: 'answerWageDemand', payload: { answer: 'accept' } }]);
    expect(agreed.state.playerCompany.workforcePolicy!.wagePct).toBe(80 + demand.raisePct);
    expect(agreed.state.playerCompany.wageDemand).toBeUndefined();
    expect(agreed.state.playerCompany.factories[0].lastQuarterProducedUnits).toBe(200);
  });

  it('loses output to a strike, but never gives it away in the forecast', () => {
    let strikes = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      const state = gameWithPlant({ seed });
      const plant = state.playerCompany.factories[0];
      plant.workforce!.mood = 10;
      state.playerCompany.wageDemand = { factoryId: plant.id, raisePct: 15 };
      const refuse: PlayerCommand[] = [{ type: 'answerWageDemand', payload: { answer: 'refuse' } }];
      const { report, state: after } = step(state, refuse);
      const forecast = stepQuarter(state, refuse, STATIC_DATASET, { isForecast: true });
      expect(forecast.report.unitsProduced).toBe(200);
      const weeks = after.playerCompany.factories[0].workforce!.lastStrikeWeeks;
      if (weeks > 0) {
        strikes += 1;
        expect(report.unitsProduced).toBe(Math.floor(200 * (1 - weeks / 13)));
      } else {
        expect(report.unitsProduced).toBe(200);
      }
    }
    expect(strikes).toBeGreaterThan(3);
  });

  it('counts a voluntary raise as an answer', () => {
    const state = gameWithPlant();
    state.playerCompany.wageDemand = {
      factoryId: state.playerCompany.factories[0].id,
      raisePct: 8,
    };
    const { state: after, report } = step(state, [setPolicy({ wagePct: 110 })]);
    expect(after.playerCompany.workforcePolicy!.wagePct).toBe(110);
    expect(report.unitsProduced).toBe(200);
  });
});

const ownFinance: CarFinancePolicy = { mode: 'own', terms: 'usual', limitUsd: 1e9 };

describe('Ratenkauf', () => {
  it('spreads from the USA and matters most to buyers with little money', () => {
    expect(computeCreditDemandShare('us_midwest', 1905)).toBe(0);
    expect(computeCreditDemandShare('us_midwest', 1925)).toBeCloseTo(0.65, 5);
    expect(computeCreditDemandShare(HOME, 1925)).toBeLessThan(0.4);
    const boost = (segment: 'economy' | 'luxury') =>
      computeCreditUtility(ownFinance, 'us_midwest', segment, 1925);
    expect(boost('economy')).toBeGreaterThan(boost('luxury') * 5);
  });

  it('is refused before its time', () => {
    const { state } = step(gameWithPlant(), [{ type: 'setCarFinance', payload: ownFinance }]);
    expect(state.playerCompany.carFinance).toBeUndefined();
    expect(state.playerCompany.carLoans).toBeUndefined();
  });

  it('charges the founding of the own company once and keeps the books in balance', () => {
    // Before the lighting law of 1922 the old car may still be sold, if it is almost free
    let state = gameWithPlant({ year: 1921 });
    state.playerCompany.models[0].regionalPrices = { [HOME]: 100 };
    const first = step(state, [{ type: 'setCarFinance', payload: ownFinance }]);
    const founding = first.report.oneOffPayments!.filter(
      (p) => p.amountUsd === -FINANCE_COMPANY_COST_USD
    );
    expect(founding).toHaveLength(1);
    expectCashToAddUp(first.report);
    expect(first.report.financialSummary.revenueUsd).toBeGreaterThan(0);
    expect(sumReceivablesUsd(first.state.playerCompany)).toBeGreaterThan(0);

    state = first.state;
    const second = step(state, [
      { type: 'setCarFinance', payload: { ...ownFinance, terms: 'strict' } },
    ]);
    expect(second.report.oneOffPayments!.some((p) => p.amountUsd === -FINANCE_COMPANY_COST_USD)).toBe(
      false
    );
    expect(second.report.financialSummary.carLoanInterestUsd!).toBeGreaterThan(0);
    expectCashToAddUp(second.report);
  });

  it('gets all money back over the term, minus the losses', () => {
    const state = gameWithPlant({ year: 1928 });
    const company = state.playerCompany;
    company.carFinance = ownFinance;
    let flowUsd = 0;
    for (let q = 0; q < 8; q += 1) {
      const result = settleCarFinance(company, q === 0 ? { [HOME]: 100000 } : {}, state, 1e6);
      flowUsd += result.interestUsd - result.lossesUsd - result.feesUsd - result.receivablesChangeUsd;
    }
    expect(sumReceivablesUsd(company)).toBe(0);
    expect(flowUsd).toBeGreaterThan(0);
  });

  it('respects the limit and the cash box', () => {
    const lent = (limitUsd: number, cashUsd: number) => {
      const state = gameWithPlant({ year: 1928 });
      state.playerCompany.carFinance = { ...ownFinance, limitUsd };
      settleCarFinance(state.playerCompany, { [HOME]: 1_000_000 }, state, cashUsd);
      return sumReceivablesUsd(state.playerCompany);
    };
    expect(lent(50000, 1e6)).toBeCloseTo(50000, -2);
    expect(lent(1e9, 40000)).toBeCloseTo(20000, -2);
    expect(lent(1e9, 0)).toBe(0);
  });

  it('turns easy terms into a loss in a slump', () => {
    expect(computeDefaultRate('easy', 1)).toBeLessThan(0.02);
    const net = (terms: CarFinancePolicy['terms'], demand: number) => {
      const state = gameWithPlant({ year: 1928 });
      state.regionStates[HOME].effectiveDemandMultiplier = demand;
      state.playerCompany.carFinance = { ...ownFinance, mode: 'none' };
      state.playerCompany.carLoans = [
        { regionId: HOME, remainingUsd: 100000, quartersRemaining: 6, terms },
      ];
      const result = settleCarFinance(state.playerCompany, {}, state, 0);
      return result.interestUsd - result.lossesUsd;
    };
    expect(net('easy', 1)).toBeGreaterThan(0);
    expect(net('easy', 0.45)).toBeLessThan(0);
    expect(net('strict', 0.45)).toBeGreaterThan(0);
  });

  it('counts open instalments as collateral', () => {
    const { playerCompany } = gameWithPlant();
    const before = computeCreditLimitUsd(playerCompany);
    playerCompany.carLoans = [
      { regionId: HOME, remainingUsd: 200000, quartersRemaining: 4, terms: 'usual' },
    ];
    expect(computeCreditLimitUsd(playerCompany)).toBeGreaterThan(before);
  });
});

describe('Kleine Rennen', () => {
  /** gameWithPlant ends in the second quarter, when the season starts */
  const enter: PlayerCommand = {
    type: 'enterRace',
    payload: { modelId: 'player_car', effort: 'works' },
  };

  it('has a season and pauses during the war', () => {
    expect(getRace(HOME, 1905, 1)).toBeNull();
    expect(getRace(HOME, 1905, 2)?.kind).toBe('reliability');
    expect(getRace(HOME, 1905, 4)?.kind).toBe('hill_climb');
    expect(getRace(HOME, 1916, 3)).toBeNull();
    expect(getRace('us_midwest', 1916, 3)).not.toBeNull();
  });

  it('charges the entry, reports the result and files it in the magazine', () => {
    const state = gameWithPlant();
    const { state: after, report } = step(state, [enter]);
    const cost = computeRaceCostUsd('works', 1900);
    expect(report.oneOffPayments!.some((p) => p.amountUsd === -cost)).toBe(true);
    expect(report.raceReport!.classification.filter((c) => c.isPlayer)).toHaveLength(1);
    expect(after.magazine!.raceReports![0]).toEqual(report.raceReport);
    expectCashToAddUp(report);
  });

  it('rewards a podium with fame that fades, and better preparation with better odds', () => {
    let podiums = 0;
    for (let seed = 1; seed <= 15; seed += 1) {
      const { state: after, report } = step(gameWithPlant({ seed }), [enter]);
      const { rank, prizeUsd } = report.raceReport!.player!;
      const { raceFame } = after.playerCompany.models.find((m) => m.id === 'player_car')!;
      if (rank !== null && rank <= 3) {
        podiums += 1;
        expect(prizeUsd).toBeGreaterThan(0);
        expect(raceFame!.expiresQuarter).toBe(after.date.totalQuartersElapsed + 4);
      } else {
        expect(prizeUsd).toBe(0);
        expect(raceFame).toBeUndefined();
      }
      expectCashToAddUp(report);
    }
    expect(podiums).toBeGreaterThan(0);

    const state = gameWithPlant();
    const model = state.playerCompany.models.find((m) => m.id === 'player_car')!;
    const odds = (effort: 'stock' | 'works') =>
      estimateRaceOutlook(state, model, effort, STATIC_DATASET)!.podiumPct;
    expect(odds('works')).toBeGreaterThan(odds('stock'));
    const fragile = { ...model, attributes: { ...model.attributes, reliability: 10 } };
    expect(computeDropoutChance(fragile, 'grand_prix', 1900)).toBeGreaterThan(
      computeDropoutChance(model, 'grand_prix', 1900)
    );
  });

  it('keeps the result out of the forecast', () => {
    const { report } = stepQuarter(gameWithPlant(), [enter], STATIC_DATASET, { isForecast: true });
    expect(report.raceReport).toBeUndefined();
  });
});

describe('Alte Spielstände', () => {
  it('loads a save without any of the new fields and plays on', () => {
    const state = gameWithPlant();
    delete state.playerCompany.factories[0].workforce;
    delete state.magazine!.raceReports;
    for (const ai of state.aiCompanies) delete ai.carFinance;
    const loaded = normalizeGameState(JSON.parse(JSON.stringify(state)) as GameState, STATIC_DATASET);
    const { state: after, report } = step(loaded);
    expect(after.playerCompany.factories[0].workforce!.workers).toBe(120);
    expect(report.unitsProduced).toBe(200);
  });
});
