import type { ImageAxis, StaticGameDataset } from '../types/dataSchemas';
import type { ActivePlayerModifier, GameState } from '../types/gameState';

function clampImage(v: number): number {
  return Math.max(0, Math.min(100, Number(v.toFixed(1))));
}

function computePlayerGlobalMarketShare(state: GameState): number {
  let totalMarket = 0;
  let playerUnits = 0;
  for (const reg of Object.values(state.regionStates)) {
    totalMarket += reg.totalMarketSizeUnits;
    playerUnits += reg.totalMarketSizeUnits * (reg.companyMarketShares[state.playerCompany.id] ?? 0);
  }
  return totalMarket > 0 ? playerUnits / totalMarket : 0;
}

export function getActiveMacroInterestDeltaPct(state: GameState): number {
  let delta = 0;
  for (const evt of state.activeEvents) {
    if (evt.expiresQuarter > state.date.totalQuartersElapsed && evt.macroModifiers.interestRateDeltaPct) {
      delta += evt.macroModifiers.interestRateDeltaPct;
    }
  }
  return delta;
}

export function applyActiveEventsToMacro(state: GameState): void {
  const currentQ = state.date.totalQuartersElapsed;

  // Reset region demand multipliers to 1.0 before applying active event modifiers
  for (const regState of Object.values(state.regionStates)) {
    regState.effectiveDemandMultiplier = 1.0;
  }

  let steelDelta = 0;
  let rubberDelta = 0;
  let fuelDelta = 0;

  for (const evt of state.activeEvents) {
    if (evt.expiresQuarter <= currentQ) continue;
    const mods = evt.macroModifiers;
    if (mods.demandMultiplier !== undefined) {
      for (const [regionId, regState] of Object.entries(state.regionStates)) {
        if (evt.affectedRegionIds === 'global' || evt.affectedRegionIds.includes(regionId)) {
          regState.effectiveDemandMultiplier *= mods.demandMultiplier;
        }
      }
    }
    if (mods.steelPriceMultiplier !== undefined) {
      steelDelta += mods.steelPriceMultiplier - 1.0;
    }
    if (mods.rubberPriceMultiplier !== undefined) {
      rubberDelta += mods.rubberPriceMultiplier - 1.0;
    }
    if (mods.fuelPriceMultiplier !== undefined) {
      fuelDelta += mods.fuelPriceMultiplier - 1.0;
    }
  }

  const steelMult = Math.max(0.55, Math.min(1.95, 1.0 + steelDelta));
  const rubberMult = Math.max(0.55, Math.min(1.95, 1.0 + rubberDelta));
  const fuelMult = Math.max(0.55, Math.min(1.95, 1.0 + fuelDelta));

  state.commodityPrices.steel = Number((state.commodityPrices.steel * steelMult).toFixed(2));
  state.commodityPrices.rubber = Number((state.commodityPrices.rubber * rubberMult).toFixed(2));
  state.commodityPrices.oil_fuel = Number((state.commodityPrices.oil_fuel * fuelMult).toFixed(2));
}

export function processMacroEventsAndTriggers(
  state: GameState,
  dataset: StaticGameDataset,
  recentRecallLogsCount = 0
): string[] {
  const logs: string[] = [];
  const currentQ = state.date.totalQuartersElapsed;

  // 1. Expire finished macro events and player modifiers
  state.activeEvents = state.activeEvents.filter((evt) => evt.expiresQuarter > currentQ);
  for (const company of [state.playerCompany, ...state.aiCompanies]) {
    company.activePlayerModifiers = company.activePlayerModifiers.filter(
      (mod) => mod.expiresQuarter > currentQ
    );
  }

  // 2. Check event triggers
  const globalShare = computePlayerGlobalMarketShare(state);
  const alreadyPending = new Set(state.pendingBoardEvents.map((e) => e.id));

  for (const evt of dataset.events) {
    if (state.triggeredEventIds.includes(evt.id) || alreadyPending.has(evt.id)) {
      continue;
    }

    let triggered = false;
    if (evt.trigger.type === 'date') {
      if (
        evt.trigger.year < state.date.year ||
        (evt.trigger.year === state.date.year && evt.trigger.quarter <= state.date.quarter)
      ) {
        triggered = true;
      }
    } else if (evt.trigger.type === 'condition' && state.date.year >= evt.trigger.minYear) {
      switch (evt.trigger.conditionKey) {
        case 'low_cash':
          triggered =
            state.playerCompany.cashUsd < 15000 || state.playerCompany.insolvencyQuarters > 0;
          break;
        case 'high_market_share':
          triggered = globalShare >= 0.25 && state.playerCompany.totalUnitsSold >= 300;
          break;
        case 'recall_crisis':
          triggered =
            recentRecallLogsCount > 0 ||
            state.playerCompany.globalImage.reliability < 26 ||
            state.playerCompany.models.some(
              (m) => m.cutCornersActive && m.fleetOnRoad >= 100 && m.attributes.reliability < 40
            );
          break;
      }
    }

    if (!triggered) continue;

    state.triggeredEventIds.push(evt.id);

    if (evt.durationQuarters > 0) {
      state.activeEvents.push({
        eventId: evt.id,
        expiresQuarter: currentQ + evt.durationQuarters,
        affectedRegionIds: evt.affectedRegionIds,
        macroModifiers: { ...evt.macroModifiers },
      });
    }

    if (evt.choices.length > 0) {
      state.pendingBoardEvents.push(evt);
    }

    logs.push(`[Vorstands-Ereignis] ${evt.title}: ${evt.description}`);
  }

  return logs;
}

