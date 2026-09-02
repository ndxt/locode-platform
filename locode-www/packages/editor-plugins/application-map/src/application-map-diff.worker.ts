import { diffApplicationMapCompactGraphs } from './compact-diff';
import type {
  ApplicationMapDiffWorkerRequest,
  ApplicationMapDiffWorkerResponse,
} from './application-map-worker-types';

interface WorkerScope {
  onmessage: ((event: MessageEvent<ApplicationMapDiffWorkerRequest>) => void) | null;
  postMessage: (message: ApplicationMapDiffWorkerResponse) => void;
}

const workerScope = globalThis as unknown as WorkerScope;
workerScope.onmessage = (event) => {
  const request = event.data;
  try {
    workerScope.postMessage({
      id: request.id,
      ok: true,
      result: diffApplicationMapCompactGraphs(request.before, request.after),
    });
  } catch (error) {
    workerScope.postMessage({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
