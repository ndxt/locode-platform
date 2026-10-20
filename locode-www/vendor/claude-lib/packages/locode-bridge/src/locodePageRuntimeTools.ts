import type {
  AgentStreamEvent,
  AgentTraceEventLevel,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
  WorkspaceTextFile,
} from '@local/claude-code-agent-runtime/browser';
import {
  commitAtomicTextWrite,
  emitAgentTrace,
  toAgentTraceError,
} from '@local/claude-code-agent-runtime/browser';
import { LOCODE_PAGE_WRITER_AGENT } from './locodePageWriterAgent.js';
import type { LocodeRuntimeIdentity } from './runtimeIdentity.js';
import {
  resolveLocodePageModelBasis,
  validateLocodePageModelBasis,
  type LocodePageModelBasis,
} from './locodePageModelBasis.js';

export const LOCODE_PAGE_DELEGATE_TOOL_NAME = 'mcp__locode_page__delegate';
export const LOCODE_PAGE_CONTEXT_TOOL_NAME = 'mcp__locode_page__context';
export const LOCODE_PAGE_READ_TARGET_TOOL_NAME = 'mcp__locode_page__read_target';
export const LOCODE_PAGE_SUBMIT_TOOL_NAME = 'mcp__locode_page__submit';
export const LOCODE_PAGE_VALIDATE_TOOL_NAME = 'mcp__locode_page__validate';
export const LOCODE_PAGE_DIFF_TOOL_NAME = 'mcp__locode_page__diff';

type PageKind = 'list' | 'form' | 'detail' | 'dashboard' | 'workbench' | 'custom';
type PageMode = 'create' | 'edit';

export interface LocodePageWorkOrder {
  applicationId: string;
  modelBasis?: LocodePageModelBasis;
  page: {
    fileId: string;
    moduleId: string;
    name: string;
    path: string;
    kind: PageKind;
    mode: PageMode;
    components: string[];
  };
  primaryKey?: string;
  fields: Array<{
    name: string;
    label: string;
    type: string;
    required: boolean;
    usage: string;
    modelElementRef?: string;
  }>;
  apis: Array<{
    fileId: string;
    purpose: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    requestFields: string[];
    responseFields: string[];
  }>;
  features: string[];
  actions: string[];
  referencedPages: Array<{ fileId: string; path: string; purpose: string }>;
  acceptanceCriteria: string[];
}

export type LocodePageWorkOrderParseResult =
  | { ok: true; value: LocodePageWorkOrder }
  | { ok: false; message: string };

export function parseLocodePageWorkOrder(input: unknown): LocodePageWorkOrderParseResult {
  return readWorkOrder(input);
}

type AuthorizedPage = {
  hash: string;
  resolvedPath: string;
  workOrder: LocodePageWorkOrder;
  createdAt: number;
  submissions: number;
  contextPack: { text: string; hash: string; uris: string[]; omitted: string[] };
  contextDelivery: string;
  modelContext?: unknown;
  targetSnapshot?: WorkspaceTextFile;
};

type PageWorkflowState = {
  authorizedByPath: Map<string, AuthorizedPage>;
  authorizedByAgent: Map<string, AuthorizedPage>;
  resourceCache: Map<string, Promise<string>>;
  deliveredContextKeys: Set<string>;
  deliveredTargetKeys: Set<string>;
  runtimeIdentity?: LocodeRuntimeIdentity;
  readModelContext?: (
    applicationId: string,
    moduleId: string,
    signal?: AbortSignal,
  ) => Promise<unknown>;
  readSkillResource?: (uri: string) => Promise<unknown>;
};

const PAGE_RESOURCE_CONTEXT_MAX_CHARS = 9_500;
const PAGE_CONTEXT_DELIVERY_MAX_CHARS = 15_500;
// A detail page may need both objects, their actions, lifecycle and reviewer policy.
// Keep a bounded context without forcing callers to discard necessary business rules.
const PAGE_MODEL_CONTEXT_MAX_CHARS = 16_000;
const AUTHORIZATION_TTL_MS = 30 * 60_000;
const MAX_PAGE_SUBMISSIONS = 3;

export function createLocodePageRuntimeToolFactory(
  options: {
    runtimeIdentity?: LocodeRuntimeIdentity;
    readModelContext?: (
      applicationId: string,
      moduleId: string,
      signal?: AbortSignal,
    ) => Promise<unknown>;
    readSkillResource?: (uri: string) => Promise<unknown>;
  } = {},
): {
  createTools(
    writeTool: RuntimeTool | undefined,
    validateTool?: RuntimeTool,
    diffTool?: RuntimeTool,
  ): RuntimeTool[];
} {
  const state: PageWorkflowState = {
    authorizedByPath: new Map(),
    authorizedByAgent: new Map(),
    resourceCache: new Map(),
    deliveredContextKeys: new Set(),
    deliveredTargetKeys: new Set(),
    runtimeIdentity: options.runtimeIdentity,
    readModelContext: options.readModelContext,
    readSkillResource: options.readSkillResource,
  };
  return {
    createTools(_writeTool, validateTool, diffTool) {
      return [
        createPageDelegateTool(state),
        createPageContextTool(state),
        createPageReadTargetTool(state),
        createPageSubmitTool(state),
        createBoundArtifactTool(state, LOCODE_PAGE_VALIDATE_TOOL_NAME, validateTool),
        createBoundArtifactTool(state, LOCODE_PAGE_DIFF_TOOL_NAME, diffTool),
      ];
    },
  };
}

