import { calculateApplicationMapTopologyLayout } from './layout';
import type {
  ApplicationMapLayoutWorkerRequest,
  ApplicationMapLayoutWorkerResponse,
} from './application-map-worker-types';

interface WorkerScope {
  onmessage: ((event: MessageEvent<ApplicationMapLayoutWorkerRequest>) => void) | null;
  postMessage: (message: ApplicationMapLayoutWorkerResponse) => void;
}

const workerScope = globalThis as unknown as WorkerScope;
workerScope.onmessage = (event) => {
  const request = event.data;
  try {
    workerScope.postMessage({
      id: request.id,
      ok: true,
      result: calculateApplicationMapTopologyLayout(request.topology, request.direction),
    });
  } catch (error) {
    workerScope.postMessage({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
