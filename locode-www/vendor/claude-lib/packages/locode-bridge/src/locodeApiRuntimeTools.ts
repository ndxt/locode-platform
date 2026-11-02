import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  WorkspaceTextFile,
} from '@local/claude-code-agent-runtime/browser';
import {
  admitRuntimeToolCall,
  commitAtomicTextWrite,
  emitAgentTrace,
  formatSubagentRunsForTool,
} from '@local/claude-code-agent-runtime/browser';
import {
  artifactDiffDigest,
  createLocodeApiWriterSkeleton,
  parseLocodeApiWriterWorkOrder,
  LOCODE_API_WRITER_WORK_ORDER_SCHEMA,
  type LocodeApiWriterWorkOrder,
  type LocodeApiWriterContext,
} from '@local/claude-code-agent-locode-mcp/browser';
import { LOCODE_API_WRITER_AGENT } from './locodeApiWriterAgent.js';
import { normalizeGatewayApiDescription, validateDocument } from '@shenbi/schema';

export const LOCODE_API_DELEGATE_TOOL_NAME = 'mcp__locode_api__delegate';
export const LOCODE_API_CONTEXT_TOOL_NAME = 'mcp__locode_api__context';
export const LOCODE_API_READ_TARGET_TOOL_NAME = 'mcp__locode_api__read_target';
export const LOCODE_API_SUBMIT_TOOL_NAME = 'mcp__locode_api__submit';
export const LOCODE_API_VALIDATE_TOOL_NAME = 'mcp__locode_api__validate';
export const LOCODE_API_DIFF_TOOL_NAME = 'mcp__locode_api__diff';

interface BoundApi {
  order: LocodeApiWriterWorkOrder;
  native: LocodeApiWriterContext;
  nativeHash: string;
  hash: string;
  path: string;
  snapshot: WorkspaceTextFile;
  delivery: string;
  submitted: boolean;
  closed: boolean;
  busy: boolean;
}

export interface LocodeApiRuntimeToolFactoryOptions {
  /** Host-owned authenticated reads; implementations must never trust body identities as grants. */
  readContext?: (
    order: LocodeApiWriterWorkOrder,
    signal?: AbortSignal,
  ) => Promise<LocodeApiWriterContext>;
}

