import { describe, expect, it } from 'vitest';
import { STATIC_DATASET } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { computeMarketSplit, dampenShare } from '../../src/engine/modules/market';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';
import type { QuarterReport } from '../../src/engine/types/report';
import {
  buildCashSteps,
  buildLedgerRows,
  explainQuarterResult,
  getResultOneOffs,
} from '../../src/ui/lib/quarterResult';

function newGame(): GameState {
  return createInitialGameState(
    { companyName: 'Prüfwerke', homeRegionId: 'central_europe', difficulty: 'realistic', seed: 5 },
    STATIC_DATASET
  );
}

function expectFullyExplained(report: QuarterReport): void {
  const fs = report.financialSummary;
  const ledgerSum = buildLedgerRows(report).reduce((sum, row) => sum + row.amountUsd, 0);
  expect(Math.abs(ledgerSum - fs.netProfitUsd)).toBeLessThanOrEqual(2);
  const steps = buildCashSteps(report);
  expect(steps).not.toBeNull();
  const cash = steps!.reduce((sum, step) => sum + step.amountUsd, report.startingCashUsd!);
  expect(Math.abs(cash - fs.endingCashUsd)).toBeLessThanOrEqual(2);
}

describe('Erklärung des Quartalsergebnisses', () => {
  it('names the competence behind each instalment and keeps the result explained', () => {
    const state = newGame();
    state.date = { ...state.date, year: 1905, quarter: 2, totalQuartersElapsed: 21 };
    const player = state.playerCompany;
    player.skillPoints = 500;
    player.unlockedSkillIds = [
      'skill_handcraft_jigs',
      'skill_multi_cylinder_casting',
      'skill_coachbuilding_craft',
      'skill_apprenticeship_program',
    ];
    const { report } = stepQuarter(
      state,
      [
        { type: 'unlockSkill', payload: { skillId: 'skill_precision_valvetrain' } },
        { type: 'unlockSkill', payload: { skillId: 'skill_chassis_metallurgy' } },
      ],
      STATIC_DATASET
    );
    const instalmentUsd = -report.financialSummary.eventCashDeltaUsd;
    expect(instalmentUsd).toBeGreaterThan(0);
    // Learnt one after the other and paid over several quarters
    expect(instalmentUsd).toBeLessThan(23500 / 4);
    expect(getResultOneOffs(report).map((p) => p.label)).toEqual([
      'Ausbildung „Präzisions-Ventilsteuerung“',
    ]);
    const row = buildLedgerRows(report).find((r) => r.key === 'oneoff-0');
    expect(row?.explanation).toContain('bis sie erlernt ist');
    const explanation = explainQuarterResult(report);
    expect(explanation.withoutOneOffsUsd).toBe(
      report.financialSummary.netProfitUsd + instalmentUsd
    );
    expectFullyExplained(report);
  });

  it('accounts for every dollar when plants, dealers and loans move the cash', () => {
    let state = newGame();
    const plans: PlayerCommand[][] = [
      [
        { type: 'takeLoan', payload: { loanType: 'bank_loan', principalUsd: 40000, termQuarters: 8 } },
        {
          type: 'buildFactory',
          payload: { name: 'Werk 2', regionId: 'central_europe', tier: 'workshop' },
        },
      ],
      [
        {
          type: 'setRegionalDealerTier',
          payload: { regionId: 'central_europe', tier: 'capitals' },
        },
      ],
      [],
    ];
    for (const plan of plans) {
      const result = stepQuarter(state, plan, STATIC_DATASET);
      state = result.nextState;
      expectFullyExplained(result.report);
    }
  });

  it('stays explained when the bank has to cover an empty till', () => {
    const state = newGame();
    state.playerCompany.cashUsd = 1000;
    const { report } = stepQuarter(state, [], STATIC_DATASET);
    expect(report.financialSummary.overdraftUsd).toBeGreaterThan(0);
    expectFullyExplained(report);
  });

  it('compares with the quarter before and copes with reports of older versions', () => {
    const first = stepQuarter(newGame(), [], STATIC_DATASET);
    expect(first.report.previousQuarter).toBeUndefined();
    const second = stepQuarter(first.nextState, [], STATIC_DATASET);
    expect(second.report.previousQuarter?.financialSummary).toEqual(first.report.financialSummary);

    const legacy = structuredClone(first.report);
    delete legacy.startingCashUsd;
    delete legacy.oneOffPayments;
    legacy.financialSummary.eventCashDeltaUsd = -23500;
    expect(buildCashSteps(legacy)).toBeNull();
    expect(getResultOneOffs(legacy)).toEqual([
      { label: 'Kompetenzen, Fachkräfte und Lizenzen', amountUsd: -23500, inResult: true },
    ]);
  });
});

describe('Zersplitterter Markt der Pionierzeit', () => {
  it('dampens only large shares, still rewards better offers and ends by 1920', () => {
    const split = computeMarketSplit(1905, 'realistic');
    expect(dampenShare(0.03, 400, split)).toBe(0.03);
    expect(dampenShare(0.2, 800, split)).toBeCloseTo(0.1, 5);
    expect(dampenShare(0.3, 400, split)).toBeGreaterThan(dampenShare(0.2, 400, split));
    // The tiny markets of the first years stay open for newcomers
    expect(dampenShare(0.2, 60, split)).toBe(0.2);
    expect(dampenShare(0.4, 400, computeMarketSplit(1920, 'realistic'))).toBeCloseTo(0.4, 10);
    expect(dampenShare(0.2, 800, computeMarketSplit(1905, 'hardcore'))).toBeLessThan(
      dampenShare(0.2, 800, split)
    );
  });
});