function createBoundArtifactTool(
  state: PageWorkflowState,
  name: string,
  delegate: RuntimeTool | undefined,
): RuntimeTool {
  const action = name === LOCODE_PAGE_VALIDATE_TOOL_NAME ? 'validate' : 'diff';
  return {
    name,
    effects: { workspace: 'read', external: 'read' },
    description: `${action === 'validate' ? 'Validates' : 'Diffs'} only the runtime-bound target page. It accepts no path.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async *execute(_input, context) {
      const startedAt = Date.now();
      if (!delegate) {
        return toolError(
          `Bound page ${action} is unavailable.`,
          `LOCODE_PAGE_${action.toUpperCase()}_UNAVAILABLE`,
        );
      }
      pruneAuthorizations(state);
      const authorization = boundAuthorization(state, context);
      if (!authorization) {
        return toolError(
          `The page ${action} request is not bound to an active page-writer work order.`,
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
      emitPageWorkflowTrace(state, context, `page.${action}.started`, {
        workOrderHash: authorization.hash,
        targetPathHash: stableHash(authorization.resolvedPath),
        attempt: authorization.submissions,
      });
      const result = yield* forwardToolExecution(
        delegate,
        { paths: [authorization.workOrder.page.path] },
        context,
      );
      emitPageWorkflowTrace(
        state,
        context,
        `page.${action}.${result.isError ? 'failed' : 'completed'}`,
        {
          workOrderHash: authorization.hash,
          targetPathHash: stableHash(authorization.resolvedPath),
          attempt: authorization.submissions,
          errorCode: result.errorCode,
        },
        result.isError ? 'error' : 'info',
        Date.now() - startedAt,
      );
      return result;
    },
  };
}

function createPageDelegateTool(state: PageWorkflowState): RuntimeTool {
  return {
    name: LOCODE_PAGE_DELEGATE_TOOL_NAME,
    managedDelegation: true,
    searchTerms: ['页面子代理', '页面委派', 'Page子代理', 'Page委派', '专用页面代理'],
    effects: { workspace: 'none', external: 'read' },
    description:
      'Delegates exactly one Locode PageSchema page from a complete typed work order and waits for its result by default. The runtime compiles the required Locode references before the child starts; do not use generic Agent for page generation. With explicit background execution, wait for completion and successful validation/diff before staging; queued/running or an AgentWait timeout is not completion.',
    inputSchema: {
      type: 'object',
      properties: {
        work_order: workOrderSchema(),
        model: { type: 'string' },
        run_in_background: { type: 'boolean' },
      },
      required: ['work_order'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      context.services.abortSignal.throwIfAborted();
      const delegateStartedAt = Date.now();
      emitPageWorkflowTrace(state, context, 'page.delegate.decision', {
        inputKeys: isRecord(input) ? Object.keys(input).sort() : [],
      });
      const parsed = isRecord(input) ? input : {};
      const workOrderResult = readWorkOrder(parsed.work_order);
      if (!workOrderResult.ok) {
        return toolError(workOrderResult.message, 'LOCODE_PAGE_WORK_ORDER_INCOMPLETE');
      }
      const workOrder = workOrderResult.value;
      const resolvedPath = await context.services.workspace.resolvePath(
        workOrder.page.path,
        context.services.currentDirectory,
      );
      let targetAtDelegation: WorkspaceTextFile;
      try {
        targetAtDelegation = await context.services.workspace.readTextWithMetadata(resolvedPath);
      } catch (error) {
        context.services.abortSignal.throwIfAborted();
        return toolError(
          `The page work-order target could not be checked: ${errorMessage(error)}`,
          'LOCODE_PAGE_TARGET_UNAVAILABLE',
        );
      }
      if (workOrder.page.mode === 'create' && targetAtDelegation.exists) {
        return toolError(
          'The create-mode page target already exists. Use an edit work order instead.',
          'LOCODE_PAGE_CREATE_TARGET_EXISTS',
        );
      }
      if (workOrder.page.mode === 'edit' && !targetAtDelegation.exists) {
        return toolError(
          'The edit-mode page target does not exist. Refresh the project and work order.',
          'LOCODE_PAGE_TARGET_UNAVAILABLE',
        );
      }
      let modelContext: unknown;
      try {
        modelContext = await readPageModelContext(workOrder, state, context.services.abortSignal);
      } catch (error) {
        context.services.abortSignal.throwIfAborted();
        return toolError(errorMessage(error), 'LOCODE_PAGE_MODEL_BASIS_INVALID');
      }
      const modelContextChars = modelContext ? JSON.stringify(modelContext).length : 0;
      if (modelContextChars > PAGE_MODEL_CONTEXT_MAX_CHARS) {
        return toolError(
          `Selected model context exceeds ${PAGE_MODEL_CONTEXT_MAX_CHARS} characters. Narrow the selected business scope without truncating rules.`,
          'LOCODE_PAGE_CONTEXT_TOO_LARGE',
        );
      }
      const workOrderHash = stableHash(modelContext ? { workOrder, modelContext } : workOrder);
      let contextPack: { text: string; hash: string; uris: string[]; omitted: string[] };
      try {
        contextPack = await compileContextPack(workOrder, context, state);
      } catch (error) {
        context.services.abortSignal.throwIfAborted();
        return toolError(
          `Locode page context compilation failed: ${errorMessage(error)}`,
          'LOCODE_PAGE_CONTEXT_UNAVAILABLE',
        );
      }
      const contextDelivery = buildContextDelivery(
        workOrder,
        workOrderHash,
        contextPack,
        modelContext,
      );
      const contextLimit = PAGE_CONTEXT_DELIVERY_MAX_CHARS + modelContextChars;
      if (contextDelivery.length > contextLimit) {
        return toolError(
          `The typed work order and deterministic context exceed ${contextLimit} characters. Remove duplicated prose from the work order without omitting fields, API contracts, or acceptance criteria.`,
          'LOCODE_PAGE_CONTEXT_TOO_LARGE',
          {
            workOrderHash,
            contextPackHash: contextPack.hash,
            contextChars: contextDelivery.length,
          },
        );
      }
      context.services.abortSignal.throwIfAborted();
      pruneAuthorizations(state);
      const authorization: AuthorizedPage = {
        hash: workOrderHash,
        resolvedPath,
        workOrder,
        createdAt: Date.now(),
        submissions: 0,
        contextPack,
        contextDelivery,
        modelContext,
      };
      state.authorizedByPath.set(resolvedPath, authorization);
      emitPageWorkflowTrace(state, context, 'page.work_order.accepted', {
        workOrderHash,
        targetPathHash: stableHash(resolvedPath),
        mode: workOrder.page.mode,
        contextPackHash: contextPack.hash,
        contextResourceCount: contextPack.uris.length,
        ...(workOrder.modelBasis
          ? {
              modelContentHash: workOrder.modelBasis.contentHash,
              modelReviewId: workOrder.modelBasis.reviewId,
            }
          : {}),
      });

      const prompt = buildPageWriterPrompt(workOrder, workOrderHash, contextPack);
      const iterator = context.runSubagent({
        agentType: LOCODE_PAGE_WRITER_AGENT,
        description: `生成${workOrder.page.name}`,
        prompt,
        model: typeof parsed.model === 'string' ? parsed.model : undefined,
        runInBackground: parsed.run_in_background === true,
        access: 'write',
        writeScopes: [workOrder.page.path],
        acceptanceCriteria: workOrder.acceptanceCriteria,
        referencedPaths: [
          ...(workOrder.page.mode === 'edit' ? [workOrder.page.path] : []),
          ...workOrder.referencedPages.map((page) => page.path),
        ],
        contextSummary: `Locode page work order ${workOrderHash}; context pack ${contextPack.hash}; target ${workOrder.page.path}.`,
        parentToolUseId: context.toolUseId,
      });
      let summary = '';
      let isError = false;
      let errorCode: string | undefined;
      let runId: string | undefined;
      let completed = false;
      while (true) {
        const step = await iterator.next();
        if (step.done) {
          if (!summary) summary = step.value;
          break;
        }
        if (step.value.type === 'subagent_start') {
          runId = step.value.runId;
          // Capture this delegate call's immutable authorization object. Looking
          // it up by path here would bind the child to a later concurrent work
          // order when two delegates target the same page.
          state.authorizedByAgent.set(step.value.agentId, authorization);
          emitPageWorkflowTrace(state, context, 'page.delegate.started', {
            workOrderHash,
            targetPathHash: stableHash(resolvedPath),
            subRunId: step.value.runId,
            subAgentId: step.value.agentId,
          });
        }
        yield step.value;
        if (step.value.type === 'subagent_result') {
          summary = typeof step.value.result === 'string' ? step.value.result : summary;
          completed = !step.value.state || step.value.state === 'completed';
          isError = Boolean(step.value.isError) || !completed;
          errorCode = step.value.errorCode;
        }
      }
      const data = {
        runId,
        status: isError ? 'failed' : completed ? 'completed' : 'running',
        targetPath: workOrder.page.path,
        workOrderHash,
        contextPackHash: contextPack.hash,
        contextResourceCount: contextPack.uris.length,
        omittedOptionalResources: contextPack.omitted.length,
      };
      emitPageWorkflowTrace(
        state,
        context,
        completed || isError ? 'page.terminal' : 'page.delegate.background',
        {
          workOrderHash,
          targetPathHash: stableHash(resolvedPath),
          contextPackHash: contextPack.hash,
          contextResourceCount: contextPack.uris.length,
          omittedOptionalResources: contextPack.omitted.length,
          status: data.status,
          errorCode,
        },
        isError ? 'error' : 'info',
        Date.now() - delegateStartedAt,
      );
      return isError
        ? toolError(
            summary || 'Locode page writer failed.',
            errorCode ?? 'LOCODE_PAGE_WRITER_FAILED',
            data,
          )
        : toolResult(
            completed
              ? summary || 'Locode page writer completed.'
              : `${summary || 'Locode page writer started.'}\nUse AgentWait for this run until completed. Do not stage, commit, or overwrite the target while queued/running. Review successful validation and diff first.`,
            data,
          );
    },
  };
}

function createPageContextTool(state: PageWorkflowState): RuntimeTool {
  return {
    name: LOCODE_PAGE_CONTEXT_TOOL_NAME,
    effects: { workspace: 'none', external: 'read' },
    description:
      'Loads the deterministic compact Locode page context prepared for one authorized page work order. Call once before generating the PageSchema; repeated calls do not inject the content again.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      pruneAuthorizations(state);
      const authorization = boundAuthorization(state, context);
      if (!authorization) {
        return toolError(
          'The context request is not bound to an active page-writer work order.',
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
      const deliveryKey = `${context.agentId}:${authorization.resolvedPath}`;
      if (state.deliveredContextKeys.has(deliveryKey)) {
        return toolResult(
          'The deterministic Locode page context is already present earlier in this child conversation. Reuse it instead of loading it again.',
          {
            cached: true,
            contextPackHash: authorization.contextPack.hash,
            contextResourceCount: authorization.contextPack.uris.length,
          },
        );
      }
      state.deliveredContextKeys.add(deliveryKey);
      emitPageWorkflowTrace(state, context, 'page.context.delivered', {
        workOrderHash: authorization.hash,
        targetPathHash: stableHash(authorization.resolvedPath),
        contextPackHash: authorization.contextPack.hash,
        contextChars: authorization.contextDelivery.length,
        contextResourceCount: authorization.contextPack.uris.length,
      });
      return toolResult(authorization.contextDelivery, {
        cached: false,
        contextPackHash: authorization.contextPack.hash,
        contextChars: authorization.contextDelivery.length,
        contextResourceCount: authorization.contextPack.uris.length,
        omittedOptionalResources: authorization.contextPack.omitted.length,
      });
    },
  };
}

function createPageReadTargetTool(state: PageWorkflowState): RuntimeTool {
  return {
    name: LOCODE_PAGE_READ_TARGET_TOOL_NAME,
    effects: { workspace: 'read', external: 'none' },
    description:
      'Reads the one runtime-bound target PageSchema exactly once in edit mode. It accepts no path and cannot browse sibling files.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    async *execute(_input, context) {
      yield* [];
      pruneAuthorizations(state);
      const authorization = boundAuthorization(state, context);
      if (!authorization) {
        return toolError(
          'The target read is not bound to an active page-writer work order.',
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
      if (authorization.workOrder.page.mode !== 'edit') {
        return toolError(
          'The bound work order is create mode; there is no existing target to read.',
          'LOCODE_PAGE_TARGET_READ_NOT_ALLOWED',
        );
      }
      const key = `${context.agentId}:${authorization.resolvedPath}`;
      if (state.deliveredTargetKeys.has(key)) {
        return toolResult(
          'The bound target was already delivered earlier in this child conversation. Reuse it.',
          { cached: true },
        );
      }
      try {
        const existing = await context.services.workspace.readTextWithMetadata(
          authorization.resolvedPath,
        );
        if (!existing.exists) {
          return toolError(
            'The bound edit target does not exist. Refresh the work order before editing.',
            'LOCODE_PAGE_TARGET_UNAVAILABLE',
          );
        }
        authorization.targetSnapshot = existing;
        context.services.fileState.set(authorization.resolvedPath, {
          content: existing.content,
          timestamp: existing.mtimeMs,
          contentHash: existing.contentHash,
          version: existing.version,
          isPartialView: false,
        });
        state.deliveredTargetKeys.add(key);
        emitPageWorkflowTrace(state, context, 'page.target.delivered', {
          workOrderHash: authorization.hash,
          targetPathHash: stableHash(authorization.resolvedPath),
          targetContentHash: stableHash(existing.content),
          targetChars: existing.content.length,
        });
        return toolResult(existing.content, {
          cached: false,
          targetHash: stableHash(existing.content),
          targetChars: existing.content.length,
        });
      } catch (error) {
        return toolError(
          `The bound edit target could not be read: ${errorMessage(error)}`,
          'LOCODE_PAGE_TARGET_UNAVAILABLE',
        );
      }
    },
  };
}

function createPageSubmitTool(state: PageWorkflowState): RuntimeTool {
  return {
    name: LOCODE_PAGE_SUBMIT_TOOL_NAME,
    effects: {
      workspace: 'write',
      workspaceLease: 'manual',
      external: 'read',
    },
    description:
      'Writes a complete Locode PageSchema object for the authorized page work order. Pass the page as an object, never as escaped JSON text. Initial submission plus at most two focused repair submissions are allowed.',
    inputSchema: {
      type: 'object',
      properties: {
        page: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            name: { type: 'string', minLength: 1 },
            description: {
              type: 'string',
              description: 'Business purpose and when to open the page.',
            },
            aliases: { type: 'array', items: { type: 'string' } },
            moduleId: { type: 'string', minLength: 1 },
            type: { const: 'page' },
            body: { anyOf: [{ type: 'object' }, { type: 'array', items: { type: 'object' } }] },
            viewport: { type: 'object', description: 'Page viewport configuration.' },
            state: {
              type: 'object',
              description: 'Named StateFieldDef entries with type and default.',
            },
            methods: {
              type: 'object',
              description:
                'Named MethodDef entries with a body ActionChain. Include every method called by the page.',
            },
            computed: { type: 'object', description: 'Named computed values used by bindings.' },
            params: { type: 'object' },
            paramsSchema: { type: 'object' },
            dataSources: { type: 'object' },
            watchers: { type: 'array', items: { type: 'object' } },
            lifecycle: { type: 'object' },
            lifecycleMeta: { type: 'object' },
            dialogs: { type: 'array', items: { type: 'object' } },
            templates: { type: 'object' },
            syncToUrl: { type: 'array', items: { type: 'object' } },
            debug: { type: 'object' },
            tests: { type: 'array', items: { type: 'object' } },
            surface: { type: 'string', enum: ['page', 'mobile'] },
          },
          required: ['id', 'name', 'moduleId', 'type', 'body'],
          additionalProperties: true,
        },
      },
      required: ['page'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      const submitStartedAt = Date.now();
      emitPageWorkflowTrace(state, context, 'page.submit.started', {
        inputKeys: isRecord(input) ? Object.keys(input).sort() : [],
        pageValueType: valueType(isRecord(input) ? input.page : undefined),
      });
      if (!isRecord(input)) {
        emitPageWorkflowTrace(
          state,
          context,
          'page.submit.rejected',
          { rejectionStage: 'input_schema', issueCodes: ['INPUT_NOT_OBJECT'] },
          'error',
          Date.now() - submitStartedAt,
        );
        return toolError(
          'Locode page submit requires exactly one PageSchema object in the page field.',
          'LOCODE_PAGE_SUBMIT_INVALID',
        );
      }
      pruneAuthorizations(state);
      const authorization = boundAuthorization(state, context);
      if (!authorization) {
        return toolError(
          'The page submission does not match an active typed work order. Delegate the page with mcp__locode_page__delegate first.',
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
      if (authorization.submissions >= MAX_PAGE_SUBMISSIONS) {
        return toolError(
          'The page already used its initial submission and two repair submissions. Return the remaining validation blocker to the parent agent.',
          'LOCODE_PAGE_REPAIR_LIMIT',
        );
      }
      try {
        const latest = await readPageModelContext(
          authorization.workOrder,
          state,
          context.services.abortSignal,
        );
        if (stableHash(latest ?? null) !== stableHash(authorization.modelContext ?? null)) {
          throw new Error('Model basis changed during page generation; refresh the work order.');
        }
      } catch (error) {
        context.services.abortSignal.throwIfAborted();
        return toolError(errorMessage(error), 'LOCODE_PAGE_MODEL_BASIS_CHANGED');
      }
      const pageResult = validateSubmittedPage(input.page, authorization.workOrder);
      if (!pageResult.ok) {
        emitPageWorkflowTrace(
          state,
          context,
          'page.submit.rejected',
          {
            workOrderHash: authorization.hash,
            targetPathHash: stableHash(authorization.resolvedPath),
            rejectionStage: 'page_schema',
            issueCodes: ['LOCODE_PAGE_SCHEMA_MISMATCH'],
            pageValueType: valueType(input.page),
            inputHash: stableHash(input),
          },
          'error',
          Date.now() - submitStartedAt,
        );
        return toolError(pageResult.message, 'LOCODE_PAGE_SCHEMA_MISMATCH');
      }
      const source = `${JSON.stringify(pageResult.value, null, 2)}\n`;
      const pageBytes = new TextEncoder().encode(source).length;
      const pageHash = stableHash(pageResult.value);
      emitPageWorkflowTrace(state, context, 'page.model.generated', {
        workOrderHash: authorization.hash,
        targetPathHash: stableHash(authorization.resolvedPath),
        pageBytes,
        pageHash,
        attempt: authorization.submissions + 1,
      });
      if (source.length > 2 * 1024 * 1024) {
        return toolError(
          'The generated PageSchema exceeds the 2MB runtime safety limit.',
          'LOCODE_PAGE_SCHEMA_TOO_LARGE',
        );
      }
      const resolvedTarget = await context.services.workspace.resolvePath(
        authorization.workOrder.page.path,
        context.services.currentDirectory,
      );
      if (!sameWorkspacePath(context, resolvedTarget, authorization.resolvedPath)) {
        return toolError(
          'The runtime-bound page target changed after delegation. The submission was rejected before writing.',
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }

      let expected = authorization.targetSnapshot;
      if (!expected) {
        if (authorization.workOrder.page.mode === 'edit') {
          return toolError(
            `Read the bound edit target once with ${LOCODE_PAGE_READ_TARGET_TOOL_NAME} before submitting changes.`,
            'LOCODE_PAGE_TARGET_NOT_READ',
          );
        }
        expected = await context.services.workspace.readTextWithMetadata(
          authorization.resolvedPath,
        );
        if (expected.exists) {
          return toolError(
            'The create-mode page target now exists. Refresh the work order instead of overwriting it.',
            'AGENT_WRITE_CONFLICT',
          );
        }
      }

      emitPageWorkflowTrace(state, context, 'page.atomic_write.started', {
        workOrderHash: authorization.hash,
        targetPathHash: stableHash(authorization.resolvedPath),
        casMode: expected.exists ? 'expected_version' : 'expected_absent',
        pageBytes,
        pageHash,
      });
      const atomicStartedAt = Date.now();
      const committed = await (async () => {
        const releaseWriter = await context.acquireWorkspaceWriter?.([authorization.resolvedPath]);
        try {
          return await commitAtomicTextWrite(context.services, {
            filePath: authorization.resolvedPath,
            content: source,
            expected,
            toolUseId: context.toolUseId,
            conflictMessage:
              'The bound page changed after it was read or submitted. Refresh the work order before writing again.',
          });
        } finally {
          releaseWriter?.();
        }
      })();
      if (!committed.ok) {
        emitPageWorkflowTrace(
          state,
          context,
          'page.atomic_write.failed',
          {
            workOrderHash: authorization.hash,
            targetPathHash: stableHash(authorization.resolvedPath),
            rejectionStage: committed.errorCode === 'AGENT_WRITE_CONFLICT' ? 'cas' : 'writer',
            errorCode: committed.errorCode,
          },
          'error',
          Date.now() - atomicStartedAt,
        );
        return toolError(committed.message, committed.errorCode, {
          targetPath: authorization.workOrder.page.path,
        });
      }
      // Preserve the exact version committed by this work order. Re-reading
      // here could absorb an unrelated write that raced after lease release.
      authorization.targetSnapshot = committed.committedSnapshot;
      authorization.submissions += 1;
      emitPageWorkflowTrace(
        state,
        context,
        'page.atomic_write.completed',
        {
          workOrderHash: authorization.hash,
          targetPathHash: stableHash(authorization.resolvedPath),
          casMode: expected.exists ? 'expected_version' : 'expected_absent',
          pageBytes,
          pageHash,
          submission: authorization.submissions,
          warningCodes: committed.postWriteWarnings.map((warning) => warning.code),
        },
        'info',
        Date.now() - atomicStartedAt,
      );
      yield committed.event;
      const refreshSkills = !committed.postWriteWarnings.some(
        (warning) => warning.code === 'SKILL_REFRESH_FAILED',
      );
      emitPageWorkflowTrace(
        state,
        context,
        'page.submit.completed',
        {
          workOrderHash: authorization.hash,
          targetPathHash: stableHash(authorization.resolvedPath),
          pageBytes,
          pageHash,
          submission: authorization.submissions,
        },
        'info',
        Date.now() - submitStartedAt,
      );
      return {
        content: `Locode PageSchema submitted successfully: ${authorization.workOrder.page.path}`,
        data: {
          targetPath: authorization.workOrder.page.path,
          workOrderHash: authorization.hash,
          pageHash,
          pageBytes,
          submission: authorization.submissions,
          repairsRemaining: MAX_PAGE_SUBMISSIONS - authorization.submissions,
          postWriteWarnings: committed.postWriteWarnings,
        },
        ...(refreshSkills ? { contextPatch: { refreshSkills: true } } : {}),
      };
    },
  };
}

function sameWorkspacePath(context: ToolExecutionContext, left: string, right: string): boolean {
  const compare = context.services.workspace.isSamePath;
  if (compare) return compare(left, right);
  const normalize = (value: string) => {
    let normalized = value.replaceAll('\\', '/').replace(/\/+$/, '');
    if (/^[A-Za-z]:\//.test(normalized)) {
      normalized = normalized.toLocaleLowerCase('en-US');
    }
    return normalized;
  };
  return normalize(left) === normalize(right);
}

async function readPageModelContext(
  workOrder: LocodePageWorkOrder,
  state: PageWorkflowState,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!workOrder.modelBasis) return undefined;
  if (!state.readModelContext) throw new Error('Reviewed model context is unavailable.');
  const basis = workOrder.modelBasis;
  const raw = await state.readModelContext(workOrder.applicationId, basis.moduleId, signal);
  signal?.throwIfAborted();
  return resolveLocodePageModelBasis(basis, raw, {
    applicationId: workOrder.applicationId,
    moduleId: basis.moduleId,
    fields: workOrder.fields,
  });
}

async function compileContextPack(
  workOrder: LocodePageWorkOrder,
  context: ToolExecutionContext,
  state: PageWorkflowState,
): Promise<{ text: string; hash: string; uris: string[]; omitted: string[] }> {
  const readResource =
    state.readSkillResource ?? context.services.mcp?.readResource.bind(context.services.mcp);
  if (!readResource) throw new Error('Skill resource service is unavailable.');
  const required = requiredContextUris(workOrder);
  const optional = optionalComponentUris(workOrder.page.components);
  const sections: string[] = [];
  const included: string[] = [];
  const omitted: string[] = [];
  let chars = 0;
  for (const uri of [...required, ...optional]) {
    let read = state.resourceCache.get(uri);
    if (!read) {
      read = readResource(uri)
        .then((resource) => extractResourceText(resource))
        .then((text) => {
          if (!text.trim()) throw new Error(`Empty skill resource: ${uri}`);
          return text.trim();
        });
      state.resourceCache.set(uri, read);
    }
    let text: string;
    try {
      text = await read;
    } catch (error) {
      state.resourceCache.delete(uri);
      if (required.includes(uri)) throw error;
      omitted.push(uri);
      continue;
    }
    const budget = contextResourceBudget(uri);
    const excerpt = text.length <= budget ? text : `${text.slice(0, budget)}\n[excerpt truncated]`;
    const section = `## ${uri}\n${excerpt}`;
    if (chars + section.length > PAGE_RESOURCE_CONTEXT_MAX_CHARS && optional.includes(uri)) {
      omitted.push(uri);
      continue;
    }
    if (chars + section.length > PAGE_RESOURCE_CONTEXT_MAX_CHARS) {
      throw new Error(`Required context exceeds ${PAGE_RESOURCE_CONTEXT_MAX_CHARS} characters.`);
    }
    sections.push(section);
    included.push(uri);
    chars += section.length;
  }
  const text = sections.join('\n\n');
  return { text, hash: stableHash(text), uris: included, omitted };
}

