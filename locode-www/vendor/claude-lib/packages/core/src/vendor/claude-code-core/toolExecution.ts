import { restoreBatch } from '../../runtime/batchProgress.js';
import type { AgentStreamEvent } from '../../protocol/events.js';
import type { PermissionDecision, ToolPermissionRequest } from '../../protocol/permissions.js';
import type { SkillEffort } from '../../protocol/skills.js';
import type { RuntimeToolCall } from '../../protocol/tools.js';
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js';
import { createRuntimeSkillProvider } from '../../runtime/skills.js';
import type {
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  ToolPermissionService,
  ToolServices,
} from '../../tools/types.js';
import { resolveWorkspaceWriterScopes, toolError } from '../../tools/types.js';
import { errorToMessage } from './queryHelpers.js';
import {
  createAgentTraceContext,
  emitAgentTrace,
  toAgentTraceError,
  type AgentTraceContext,
} from '../../protocol/trace.js';
import { randomUUID } from '../../runtime/ids.js';
import type { ToolLoopGuard } from '../../runtime/toolLoopGuard.js';
import { admitRuntimeToolCall } from '../../tools/toolInputAdmission.js';

export async function* executeToolCall(input: {
  toolCall: RuntimeToolCall;
  tools: RuntimeTool[];
  /** Host verification contracts include deferred tools without activating their execution. */
  verificationTools: RuntimeTool[];
  container: RuntimeContainer;
  agentId?: string;
  runSubagent(input: {
    agentType: string;
    description: string;
    prompt: string;
    model?: string;
    allowedTools?: string[];
    effort?: SkillEffort;
    maxTurns?: number;
    parentToolUseId?: string;
    runInBackground?: boolean;
    access?: 'read' | 'write';
    writeScopes?: string[];
    acceptanceCriteria?: string[];
    referencedPaths?: string[];
    contextSummary?: string;
  }): AsyncGenerator<AgentStreamEvent, string>;
  trace?: AgentTraceContext;
  writerScopes?: string[];
  loopGuard?: ToolLoopGuard;
  hasSkillInstructions?: ToolExecutionContext['hasSkillInstructions'];
  /** Finalize runtime-owned evidence before budgeting, emitting or recording the result. */
  finalizeResult?(result: ToolExecutionResult): Promise<ToolExecutionResult>;
}): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
  const { toolCall, tools, container, agentId } = input;
  const trace = input.trace
    ? createAgentTraceContext({
        ...input.trace,
        toolUseId: toolCall.id,
        spanId: `span_${randomUUID()}`,
        parentSpanId: input.trace.spanId,
      })
    : undefined;
  if (trace) {
    emitAgentTrace(container.adapters.trace, {
      source: 'core.runtime',
      level: 'info',
      category: 'tool',
      name: 'tool.execution.started',
      context: trace,
      data: { toolName: toolCall.name },
    });
  }
  yield {
    type: 'tool_use_start',
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    input: toolCall.input,
    agentId,
    rootRunId: trace?.rootRunId,
  };

  const tool = tools.find((candidate) => candidate.name === toolCall.name);
  if (!tool) {
    const result = toolError(`Tool is not available: ${toolCall.name}`);
    input.loopGuard?.recordRejectedObservation(toolCall, result, 'unavailable');
    if (trace) {
      emitAgentTrace(container.adapters.trace, {
        source: 'core.runtime',
        level: 'error',
        category: 'tool',
        name: 'tool.execution.failed',
        context: trace,
        data: { toolName: toolCall.name, reason: 'unavailable', executed: false },
      });
    }
    yield {
      type: 'tool_result',
      toolUseId: toolCall.id,
      toolName: toolCall.name,
      result: result.content,
      isError: true,
      agentId,
    };
    return result;
  }

  const writerOwner =
    trace?.runId ?? stringMetadata(container.metadata, 'runId') ?? `session:${container.sessionId}`;
  const context: ToolExecutionContext = {
    services: createToolServices(container, input.verificationTools, trace),
    toolUseId: toolCall.id,
    agentId,
    rootRunId: trace?.rootRunId,
    toolResultMaxChars: container.context?.toolResultBudget?.maxModelChars,
    trace,
    traceSink: container.adapters.trace,
    hasSkillInstructions: input.hasSkillInstructions,
    runSubagent: (subagentInput) => input.runSubagent(subagentInput),
    subagents: container.subagentCoordinator,
    acquireWorkspaceWriter: async (targets) => {
      const writerLeaseScopes = !input.writerScopes?.length
        ? []
        : targets?.length
          ? await Promise.all(
              targets.map((target) =>
                container.adapters.workspace.resolvePath(target, container.currentDirectory),
              ),
            )
          : await resolveWorkspaceWriterScopes(
              tool,
              toolCall.input,
              context.services,
              input.writerScopes,
            );
      const release = await container.subagentCoordinator.acquireWriter(
        writerOwner,
        container.abortController.signal,
        writerLeaseScopes,
      );
      if (trace) {
        emitAgentTrace(container.adapters.trace, {
          source: 'core.runtime',
          level: 'debug',
          category: 'workspace',
          name: 'workspace.writer.acquired',
          context: trace,
          data: { owner: writerOwner, toolName: tool.name, scopes: writerLeaseScopes },
        });
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        release();
        if (trace) {
          emitAgentTrace(container.adapters.trace, {
            source: 'core.runtime',
            level: 'debug',
            category: 'workspace',
            name: 'workspace.writer.released',
            context: trace,
            data: { toolName: tool.name },
          });
        }
      };
    },
  };

  let result: ToolExecutionResult;
  let releaseWriter: (() => void) | undefined;
  let executionError: unknown;
  let executed = false;
  const deferred = input.loopGuard?.before(toolCall, tool);
  try {
    if (!deferred) admitRuntimeToolCall(toolCall, tools);
    if (
      !deferred &&
      tool.effects?.workspace === 'write' &&
      tool.effects.observationOnly?.(toolCall.input) !== true
    ) {
      context.services.abortSignal.throwIfAborted();
      await resolveWorkspaceWriterScopes(
        tool,
        toolCall.input,
        context.services,
        input.writerScopes,
      );
      context.services.abortSignal.throwIfAborted();
    }
    if (
      !deferred &&
      tool.effects?.workspace === 'write' &&
      tool.effects.workspaceLease !== 'manual'
    ) {
      releaseWriter = await context.acquireWorkspaceWriter?.();
    }
    if (deferred) result = deferred.result;
    else {
      executed = true;
      result = yield* drainTool(tool.execute(toolCall.input, context), (event) =>
        input.loopGuard?.recordWorkspaceEvent(event),
      );
    }
  } catch (error) {
    executionError = error;
    result = toolError(errorToMessage(error), error, stableErrorCode(error));
  } finally {
    releaseWriter?.();
  }
  if (input.finalizeResult && !result.isError) result = await input.finalizeResult(result);
  input.loopGuard?.recordObservation(toolCall, result, tool, {
    toolInvoked: executed,
    deferred: Boolean(deferred),
  });
  const guarded = deferred ?? input.loopGuard?.after(toolCall, result, tool);
  if (guarded) result = guarded.result;
  if (trace && guarded?.diagnostic) {
    emitAgentTrace(container.adapters.trace, {
      source: 'core.runtime',
      level: 'warn',
      category: 'tool',
      name: `tool.loop.${guarded.diagnostic.action}`,
      context: trace,
      data: {
        toolName: toolCall.name,
        ...guarded.diagnostic,
        observations: input.loopGuard?.getObservations(),
      },
    });
  }
  const modelContent = applyToolResultBudget(result, container.context?.toolResultBudget);
  const eventResult =
    result.isError || modelContent.truncated ? result.content : (result.data ?? result.content);

  if (trace) {
    emitAgentTrace(container.adapters.trace, {
      source: 'core.runtime',
      level: result.isError ? 'error' : 'info',
      category: 'tool',
      name: result.isError ? 'tool.execution.failed' : 'tool.execution.completed',
      context: trace,
      data: {
        toolName: toolCall.name,
        isError: Boolean(result.isError),
        executed,
        errorCode: result.errorCode,
        ...safeToolTraceData(result.data),
      },
      ...(result.isError
        ? {
            error: executionError
              ? toAgentTraceError(executionError)
              : { message: result.content, code: result.errorCode },
          }
        : {}),
    });
  }
  yield {
    type: 'tool_result',
    toolUseId: toolCall.id,
    toolName: toolCall.name,
    result: eventResult,
    isError: result.isError,
    agentId,
    rootRunId: trace?.rootRunId,
    errorCode: result.errorCode,
  };
  return {
    ...result,
    content: modelContent.content,
    modelVisibleContent: modelContent.content,
    fullResult: modelContent.truncated ? result.content : result.fullResult,
  };
}

