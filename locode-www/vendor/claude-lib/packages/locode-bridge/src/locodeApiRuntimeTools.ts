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
import {
  normalizeGatewayApiDescription,
  validateGatewayApiPersistedShape,
  validateGatewayApiStaticDocument,
} from '@shenbi/schema';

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
  createdAt: number;
  submissions: number;
  contextDelivered: boolean;
  targetRead: boolean;
  validated: number;
  diffed: number;
  candidateBlocked: boolean;
  closed: boolean;
  busy: boolean;
}

export interface LocodeApiRuntimeToolFactoryOptions {
  /** Host-owned authenticated reads; implementations must never trust body identities as grants. */
  readContext?: (
    order: LocodeApiWriterWorkOrder,
    signal?: AbortSignal,
  ) => Promise<LocodeApiWriterContext>;
  readSkillResource?: (uri: string) => Promise<unknown>;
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
          'Delegates one Gateway API from reviewed application/generation/module/target versions and dependency contracts, and waits for submit, successful validation and diff. Saves and publication remain parent-owned.',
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
            if (!options.readContext || !validateTool || !diffTool)
              return failure(
                'Native API context and canonical artifact validation/diff must be configured by this host.',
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
            const references = await compileReferences(order, options.readSkillResource);
            const nativeHash = await artifactDiffDigest(native);
            const authoringSkeleton =
              order.target.mode === 'create' ? createLocodeApiWriterSkeleton(order) : undefined;
            const authoringSkeletonDigest = authoringSkeleton
              ? await artifactDiffDigest(authoringSkeleton)
              : undefined;
            const hash = await artifactDiffDigest({
              order,
              nativeHash,
              references,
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
            if (delivery.length > 30_000)
              return failure(
                'Selected API context exceeds 30000 characters; narrow the work order without truncating rules.',
                'LOCODE_API_CONTEXT_TOO_LARGE',
              );
            context.services.abortSignal.throwIfAborted();
            bound = {
              order: structuredClone(order),
              native: structuredClone(native),
              nativeHash,
              hash,
              path,
              snapshot,
              delivery,
              createdAt: Date.now(),
              submissions: 0,
              contextDelivered: false,
              targetRead: false,
              validated: 0,
              diffed: 0,
              candidateBlocked: false,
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
              prompt: `Generate exactly ${order.target.path} for reviewed work order ${hash}. Load the bound context and the locode/locode-api skills, submit the object, validate and diff. Return blockers to the parent.`,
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
            const data = receipt(bound, terminal?.runId);
            if (!terminal || terminal.isError || (terminal.state && terminal.state !== 'completed'))
              return failure(
                typeof terminal?.result === 'string'
                  ? terminal.result
                  : 'API child did not complete; local output is not approved for integration.',
                terminal?.errorCode ?? 'LOCODE_API_WRITER_FAILED',
                data,
              );
            if (
              bound.candidateBlocked ||
              !bound.submissions ||
              bound.validated !== bound.submissions ||
              bound.diffed !== bound.submissions
            )
              return failure(
                'API child omitted successful submit/validation/diff for its final submission. Parent must review the blocker.',
                'LOCODE_API_WORKFLOW_INCOMPLETE',
                data,
              );
            await refresh(bound, context.services.abortSignal);
            const current = await context.services.workspace.readTextWithMetadata(bound.path);
            context.services.abortSignal.throwIfAborted();
            if (!sameSnapshot(current, bound.snapshot))
              return failure(
                'The generated API changed after its final checks; parent must review the current version.',
                'AGENT_WRITE_CONFLICT',
                data,
              );
            trace(context, 'api.terminal', bound, {
              status: 'completed',
              submissions: bound.submissions,
            });
            return {
              content: `API local delivery completed: ${order.target.path}. Parent must independently validate/diff, then use canonical stage/commit within the authorized scope. Runtime acceptance remains unverified.`,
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
          'Reads the immutable selected API work order, native baselines and only selected skill references once; no caller context or scope arguments.',
          async function* (bound) {
            yield* [];
            if (bound.contextDelivered)
              return {
                content: 'API context was already delivered; reuse the earlier context.',
                data: { cached: true, workOrderHash: bound.hash },
              };
            bound.contextDelivered = true;
            return {
              content: bound.delivery,
              data: {
                cached: false,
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
          'Reads only the bound API edit target once; never browses or absorbs a later manual edit.',
          async function* (bound, context) {
            yield* [];
            if (bound.order.target.mode !== 'edit')
              return failure(
                'Create mode has no edit target.',
                'LOCODE_API_TARGET_READ_NOT_ALLOWED',
              );
            if (bound.targetRead)
              return {
                content: 'The bound API target was already delivered.',
                data: { cached: true },
              };
            const current = await context.services.workspace.readTextWithMetadata(bound.path);
            if (!sameSnapshot(current, bound.snapshot))
              return failure('API target changed after delegation.', 'AGENT_WRITE_CONFLICT');
            bound.targetRead = true;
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
          'Submits one complete Gateway API object only to the work-order target. Native identity/contracts are fixed. Initial submission plus two content repairs; no native saves or business execution.',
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
          // A rejected new proposal cannot be reported as a successfully repaired delivery.
          // Keep the last accepted bytes and their historical checks until an explicit correction.
          bound.candidateBlocked = true;
          try {
            admitRuntimeToolCall({ id: context.toolUseId, name: submit.name, input }, [submit]);
            if (
              !bound.contextDelivered ||
              (bound.order.target.mode === 'edit' && !bound.targetRead)
            )
              return failure(
                'Read the bound API context and edit target before submitting.',
                'LOCODE_API_CONTEXT_NOT_READ',
              );
            if (bound.submissions >= 3)
              return failure(
                'API initial submission and two repairs are exhausted; return blockers to the parent.',
                'LOCODE_API_REPAIR_LIMIT',
              );
            await refresh(bound, context.services.abortSignal);
            const api = normalizeGatewayApiDescription(
              (input as { api: Record<string, unknown> }).api,
            );
            await assertApi(api, bound.order);
            const preflight = validateGatewayApiStaticDocument(api);
            if (!preflight.ok) {
              const errors = preflight.issues.filter((issue) => issue.severity === 'error');
              return failure(
                'API candidate failed static validation before the local write. Correct the reported rules and targets while preserving the bound identity and complete contract. Canonical validation/diff and runtime acceptance remain separate.',
                'LOCODE_API_CANDIDATE_INVALID',
                {
                  ...receipt(bound),
                  checkedCategories: preflight.checkedCategories,
                  issueCount: errors.length,
                  issuesTruncated: errors.length > 8,
                  issues: errors.slice(0, 8).map((issue) => ({
                    ruleId: issue.ruleId,
                    category: issue.category,
                    ...(issue.target ? { target: issue.target.slice(0, 512) } : {}),
                    ...(typeof issue.expected === 'number' || typeof issue.expected === 'boolean'
                      ? { expected: issue.expected }
                      : typeof issue.expected === 'string'
                        ? { expected: issue.expected.slice(0, 256) }
                        : {}),
                  })),
                },
              );
            }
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
            bound.submissions += 1;
            bound.candidateBlocked = false;
            bound.validated = 0;
            bound.diffed = 0;
            trace(context, 'api.submit.completed', bound, { submission: bound.submissions });
            yield committed.event;
            return {
              content: `API object submitted: ${bound.order.target.path}. Validate and diff this submission.`,
              data: {
                ...receipt(bound),
                repairsRemaining: 3 - bound.submissions,
                postWriteWarnings: committed.postWriteWarnings,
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
              if (!bound.submissions)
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
              const successful =
                !result.isError &&
                (action === 'validate'
                  ? record(result.data)?.ok === true
                  : successfulDiff(result.data, bound.order));
              if (action === 'validate') bound.validated = successful ? bound.submissions : 0;
              else bound.diffed = successful ? bound.submissions : 0;
              trace(context, `api.${action}.${successful ? 'completed' : 'failed'}`, bound, {
                submission: bound.submissions,
              });
              return successful
                ? action === 'diff' && !bound.order.target.base.exists
                  ? {
                      ...result,
                      content: `${result.content}\nThe independent current native context proves the create target absent. The canonical unavailable-base diff remains unknown; the parent must recheck before stage/commit.`,
                    }
                  : result
                : {
                    ...result,
                    isError: true,
                    errorCode: result.errorCode ?? 'LOCODE_API_CHECK_FAILED',
                  };
            },
          ),
        );
      }
      return tools;
    },
  };
}

function binding(bindings: Map<string, BoundApi>, context: ToolExecutionContext) {
  const bound = context.agentId ? bindings.get(context.agentId) : undefined;
  return bound && !bound.closed && Date.now() - bound.createdAt < 30 * 60_000 ? bound : undefined;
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
    submission: bound.submissions,
    candidateBlocked: bound.candidateBlocked,
    validationPassed: bound.validated === bound.submissions && bound.submissions > 0,
    diffCompleted: bound.diffed === bound.submissions && bound.submissions > 0,
    ...(bound.order.target.mode === 'create' ? { nativeTargetAbsent: true } : {}),
    nativeSaved: false,
    runtimeAcceptance: 'unverified',
  };
}

async function assertApi(api: Record<string, unknown>, order: LocodeApiWriterWorkOrder) {
  const shapeIssues = validateGatewayApiPersistedShape(api);
  if (shapeIssues.length) throw new Error(shapeIssues[0]!.message);
  const meta = record(api.meta);
  if (
    !meta ||
    api.id !== order.target.fileId ||
    api.name !== order.target.name ||
    api.type !== 'api-gateway' ||
    meta.moduleId !== order.moduleId
  )
    throw new Error('API identity/name/module differs from the bound work order.');
  const nodes = Array.isArray(api.nodes) ? api.nodes : [];
  const starts = nodes.filter((node) => record(node)?.kind === 'start');
  if (
    starts.length !== 1 ||
    nodes.some((node) => !order.nodeKinds.includes(String(record(node)?.kind)))
  )
    throw new Error('API contains an unselected node contract or has no unique start node.');
  const config = record(record(starts[0])?.config);
  if (!config || config.httpMethod !== order.request.method || config.path !== order.request.path)
    throw new Error('API request method/path differs from the reviewed contract.');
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

async function compileReferences(
  order: LocodeApiWriterWorkOrder,
  read?: (uri: string) => Promise<unknown>,
) {
  if (!read) throw new Error('Exact Locode API skill references are unavailable.');
  const base = 'skill://locode-api/references/';
  const index = resourceText(await read(`${base}nodes/index.md`));
  const overviewUris = [
    'api-authoring-workflow.md',
    'api-gateway-schema.md',
    'api-contract-metadata.md',
  ].map((path) => `${base}${path}`);
  const uris: string[] = [];
  for (const kind of order.nodeKinds) {
    const paths = [...index.matchAll(/`([^`]+\.md)`/g)]
      .map((match) => match[1]!)
      .filter((path) => path.split('/').at(-1) === `${kind}.md`);
    if (paths.length !== 1 || paths[0]!.includes('..') || paths[0]!.startsWith('/'))
      throw new Error(`The selected node ${kind} has no unique current Locode API contract.`);
    const path = paths[0]!.startsWith('nodes/') ? paths[0]! : `nodes/${paths[0]}`;
    uris.push(`${base}${path}`);
  }
  const references: Array<{ uri: string; digest: string; text?: string }> = [];
  // Full schema/workflow prose remains progressively disclosed through the existing skill tools.
  for (const uri of overviewUris)
    references.push({ uri, digest: await artifactDiffDigest(resourceText(await read(uri))) });
  for (const uri of uris) {
    const text = resourceText(await read(uri));
    references.push({ uri, digest: await artifactDiffDigest(text), text });
  }
  if (JSON.stringify(references).length > 16_000)
    throw new Error(
      'Selected API reference context exceeds 16000 characters; narrow the selected node contracts.',
    );
  return references;
}

function resourceText(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value;
  const obj = record(value);
  if (typeof obj?.text === 'string' && obj.text.trim()) return obj.text;
  for (const field of ['contents', 'content'])
    if (Array.isArray(obj?.[field])) {
      const text = (obj[field] as unknown[])
        .map((item) => record(item)?.text)
        .filter((item): item is string => typeof item === 'string')
        .join('\n');
      if (text.trim()) return text;
    }
  throw new Error('The selected skill resource has no readable text.');
}
function sameSnapshot(left: WorkspaceTextFile, right: WorkspaceTextFile) {
  return (
    left.exists === right.exists &&
    left.content === right.content &&
    left.version === right.version &&
    left.contentHash === right.contentHash
  );
}
function successfulDiff(data: unknown, order: LocodeApiWriterWorkOrder) {
  if (!Array.isArray(data) || data.length !== 1) return false;
  const item = record(data[0]);
  if (!item || item.fileId !== order.target.fileId || item.fileType !== 'api') return false;
  return (
    typeof item.changed === 'boolean' ||
    (!order.target.base.exists &&
      item.changed === null &&
      item.operation === 'unknown' &&
      item.baseReadback === 'unavailable')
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