function requiredContextUris(workOrder: LocodePageWorkOrder): string[] {
  const uris = [
    'skill://locode-page/references/page-schema.md',
    'skill://locode-page/references/page-patterns.md',
    'skill://locode-page-theme/references/theme-principles.md',
    'skill://locode-page-theme/references/component-style-map.md',
    `skill://locode-page-theme/references/scenarios/${scenarioFile(workOrder.page.kind)}`,
  ];
  if (workOrder.page.kind === 'list') {
    uris.push(
      'skill://locode-page/references/recipes/list-shell.md',
      'skill://locode-page/references/recipes/list-query-method.md',
      'skill://locode-page/references/recipes/list-search-form.md',
      'skill://locode-page/references/recipes/table-pagination.md',
      'skill://locode-page/references/recipes/table-row-actions.md',
    );
    if (workOrder.actions.some((action) => /delete|删除/i.test(action))) {
      uris.push('skill://locode-page/references/recipes/delete-confirm.md');
    }
  }
  if (workOrder.page.kind === 'form') {
    uris.push('skill://locode-page/references/recipes/form-submit.md');
    if (workOrder.page.components.includes('table')) {
      uris.push('skill://locode-page/references/recipes/editable-detail-table.md');
    }
  }
  if (workOrder.page.kind === 'detail') {
    uris.push('skill://locode-page/references/recipes/detail-load.md');
  }
  return Array.from(new Set(uris));
}