function safeToolTraceData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const allowed = [
    'workOrderHash',
    'contextPackHash',
    'pageHash',
    'pageBytes',
    'submission',
    'contextChars',
    'contextResourceCount',
    'cached',
  ];
  return Object.fromEntries(
    allowed
      .filter((key) => ['string', 'number', 'boolean'].includes(typeof source[key]))
      .map((key) => [key, source[key]]),
  );
}

export function toolResultMetadata(
  result: ToolExecutionResult,
): Record<string, unknown> | undefined {
  const metadata: Record<string, unknown> = {};
  if (result.isError) metadata.isError = true;
  if (result.data !== undefined) metadata.data = result.data;
  if (result.fullResult !== undefined) metadata.fullResult = result.fullResult;
  if (result.modelVisibleContent !== undefined && result.modelVisibleContent !== result.content) {
    metadata.modelVisibleContent = result.modelVisibleContent;
  }
  if (result.contextPatch !== undefined) metadata.contextPatch = result.contextPatch;
  if (result.errorCode !== undefined) metadata.errorCode = result.errorCode;
  if (!result.isError && result.contextSource === 'skill_reference') {
    metadata.contextSource = result.contextSource;
  }
  if (result.newMessages?.length) metadata.newMessages = result.newMessages.length;
  return Object.keys(metadata).length > 0 ? metadata : undefined;
}

