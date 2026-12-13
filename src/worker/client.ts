import { STATIC_DATASET, getEraForYear } from '../data/index';
import { createInitialGameState } from '../engine/initGame';
import { previewComponentDesign, previewVehicleModel } from '../engine/modules/rd';
import { stepQuarter } from '../engine/turnPipeline';
import type {
  NewGameConfig,
  PlayerCommand,
  StartComponentRdPayload,
  StartModelDesignPayload,
} from '../engine/types/commands';
import type { GameState } from '../engine/types/gameState';
import type { QuarterReport } from '../engine/types/report';
import type {
  ComponentPreviewResult,
  VehiclePreviewResult,
  WorkerRequest,
  WorkerResponse,
} from './protocol';

interface PendingRequest {
  resolve: (value: WorkerResponse) => void;
  reject: (reason: Error) => void;
}

function executeFallbackSync(request: WorkerRequest): WorkerResponse {
  try {
    switch (request.type) {
      case 'INIT_GAME': {
        const state = createInitialGameState(request.payload, STATIC_DATASET);
        return { id: request.id, type: 'INIT_GAME_RESULT', payload: { state } };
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
      case 'PREVIEW_COMPONENT': {
        const { state, draft } = request.payload;
        const era = getEraForYear(state.date.year);
        const result = previewComponentDesign(
          draft,
          era,
          state.playerCompany.unlockedTechIds
        );
        return { id: request.id, type: 'PREVIEW_COMPONENT_RESULT', payload: result };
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
        return { id: request.id, type: 'PREVIEW_VEHICLE_RESULT', payload: result };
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

export class SimWorkerClient {
  private worker: Worker | null = null;
  private pending = new Map<string, PendingRequest>();
  private counter = 0;
  private workerDisabled = false;

  private ensureWorker(): Worker | null {
    if (this.workerDisabled || typeof Worker === 'undefined') {
      return null;
    }
    if (!this.worker) {
      try {
        this.worker = new Worker(new URL('./sim.worker.ts', import.meta.url), {
          type: 'module',
        });
        this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          const msg = event.data;
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          if (msg.type === 'ERROR') {
            entry.reject(new Error(msg.error));
          } else {
            entry.resolve(msg);
          }
        };
        this.worker.onerror = (err) => {
          this.workerDisabled = true;
          this.worker?.terminate();
          this.worker = null;
          const failure = new Error(err.message || 'Simulation worker failed');
          for (const entry of this.pending.values()) {
            entry.reject(failure);
          }
          this.pending.clear();
        };
      } catch {
        this.workerDisabled = true;
        this.worker = null;
        return null;
      }
    }
    return this.worker;
  }

  private dispatch(request: WorkerRequest): Promise<WorkerResponse> {
    const worker = this.ensureWorker();
    if (!worker) {
      const response = executeFallbackSync(request);
      if (response.type === 'ERROR') {
        return Promise.reject(new Error(response.error));
      }
      return Promise.resolve(response);
    }

    return new Promise<WorkerResponse>((resolve, reject) => {
      this.pending.set(request.id, { resolve, reject });
      worker.postMessage(request);
    });
  }

  private nextId(): string {
    this.counter += 1;
    return `req_${this.counter}`;
  }

  async initGame(config: NewGameConfig): Promise<GameState> {
    const res = await this.dispatch({
      id: this.nextId(),
      type: 'INIT_GAME',
      payload: config,
    });
    if (res.type !== 'INIT_GAME_RESULT') {
      throw new Error(`Unexpected response type: ${res.type}`);
    }
    return res.payload.state;
  }

  async stepQuarter(
    state: GameState,
    commands: PlayerCommand[]
  ): Promise<{ state: GameState; report: QuarterReport }> {
    const res = await this.dispatch({
      id: this.nextId(),
      type: 'STEP_QUARTER',
      payload: { state, commands },
    });
    if (res.type !== 'STEP_QUARTER_RESULT') {
      throw new Error(`Unexpected response type: ${res.type}`);
    }
    return res.payload;
  }

  async previewComponent(
    state: GameState,
    draft: StartComponentRdPayload
  ): Promise<ComponentPreviewResult> {
    const res = await this.dispatch({
      id: this.nextId(),
      type: 'PREVIEW_COMPONENT',
      payload: { state, draft },
    });
    if (res.type !== 'PREVIEW_COMPONENT_RESULT') {
      throw new Error(`Unexpected response type: ${res.type}`);
    }
    return res.payload;
  }

  async previewVehicle(
    state: GameState,
    draft: StartModelDesignPayload
  ): Promise<VehiclePreviewResult> {
    const res = await this.dispatch({
      id: this.nextId(),
      type: 'PREVIEW_VEHICLE',
      payload: { state, draft },
    });
    if (res.type !== 'PREVIEW_VEHICLE_RESULT') {
      throw new Error(`Unexpected response type: ${res.type}`);
    }
    return res.payload;
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const entry of this.pending.values()) {
      entry.reject(new Error('SimWorkerClient disposed'));
    }
    this.pending.clear();
  }
}

export const simWorkerClient = new SimWorkerClient();