function optionalComponentUris(components: string[]): string[] {
  const mapped: Record<string, string> = {
    table: 'data-display/table.md',
    form: 'data-entry/form.md',
    descriptions: 'data-display/descriptions.md',
    statistic: 'data-display/statistic.md',
    timeline: 'data-display/timeline.md',
    modal: 'feedback/modal.md',
    drawer: 'feedback/drawer.md',
    tabs: 'navigation/tabs.md',
    datePicker: 'data-entry/date-picker.md',
    userPicker: 'data-entry/user-picker.md',
    select: 'data-entry/select.md',
    chartLine: 'chart/chart-line.md',
    chartPie: 'chart/chart-pie.md',
    chartColumn: 'chart/chart-column.md',
  };
  return Array.from(
    new Set(
      components
        .map((component) => mapped[component])
        .filter((path): path is string => Boolean(path))
        .map((path) => `skill://locode-page/references/components/${path}`),
    ),
  );
}

function scenarioFile(kind: PageKind): string {
  switch (kind) {
    case 'list':
      return 'list-page.md';
    case 'form':
      return 'form-page.md';
    case 'detail':
      return 'detail-page.md';
    case 'dashboard':
      return 'dashboard-page.md';
    case 'workbench':
      return 'workbench.md';
    default:
      return 'index.md';
  }
}

