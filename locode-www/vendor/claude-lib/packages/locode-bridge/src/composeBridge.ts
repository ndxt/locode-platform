export interface LocodeAgentComposeRequest {
  prompt: string;
  taskId?: string | undefined;
  taskKind?: 'application-map-plan' | 'application-map-realize' | undefined;
  mode?: 'document' | 'continue' | 'page' | 'api' | 'all' | undefined;
  applicationId?: string | undefined;
  applicationMapRevision?: number | undefined;
  proposalRevision?: number | undefined;
  selectedNodeIds?: string[] | undefined;
  selectedFeatureIds?: string[] | undefined;
  selectedMenuItemIds?: string[] | undefined;
  implementationResourceIds?: string[] | undefined;
  requirementsSummary?: string | undefined;
  context?: Record<string, unknown> | undefined;
  /** Compose requests are always user-confirmed; auto submission is intentionally unsupported. */
  autoSubmit?: false | undefined;
}

type Listener = (request: LocodeAgentComposeRequest) => void;

const pendingRequests: LocodeAgentComposeRequest[] = [];
const listeners = new Set<Listener>();

export function publishLocodeAgentCompose(request: LocodeAgentComposeRequest): {
  accepted: true;
  pending: boolean;
} {
  if (listeners.size > 0) {
    for (const listener of listeners) listener(request);
  } else {
    pendingRequests.push(request);
  }
  return { accepted: true, pending: listeners.size === 0 };
}

export function subscribeLocodeAgentCompose(listener: Listener): () => void {
  listeners.add(listener);
  if (pendingRequests.length > 0) {
    const requests = pendingRequests.splice(0, pendingRequests.length);
    for (const request of requests) {
      queueMicrotask(() => {
        if (listeners.has(listener)) listener(request);
      });
    }
  }
  return () => listeners.delete(listener);
}
