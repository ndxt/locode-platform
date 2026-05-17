import type { PermissionAdapter } from '../adapters/types.js'
import type { AgentStreamEvent, PermissionRequestEvent, PermissionResolvedEvent } from '../protocol/events.js'
import type { PermissionDecision, ToolPermissionRequest } from '../protocol/permissions.js'

type Pending = {
  resolve: (decision: PermissionDecision) => void
  reject: (error: unknown) => void
}

export class PermissionChannel {
  private readonly pending = new Map<string, Pending>()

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
    }
    const initialDecision: PermissionDecision = fullRequest.forceAsk
      ? { behavior: 'ask', message: fullRequest.message }
      : await this.adapter.decide(fullRequest)
    const decisionPromise =
      initialDecision.behavior === 'ask'
        ? this.waitForDecision(fullRequest.requestId)
        : Promise.resolve(initialDecision)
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
    }
    yield event

    const decision = await decisionPromise

    const resolved: PermissionResolvedEvent = {
      type: 'permission_resolved',
      requestId: fullRequest.requestId,
      decision,
    }
    yield resolved
    return decision
  }

  async resolve(requestId: string, decision: PermissionDecision): Promise<void> {
    const pending = this.pending.get(requestId)
    if (!pending) {
      throw new Error(`No pending permission request: ${requestId}`)
    }
    this.pending.delete(requestId)
    pending.resolve(decision)
  }

  rejectAll(error: unknown): void {
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
  }

  private waitForDecision(requestId: string): Promise<PermissionDecision> {
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject })
    })
  }
}
