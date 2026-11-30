import assert from 'node:assert/strict';
import { createRuntimeAgentRouter } from '../../src/runtimeAgent.js';
import {
  createLocodeScopeAuthorizer,
  assertLocodeToolScope,
  RuntimeScopeError,
} from '../../src/runtimeScope.js';
import { RuntimePolicyError } from '../../src/runtimePolicy.js';
import { createLocodeIdentityVerifier } from '../../src/runtimeIdentity.js';
import {
  listRuntimeBusinessNavigation,
  resolveRuntimeNavigation,
} from '../../src/runtimeNavigation.js';
import { prepareRuntimeAgentTools, executeRuntimeForm } from '../../src/server.js';
import type { RuntimeConversationState } from '../../src/runtimeConversation.js';

export const businessDigest = 'a'.repeat(64);
type BusinessMetadataOverride = {
  applicationId?: string;
  optApiId?: string;
  httpMethod?: string;
  inputBindings?: Record<string, { in: string; name?: string; wholeBody?: boolean }>;
};

export function createBusinessRuntimeFixture() {
  const requests: Array<{
    path: string;
    method: string;
    person: string | null;
    body: unknown;
    contentType: string | null;
    redirect: RequestRedirect | undefined;
  }> = [];
  const records = new Map<string, { state: RuntimeConversationState; revision: string }>();
  const submittedRecords = new Map<string, { owner: string; values: unknown }>();
  const accounts = new Map([['token-A', 'A'], ['token-A-second', 'A'], ['token-B', 'B']]);
  const metadataOverrides = new Map<string, BusinessMetadataOverride>();
  let denied = false;
  let changed = false;
  let apiDenied = false;
  let lostReceipt = false;
  let writes = 0;
  let revisionCounter = 0;
  let clock = '2026-10-10T00:00:00Z';
  let preparationBarrier: { entered: () => void; wait: Promise<void> } | undefined;
  const contract = (id: string) => ({
    title: id === 'query' ? 'Monthly amounts' : 'Business application',
    description: 'Published business contract',
    inputSchema: {
      type: 'object',
      properties:
        id === 'query'
          ? { month: { type: 'string' } }
          : {
              purpose: { type: 'string' },
              amount: { type: 'number' },
            },
      required: id === 'query' ? ['month'] : ['purpose', 'amount'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: { month: { type: 'string' }, amount: { type: 'number' } },
            required: ['month', 'amount'],
          },
        },
        unit: { type: 'string' },
      },
    },
    annotations: { readOnlyHint: id === 'query' },
    _meta: {
      applicationId: 'app',
      topUnit: 'tenant',
      optApiId: id,
      definitionDigest: changed ? 'b'.repeat(64) : businessDigest,
      httpMethod:
        id === 'query' ? 'GET' : id === 'put' ? 'PUT' : id === 'delete' ? 'DELETE' : 'POST',
      inputBindings: id === 'query'
        ? { month: { in: 'query' } }
        : { purpose: { in: id === 'delete' ? 'query' : 'body' }, amount: { in: id === 'delete' ? 'query' : 'body' } },
      execution: { effect: id === 'query' ? 'read' : 'write' },
      ...metadataOverrides.get(id),
    },
  });
  const backendFetch: typeof fetch = async (url, options) => {
    const parsed = new URL(String(url));
    const path = parsed.pathname;
    const headers = new Headers(options?.headers);
    const person = headers.get('x-auth-token');
    const account = accounts.get(person ?? '');
    const body = typeof options?.body === 'string' ? JSON.parse(options.body) : options?.body;
    requests.push({
      path: `${path}${parsed.search}`,
      method: options?.method ?? 'GET',
      person,
      body,
      contentType: headers.get('content-type'),
      redirect: options?.redirect,
    });
    if (path === '/sys/auth/currentUser')
      return account
        ? Response.json({ code: 0, data: { userCode: account } })
        : Response.json({ error: 'unauthenticated' }, { status: 401 });
    if (path.startsWith('/app/info/')) {
      if (denied) return Response.json({ error: 'denied' }, { status: 403 });
      const applicationId = path.split('/').at(-1);
      return Response.json({
        code: 0,
        data: {
          applicationId,
          topUnit: 'tenant',
          appSetUp: { optAgent: { schemaVersion: 2, enabled: true } },
        },
      });
    }
    if (path === '/dde/meta/mcp-tools')
      return Response.json({
        code: 0,
        data: { tools: denied ? [] : ['query', 'post', 'put', 'delete'].map(contract) },
      });
    if (path.startsWith('/dde/meta/mcp-tools/')) {
      if (denied || apiDenied) return Response.json({ error: 'denied' }, { status: 403 });
      return Response.json({ code: 0, data: contract(path.split('/').at(-1)!) });
    }
    if (path === '/dde/run/query') {
      assert.equal(options?.method, 'GET');
      return Response.json({
        code: 0,
        data: { rows: [{ month: parsed.searchParams.get('month'), amount: 20 }], unit: 'CNY' },
      });
    }
    if (path === '/dde/run/read-submitted') {
      assert.equal(options?.method, 'GET');
      const record = submittedRecords.get(parsed.searchParams.get('id') ?? '');
      return Response.json({ code: 0, data: record && record.owner === account ? [record.values] : [] });
    }
    if (/^\/dde\/run\/(post|put|delete)$/.test(path)) {
      assert.equal(options?.method, path.split('/').at(-1)!.toUpperCase());
      writes++;
      const id = `record-${writes}`;
      if (path === '/dde/run/post') {
        assert.ok(account);
        submittedRecords.set(id, { owner: account, values: body });
      }
      if (lostReceipt) throw Error('Disconnected after dispatch');
      return Response.json({ code: 0, message: 'accepted', data: { id } });
    }
    if (path === '/sys/auth/modules/app')
      return Response.json({
        code: 0,
        data: [
          {
            moduleId: 'entry',
            moduleType: 'O',
            isInToolbar: 'T',
            moduleName: 'Application entry',
            pageCode: 'page',
            applicationId: 'app',
          },
          {
            moduleId: 'foreign-entry',
            moduleType: 'O',
            isInToolbar: 'T',
            pageCode: 'foreign',
            applicationId: 'other',
          },
        ],
      });
    if (path === '/flow/task/userTasks') {
      assert.equal(parsed.searchParams.get('userCode'), person === 'token-B' ? 'B' : 'A');
      return Response.json({
        code: 0,
        data: {
          objList: [
            {
              nodeInstId: 'own-task',
              flowInstId: 'instance',
              userCode: person === 'token-B' ? 'B' : 'A',
              applicationId: 'app',
              nodeType: 'C',
              optApiId: 'page',
              flowOptName: 'Review',
              nodeName: 'Pending',
            },
            { nodeInstId: 'other-person-task', userCode: 'X', applicationId: 'app', nodeType: 'C' },
            { nodeInstId: 'other-app-task', userCode: 'A', applicationId: 'other', nodeType: 'C' },
          ],
        },
      });
    }
    if (path === '/flow/manager/instance/instance/nodeList')
      return Response.json({
        code: 0,
        data: [{ nodeInstId: 'own-task', optParamsJson: { pageId: 'page' } }],
      });
    if (path === '/page/info/definition/page')
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app',
          topUnit: 'tenant',
          pageId: 'page',
          page: { name: 'Published page' },
        },
      });
    if (path === '/page/meta/entries')
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app',
          topUnit: 'tenant',
          hasMore: false,
          entries: [
            {
              applicationId: 'app',
              topUnit: 'tenant',
              pageId: 'page',
              definitionDigest: businessDigest,
              title: 'Published page',
            },
          ],
        },
      });
    if (path === '/page/meta/entries/page')
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app',
          topUnit: 'tenant',
          pageId: 'page',
          definitionDigest: businessDigest,
          title: 'Published page',
          inputSchema: { type: 'object', properties: {} },
          page: { name: 'Published page' },
        },
      });
    throw Error(`Unexpected offline request: ${path}`);
  };
  const backendOptions = { baseUrl: 'http://backend', fetch: backendFetch };
  const buildRouter = () =>
    createRuntimeAgentRouter({
      now: () => clock,
      authenticate: createLocodeIdentityVerifier({
        baseUrl: () => backendOptions.baseUrl,
        fetch: backendFetch,
      }),
      authorizeScope: createLocodeScopeAuthorizer({
        baseUrl: () => backendOptions.baseUrl,
        fetch: backendFetch,
      }),
      describeFormTool: (input) =>
        assertLocodeToolScope({ ...input, purpose: 'prepare-form' }, backendOptions),
      executeForm: (input) =>
        executeRuntimeForm(input, {
          locodeApiBaseUrl: backendOptions.baseUrl,
          fetcher: backendFetch,
        }),
      prepareBusinessTools: async (input, turn) => {
        const barrier = preparationBarrier;
        preparationBarrier = undefined;
        if (barrier) {
          barrier.entered();
          await barrier.wait;
        }
        return prepareRuntimeAgentTools(
          input,
          { locodeApiBaseUrl: backendOptions.baseUrl, fetcher: backendFetch },
          true,
          turn,
        );
      },
      listBusinessNavigation: (input) => listRuntimeBusinessNavigation(input, backendOptions),
      resolveNavigation: (input) => resolveRuntimeNavigation(input, backendOptions),
      knowledgeBases: [
        {
          id: 'own',
          applicationId: 'app',
          topUnit: 'tenant',
          name: 'Own knowledge',
          documents: [
            {
              id: 'own-doc',
              title: 'Application rules',
              content: 'Application amount must match the published policy.',
            },
          ],
        },
        {
          id: 'foreign',
          applicationId: 'other',
          topUnit: 'tenant',
          name: 'Other knowledge',
          documents: [
            {
              id: 'foreign-doc',
              title: 'Application secrets',
              content: 'Application foreign secret',
            },
          ],
        },
        {
          id: 'unassigned',
          name: 'Unassigned knowledge',
          documents: [
            {
              id: 'legacy-doc',
              title: 'Application old secret',
              content: 'Application unassigned secret',
            },
          ],
        },
      ],
      conversationStore: (headers) => ({
        list: async (applicationId, page) =>
          [...records.values()]
            .filter(({ state }) =>
              state.session.applicationId === applicationId &&
              state.session.userId === accounts.get(headers.get('x-auth-token') ?? ''))
            .map(({ state: { session }, revision }) => ({
              sessionId: session.id, title: session.title, profileId: session.profileId,
              cursorTime: Date.parse(session.updatedAt), revision,
            }))
            .sort((a, b) => b.cursorTime - a.cursorTime || b.sessionId.localeCompare(a.sessionId))
            .filter((item) => page?.beforeTime === undefined || item.cursorTime < page.beforeTime ||
              (item.cursorTime === page.beforeTime && item.sessionId < page.beforeId!))
            .slice(0, page?.limit ?? 20),
        load: async (id) => {
          const value = records.get(id);
          const person = accounts.get(headers.get('x-auth-token') ?? '');
          if (!value || value.state.session.userId !== person) throw new RuntimeScopeError(404);
          return structuredClone(value);
        },
        save: async (id, _app, state, expected) => {
          if (records.get(id)?.revision !== expected)
            throw new RuntimePolicyError(409, 'Conversation changed.');
          const revision = String(++revisionCounter);
          records.set(id, structuredClone({ state, revision }));
          return revision;
        },
        delete: async () => {
          throw Error('Unexpected deletion');
        },
      }),
      streamModel: () => {
        throw Error('Agent Bubble runtime must not invoke the model executor');
      },
    });
  let router = buildRouter();
  const client = (current: () => typeof router, defaultToken: string) =>
    (path: string, method = 'GET', body?: unknown, token = defaultToken) =>
      current().request(path, {
        method,
        headers: { 'x-auth-token': token, 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
  return {
    get router() {
      return router;
    },
    requests,
    records,
    request: client(() => router, 'token-A'),
    connect(token: string) {
      const independent = buildRouter();
      return client(() => independent, token);
    },
    readSubmitted(id: string, token: string) {
      return backendFetch(`http://backend/dde/run/read-submitted?id=${encodeURIComponent(id)}`, {
        method: 'GET', headers: { 'x-auth-token': token },
      });
    },
    get writes() {
      return writes;
    },
    deny: () => {
      denied = true;
    },
    change: () => {
      changed = true;
    },
    loseReceipt: () => {
      lostReceipt = true;
    },
    denyApi: () => {
      apiDenied = true;
    },
    overrideMetadata: (id: string, value: BusinessMetadataOverride) => {
      metadataOverrides.set(id, value);
    },
    restartRouter: () => {
      router = buildRouter();
    },
    pauseNextPreparation: () => {
      let entered!: () => void;
      let release!: () => void;
      let reject!: (error: Error) => void;
      const whenEntered = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const wait = new Promise<void>((resolve, fail) => {
        release = resolve;
        reject = fail;
      });
      preparationBarrier = { entered, wait };
      return { entered: whenEntered, release, reject };
    },
    expire: () => {
      clock = '2026-10-10T00:11:00Z';
    },
  };
}
