import type { Handler } from 'hono';
import { createHash } from 'node:crypto';
import {
  ResearchSourceError,
  type ModelAdapter,
  type ResearchSourceScope,
  type ResearchSearchProvider,
  type ThinkingRuntimeOptions,
} from '@local/claude-code-agent-runtime/core';
import {
  createNodeResearchSourceService,
  type ZhipuResearchSearchObservation,
} from '@local/claude-code-agent-runtime/node';
import { RuntimeIdentityError, type RuntimeIdentity } from './runtimeIdentity.js';
import { RuntimeScopeError, type RuntimeScope, type RuntimeScopeRequest } from './runtimeScope.js';
import {
  summarizeAgentTracePayload,
  toPublicTraceError,
  type AgentTraceStore,
  type AgentTraceRequestContext,
} from './agentTrace.js';
import type { ModelSchedulerStatusEvent } from './modelAdmissionScheduler.js';

export interface ResearchSearchProviderContext {
  scope: Readonly<ResearchSourceScope>;
  requestHeaders: Headers;
}
export type ResolvedResearchSearchProvider =
  | ResearchSearchProvider
  | undefined
  | {
      provider: ResearchSearchProvider;
      responseHeaders: Record<string, string>;
    };

export interface ResearchSearchHandlerOptions {
  authenticate(headers: Headers): Promise<RuntimeIdentity>;
  authorizeScope(request: RuntimeScopeRequest): Promise<RuntimeScope>;
  resolveProvider(
    input: ResearchSearchProviderContext,
  ): ResolvedResearchSearchProvider | Promise<ResolvedResearchSearchProvider>;
}

/** Explicit independent provider selection; unsupported modes never fall back to a model. */
export function selectResearchSearchProvider(options: {
  mode?: string;
  modelProvider: () => ResolvedResearchSearchProvider;
  zhipuProvider: () => ResolvedResearchSearchProvider;
}): ResolvedResearchSearchProvider {
  const mode = options.mode ?? 'model';
  if (mode === 'model') return options.modelProvider();
  if (mode === 'zhipu_mcp') return options.zhipuProvider();
  return async () => ({
    status: 'unsupported',
    reason: 'Configured research search provider is unsupported.',
  });
}

/** Existing trace-off policy applies to independent MCP search; only fixed safe counters are logged. */
export function createResearchMcpTraceObserver(options: {
  traceStore: AgentTraceStore;
  traceRequest: AgentTraceRequestContext;
  scope: Readonly<ResearchSourceScope>;
}): (event: ZhipuResearchSearchObservation) => void {
  return (event) => {
    if (options.traceRequest.captureLevel === 'off') return;
    options.traceStore.append(
      options.traceStore.createEvent({
        context: options.traceRequest.context,
        category: 'tool',
        name: `research.search.${event.phase}`,
        level: event.phase === 'failed' ? 'warn' : 'info',
        durationMs: event.durationMs,
        data: {
          provider: 'zhipu_mcp',
          route: '/api/agent/research/search',
          applicationId: options.scope.applicationId,
          topUnit: options.scope.topUnit,
          ownerFingerprint: options.scope.ownerFingerprint,
          phase: event.phase,
          httpExchanges: event.httpExchanges,
          toolCalls: event.toolCalls,
          responseBytes: event.responseBytes,
          durationMs: event.durationMs,
        },
      }),
    );
  };
}

/** Native developer authorization precedes provider access; supplied tenant identity never grants access. */
export function createResearchSearchHandler(options: ResearchSearchHandlerOptions): Handler {
  return async (context) => {
    try {
      const body: unknown = await context.req.json().catch(() => undefined);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
      const input = body as Record<string, unknown>;
      if (
        Object.keys(input).some(
          (key) =>
            !['query', 'maxResults', 'domains', 'applicationId', 'topUnit', 'sessionId'].includes(
              key,
            ),
        ) ||
        typeof input.query !== 'string' ||
        !input.query.trim() ||
        input.query.length > 4_000 ||
        typeof input.applicationId !== 'string' ||
        !input.applicationId.trim() ||
        typeof input.sessionId !== 'string' ||
        !input.sessionId.trim() ||
        input.sessionId !== input.sessionId.trim() ||
        input.sessionId.length > 256 ||
        (input.topUnit !== undefined &&
          (typeof input.topUnit !== 'string' || !input.topUnit.trim())) ||
        (input.maxResults !== undefined &&
          (!Number.isSafeInteger(input.maxResults) || (input.maxResults as number) < 1)) ||
        (input.domains !== undefined &&
          (!Array.isArray(input.domains) ||
            input.domains.some((domain) => typeof domain !== 'string')))
      )
        throw invalid();
      const headers = context.req.raw.headers;
      const identity = await options.authenticate(headers);
      const authorized = await options.authorizeScope({
        applicationId: input.applicationId,
        userId: identity.userId,
        manage: true,
        headers,
      });
      if (
        authorized.applicationId !== input.applicationId ||
        (input.topUnit !== undefined && input.topUnit !== authorized.topUnit)
      )
        throw new RuntimeScopeError(403);
      const scope: ResearchSourceScope = Object.freeze({
        applicationId: authorized.applicationId,
        topUnit: authorized.topUnit,
        sessionId: input.sessionId,
        ownerFingerprint: createHash('sha256')
          .update(JSON.stringify({ userCode: identity.userId }))
          .digest('hex'),
      });
      const resolved = await options.resolveProvider({ scope, requestHeaders: headers });
      const provider = typeof resolved === 'function' ? resolved : resolved?.provider;
      if (resolved && typeof resolved !== 'function')
        for (const [key, value] of Object.entries(resolved.responseHeaders))
          context.header(key, value);
      const service = createNodeResearchSourceService({
        scope,
        ...(provider ? { searchProvider: provider } : {}),
      });
      return context.json(
        await service.search(
          {
            query: input.query,
            ...(input.maxResults !== undefined ? { maxResults: input.maxResults as number } : {}),
            ...(input.domains !== undefined ? { domains: input.domains as string[] } : {}),
          },
          context.req.raw.signal,
        ),
      );
    } catch (error) {
      if (error instanceof RuntimeIdentityError || error instanceof RuntimeScopeError)
        return context.json({ error: error.message }, error.status);
      if (error instanceof ResearchSourceError && error.code === 'RESEARCH_INPUT_INVALID')
        return context.json({ error: error.message }, 400);
      return context.json({ error: 'Research search service is unavailable.' }, 503);
    }
  };
}