function buildPageWriterPrompt(
  workOrder: LocodePageWorkOrder,
  workOrderHash: string,
  contextPack: { text: string; hash: string; omitted: string[] },
): string {
  return [
    'Generate exactly one Locode PageSchema page from this immutable work order.',
    `Work order hash: ${workOrderHash}`,
    `Context pack hash: ${contextPack.hash}`,
    `Target: ${workOrder.page.name} (${workOrder.page.kind}) at ${workOrder.page.path}`,
    '',
    '## Required execution',
    `1. Call ${LOCODE_PAGE_CONTEXT_TOOL_NAME} once with an empty object. The runtime has already bound this child to the work order.`,
    `2. ${workOrder.page.mode === 'edit' ? `Read the existing target once with ${LOCODE_PAGE_READ_TARGET_TOOL_NAME}.` : 'Do not search or read the workspace.'}`,
    `3. Generate the complete PageSchema in memory and call ${LOCODE_PAGE_SUBMIT_TOOL_NAME} with only { page }. The runtime binds path and work-order hash. Do not encode page into a JSON string.`,
    `4. Validate the bound target with ${LOCODE_PAGE_VALIDATE_TOOL_NAME} using an empty object.`,
    `5. Diff the bound target with ${LOCODE_PAGE_DIFF_TOOL_NAME} using an empty object.`,
    '6. If needed, make at most two focused repair submissions, revalidating after each.',
    '7. Return the path, validation result, diff result, and any remaining blocker. Never stage or commit.',
  ]
    .filter(Boolean)
    .join('\n');
}

