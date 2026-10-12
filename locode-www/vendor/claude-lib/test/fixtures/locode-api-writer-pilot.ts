import type {
  WorkspaceAdapter,
  WorkspaceTextFile,
  ToolExecutionContext,
} from '../../packages/core/src/browser.js';
import { LocodeBackendClient } from '../../packages/locode-mcp/src/client.js';
import type { LocodeApiWriterWorkOrder } from '../../packages/locode-mcp/src/apiWriterWorkOrder.js';

// Reusable requirements and isolated native fixtures. No generated solution or reference graph is here.
export const LOCODE_API_PILOT_REQUIREMENT = `Create one unpublished local Gateway API draft for quote preview.
POST /quote-preview accepts body.items with 1..20 rows, each having productId, quantity (integer >=1) and unitPrice (CNY >=0), plus discountRate (0..1, default 0).
REQ-QUOTE-01: Return gross as sum(quantity*unitPrice), discount as gross*discountRate, net as gross-discount, and count as the sum of quantities. Monetary results round to 2 decimal places.
REQ-QUOTE-02: Return only the declared gross, discount, net and count fields. With two units at 12.50, three units at 4.00 and discountRate 0.1, expect gross37.00, discount3.70, net33.30, count5. Reject missing/invalid items, quantities, prices or discount rates with an explicit error path.
REQ-QUOTE-03: Pure calculation only; do not query or change product/stock/order data, call external services, save/publish an API or run a real business request. Use the actual start/script/end contracts, request roots and Nashorn script rules. The existing module must own the draft. Parent independently validates, reviews the diff and decides integration.`;

export function createApiWriterPilotWorkOrder(
  mode: 'create' | 'edit' = 'create',
): LocodeApiWriterWorkOrder {
  return {
    applicationId: 'pilot-app',
    generation: '7',
    moduleId: 'pilot-module',
    objective: LOCODE_API_PILOT_REQUIREMENT,
    target: {
      fileId: 'pilot-api',
      name: 'quotePreview',
      path: '/workspace/quotePreview.api.json',
      mode,
      base:
        mode === 'create'
          ? { exists: false }
          : { exists: true, nodeRevision: '2', contentRevision: '3' },
    },
    request: { method: 'POST', path: '/quote-preview' },
    contract: {
      parameters: [],
      requestBody: {
        required: true,
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            items: {
              type: 'array',
              minItems: 1,
              maxItems: 20,
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  productId: { type: 'string', minLength: 1 },
                  quantity: { type: 'integer', minimum: 1 },
                  unitPrice: { type: 'number', minimum: 0 },
                },
                required: ['productId', 'quantity', 'unitPrice'],
              },
            },
            discountRate: { type: 'number', minimum: 0, maximum: 1, default: 0 },
          },
          required: ['items'],
        },
      },
      responses: [
        {
          statusCode: '200',
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              gross: { type: 'number' },
              discount: { type: 'number' },
              net: { type: 'number' },
              count: { type: 'integer' },
            },
            required: ['gross', 'discount', 'net', 'count'],
          },
        },
      ],
      effect: 'read',
    },
    nodeKinds: ['start', 'script', 'end'],
    artifactDependencies: [],
    databaseDependencies: [],
    requirementIds: ['REQ-QUOTE-01', 'REQ-QUOTE-02', 'REQ-QUOTE-03'],
    acceptanceCriteria: [
      'API identity, module, native request and canonical business metadata match the reviewed work order.',
      'Quote arithmetic, rounding, empty/invalid input handling and declared-only response fields meet REQ-QUOTE-01/02.',
      'No native save, publication, external request or business execution; canonical validation/diff are local evidence only.',
    ],
  };
}