/** Records one real model stream in the existing server trace store; never creates or replays a model. */
export function createResearchModelTraceAdapter(options: {
  modelAdapter: ModelAdapter;
  traceStore: AgentTraceStore;
  traceRequest: AgentTraceRequestContext;
  provider: string;
  model: string;
  scope: Readonly<ResearchSourceScope>;
  thinking?: ThinkingRuntimeOptions;
  readObservedUsage?: () => unknown;
  subscribeStatus?: (
    requestId: string,
    listener: (event: ModelSchedulerStatusEvent) => void,
  ) => () => void;
}): ModelAdapter {
  return {
    async *stream(request) {
      const { context } = options.traceRequest;
      const startedAt = Date.now();
      let eventCount = 0;
      let firstEventAt: number | undefined;
      let terminal = false;
      let missingTerminal = false;
      let failure: unknown;
      let stopReason: string | null | undefined;
      let usage: unknown;
      const append = (name: string, data: Record<string, unknown>, error?: unknown) =>
        options.traceStore.append(
          options.traceStore.createEvent({
            context,
            category: 'model',
            name,
            ...(error
              ? {
                  level: request.signal?.aborted ? 'warn' : 'error',
                  error: toPublicTraceError(error, 'model-adapter'),
                }
              : {}),
            data: {
              provider: options.provider,
              model: options.model,
              querySource: 'locode_research_search',
              applicationId: options.scope.applicationId,
              topUnit: options.scope.topUnit,
              ownerFingerprint: options.scope.ownerFingerprint,
              ...data,
            },
            ...(name !== 'model.proxy.started' && name !== 'model.scheduler.status'
              ? { durationMs: Math.max(0, Date.now() - startedAt) }
              : {}),
          }),
        );
      append('model.proxy.started', {
        route: '/api/agent/research/search',
        messageCount: request.messages.length,
        toolCount: request.tools.length,
      });
      const unsubscribe = context.modelRequestId
        ? options.subscribeStatus?.(context.modelRequestId, (event) =>
            append('model.scheduler.status', { ...event }),
          )
        : undefined;
      try {
        for await (const event of options.modelAdapter.stream({
          ...request,
          trace: context,
          thinking: request.thinking ?? options.thinking,
          metadata: { ...(request.metadata ?? {}), provider: options.provider },
        })) {
          eventCount += 1;
          firstEventAt ??= Date.now();
          if (event.type === 'message_stop') {
            terminal = true;
            usage = event.usage;
            stopReason = event.stopReason;
          } else if (event.type === 'error') {
            terminal = true;
            failure = event.error;
          }
          yield event;
        }
        if (!terminal) {
          missingTerminal = true;
          throw new ResearchSourceError(
            'RESEARCH_SEARCH_FAILED',
            'Research model stream ended without a terminal event.',
            true,
          );
        }
      } catch (error) {
        failure = error;
        throw error;
      } finally {
        unsubscribe?.();
        const observed = options.readObservedUsage?.();
        const actualUsage = observed ?? usage;
        const aborted = request.signal?.aborted ?? false;
        append(
          aborted
            ? 'model.proxy.aborted'
            : missingTerminal
              ? 'model.proxy.incomplete'
              : failure
                ? 'model.proxy.failed'
                : !terminal
                  ? 'model.proxy.incomplete'
                  : 'model.proxy.completed',
          {
            route: '/api/agent/research/search',
            streamEvents: eventCount,
            stopReason,
            usagePresent: actualUsage !== undefined && actualUsage !== null,
            ...(actualUsage !== undefined && actualUsage !== null
              ? { usage: summarizeAgentTracePayload({ usage: actualUsage }).usage }
              : {}),
            firstEventLatencyMs:
              firstEventAt === undefined ? undefined : Math.max(0, firstEventAt - startedAt),
            protocolOutcome: aborted
              ? 'client_abort'
              : missingTerminal
                ? 'missing_terminal'
                : failure
                  ? 'provider_failed'
                  : terminal
                    ? 'completed'
                    : 'missing_terminal',
          },
          failure,
        );
      }
    },
  };
}

function invalid(): ResearchSourceError {
  return new ResearchSourceError(
    'RESEARCH_INPUT_INVALID',
    'Research search requires a bounded query and application/session identity.',
  );
}