function applyToolResultBudget(
  result: ToolExecutionResult,
  budget?: { maxModelChars?: number; preserveFullResult?: boolean },
): { content: string; truncated: boolean } {
  const configured = budget?.maxModelChars;
  const source = result.modelVisibleContent ?? result.content;
  if (!configured || configured <= 0 || source.length <= configured) {
    return { content: source, truncated: false };
  }
  const head = Math.max(0, Math.floor(configured * 0.65));
  const tail = Math.max(0, configured - head);
  const content = [
    source.slice(0, head),
    `\n\n[Tool result truncated for model context: ${source.length} chars total, ${configured} chars shown. Narrow the request or use offsets/includes for more detail.]\n\n`,
    source.slice(source.length - tail),
  ].join('');
  return { content, truncated: true };
}

async function* drainTool(
  generator: AsyncGenerator<AgentStreamEvent, ToolExecutionResult>,
  observe?: (event: AgentStreamEvent) => void,
): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
  try {
    while (true) {
      const step = await generator.next();
      if (step.done === true) return step.value;
      observe?.(step.value);
      yield step.value;
    }
  } finally {
    await generator.return(undefined as never);
  }
}

function createToolServices(
  container: RuntimeContainer,
  tools: RuntimeTool[],
  trace?: AgentTraceContext,
): ToolServices {
  const skillsProvider = createRuntimeSkillProvider(container.adapters);
  return {
    sessionId: container.sessionId,
    cwd: container.cwd,
    currentDirectory: container.currentDirectory,
    workspace: container.adapters.workspace,
    permissionChannel: createPermissionService(container, trace),
    appState: container.appState,
    fileState: container.fileState,
    abortSignal: container.abortController.signal,
    planMode: container.planMode,
    attachmentStore: container.attachmentStore,
    webFetch: container.webFetch,
    webFetchClient: container.webFetchClient,
    skillsProvider,
    readBatchProgress: trace?.agentId
      ? undefined
      : () => restoreBatch(container.adapters.storage, container.sessionId),
    readBatchResource: async (path) => {
      const verifier = tools.find(
        (tool) =>
          tool.taskVerification?.targetKind === 'resource' && tool.taskVerification.supports(path),
      )?.taskVerification;
      if (!verifier) throw new Error('No host native resource verifier is available.');
      return await verifier.read(path, {
        workspace: container.adapters.workspace,
        currentDirectory: container.currentDirectory,
        abortSignal: container.abortController.signal,
      });
    },
    activateSkillsForPaths: async (paths) => {
      await skillsProvider?.activateForPaths?.(paths, {
        cwd: container.currentDirectory,
        workspace: container.adapters.workspace,
      });
    },
    mcp: container.adapters.mcp,
    lsp: container.adapters.lsp,
    subagents: container.subagents,
  };
}