function buildContextDelivery(
  workOrder: LocodePageWorkOrder,
  workOrderHash: string,
  contextPack: { text: string; hash: string },
  modelContext?: unknown,
): string {
  return [
    '## Structured work order',
    `Work order hash: ${workOrderHash}`,
    modelContext ? JSON.stringify(workOrder) : JSON.stringify(workOrder, null, 2),
    ...(modelContext
      ? [
          '',
          '## Verified business model basis (design evidence, not execution permission)',
          JSON.stringify(modelContext),
        ]
      : []),
    '',
    '## Deterministic Locode context',
    `Context pack hash: ${contextPack.hash}`,
    contextPack.text,
  ].join('\n');
}

function contextResourceBudget(uri: string): number {
  if (uri.endsWith('/form-submit.md')) return 1_400;
  if (uri.endsWith('/editable-detail-table.md')) return 1_600;
  if (uri.endsWith('/page-schema.md')) return 2_800;
  if (uri.endsWith('/page-patterns.md')) return 1_000;
  if (uri.endsWith('/theme-principles.md')) return 900;
  if (uri.endsWith('/component-style-map.md')) return 600;
  if (uri.includes('/scenarios/')) return 600;
  if (uri.includes('/recipes/')) return 400;
  return 450;
}

function workOrderSchema(): RuntimeTool['inputSchema'] {
  return {
    type: 'object',
    properties: {
      applicationId: { type: 'string', minLength: 1 },
      modelBasis: {
        type: 'object',
        description:
          'Optional for tasks without a model. For a model-based request, copy review/hash/revisions from the current approved ontology document; never infer approval or remove modelBasis to bypass validation. Reread the document to correct stale evidence. Runtime resolves selected semantics for the existing page writer.',
        properties: {
          moduleId: { type: 'string', minLength: 1 },
          reviewId: { type: 'string', minLength: 1 },
          contentHash: { type: 'string', minLength: 1 },
          draftRevisions: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
          objectIds: {
            type: 'array',
            minItems: 1,
            maxItems: 20,
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
          actionIds: {
            type: 'array',
            maxItems: 20,
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
          linkIds: {
            type: 'array',
            maxItems: 20,
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
          lifecycleIds: {
            type: 'array',
            maxItems: 20,
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
          policyIds: {
            type: 'array',
            maxItems: 20,
            uniqueItems: true,
            items: { type: 'string', minLength: 1 },
          },
        },
        required: ['moduleId', 'reviewId', 'contentHash', 'draftRevisions', 'objectIds'],
        additionalProperties: false,
      },
      page: {
        type: 'object',
        properties: {
          fileId: { type: 'string', minLength: 1 },
          moduleId: { type: 'string', minLength: 1 },
          name: { type: 'string', minLength: 1 },
          path: { type: 'string', pattern: '\\.page\\.json$' },
          kind: {
            type: 'string',
            enum: ['list', 'form', 'detail', 'dashboard', 'workbench', 'custom'],
          },
          mode: { type: 'string', enum: ['create', 'edit'] },
          components: {
            type: 'array',
            maxItems: 8,
            items: {
              type: 'string',
              enum: [
                'table',
                'form',
                'descriptions',
                'statistic',
                'timeline',
                'modal',
                'drawer',
                'tabs',
                'datePicker',
                'userPicker',
                'select',
                'chartLine',
                'chartPie',
                'chartColumn',
              ],
            },
          },
        },
        required: ['fileId', 'moduleId', 'name', 'path', 'kind', 'mode', 'components'],
        additionalProperties: false,
      },
      primaryKey: {
        type: 'string',
        minLength: 1,
        description:
          'Required for list, form and detail pages, including read-only lists. Use the actual API/model record key, not a display row index. Other page kinds may omit it.',
      },
      fields: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string', minLength: 1 },
            label: { type: 'string', minLength: 1 },
            type: { type: 'string', minLength: 1 },
            required: { type: 'boolean' },
            usage: { type: 'string', minLength: 1 },
            modelElementRef: {
              type: 'string',
              minLength: 1,
              description:
                'Business property identity objectId.propertyId; name remains the form/API field path.',
            },
          },
          required: ['name', 'label', 'type', 'required', 'usage'],
          additionalProperties: false,
        },
      },
      apis: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            fileId: { type: 'string', minLength: 1 },
            purpose: { type: 'string', minLength: 1 },
            method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
            requestFields: { type: 'array', items: { type: 'string' } },
            responseFields: { type: 'array', items: { type: 'string' } },
          },
          required: ['fileId', 'purpose', 'method', 'requestFields', 'responseFields'],
          additionalProperties: false,
        },
      },
      features: { type: 'array', items: { type: 'string', minLength: 1 } },
      actions: { type: 'array', items: { type: 'string', minLength: 1 } },
      referencedPages: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            fileId: { type: 'string', minLength: 1 },
            path: { type: 'string', minLength: 1 },
            purpose: { type: 'string', minLength: 1 },
          },
          required: ['fileId', 'path', 'purpose'],
          additionalProperties: false,
        },
      },
      acceptanceCriteria: {
        type: 'array',
        minItems: 1,
        items: { type: 'string', minLength: 1 },
      },
    },
    required: [
      'applicationId',
      'page',
      'fields',
      'apis',
      'features',
      'actions',
      'referencedPages',
      'acceptanceCriteria',
    ],
    if: {
      properties: {
        page: { properties: { kind: { enum: ['list', 'form', 'detail'] } }, required: ['kind'] },
      },
      required: ['page'],
    },
    then: { required: ['primaryKey'] },
    additionalProperties: false,
  };
}

