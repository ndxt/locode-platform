import type { PermissionAdapter, StorageAdapter } from '../adapters/types.js';
import type {
  AgentStreamEvent,
  PermissionRequestEvent,
  PermissionResolvedEvent,
} from '../protocol/events.js';
import type { PermissionDecision, ToolPermissionRequest } from '../protocol/permissions.js';

type Pending = {
  resolve: (decision: PermissionDecision) => void;
  reject: (error: unknown) => void;
  request: ToolPermissionRequest;
};

export class PermissionChannel {
  private readonly pending = new Map<string, Pending>();
  private grants = new Set<string>();
  private loaded?: Promise<void>;
  private resolutionQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly adapter: PermissionAdapter,
    private readonly sessionId: string,
    private readonly storage?: StorageAdapter,
    private readonly resume = true,
  ) {}

  private async loadGrants(): Promise<void> {
    this.loaded ??= (async () => {
      if (!this.resume) return;
      const saved = await this.storage?.readAgentMetadata(`permission-grants-${this.sessionId}`);
      if (saved?.version === 1 && Array.isArray(saved.scopes)) {
        this.grants = new Set(
          saved.scopes.filter((value): value is string => typeof value === 'string'),
        );
      }
    })();
    await this.loaded;
  }

  private isGranted(request: ToolPermissionRequest): boolean {
    return (
      !request.forceAsk &&
      request.toolName !== 'AskUserQuestion' &&
      (this.grants.has('*') || this.grants.has(similarPermissionScope(request.toolName)))
    );
  }

  async *request(
    request: Omit<ToolPermissionRequest, 'sessionId'>,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentStreamEvent, PermissionDecision> {
    const fullRequest: ToolPermissionRequest = {
      ...request,
      sessionId: this.sessionId,
    };
    signal?.throwIfAborted();
    await waitForPreparation(this.loadGrants(), signal);
    let initialDecision: PermissionDecision = fullRequest.forceAsk
      ? { behavior: 'ask', message: fullRequest.message }
      : await waitForPreparation(Promise.resolve(this.adapter.decide(fullRequest)), signal);
    // A user grant only replaces an interactive prompt, never a host policy denial.
    if (initialDecision.behavior === 'ask' && this.isGranted(fullRequest)) {
      initialDecision = { behavior: 'allow' };
    }
    signal?.throwIfAborted();
    const decisionPromise =
      initialDecision.behavior === 'ask'
        ? this.waitForDecision(fullRequest)
        : Promise.resolve(initialDecision);
    const onAbort = () => {
      const pending = this.pending.get(fullRequest.requestId);
      if (!pending) return;
      this.pending.delete(fullRequest.requestId);
      pending.reject(signal?.reason ?? new Error('Permission request aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    // The consumer may not yet have advanced past the yielded request event.
    void decisionPromise.catch(() => {});
    const event: PermissionRequestEvent = {
      type: 'permission_request',
      requestId: fullRequest.requestId,
      toolUseId: fullRequest.toolUseId,
      toolName: fullRequest.toolName,
      input: fullRequest.input,
      message: fullRequest.message,
      preview: fullRequest.preview,
      suggestions: initialDecision.behavior === 'ask' ? initialDecision.suggestions : undefined,
      agentId: fullRequest.agentId,
      runId: fullRequest.runId,
      displayName: fullRequest.displayName,
    };
    try {
      yield event;
      const decision = await decisionPromise;
      const resolved: PermissionResolvedEvent = {
        type: 'permission_resolved',
        requestId: fullRequest.requestId,
        decision,
      };
      yield resolved;
      return decision;
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async resolve(requestId: string, decision: PermissionDecision): Promise<void> {
    const result = this.resolutionQueue.then(() => this.resolveQueued(requestId, decision));
    this.resolutionQueue = result.catch(() => {});
    await result;
  }

  private async resolveQueued(requestId: string, decision: PermissionDecision): Promise<void> {
    const pending = this.pending.get(requestId);
    if (!pending) {
      throw new Error(`No pending permission request: ${requestId}`);
    }
    if (
      decision.behavior === 'allow' &&
      decision.scope &&
      !pending.request.forceAsk &&
      pending.request.toolName !== 'AskUserQuestion'
    ) {
      await this.loadGrants();
      const next = new Set(this.grants);
      next.add(
        decision.scope === 'session' ? '*' : similarPermissionScope(pending.request.toolName),
      );
      await this.storage?.writeAgentMetadata(
        `permission-grants-${this.sessionId}`,
        { version: 1, scopes: [...next] },
        this.sessionId,
      );
      this.grants = next;
    }
    this.pending.delete(requestId);
    pending.resolve(decision);
    // Parallel tool calls may already be waiting on the same approval.
    for (const [id, other] of this.pending) {
      if (this.isGranted(other.request)) {
        this.pending.delete(id);
        other.resolve({ behavior: 'allow' });
      }
    }
  }

  rejectAll(error: unknown): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
  }

  rejectForRun(runId: string, error: unknown): void {
    for (const [requestId, pending] of this.pending) {
      if (pending.request.runId !== runId) continue;
      pending.reject(error);
      this.pending.delete(requestId);
    }
  }

  private waitForDecision(request: ToolPermissionRequest): Promise<PermissionDecision> {
    return new Promise((resolve, reject) => {
      this.pending.set(request.requestId, { resolve, reject, request });
    });
  }
}

/** Permission preparation is read-only; a stopped caller must never later open a prompt. */
function waitForPreparation<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  const deadline = AbortSignal.timeout(120_000);
  const active = signal ? AbortSignal.any([deadline, signal]) : deadline;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(active.reason);
    active.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => active.removeEventListener('abort', onAbort));
    if (active.aborted) onAbort();
  });
}

function similarPermissionScope(toolName: string): string {
  if (['Write', 'Edit', 'CreateDirectory', 'Move'].includes(toolName)) return 'workspace-write';
  return `tool:${toolName}`;
}