function createPermissionService(
  container: RuntimeContainer,
  trace?: AgentTraceContext,
): ToolPermissionService {
  return {
    async *request(request: Omit<ToolPermissionRequest, 'sessionId'>) {
      const permissionTrace = trace
        ? createAgentTraceContext({
            ...trace,
            spanId: `span_${randomUUID()}`,
            parentSpanId: trace.spanId,
          })
        : undefined;
      if (permissionTrace) {
        emitAgentTrace(container.adapters.trace, {
          source: 'core.runtime',
          level: 'info',
          category: 'permission',
          name: 'permission.requested',
          context: permissionTrace,
          data: { requestId: request.requestId, toolName: request.toolName },
        });
      }
      if (
        !request.forceAsk &&
        isAllowedByActiveSkill(request.toolName, container.appState.get().skillAllowedTools)
      ) {
        const decision: PermissionDecision = { behavior: 'allow' };
        yield {
          type: 'permission_resolved',
          requestId: request.requestId,
          decision,
        };
        if (permissionTrace) {
          emitAgentTrace(container.adapters.trace, {
            source: 'core.runtime',
            level: 'info',
            category: 'permission',
            name: 'permission.resolved',
            context: permissionTrace,
            data: { requestId: request.requestId, behavior: decision.behavior, automatic: true },
          });
        }
        return decision;
      }
      const decision = yield* container.permissionChannel.request({
        ...request,
        runId: request.runId ?? stringMetadata(container.metadata, 'runId'),
        displayName: request.displayName ?? stringMetadata(container.metadata, 'displayName'),
      });
      if (permissionTrace) {
        emitAgentTrace(container.adapters.trace, {
          source: 'core.runtime',
          level: decision.behavior === 'deny' ? 'warn' : 'info',
          category: 'permission',
          name: 'permission.resolved',
          context: permissionTrace,
          data: { requestId: request.requestId, behavior: decision.behavior },
        });
      }
      return decision;
    },
  };
}

function stableErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

function stringMetadata(
  metadata: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = metadata?.[key];
  return typeof value === 'string' ? value : undefined;
}

function isAllowedByActiveSkill(toolName: string, allowedTools: string[] | undefined): boolean {
  if (!allowedTools?.length) return false;
  const normalizedTool = normalizeToolName(toolName);
  return allowedTools.some((allowed) => {
    const normalizedAllowed = normalizeToolName(allowed);
    return (
      normalizedAllowed === '*' ||
      normalizedAllowed === normalizedTool ||
      normalizedAllowed === `${normalizedTool}:*`
    );
  });
}

function normalizeToolName(value: string): string {
  return value.trim().split(/[(:\s]/, 1)[0] ?? value.trim();
}
