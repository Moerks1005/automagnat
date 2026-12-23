import { beforeEach, describe, expect, it } from 'vitest';
import { SKILL_MAP, STATIC_DATASET, TECH_MAP } from '../../src/data/index';
import { createInitialGameState } from '../../src/engine/initGame';
import { getSkillEffort, getTechEffort, getTechPlan } from '../../src/engine/modules/researchPlan';
import { stepQuarter } from '../../src/engine/turnPipeline';
import type { PlayerCommand } from '../../src/engine/types/commands';
import type { GameState } from '../../src/engine/types/gameState';

const MAGNETO = 'tech_magneto_ignition';
const COOLING = 'tech_water_cooling';
const STARTER = 'tech_electric_starter';

let state: GameState;

function play(quarters: number, first: PlayerCommand[] = []): void {
  for (let i = 0; i < quarters; i += 1) {
    state = stepQuarter(state, i === 0 ? first : [], STATIC_DATASET).nextState;
  }
}

function budget(rdBudgetUsd: number): PlayerCommand {
  return {
    type: 'setBudgets',
    payload: { rdBudgetUsd, marketingBudgetUsd: 0, marketingFocus: 'reliability' },
  };
}

beforeEach(() => {
  state = createInitialGameState(
    { companyName: 'Plan AG', homeRegionId: 'central_europe', difficulty: 'realistic', seed: 7 },
    STATIC_DATASET
  );
  state.playerCompany.cashUsd = 5_000_000;
  state.patents = [];
});

describe('research plan', () => {
  it('takes several quarters per technology, even with an enormous budget', () => {
    for (const tech of STATIC_DATASET.technologies) {
      expect(getTechEffort(tech).minQuarters).toBeGreaterThanOrEqual(3);
    }
    const { minQuarters } = getTechEffort(TECH_MAP.get(MAGNETO)!);
    play(minQuarters - 1, [budget(500_000), { type: 'setTechQueue', payload: { techIds: [MAGNETO] } }]);
    expect(state.playerCompany.unlockedTechIds).not.toContain(MAGNETO);
    play(1);
    expect(state.playerCompany.unlockedTechIds).toContain(MAGNETO);
  });

  it('starts the next technology by itself', () => {
    play(3, [budget(500_000), { type: 'setTechQueue', payload: { techIds: [MAGNETO, COOLING] } }]);
    expect(state.playerCompany.activeTechProject?.techId).toBe(COOLING);
    expect(getTechPlan(state.playerCompany)).toEqual([COOLING]);
    play(3);
    expect(state.playerCompany.unlockedTechIds).toEqual(expect.arrayContaining([MAGNETO, COOLING]));
    expect(state.playerCompany.activeTechProject).toBeNull();
  });

  it('keeps the progress of a technology that is moved back', () => {
    play(1, [budget(500_000), { type: 'setTechQueue', payload: { techIds: [MAGNETO, COOLING] } }]);
    const progress = state.playerCompany.activeTechProject!.progressPoints;
    expect(progress).toBeGreaterThan(0);
    play(1, [{ type: 'setTechQueue', payload: { techIds: [COOLING] } }]);
    expect(state.playerCompany.activeTechProject?.techId).toBe(COOLING);
    play(1, [budget(0), { type: 'setTechQueue', payload: { techIds: [MAGNETO] } }]);
    expect(state.playerCompany.activeTechProject).toMatchObject({
      techId: MAGNETO,
      progressPoints: progress,
    });
  });

  it('accepts a technology only behind what it builds on', () => {
    state.date.year = 1908;
    play(1, [{ type: 'setTechQueue', payload: { techIds: [STARTER, MAGNETO] } }]);
    expect(getTechPlan(state.playerCompany)).toEqual([MAGNETO]);
    play(1, [{ type: 'setTechQueue', payload: { techIds: [MAGNETO, STARTER] } }]);
    expect(getTechPlan(state.playerCompany)).toEqual([MAGNETO, STARTER]);
  });

  it('skips a technology while a rival holds it exclusively, without dropping it', () => {
    state.patents = [
      {
        techId: MAGNETO,
        ownerCompanyId: state.aiCompanies[0].id,
        grantedQuarter: 0,
        expiresQuarter: 40,
        policy: 'exclusive',
        royaltyPerUnitUsd: 0,
        licenseeCompanyIds: [],
      },
    ];
    play(1, [{ type: 'setTechQueue', payload: { techIds: [MAGNETO, COOLING] } }]);
    expect(state.playerCompany.activeTechProject?.techId).toBe(COOLING);
    expect(getTechPlan(state.playerCompany)).toEqual([MAGNETO, COOLING]);
  });
});

describe('learning plan', () => {
  const JIGS = 'skill_handcraft_jigs';
  const APPRENTICES = 'skill_apprenticeship_program';

  it('learns one competence after the other and spreads the price', () => {
    state.playerCompany.skillPoints = 1000;
    const jigs = SKILL_MAP.get(JIGS)!;
    const { points, minQuarters } = getSkillEffort(jigs);
    expect(minQuarters).toBeGreaterThanOrEqual(2);

    const first = stepQuarter(
      state,
      [{ type: 'setSkillQueue', payload: { skillIds: [JIGS, APPRENTICES] } }],
      STATIC_DATASET
    );
    const plain = stepQuarter(state, [], STATIC_DATASET);
    const paid = plain.nextState.playerCompany.cashUsd - first.nextState.playerCompany.cashUsd;
    expect(paid).toBeGreaterThan(0);
    expect(paid).toBeLessThanOrEqual(jigs.cashCostUsd / 2);
    expect(first.nextState.playerCompany.skillProgress?.[JIGS]).toBe(Math.ceil(points / minQuarters));

    state = first.nextState;
    play(minQuarters - 1);
    expect(state.playerCompany.unlockedSkillIds).toContain(JIGS);
    expect(state.playerCompany.skillQueue).toEqual([APPRENTICES]);
    play(getSkillEffort(SKILL_MAP.get(APPRENTICES)!).minQuarters);
    expect(state.playerCompany.unlockedSkillIds).toContain(APPRENTICES);
    expect(state.playerCompany.skillQueue).toEqual([]);
  });

  it('pauses with a note when the instalment cannot be paid', () => {
    state.playerCompany.skillPoints = 1000;
    state.playerCompany.cashUsd = 10;
    const { nextState, report } = stepQuarter(
      state,
      [{ type: 'setSkillQueue', payload: { skillIds: [JIGS] } }],
      STATIC_DATASET
    );
    expect(nextState.playerCompany.skillPoints).toBeGreaterThanOrEqual(1000);
    expect(nextState.playerCompany.skillQueue).toEqual([JIGS]);
    expect(report.rejectedCommands?.join()).toContain('pausiert');
  });
});