/** Uses the existing subagent coordinator and atomic workspace writer, not a second executor. */
export function createLocodeApiRuntimeToolFactory(
  options: LocodeApiRuntimeToolFactoryOptions = {},
): {
  createTools(validateTool?: RuntimeTool, diffTool?: RuntimeTool): RuntimeTool[];
} {
  const bindings = new Map<string, BoundApi>();
  const noArgs = { type: 'object' as const, properties: {}, additionalProperties: false };
  const boundTool = (
    name: string,
    description: string,
    action: (
      bound: BoundApi,
      context: ToolExecutionContext,
    ) => AsyncGenerator<AgentStreamEvent, ToolExecutionResult>,
    workspace: 'none' | 'read' = 'read',
  ): RuntimeTool => ({
    name,
    description,
    effects: { workspace, external: 'read' },
    inputSchema: noArgs,
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      if (!emptyObject(input))
        return failure('This API tool accepts no arguments.', 'LOCODE_API_INPUT_INVALID');
      const bound = binding(bindings, context);
      if (!bound)
        return failure(
          'This child has no active typed API work order.',
          'LOCODE_API_WORK_ORDER_MISMATCH',
        );
      if (bound.busy)
        return failure('An API work-order operation is already in progress.', 'LOCODE_API_BUSY');
      bound.busy = true;
      try {
        return yield* action(bound, context);
      } catch (error) {
        context.services.abortSignal.throwIfAborted();
        return failure(message(error), 'LOCODE_API_CONTEXT_CHANGED');
      } finally {
        bound.busy = false;
      }
    },
  });
  const refresh = async (bound: BoundApi, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    const fresh = await options.readContext!(structuredClone(bound.order), signal);
    signal?.throwIfAborted();
    if ((await artifactDiffDigest(fresh)) !== bound.nativeHash)
      throw new Error(
        'API native module/target/dependency context changed; review a new work order.',
      );
    signal?.throwIfAborted();
  };
  return {
    createTools(validateTool, diffTool) {
      const tools: RuntimeTool[] = [];
      tools.push({
        name: LOCODE_API_DELEGATE_TOOL_NAME,
        searchTerms: [
          '\u63a5\u53e3\u5b50\u4ee3\u7406',
          '\u63a5\u53e3\u59d4\u6d3e',
          'API\u5b50\u4ee3\u7406',
          'API\u59d4\u6d3e',
          '\u4e13\u7528\u63a5\u53e3\u4ee3\u7406',
        ],
        managedDelegation: true,
        description:
          'Delegates one HTTP Gateway API (GET, POST, PUT or DELETE) from application/generation/module/target versions and dependency contracts. Non-HTTP S/T/M APIs use ordinary workspace/artifact authoring with native metadata. Saves and publication remain parent-owned.',
        effects: { workspace: 'none', external: 'read' },
        inputSchema: {
          type: 'object',
          properties: { work_order: LOCODE_API_WRITER_WORK_ORDER_SCHEMA },
          required: ['work_order'],
          additionalProperties: false,
        },
        async *execute(input, context) {
          let bound: BoundApi | undefined;
          let childId: string | undefined;
          try {
            context.services.abortSignal.throwIfAborted();
            admitRuntimeToolCall(
              { id: context.toolUseId, name: LOCODE_API_DELEGATE_TOOL_NAME, input },
              tools,
            );
            const order = parseLocodeApiWriterWorkOrder(
              (input as { work_order: unknown }).work_order,
            );
            if (!options.readContext)
              return failure(
                'Native API context must be configured by this host.',
                'LOCODE_API_PROFILE_UNAVAILABLE',
              );
            const path = await context.services.workspace.resolvePath(
              order.target.path,
              context.services.currentDirectory,
            );
            const snapshot = await context.services.workspace.readTextWithMetadata(path);
            if (snapshot.exists !== order.target.base.exists)
              return failure(
                'The local API target existence differs from the reviewed create/edit baseline.',
                'AGENT_WRITE_CONFLICT',
              );
            context.services.abortSignal.throwIfAborted();
            const native = await options.readContext(order, context.services.abortSignal);
            context.services.abortSignal.throwIfAborted();
            if (
              native.applicationId !== order.applicationId ||
              native.generation !== order.generation ||
              native.module.moduleId !== order.moduleId ||
              (await artifactDiffDigest(native.target)) !== (await artifactDiffDigest(order.target))
            )
              return failure(
                'Native API context does not match the exact reviewed work order.',
                'LOCODE_API_WORK_ORDER_MISMATCH',
              );
            const references = [
              'skill://locode-api/SKILL.md',
              ...[
                'api-authoring-workflow.md',
                'api-gateway-schema.md',
                'api-contract-metadata.md',
                'nodes/index.md',
              ].map((path) => `skill://locode-api/references/${path}`),
            ];
            const nativeHash = await artifactDiffDigest(native);
            const authoringSkeleton =
              order.target.mode === 'create' ? createLocodeApiWriterSkeleton(order) : undefined;
            const authoringSkeletonDigest = authoringSkeleton
              ? await artifactDiffDigest(authoringSkeleton)
              : undefined;
            const hash = await artifactDiffDigest({
              order,
              nativeHash,
              ...(authoringSkeletonDigest ? { authoringSkeletonDigest } : {}),
            });
            const delivery = JSON.stringify({
              workOrder: order,
              workOrderHash: hash,
              nativeContextHash: nativeHash,
              nativeContext: native,
              references,
              ...(authoringSkeleton ? { authoringSkeleton, authoringSkeletonDigest } : {}),
            });
            context.services.abortSignal.throwIfAborted();
            bound = {
              order: structuredClone(order),
              native: structuredClone(native),
              nativeHash,
              hash,
              path,
              snapshot,
              delivery,
              submitted: false,
              closed: false,
              busy: false,
            };
            trace(context, 'api.work_order.accepted', bound, {
              contextChars: delivery.length,
              contextResourceCount: references.length,
            });
            const iterator = context.runSubagent({
              agentType: LOCODE_API_WRITER_AGENT,
              description: `Generate API ${order.target.name}`,
              prompt: `Generate exactly ${order.target.path} for work order ${hash}. Use the bound context and relevant skills, submit the object, and report any diagnostics or blockers to the parent.`,
              access: 'write',
              writeScopes: [order.target.path],
              runInBackground: false,
              acceptanceCriteria: order.acceptanceCriteria,
              referencedPaths: order.target.mode === 'edit' ? [order.target.path] : [],
              contextSummary: `Locode API work order ${hash}; native context ${nativeHash}; target ${order.target.path}. Parent owns native integration.`,
              parentToolUseId: context.toolUseId,
            });
            let terminal: Extract<AgentStreamEvent, { type: 'subagent_result' }> | undefined;
            while (true) {
              const step = await iterator.next();
              if (step.done) break;
              if (step.value.type === 'subagent_start') {
                if (childId || step.value.agentType !== LOCODE_API_WRITER_AGENT)
                  throw new Error('API delegate returned an unexpected child binding.');
                childId = step.value.agentId;
                if (bindings.has(childId))
                  throw new Error(
                    'API delegate child identity is already bound to another work order.',
                  );
                bindings.set(childId, bound);
              }
              if (step.value.type === 'subagent_result' && step.value.agentId === childId)
                terminal = step.value;
              yield step.value;
            }
            const run = context.subagents
              ?.list(context.rootRunId)
              .find((item) => item.runId === terminal?.runId);
            const report = run
              ? formatSubagentRunsForTool([run], (context.toolResultMaxChars ?? 16_000) - 512)
              : undefined;
            const data = {
              ...receipt(bound, terminal?.runId),
              ...(report ? { subagent: report.runs[0] } : {}),
            };
            const withReport = (text: string) => (report ? `${text}\n${report.content}` : text);
            if (!terminal || terminal.isError || (terminal.state && terminal.state !== 'completed'))
              return failure(
                withReport(
                  !report && typeof terminal?.result === 'string'
                    ? terminal.result
                    : 'API child did not complete; local output is not approved for integration.',
                ),
                terminal?.errorCode ?? 'LOCODE_API_WRITER_FAILED',
                data,
              );
            if (!bound.submitted)
              return failure(
                withReport(
                  'API child did not deliver an accepted submission. Parent must review the blocker.',
                ),
                'LOCODE_API_WORKFLOW_INCOMPLETE',
                data,
              );
            await refresh(bound, context.services.abortSignal);
            const current = await context.services.workspace.readTextWithMetadata(bound.path);
            context.services.abortSignal.throwIfAborted();
            if (!sameSnapshot(current, bound.snapshot))
              return failure(
                withReport(
                  'The generated API changed after its accepted submission; parent must review the current version.',
                ),
                'AGENT_WRITE_CONFLICT',
                data,
              );
            trace(context, 'api.terminal', bound, {
              status: 'completed',
            });
            return {
              content: withReport(
                `API local delivery completed: ${order.target.path}. Parent owns integration and checks required by the task. Runtime acceptance remains unverified.`,
              ),
              data: { ...data, status: 'completed' },
            };
          } catch (error) {
            context.services.abortSignal.throwIfAborted();
            return failure(
              message(error),
              'LOCODE_API_WORK_ORDER_REJECTED',
              bound ? receipt(bound) : undefined,
            );
          } finally {
            if (bound) bound.closed = true;
            if (childId && bindings.get(childId) === bound) bindings.delete(childId);
          }
        },
      });
      tools.push(
        boundTool(
          LOCODE_API_CONTEXT_TOOL_NAME,
          'Reads the immutable selected API work order, native baselines and selected skill references; no caller context or scope arguments.',
          async function* (bound) {
            yield* [];
            return {
              content: bound.delivery,
              data: {
                workOrderHash: bound.hash,
                nativeContextHash: bound.nativeHash,
              },
            };
          },
          'none',
        ),
      );
      tools.push(
        boundTool(
          LOCODE_API_READ_TARGET_TOOL_NAME,
          'Reads only the bound API edit target; never browses or absorbs a conflicting manual edit.',
          async function* (bound, context) {
            yield* [];
            if (bound.order.target.mode !== 'edit')
              return failure(
                'Create mode has no edit target.',
                'LOCODE_API_TARGET_READ_NOT_ALLOWED',
              );
            const current = await context.services.workspace.readTextWithMetadata(bound.path);
            if (!sameSnapshot(current, bound.snapshot))
              return failure('API target changed after delegation.', 'AGENT_WRITE_CONFLICT');
            return {
              content: bound.snapshot.content,
              data: { version: bound.snapshot.version, contentHash: bound.snapshot.contentHash },
            };
          },
        ),
      );
      const submit: RuntimeTool = {
        name: LOCODE_API_SUBMIT_TOOL_NAME,
        description:
          'Submits one complete Gateway API object only to the work-order target. Native identity/contracts are fixed; no native saves or business execution.',
        effects: { workspace: 'write', workspaceLease: 'manual', external: 'read' },
        inputSchema: {
          type: 'object',
          properties: {
            api: {
              type: 'object',
              properties: {
                id: { type: 'string', minLength: 1 },
                name: { type: 'string', minLength: 1 },
                type: { type: 'string', const: 'api-gateway' },
                meta: { type: 'object' },
                nodes: { type: 'array', items: { type: 'object' } },
                edges: { type: 'array', items: { type: 'object' } },
                extProps: { type: 'object' },
              },
              required: ['id', 'name', 'type', 'meta', 'nodes', 'edges', 'extProps'],
              additionalProperties: true,
            },
          },
          required: ['api'],
          additionalProperties: false,
        },
        async *execute(input, context) {
          context.services.abortSignal.throwIfAborted();
          const bound = binding(bindings, context);
          if (!bound)
            return failure(
              'This child has no active typed API work order.',
              'LOCODE_API_WORK_ORDER_MISMATCH',
            );
          if (bound.busy)
            return failure(
              'An API work-order operation is already in progress.',
              'LOCODE_API_BUSY',
            );
          bound.busy = true;
          try {
            admitRuntimeToolCall({ id: context.toolUseId, name: submit.name, input }, [submit]);
            await refresh(bound, context.services.abortSignal);
            const api = normalizeGatewayApiDescription(
              (input as { api: Record<string, unknown> }).api,
            );
            await assertApi(api, bound.order);
            const source = `${JSON.stringify(api, null, 2)}\n`;
            if (source.length > 2 * 1024 * 1024)
              return failure(
                'API object exceeds the 2MB local safety bound.',
                'LOCODE_API_SCHEMA_TOO_LARGE',
              );
            const currentPath = await context.services.workspace.resolvePath(
              bound.order.target.path,
              context.services.currentDirectory,
            );
            if (
              !(
                context.services.workspace.isSamePath?.(currentPath, bound.path) ??
                currentPath === bound.path
              )
            )
              return failure(
                'API target path resolution changed.',
                'LOCODE_API_WORK_ORDER_MISMATCH',
              );
            const release = await context.acquireWorkspaceWriter?.([bound.path]);
            let committed;
            try {
              committed = await commitAtomicTextWrite(context.services, {
                filePath: bound.path,
                content: source,
                expected: bound.snapshot,
                toolUseId: context.toolUseId,
                conflictMessage:
                  'API target changed after the bound read/submission; preserve the manual changes and review a new work order.',
              });
            } finally {
              release?.();
            }
            if (!committed.ok) return failure(committed.message, committed.errorCode);
            bound.snapshot = committed.committedSnapshot;
            bound.submitted = true;
            trace(context, 'api.submit.completed', bound, {});
            yield committed.event;
            return {
              content: `API object submitted: ${bound.order.target.path}. Review the returned diagnostics as needed.`,
              data: {
                ...receipt(bound),
                postWriteWarnings: committed.postWriteWarnings,
                diagnostics: validateDocument({ kind: 'api', content: api }),
              },
              ...(!committed.postWriteWarnings.some(
                (warning) => warning.code === 'SKILL_REFRESH_FAILED',
              )
                ? { contextPatch: { refreshSkills: true } }
                : {}),
            };
          } catch (error) {
            context.services.abortSignal.throwIfAborted();
            return failure(message(error), 'LOCODE_API_SUBMIT_REJECTED');
          } finally {
            bound.busy = false;
          }
        },
      };
      tools.push(submit);
      for (const [name, delegate, action] of [
        [LOCODE_API_VALIDATE_TOOL_NAME, validateTool, 'validate'],
        [LOCODE_API_DIFF_TOOL_NAME, diffTool, 'diff'],
      ] as const) {
        tools.push(
          boundTool(
            name,
            `${action === 'validate' ? 'Validates' : 'Diffs'} only the bound API using the current canonical artifact service, after the final submission.`,
            async function* (bound, context) {
              if (!delegate)
                return failure(
                  `Bound API ${action} is unavailable.`,
                  'LOCODE_API_PROFILE_UNAVAILABLE',
                );
              if (!bound.submitted)
                return failure(
                  'Submit the API before checking it.',
                  'LOCODE_API_WORKFLOW_INCOMPLETE',
                );
              await refresh(bound, context.services.abortSignal);
              const before = await context.services.workspace.readTextWithMetadata(bound.path);
              context.services.abortSignal.throwIfAborted();
              if (!sameSnapshot(before, bound.snapshot))
                return failure('API changed before validation/diff.', 'AGENT_WRITE_CONFLICT');
              const result = yield* delegate.execute({ paths: [bound.order.target.path] }, context);
              const after = await context.services.workspace.readTextWithMetadata(bound.path);
              context.services.abortSignal.throwIfAborted();
              if (!sameSnapshot(after, bound.snapshot))
                return failure('API changed during validation/diff.', 'AGENT_WRITE_CONFLICT');
              const successful = !result.isError;
              trace(context, `api.${action}.${successful ? 'completed' : 'failed'}`, bound, {});
              return result;
            },
          ),
        );
      }
      return tools.map(
        (tool): RuntimeTool =>
          tool.name === LOCODE_API_DELEGATE_TOOL_NAME
            ? tool
            : { ...tool, isAvailable: (caller) => Boolean(binding(bindings, caller)) },
      );
    },
  };
}

