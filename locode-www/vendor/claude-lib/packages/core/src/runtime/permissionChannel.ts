import type { PermissionAdapter } from '../adapters/types.js';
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

  constructor(
    private readonly adapter: PermissionAdapter,
    private readonly sessionId: string,
  ) {}

  async *request(
    request: Omit<ToolPermissionRequest, 'sessionId'>,
  ): AsyncGenerator<AgentStreamEvent, PermissionDecision> {
    const fullRequest: ToolPermissionRequest = {
      ...request,
      sessionId: this.sessionId,
    };
    const initialDecision: PermissionDecision = fullRequest.forceAsk
      ? { behavior: 'ask', message: fullRequest.message }
      : await this.adapter.decide(fullRequest);
    const decisionPromise =
      initialDecision.behavior === 'ask'
        ? this.waitForDecision(fullRequest)
        : Promise.resolve(initialDecision);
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
    yield event;

    const decision = await decisionPromise;

    const resolved: PermissionResolvedEvent = {
      type: 'permission_resolved',
      requestId: fullRequest.requestId,
      decision,
    };
    yield resolved;
    return decision;
  }

  async resolve(requestId: string, decision: PermissionDecision): Promise<void> {
    const pending = this.pending.get(requestId);
    if (!pending) {
      throw new Error(`No pending permission request: ${requestId}`);
    }
    this.pending.delete(requestId);
    pending.resolve(decision);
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