function readWorkOrder(
  value: unknown,
): { ok: true; value: LocodePageWorkOrder } | { ok: false; message: string } {
  if (!isRecord(value)) return { ok: false, message: 'work_order must be an object.' };
  const page = isRecord(value.page) ? value.page : undefined;
  const requiredStrings: Array<[string, unknown]> = [
    ['applicationId', value.applicationId],
    ['page.fileId', page?.fileId],
    ['page.moduleId', page?.moduleId],
    ['page.name', page?.name],
    ['page.path', page?.path],
    ['page.kind', page?.kind],
    ['page.mode', page?.mode],
  ];
  const missing = requiredStrings
    .filter(([, candidate]) => typeof candidate !== 'string' || !candidate.trim())
    .map(([name]) => name);
  const requiredArrays = [
    'fields',
    'apis',
    'features',
    'actions',
    'referencedPages',
    'acceptanceCriteria',
  ].filter((name) => !Array.isArray(value[name]));
  if (!Array.isArray(page?.components)) requiredArrays.push('page.components');
  if (
    !String(page?.path ?? '')
      .toLowerCase()
      .endsWith('.page.json')
  ) {
    missing.push('page.path (*.page.json)');
  }
  if (
    (page?.kind === 'list' || page?.kind === 'form' || page?.kind === 'detail') &&
    (typeof value.primaryKey !== 'string' || !value.primaryKey.trim())
  ) {
    missing.push('primaryKey');
  }
  if (!Array.isArray(value.acceptanceCriteria) || value.acceptanceCriteria.length === 0) {
    missing.push('acceptanceCriteria[1+]');
  }
  if (missing.length || requiredArrays.length) {
    return {
      ok: false,
      message: `Incomplete Locode page work order. Missing or invalid: ${[
        ...missing,
        ...requiredArrays,
      ].join(', ')}.`,
    };
  }
  try {
    if (value.modelBasis !== undefined) validateLocodePageModelBasis(value.modelBasis);
    if (
      (value.fields as unknown[]).some(
        (field) => isRecord(field) && field.modelElementRef !== undefined,
      ) &&
      value.modelBasis === undefined
    ) {
      throw new Error('Field modelElementRef requires modelBasis.');
    }
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
  return { ok: true, value: value as unknown as LocodePageWorkOrder };
}

function validateSubmittedPage(
  value: unknown,
  workOrder: LocodePageWorkOrder,
): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  if (!isRecord(value)) return { ok: false, message: 'page must be a PageSchema object.' };
  const issues: string[] = [];
  if (value.type !== 'page') issues.push('type must be "page"');
  if (value.id !== workOrder.page.fileId) issues.push(`id must equal ${workOrder.page.fileId}`);
  if (value.name !== workOrder.page.name) issues.push(`name must equal ${workOrder.page.name}`);
  if (value.moduleId !== workOrder.page.moduleId) {
    issues.push(`moduleId must equal ${workOrder.page.moduleId}`);
  }
  if (!isRecord(value.body) && !(Array.isArray(value.body) && value.body.every(isRecord))) {
    issues.push('body must be a node object or an array of node objects');
  }
  return issues.length
    ? { ok: false, message: `PageSchema does not match its work order: ${issues.join('; ')}.` }
    : { ok: true, value };
}