export function resolveBoardEventChoice(
  state: GameState,
  eventId: string,
  choiceId: string,
  applyCashImmediately = true
): { immediateCashDeltaUsd: number; log: string } {
  const evtIndex = state.pendingBoardEvents.findIndex((e) => e.id === eventId);
  if (evtIndex === -1) {
    return {
      immediateCashDeltaUsd: 0,
      log: `Vorstands-Ereignis „${eventId}“ ist nicht mehr anhängig.`,
    };
  }

  const evt = state.pendingBoardEvents[evtIndex];
  state.pendingBoardEvents.splice(evtIndex, 1);

  const choice = evt.choices.find((c) => c.id === choiceId) ?? evt.choices[0];
  if (!choice) {
    return {
      immediateCashDeltaUsd: 0,
      log: `Keine gültige Option für „${evt.title}“ gefunden.`,
    };
  }

  const immediateCashDeltaUsd = Math.round(choice.immediateCashDeltaUsd ?? 0);
  if (applyCashImmediately && immediateCashDeltaUsd !== 0) {
    state.playerCompany.cashUsd += immediateCashDeltaUsd;
  }

  if (choice.imageDeltas) {
    const axes: ImageAxis[] = ['prestige', 'sportiness', 'reliability', 'innovation'];
    for (const axis of axes) {
      const delta = choice.imageDeltas[axis];
      if (!delta) continue;
      state.playerCompany.globalImage[axis] = clampImage(
        state.playerCompany.globalImage[axis] + delta
      );
      for (const regImg of Object.values(state.playerCompany.regionalImages)) {
        regImg[axis] = clampImage(regImg[axis] + delta);
      }
    }
  }

  if (choice.playerModifiers) {
    const modifier: ActivePlayerModifier = {
      id: `mod_${evt.id}_${choice.id}_${state.date.totalQuartersElapsed}`,
      sourceEventId: evt.id,
      choiceId: choice.id,
      expiresQuarter:
        state.date.totalQuartersElapsed + Math.max(1, choice.playerModifiers.durationQuarters),
      productionCostMultiplier: choice.playerModifiers.productionCostMultiplier,
      demandMultiplier: choice.playerModifiers.demandMultiplier,
      rdSpeedMultiplier: choice.playerModifiers.rdSpeedMultiplier,
      restrictedExportRegions: choice.playerModifiers.restrictedExportRegions
        ? [...choice.playerModifiers.restrictedExportRegions]
        : undefined,
      guaranteedRevenuePerQuarterUsd: choice.playerModifiers.guaranteedRevenuePerQuarterUsd,
    };
    state.playerCompany.activePlayerModifiers.push(modifier);
  }

  if (choice.riskCheck) {
    state.playerCompany.activeGrayAreaRisks.push({
      id: `risk_${evt.id}_${choice.id}_${state.date.totalQuartersElapsed}`,
      source: 'event_choice',
      label: `${evt.title}: ${choice.label}`,
      quarterlyDetectionChance: choice.riskCheck.quarterlyDetectionChance,
      scandalCashPenaltyUsd: choice.riskCheck.scandalCashPenaltyUsd,
      scandalImagePenalty: choice.riskCheck.scandalImagePenalty,
      startedQuarter: state.date.totalQuartersElapsed,
    });
  }

  const log = `[Vorstand] ${evt.title} → „${choice.label}“ umgesetzt.`;
  return { immediateCashDeltaUsd, log };
}