export function createApiWriterPilotBackend(order = createApiWriterPilotWorkOrder()) {
  const application: Record<string, unknown> = {
    applicationId: order.applicationId,
    generation: order.generation,
    topUnit: 'pilot-tenant',
  };
  const modules: Record<string, unknown>[] = [
    {
      applicationId: order.applicationId,
      moduleId: order.moduleId,
      moduleName: 'Quote',
      moduleType: 'O',
    },
  ];
  const nodes: Record<string, unknown>[] = order.target.base.exists
    ? [
        {
          id: 'native-pilot-api',
          type: 'file',
          remoteId: order.target.fileId,
          fileType: 'api',
          name: order.target.name,
          parentId: null,
          nodeRevision: order.target.base.nodeRevision,
          contentRevision: order.target.base.contentRevision,
        },
      ]
    : [];
  const drafts = new Map<string, unknown>();
  const readValues = new Map<string, unknown>();
  if (order.target.mode === 'edit')
    drafts.set(order.target.fileId, {
      applicationId: order.applicationId,
      optApiId: order.target.fileId,
      moduleId: order.moduleId,
      optName: order.target.name,
    });
  const requests: Array<{ path: string; method: string; body?: unknown }> = [];
  const client = new LocodeBackendClient({
    baseUrl: 'http://native-pilot.invalid',
    apiPrefix: '/apis/locode',
    auth: { kind: 'session', token: 'isolated-native-fixture' },
    fetchImpl: async (input, init) => {
      const url = new URL(String(input));
      url.pathname = url.pathname.replace(/^\/apis\/locode/, '');
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      requests.push({ path: url.pathname, method, body });
      let value: unknown;
      if (method === 'GET' && readValues.has(url.pathname)) value = readValues.get(url.pathname);
      else if (method === 'GET' && url.pathname === `/app/info/${order.applicationId}`)
        value = application;
      else if (method === 'GET' && url.pathname === `/app/module/list/${order.applicationId}`)
        value = modules;
      else if (
        method === 'GET' &&
        url.pathname === `/app/workspace/${order.applicationId}/snapshot`
      )
        value = {
          applicationId: order.applicationId,
          generation: application.generation,
          mode: 'v2',
          revision: '9',
          fileTree: { version: 1, applicationId: order.applicationId, nodes, tombstones: [] },
        };
      else if (method === 'GET' && url.pathname.startsWith('/dde/info/draft/'))
        value = drafts.get(decodeURIComponent(url.pathname.split('/').at(-1)!)) ?? null;
      else if (
        method === 'POST' &&
        url.pathname === `/app/workspace/${order.applicationId}/contents:batch` &&
        Array.isArray(body)
      )
        value = {
          applicationId: order.applicationId,
          items: body.map((selector) => {
            const node = nodes.find((item) => item.remoteId === selector.remoteId);
            return {
              remoteId: selector.remoteId,
              fileType: selector.fileType,
              status: 'ok',
              nodeRevision: node?.nodeRevision,
              contentRevision: node?.contentRevision,
              draft: drafts.get(selector.remoteId),
            };
          }),
        };
      else
        return new Response(
          JSON.stringify({
            code: 403,
            message: 'Offline pilot denies unknown/native write routes.',
          }),
          { status: 403 },
        );
      return new Response(JSON.stringify({ code: 0, data: value }), {
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  return { client, application, modules, nodes, drafts, readValues, requests };
}

export function createApiWriterPilotWorkspace(initial?: string) {
  const targetPath = '/workspace/quotePreview.api.json';
  let revision = initial !== undefined ? 1 : 0;
  const snapshot = (content?: string): WorkspaceTextFile => ({
    exists: content !== undefined,
    content: content ?? '',
    encoding: 'utf8',
    lineEndings: 'LF',
    mtimeMs: revision,
    contentHash: content === undefined ? undefined : `hash:${content}`,
    version: content === undefined ? undefined : String(revision),
  });
  let current = snapshot(initial);
  const writes: Array<{ path: string; content: string }> = [];
  const reads: string[] = [];
  const workspace: WorkspaceAdapter = {
    capabilities: { atomicWriteCas: true },
    cwd: () => '/workspace',
    resolvePath: async (path) =>
      path.startsWith('/workspace/') ? path : `/workspace/${path.replace(/^\//, '')}`,
    isSamePath: (left, right) => left === right,
    stat: async () => ({
      exists: current.exists,
      isFile: current.exists,
      isDirectory: false,
      size: current.content.length,
      version: current.version,
      mtimeMs: current.mtimeMs,
    }),
    readTextRange: async () => {
      throw new Error('Unscoped reads are forbidden in the isolated API pilot.');
    },
    readTextWithMetadata: async (path) => {
      reads.push(path);
      return { ...current };
    },
    writeTextAtomic: async (path, content, options) => {
      if (
        path !== targetPath ||
        (options.expectedExists !== undefined && options.expectedExists !== current.exists) ||
        (options.expectedVersion !== undefined && options.expectedVersion !== current.version) ||
        (options.expectedContentHash !== undefined &&
          options.expectedContentHash !== current.contentHash)
      )
        throw Object.assign(new Error('isolated CAS conflict'), { code: 'AGENT_WRITE_CONFLICT' });
      revision += 1;
      current = snapshot(content);
      writes.push({ path, content });
      return {
        version: current.version,
        mtimeMs: current.mtimeMs,
        contentHash: current.contentHash,
      };
    },
    listDir: async () => [],
    glob: async () => [],
    grep: async () => [],
  };
  const state = new Map<string, unknown>();
  const services = {
    sessionId: 'api-pilot-session',
    cwd: '/workspace',
    currentDirectory: '/workspace',
    workspace,
    abortSignal: new AbortController().signal,
    fileState: {
      get: (path: string) => state.get(path),
      set: (path: string, value: unknown) => {
        state.set(path, value);
      },
      delete: (path: string) => state.delete(path),
      clear: () => state.clear(),
    },
    permissionChannel: {
      async *request() {
        return { behavior: 'allow' as const };
      },
    },
  } as unknown as ToolExecutionContext['services'];
  return {
    workspace,
    services,
    writes,
    reads,
    current: () => ({ ...current }),
    manualEdit(content: string) {
      revision += 1;
      current = snapshot(content);
    },
  };
}