function binding(bindings: Map<string, BoundApi>, context: Pick<ToolExecutionContext, 'agentId'>) {
  const bound = context.agentId ? bindings.get(context.agentId) : undefined;
  return bound && !bound.closed ? bound : undefined;
}

function receipt(bound: BoundApi, runId?: string) {
  return {
    runId,
    targetPath: bound.order.target.path,
    fileId: bound.order.target.fileId,
    applicationId: bound.order.applicationId,
    generation: bound.order.generation,
    moduleId: bound.order.moduleId,
    workOrderHash: bound.hash,
    nativeContextHash: bound.nativeHash,
    databaseBaselines: bound.native.databases.map(
      ({ resourceId, metadataTableId, metadataFingerprint }) => ({
        resourceId,
        metadataTableId,
        metadataFingerprint,
      }),
    ),
    submitted: bound.submitted,
    ...(bound.order.target.mode === 'create' ? { nativeTargetAbsent: true } : {}),
    nativeSaved: false,
    runtimeAcceptance: 'unverified',
  };
}

async function assertApi(api: Record<string, unknown>, order: LocodeApiWriterWorkOrder) {
  const meta = record(api.meta);
  if (
    !meta ||
    api.id !== order.target.fileId ||
    api.name !== order.target.name ||
    api.type !== 'api-gateway' ||
    meta.moduleId !== order.moduleId
  )
    throw new Error('API identity/name/module differs from the bound work order.');
  if (
    meta.routeUrl !== order.request.path ||
    meta.taskType !==
      ({ GET: 'G', POST: 'P', PUT: 'U', DELETE: 'D' } as const)[order.request.method]
  )
    throw new Error('API native taskType/routeUrl differs from its request contract.');
  const ext = record(api.extProps);
  if (ext && Object.hasOwn(ext, 'parameters'))
    throw new Error(
      'Unsupported API field extProps.parameters; the native request descriptors belong in extProps.params.',
    );
  if (
    !ext ||
    (await artifactDiffDigest({
      parameters: ext.params ?? [],
      requestBody: ext.requestBody ?? null,
      responses: ext.responses,
    })) !==
      (await artifactDiffDigest({
        parameters: order.contract.parameters,
        requestBody: order.contract.requestBody ?? null,
        responses: order.contract.responses,
      })) ||
    record(record(ext['x-agent'])?.execution)?.effect !== order.contract.effect
  )
    throw new Error(
      'API canonical input/output/effect contract differs from the reviewed work order.',
    );
}

function sameSnapshot(left: WorkspaceTextFile, right: WorkspaceTextFile) {
  return (
    left.exists === right.exists &&
    left.content === right.content &&
    left.version === right.version &&
    left.contentHash === right.contentHash
  );
}
function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function emptyObject(value: unknown) {
  return Boolean(record(value) && !Object.keys(value as object).length);
}
function message(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}
function failure(content: string, errorCode: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, errorCode, ...(data === undefined ? {} : { data }) };
}
function trace(
  context: ToolExecutionContext,
  name: string,
  bound: BoundApi,
  details: Record<string, unknown>,
) {
  if (!context.trace || !context.traceSink) return;
  emitAgentTrace(context.traceSink, {
    name,
    category: 'tool',
    level: 'info',
    source: 'locode.api-workflow',
    context: {
      ...context.trace,
      agentId: context.agentId ?? context.trace.agentId,
      toolUseId: context.toolUseId,
    },
    data: { workOrderHash: bound.hash, nativeContextHash: bound.nativeHash, ...details },
  });
}
