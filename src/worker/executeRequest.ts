import { STATIC_DATASET, getEraForYear } from '../data/index';
import { createInitialGameState } from '../engine/initGame';
import { forecastModelSales } from '../engine/modules/forecast';
import { computeFairValuePriceUsd } from '../engine/modules/carValue';
import { previewComponentDesign, previewVehicleModel } from '../engine/modules/rd';
import { stepQuarter } from '../engine/turnPipeline';
import type { WorkerRequest, WorkerResponse } from './protocol';

export function executeWorkerRequestSync(request: WorkerRequest): WorkerResponse {
  try {
    switch (request.type) {
      case 'INIT_GAME': {
        const state = createInitialGameState(request.payload, STATIC_DATASET);
        return {
          id: request.id,
          type: 'INIT_GAME_RESULT',
          payload: { state },
        };
      }
      case 'STEP_QUARTER': {
        const { nextState, report } = stepQuarter(
          request.payload.state,
          request.payload.commands,
          STATIC_DATASET
        );
        return {
          id: request.id,
          type: 'STEP_QUARTER_RESULT',
          payload: { state: nextState, report },
        };
      }
      case 'FORECAST_MODEL_SALES': {
        return {
          id: request.id,
          type: 'FORECAST_MODEL_SALES_RESULT',
          payload: forecastModelSales(request.payload, STATIC_DATASET),
        };
      }
      case 'PREVIEW_COMPONENT': {
        const { state, draft } = request.payload;
        const era = getEraForYear(state.date.year);
        const result = previewComponentDesign(
          draft,
          era,
          state.playerCompany.unlockedTechIds,
          state.playerCompany,
          state.date.year
        );
        return {
          id: request.id,
          type: 'PREVIEW_COMPONENT_RESULT',
          payload: result,
        };
      }
      case 'PREVIEW_VEHICLE': {
        const { state, draft } = request.payload;
        const era = getEraForYear(state.date.year);
        const result = previewVehicleModel(
          draft,
          state.playerCompany.components,
          era,
          STATIC_DATASET,
          state.commodityPrices,
          state.playerCompany.models,
          {
            year: state.date.year,
            quarter: state.date.quarter,
            homeRegionId: state.playerCompany.homeRegionId,
            regionStates: state.regionStates,
            company: state.playerCompany,
          }
        );
        return {
          id: request.id,
          type: 'PREVIEW_VEHICLE_RESULT',
          payload: {
            ...result,
            fairPriceUsd: computeFairValuePriceUsd(
              state.playerCompany,
              { attributes: result.attributes, bodyStyleId: draft.bodyStyleId },
              state.playerCompany.homeRegionId,
              state,
              STATIC_DATASET
            ),
          },
        };
      }
    }
  } catch (err) {
    return {
      id: request.id,
      type: 'ERROR',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