async function* forwardToolExecution(
  tool: RuntimeTool,
  input: unknown,
  context: ToolExecutionContext,
): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
  const iterator = tool.execute(input, context);
  while (true) {
    const step = await iterator.next();
    if (step.done) return step.value;
    yield step.value;
  }
}

function extractResourceText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value))
    return value
      .map((item) => extractResourceText(item))
      .filter(Boolean)
      .join('\n');
  if (!isRecord(value)) return '';
  if (typeof value.text === 'string') return value.text;
  if ('content' in value) return extractResourceText(value.content);
  if ('resource' in value) return extractResourceText(value.resource);
  return '';
}

function stableHash(value: unknown): string {
  const text = typeof value === 'string' ? value : stableStringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function emitPageWorkflowTrace(
  state: PageWorkflowState,
  context: ToolExecutionContext,
  name: string,
  data: Record<string, unknown>,
  level: AgentTraceEventLevel = 'info',
  durationMs?: number,
  error?: unknown,
): void {
  if (!context.trace || !context.traceSink) return;
  const category = name.includes('atomic_write')
    ? 'workspace'
    : name.includes('delegate') || name.endsWith('terminal')
      ? 'subagent'
      : 'tool';
  emitAgentTrace(context.traceSink, {
    source: 'locode.page-workflow',
    level,
    category,
    name,
    context: {
      ...context.trace,
      agentId: context.agentId ?? context.trace.agentId,
      toolUseId: context.toolUseId,
    },
    ...(durationMs === undefined ? {} : { durationMs }),
    data: {
      clientBuildId: state.runtimeIdentity?.clientBuildId,
      hostInstanceId: state.runtimeIdentity?.hostInstanceId,
      pageWorkflowProtocolVersion: state.runtimeIdentity?.pageWorkflowProtocolVersion,
      toolRegistryFingerprint: state.runtimeIdentity?.toolRegistryFingerprint,
      ...data,
    },
    ...(error === undefined ? {} : { error: toAgentTraceError(error) }),
  });
}

function valueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function pruneAuthorizations(state: PageWorkflowState): void {
  const cutoff = Date.now() - AUTHORIZATION_TTL_MS;
  for (const [path, authorization] of state.authorizedByPath) {
    if (authorization.createdAt < cutoff) state.authorizedByPath.delete(path);
  }
  for (const [agentId, authorization] of state.authorizedByAgent) {
    if (authorization.createdAt < cutoff) state.authorizedByAgent.delete(agentId);
  }
}

function boundAuthorization(
  state: PageWorkflowState,
  context: ToolExecutionContext,
): AuthorizedPage | undefined {
  return context.agentId ? state.authorizedByAgent.get(context.agentId) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, ...(data !== undefined ? { data } : {}) };
}

function toolError(content: string, errorCode: string, data?: unknown): ToolExecutionResult {
  return { content, isError: true, errorCode, ...(data !== undefined ? { data } : {}) };
}
