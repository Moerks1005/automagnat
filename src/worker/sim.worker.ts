import { executeWorkerRequestSync } from './executeRequest';
import type { WorkerRequest, WorkerResponse } from './protocol';

const workerCtx = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

if (typeof self !== 'undefined' && typeof workerCtx.postMessage === 'function') {
  workerCtx.onmessage = (event: MessageEvent<WorkerRequest>) => {
    const response = executeWorkerRequestSync(event.data);
    workerCtx.postMessage(response);
  };
}
