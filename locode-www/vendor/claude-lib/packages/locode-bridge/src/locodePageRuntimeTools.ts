import type {
  AgentStreamEvent,
  RuntimeTool,
  ToolExecutionContext,
  ToolExecutionResult,
} from '@local/claude-code-agent-runtime/browser';
import { LOCODE_PAGE_WRITER_AGENT } from './locodePageWriterAgent.js';

export const LOCODE_PAGE_DELEGATE_TOOL_NAME = 'mcp__locode_page__delegate';
export const LOCODE_PAGE_CONTEXT_TOOL_NAME = 'mcp__locode_page__context';
export const LOCODE_PAGE_SUBMIT_TOOL_NAME = 'mcp__locode_page__submit';

type PageKind = 'list' | 'form' | 'detail' | 'dashboard' | 'workbench' | 'custom';
type PageMode = 'create' | 'edit';

export interface LocodePageWorkOrder {
  applicationId: string;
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

type AuthorizedPage = {
  hash: string;
  resolvedPath: string;
  workOrder: LocodePageWorkOrder;
  createdAt: number;
  submissions: number;
  contextPack: { text: string; hash: string; uris: string[]; omitted: string[] };
  contextDelivery: string;
};

type PageWorkflowState = {
  authorizedByPath: Map<string, AuthorizedPage>;
  resourceCache: Map<string, Promise<string>>;
  deliveredContextKeys: Set<string>;
};

const PAGE_RESOURCE_CONTEXT_MAX_CHARS = 9_500;
const PAGE_CONTEXT_DELIVERY_MAX_CHARS = 15_500;
const AUTHORIZATION_TTL_MS = 30 * 60_000;
const MAX_PAGE_SUBMISSIONS = 3;

export function createLocodePageRuntimeToolFactory(): {
  createTools(writeTool: RuntimeTool | undefined): RuntimeTool[];
} {
  const state: PageWorkflowState = {
    authorizedByPath: new Map(),
    resourceCache: new Map(),
    deliveredContextKeys: new Set(),
  };
  return {
    createTools(writeTool) {
      return [
        createPageDelegateTool(state),
        createPageContextTool(state),
        createPageSubmitTool(state, writeTool),
      ];
    },
  };
}

function createPageDelegateTool(state: PageWorkflowState): RuntimeTool {
  return {
    name: LOCODE_PAGE_DELEGATE_TOOL_NAME,
    effects: { workspace: 'none', external: 'read' },
    description:
      'Delegates exactly one Locode PageSchema page from a complete typed work order. The runtime compiles the required Locode references before the child starts; do not use generic Agent for page generation.',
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
      const workOrderHash = stableHash(workOrder);
      let contextPack: { text: string; hash: string; uris: string[]; omitted: string[] };
      try {
        contextPack = await compileContextPack(workOrder, context, state);
      } catch (error) {
        return toolError(
          `Locode page context compilation failed: ${errorMessage(error)}`,
          'LOCODE_PAGE_CONTEXT_UNAVAILABLE',
        );
      }
      const contextDelivery = buildContextDelivery(workOrder, workOrderHash, contextPack);
      if (contextDelivery.length > PAGE_CONTEXT_DELIVERY_MAX_CHARS) {
        return toolError(
          `The typed work order and deterministic context exceed ${PAGE_CONTEXT_DELIVERY_MAX_CHARS} characters. Remove duplicated prose from the work order without omitting fields, API contracts, or acceptance criteria.`,
          'LOCODE_PAGE_CONTEXT_TOO_LARGE',
          {
            workOrderHash,
            contextPackHash: contextPack.hash,
            contextChars: contextDelivery.length,
          },
        );
      }
      pruneAuthorizations(state);
      state.authorizedByPath.set(resolvedPath, {
        hash: workOrderHash,
        resolvedPath,
        workOrder,
        createdAt: Date.now(),
        submissions: 0,
        contextPack,
        contextDelivery,
      });

      const prompt = buildPageWriterPrompt(workOrder, workOrderHash, contextPack);
      const iterator = context.runSubagent({
        agentType: LOCODE_PAGE_WRITER_AGENT,
        description: `生成${workOrder.page.name}`,
        prompt,
        model: typeof parsed.model === 'string' ? parsed.model : undefined,
        runInBackground: parsed.run_in_background !== false,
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
      while (true) {
        const step = await iterator.next();
        if (step.done) {
          if (!summary) summary = step.value;
          break;
        }
        yield step.value;
        if (step.value.type === 'subagent_result') {
          summary = typeof step.value.result === 'string' ? step.value.result : summary;
          isError = Boolean(step.value.isError);
          errorCode = step.value.errorCode;
        }
      }
      const data = {
        targetPath: workOrder.page.path,
        workOrderHash,
        contextPackHash: contextPack.hash,
        contextResourceCount: contextPack.uris.length,
        omittedOptionalResources: contextPack.omitted.length,
      };
      return isError
        ? toolError(
            summary || 'Locode page writer failed.',
            errorCode ?? 'LOCODE_PAGE_WRITER_FAILED',
            data,
          )
        : toolResult(summary || 'Locode page writer started.', data);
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
      properties: {
        path: { type: 'string', minLength: 1 },
        work_order_hash: { type: 'string', minLength: 1 },
      },
      required: ['path', 'work_order_hash'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      yield* [];
      if (!isRecord(input) || typeof input.path !== 'string') {
        return toolError(
          'Locode page context requires path and work_order_hash.',
          'LOCODE_PAGE_CONTEXT_INVALID',
        );
      }
      const resolvedPath = await context.services.workspace.resolvePath(
        input.path,
        context.services.currentDirectory,
      );
      pruneAuthorizations(state);
      const authorization = state.authorizedByPath.get(resolvedPath);
      if (!authorization || authorization.hash !== input.work_order_hash) {
        return toolError(
          'The context request does not match an active page work order.',
          'LOCODE_PAGE_WORK_ORDER_MISMATCH',
        );
      }
      const deliveryKey = `${context.agentId ?? context.services.sessionId}:${resolvedPath}`;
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

function createPageSubmitTool(
  state: PageWorkflowState,
  writeTool: RuntimeTool | undefined,
): RuntimeTool {
  return {
    name: LOCODE_PAGE_SUBMIT_TOOL_NAME,
    effects: {
      workspace: 'write',
      external: 'none',
      workspaceWriteTargets(input) {
        return isRecord(input) && typeof input.path === 'string' ? [input.path] : undefined;
      },
    },
    description:
      'Writes a complete Locode PageSchema object for the authorized page work order. Pass the page as an object, never as escaped JSON text. Initial submission plus at most two focused repair submissions are allowed.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', minLength: 1 },
        work_order_hash: { type: 'string', minLength: 1 },
        page: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            name: { type: 'string', minLength: 1 },
            moduleId: { type: 'string', minLength: 1 },
            type: { const: 'page' },
            body: { type: 'object' },
          },
          required: ['id', 'name', 'moduleId', 'type', 'body'],
          additionalProperties: true,
        },
      },
      required: ['path', 'work_order_hash', 'page'],
      additionalProperties: false,
    },
    async *execute(input, context) {
      if (!writeTool) {
        return toolError('Workspace Write tool is unavailable.', 'LOCODE_PAGE_WRITE_UNAVAILABLE');
      }
      if (!isRecord(input) || typeof input.path !== 'string') {
        return toolError(
          'Locode page submit requires path, work_order_hash, and a PageSchema object.',
          'LOCODE_PAGE_SUBMIT_INVALID',
        );
      }
      const resolvedPath = await context.services.workspace.resolvePath(
        input.path,
        context.services.currentDirectory,
      );
      pruneAuthorizations(state);
      const authorization = state.authorizedByPath.get(resolvedPath);
      if (!authorization || authorization.hash !== input.work_order_hash) {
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
      const pageResult = validateSubmittedPage(input.page, authorization.workOrder);
      if (!pageResult.ok) {
        return toolError(pageResult.message, 'LOCODE_PAGE_SCHEMA_MISMATCH');
      }
      const source = JSON.stringify(pageResult.value, null, 2);
      if (source.length > 2 * 1024 * 1024) {
        return toolError(
          'The generated PageSchema exceeds the 2MB runtime safety limit.',
          'LOCODE_PAGE_SCHEMA_TOO_LARGE',
        );
      }
      const result = yield* forwardToolExecution(
        writeTool,
        { file_path: input.path, content: source },
        context,
      );
      if (result.isError) return result;
      authorization.submissions += 1;
      return {
        ...result,
        content: `Locode PageSchema submitted successfully: ${input.path}`,
        data: {
          targetPath: input.path,
          workOrderHash: authorization.hash,
          pageHash: stableHash(pageResult.value),
          pageBytes: new TextEncoder().encode(source).length,
          submission: authorization.submissions,
          repairsRemaining: MAX_PAGE_SUBMISSIONS - authorization.submissions,
        },
      };
    },
  };
}

async function compileContextPack(
  workOrder: LocodePageWorkOrder,
  context: ToolExecutionContext,
  state: PageWorkflowState,
): Promise<{ text: string; hash: string; uris: string[]; omitted: string[] }> {
  if (!context.services.mcp) throw new Error('MCP resource service is unavailable.');
  const required = requiredContextUris(workOrder);
  const optional = optionalComponentUris(workOrder.page.components);
  const sections: string[] = [];
  const included: string[] = [];
  const omitted: string[] = [];
  let chars = 0;
  for (const uri of [...required, ...optional]) {
    let read = state.resourceCache.get(uri);
    if (!read) {
      read = context.services.mcp
        .readResource(uri)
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
    `1. Call ${LOCODE_PAGE_CONTEXT_TOOL_NAME} once with path and work_order_hash. It returns the complete structured work order and deterministic standards context without prompt truncation.`,
    `2. ${workOrder.page.mode === 'edit' ? 'Read the existing target once with Read.' : 'Do not search the workspace.'}`,
    `3. Generate the complete PageSchema in memory and call ${LOCODE_PAGE_SUBMIT_TOOL_NAME} with path, work_order_hash, and page as an object. Do not encode it into a JSON string.`,
    '4. Validate the workspace path with mcp__locode_artifact__validate.',
    '5. Diff the same workspace path with mcp__locode_artifact__diff.',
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
): string {
  return [
    '## Structured work order',
    `Work order hash: ${workOrderHash}`,
    JSON.stringify(workOrder, null, 2),
    '',
    '## Deterministic Locode context',
    `Context pack hash: ${contextPack.hash}`,
    contextPack.text,
  ].join('\n');
}

function contextResourceBudget(uri: string): number {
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
      primaryKey: { type: 'string' },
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
  if (!isRecord(value.body)) issues.push('body must be an object');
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

function pruneAuthorizations(state: PageWorkflowState): void {
  const cutoff = Date.now() - AUTHORIZATION_TTL_MS;
  for (const [path, authorization] of state.authorizedByPath) {
    if (authorization.createdAt < cutoff) state.authorizedByPath.delete(path);
  }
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
