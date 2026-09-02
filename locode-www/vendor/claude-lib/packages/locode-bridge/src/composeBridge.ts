export interface LocodeAgentComposeRequest {
  prompt: string;
  applicationId?: string | undefined;
  applicationMapRevision?: number | undefined;
  selectedNodeIds?: string[] | undefined;
}

type Listener = (request: LocodeAgentComposeRequest) => void;

let pendingRequest: LocodeAgentComposeRequest | undefined;
const listeners = new Set<Listener>();

export function publishLocodeAgentCompose(request: LocodeAgentComposeRequest): {
  accepted: true;
  pending: boolean;
} {
  pendingRequest = request;
  if (listeners.size > 0) {
    for (const listener of listeners) listener(request);
    pendingRequest = undefined;
  }
  return { accepted: true, pending: listeners.size === 0 };
}

export function subscribeLocodeAgentCompose(listener: Listener): () => void {
  listeners.add(listener);
  if (pendingRequest) {
    const request = pendingRequest;
    pendingRequest = undefined;
    queueMicrotask(() => {
      if (listeners.has(listener)) listener(request);
    });
  }
  return () => listeners.delete(listener);
}
