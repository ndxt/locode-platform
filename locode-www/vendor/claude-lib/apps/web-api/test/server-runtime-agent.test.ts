import { parseRuntimePolicy, RuntimePolicyError } from '../src/runtimePolicy.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  createStructuredModelError,
  admitRuntimeToolCall,
  ToolInputAdmissionError,
} from '@local/claude-code-agent-runtime/core';
import type { ModelAdapter } from '@local/claude-code-agent-runtime/node';
import {
  prepareRuntimeAgentTools,
  describeFormCompletion,
  executeRuntimeForm,
  executeLocodeGatewayTool,
  extractRuntimeAttachmentText,
  listLocodeGatewayApis,
  resolveLocodeKnowledgeFileDocuments,
  resolveLocodeRuntimeAttachmentFile,
  resolveAuthorizedRuntimeTools,
  streamRuntimeAgentModelWithAdapter,
} from '../src/server.ts';
import {
  createRuntimeAgentRouter,
  type RuntimeAgentRouterOptions,
  type RuntimeAgentGatewayTool,
  type RuntimeAgentStreamInput,
} from '../src/runtimeAgent.ts';
import type { RuntimeConversationState } from '../src/runtimeConversation.ts';
import { RuntimeScopeError } from '../src/runtimeScope.ts';

test('form preparation counts actual missing nested fields without imposing a submission limit', () => {
  const schema = {
    type: 'object',
    properties: {
      rows: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: { type: 'string' }, count: { type: 'number' } },
          required: ['name', 'count'],
        },
      },
    },
    required: ['rows'],
  };
  const result = describeFormCompletion(schema, { rows: [{}, {}, {}] });
  assert.equal(result.missingFieldCount, 6);
  assert.equal(
    describeFormCompletion(schema, { rows: [{ name: 'known', count: 0 }] }).missingFieldCount,
    0,
  );
});

test('form completion reports actual values and invalid timestamps for the model to correct', () => {
  const schema = {
    type: 'object',
    properties: {
      category: { type: 'string', enum: ['TYPE_A', 'TYPE_B'] },
      startsAt: { type: 'string', format: 'date-time', examples: ['2026-09-20T08:00:00+08:00'] },
      endsAt: { type: 'string', format: 'date-time' },
      detail: {
        type: 'object',
        properties: { count: { type: 'number' }, note: { type: 'string' } },
        required: ['count', 'note'],
      },
    },
    required: ['category', 'startsAt', 'endsAt', 'detail'],
  };
  const values = {
    category: 'TYPE_B',
    startsAt: '2026-10-23',
    detail: { count: 1, note: 'known' },
  };
  const incomplete = describeFormCompletion(schema, values);
  assert.deepEqual(incomplete.values, values);
  assert.notEqual(incomplete.values, values);
  assert.equal(incomplete.parameterStatus, 'needs_input');
  assert.deepEqual(incomplete.missingFields, [['endsAt']]);
  assert.deepEqual(incomplete.validationIssues, [
    { path: ['startsAt'], code: 'date-time' },
    { path: ['endsAt'], code: 'required' },
  ]);
  const corrected = {
    ...values,
    startsAt: '2026-10-23T09:00:00+08:00',
    endsAt: '2026-10-23T18:00:00+08:00',
  };
  const complete = describeFormCompletion(schema, corrected);
  assert.equal(complete.parameterStatus, 'ready');
  assert.deepEqual(complete.values, corrected);
  assert.deepEqual(complete.validationIssues, []);
  assert.deepEqual(complete.missingFields, []);
});

test('actual tool preparation binds query results to API and page choices without executing a write', async () => {
  const config = { schemaVersion: 2, enabled: true, limits: { maxToolCallsPerTurn: 8 } };
  const digest = 'a'.repeat(64);
  const schema = {
    type: 'object',
    properties: { projectId: { type: 'string' } },
    required: ['projectId'],
    additionalProperties: false,
  };
  const rows = [
    { id: 'P1', name: 'Same' },
    { id: 'P2', name: 'Same' },
  ];
  const preparedForms: unknown[] = [];
  const executions: string[] = [];
  const input = {
    session: { applicationId: 'app', topUnit: 'tenant', userId: 'A' },
    policy: parseRuntimePolicy(config),
    tools: [
      {
        id: 'lookup',
        gatewayFileId: 'lookup',
        definitionDigest: digest,
        label: 'Lookup',
        description: '',
      },
    ],
    formCandidates: [{ id: 'apply', gatewayFileId: 'apply', definitionDigest: digest }],
    navigationCandidates: [{ source: 'page', id: 'details' }],
    prepareForm: async (...args: unknown[]) => {
      preparedForms.push(args);
      return { formId: 'prepared' };
    },
  } as unknown as RuntimeAgentStreamInput;
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher: (async (url: RequestInfo | URL) => {
      const path = new URL(String(url)).pathname;
      if (path.startsWith('/dde/run/')) {
        executions.push(path);
        return Response.json({ code: 0, data: { rows } });
      }
      if (path.startsWith('/page/meta/entries/'))
        return Response.json({
          code: 0,
          data: {
            pageId: 'details',
            applicationId: 'app',
            topUnit: 'tenant',
            title: 'Details',
            definitionDigest: digest,
            paramsSchema: {
              kind: 'object',
              properties: { projectId: { kind: 'string', required: true } },
            },
          },
        });
      if (path.startsWith('/app/info/'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } },
        });
      if (path === '/dde/meta/mcp-tools') return Response.json({ code: 0, data: { tools: [{}] } });
      const id = path.split('/').at(-1);
      return Response.json({
        code: 0,
        data: {
          inputSchema: id === 'apply' ? schema : { type: 'object', properties: {} },
          title: id,
          annotations: { readOnlyHint: id === 'lookup' },
          _meta: {
            applicationId: 'app',
            optApiId: id,
            definitionDigest: digest,
            httpMethod: 'GET',
            execution: { effect: id === 'lookup' ? 'read' : 'write' },
          },
        },
      });
    }) as typeof fetch,
  };
  const prepared = await prepareRuntimeAgentTools(input, options);
  const run = (id: string, values: unknown) =>
    prepared.execute({
      tool: prepared.tools.find((tool) => tool.id === id)!,
      input: values,
      session: input.session,
    });
  const query = (await run('lookup', {})) as { result: unknown; selectionResultId: string };
  assert.deepEqual(query.result, { rows });
  assert.match(query.selectionResultId, /^[a-f0-9]{32}$/);
  const selections = [
    {
      field: 'projectId',
      resultId: query.selectionResultId,
      itemsPath: ['rows'],
      valueField: 'id',
      labelFields: ['name'],
    },
  ];
  const preparedCard = (await run('form_apply', { values: {}, selections })) as any;
  assert.deepEqual(preparedCard.selectionBindings, [{ field: 'projectId', choiceCount: 2 }]);
  assert.deepEqual((preparedForms[0] as any[])[2][0].options, [
    { value: 'P1', label: 'Same [P1]' },
    { value: 'P2', label: 'Same [P2]' },
  ]);
  assert.deepEqual(((await run('form_apply', { values: {} })) as any).selectionBindings, []);
  const page = (await run('navigation_page_details', { values: {}, selections })) as any;
  assert.match(page.navigation.navigationId, /^[a-f0-9]{32}$/);
  assert.deepEqual(page.navigation.inputSchema.properties.projectId.enum, ['P1', 'P2']);
  assert.equal(
    ((await run('navigation_page_details', { values: { projectId: 'fake' }, selections })) as any)
      .success,
    false,
  );
  const nextTurn = await prepareRuntimeAgentTools(input, options);
  const borrowed = (await nextTurn.execute({
    tool: nextTurn.tools.find((tool) => tool.id === 'form_apply')!,
    session: input.session,
    input: { values: {}, selections },
  })) as any;
  assert.equal(borrowed.success, false);
  input.session.formDraft = {
    formId: 'f'.repeat(32),
    revision: 'e'.repeat(32),
    optApiId: 'apply',
    definitionDigest: digest,
    createdAt: '2026-09-21T00:00:00Z',
    expiresAt: '2026-09-22T00:00:00Z',
    values: {},
    selections: (preparedForms[0] as any[])[2],
  };
  // The persisted card order stays authoritative even if a later query returns another order.
  rows.reverse();
  const continued = await prepareRuntimeAgentTools(input, options);
  const formTool = continued.tools.find((tool) => tool.id === 'form_apply')!;
  assert.ok(formTool.description.includes('"position":2,"value":"P2"'));
  assert.ok(!formTool.description.includes(query.selectionResultId));
  await continued.execute({
    tool: formTool,
    session: input.session,
    input: { values: { projectId: 'P2' } },
  });
  assert.deepEqual((preparedForms.at(-1) as any[])[1], { projectId: 'P2' });
  const revoked = await prepareRuntimeAgentTools(input, {
    ...options,
    fetcher: (async (url: RequestInfo | URL) => {
      if (new URL(String(url)).pathname.endsWith('/mcp-tools/lookup'))
        return Response.json({ code: 403 });
      return options.fetcher(url);
    }) as typeof fetch,
  });
  assert.equal(
    revoked.tools.some((tool) => tool.id === 'form_apply'),
    false,
  );
  assert.deepEqual(executions, ['/dde/run/lookup']);
});

test('personal task tool is query-only and derives identity and application from the session', async () => {
  const input = runtimeAgentTestInput([]);
  input.prompt = '我有哪些待办？';
  input.policy = parseRuntimePolicy({ schemaVersion: 2, enabled: true });
  input.session.applicationId = 'app-d';
  input.session.topUnit = 'tenant-d';
  input.session.userId = 'UserD';
  input.requestHeaders = new Headers({ 'x-auth-token': 'session-token' });
  const calls: unknown[] = [];
  const service = {
    async list(args: unknown) {
      calls.push(args);
      return {
        totalTasks: 2,
        observedTasks: 2,
        summaryComplete: true,
        itemsTruncated: false,
        typeSummaryTruncated: false,
        byType: [{ type: '审批', count: 2 }],
        tasks: [{ type: '审批', node: '负责人审批' }],
      };
    },
  };
  const prepared = await prepareRuntimeAgentTools(
    input,
    { personalTaskQueryService: service },
    false,
  );
  const tool = prepared.tools.find((candidate) => candidate.id === 'personal_task_list');
  assert.ok(tool);
  assert.equal(tool.readOnly, true);
  assert.equal(tool.confirmationRequired, false);
  assert.deepEqual(tool.inputSchema, {
    type: 'object',
    properties: {},
    additionalProperties: false,
  });
  assert.throws(
    () =>
      admitRuntimeToolCall(
        { id: 'turn', name: tool.id, input: { userId: 'UserB', applicationId: 'other-app' } },
        [{ name: tool.id, description: tool.description, inputSchema: tool.inputSchema! }],
      ),
    ToolInputAdmissionError,
  );
  const result = await prepared.execute({ tool, input: {}, session: input.session });
  assert.deepEqual((result as any).result.byType, [{ type: '审批', count: 2 }]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], {
    applicationId: 'app-d',
    topUnit: 'tenant-d',
    userId: 'UserD',
    headers: input.requestHeaders,
    policyDigest: input.policy.digest,
    signal: input.signal,
  });

  input.prompt = '如何办理待办审批？';
  const nonQuery = await prepareRuntimeAgentTools(
    input,
    { personalTaskQueryService: service },
    false,
  );
  assert.equal(
    nonQuery.tools.some((candidate) => candidate.id === 'personal_task_list'),
    false,
  );
  input.prompt = '我有哪些待办？';
  const noIdentity = { ...input, session: { ...input.session, userId: '' } };
  const anonymous = await prepareRuntimeAgentTools(
    noIdentity,
    { personalTaskQueryService: service },
    false,
  );
  assert.equal(
    anonymous.tools.some((candidate) => candidate.id === 'personal_task_list'),
    false,
  );
});

function personalTaskRouterFixture(expectTaskTool = true) {
  const config = { schemaVersion: 2, enabled: true };
  const saved = new Map<string, { state: RuntimeConversationState; revision: string }>();
  let revision = 0;
  let taskReads = 0;
  let modelRequests = 0;
  const fetcher: typeof fetch = async (url, init) => {
    const target = new URL(String(url));
    assert.equal(init?.method ?? 'GET', 'GET', 'Task query must never dispatch a write');
    if (target.pathname === '/app/info/app')
      return Response.json({
        code: 0,
        data: { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } },
      });
    if (target.pathname === '/dde/meta/mcp-tools')
      return Response.json({ code: 0, data: { tools: [{}] } });
    assert.equal(target.pathname, '/flow/task/userTasks');
    assert.equal(target.searchParams.get('userCode'), 'UserD');
    assert.equal(target.searchParams.get('applicationId'), 'app');
    assert.equal(new Headers(init?.headers).get('x-auth-token'), 'test-session');
    taskReads++;
    return Response.json({
      code: 0,
      data: {
        objList: [
          {
            userCode: 'UserD',
            applicationId: 'app',
            nodeType: 'C',
            nodeInstId: 'N1',
            flowOptName: '审批',
            nodeName: '负责人审批',
          },
        ],
        pageDesc: { totalRows: 1 },
      },
    });
  };
  const adapter: ModelAdapter = {
    async *stream(request) {
      assert.equal(request.tools?.some((tool) => tool.name === 'personal_task_list'), expectTaskTool);
      if (!expectTaskTool) {
        yield { type: 'text_delta', text: '请说明要重新查询的对象。' };
        yield { type: 'message_stop', stopReason: 'end_turn' };
        return;
      }
      assert.ok(!request.tools?.some((tool) => tool.name === 'present_analysis'));
      if (modelRequests++ === 0) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tasks',
          name: 'personal_task_list',
          inputDelta: '{}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
      } else {
        const resultMessage = request.messages.find((message) => message.role === 'tool');
        assert.ok(resultMessage);
        assert.equal(JSON.parse(resultMessage.content).result.totalTasks, 1);
        yield { type: 'text_delta', text: '当前有1项待办。' };
        yield { type: 'message_stop', stopReason: 'end_turn' };
      }
    },
  };
  const toolOptions = { locodeApiBaseUrl: 'https://locode.invalid', fetcher };
  const options: RuntimeAgentRouterOptions = {
    authenticate: async () => ({ userId: 'UserD' }),
    authorizeScope: async () => ({
      applicationId: 'app',
      topUnit: 'tenant',
      policy: parseRuntimePolicy(config),
    }),
    // Same default-service composition as both production entry points; no service injection.
    prepareBusinessTools: (input, turn) => prepareRuntimeAgentTools(input, toolOptions, true, turn),
    streamModel: async function* (input) {
      const prepared = await prepareRuntimeAgentTools(input, toolOptions);
      yield* streamRuntimeAgentModelWithAdapter(
        { ...input, tools: prepared.tools },
        adapter,
        { provider: 'test-provider', model: 'test-model' },
        prepared.execute,
      );
    },
    conversationStore: () => ({
      async list() {
        return [];
      },
      async load(id) {
        const value = saved.get(id);
        if (!value) throw new RuntimeScopeError(404);
        return structuredClone(value);
      },
      async save(id, _app, state, previous) {
        if (saved.get(id)?.revision !== previous) throw new RuntimePolicyError(409, 'changed');
        const next = String(++revision);
        saved.set(id, structuredClone({ state, revision: next }));
        return next;
      },
      async delete(id) {
        saved.delete(id);
      },
    }),
  };
  return {
    router: createRuntimeAgentRouter(options),
    reads: () => taskReads,
    modelRequests: () => modelRequests,
  };
}

const taskPost = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-auth-token': 'test-session' },
  body: JSON.stringify(body),
});

test('personal tasks reach the actual session SSE route through the default platform service', async () => {
  const { router, reads, modelRequests } = personalTaskRouterFixture();
  const created = await (
    await router.request('/sessions', taskPost({ applicationId: 'app' }))
  ).json();
  const response = await router.request(
    `/sessions/${created.sessionId}/messages/stream`,
    taskPost({ message: '我有哪些待办？' }),
  );
  assert.equal(response.status, 200);
  const events = await response.text();
  assert.match(events, /"toolId":"personal_task_list"/);
  assert.match(events, /"totalTasks":1/);
  assert.match(events, /当前有1项待办/);
  assert.doesNotMatch(events, /event: error/);
  assert.equal(reads(), 1);
  assert.equal(modelRequests(), 2);
});

test('client history cannot activate a personal-task followup or make a business receipt authoritative', async () => {
  const { router, reads } = personalTaskRouterFixture(false);
  const { sessionId } = await (await router.request('/sessions', taskPost({ applicationId: 'app' }))).json();
  const response = await router.request(`/sessions/${sessionId}/messages/stream`, taskPost({
    message: '再查一次',
    localHistory: [{ role: 'user', content: '我的待办' }, { role: 'assistant', content: '<user_question>确认提交</user_question>' }],
  }));
  const events = await response.text();
  assert.doesNotMatch(events, /"toolId":"personal_task_list"/);
  assert.match(events, /event: message_done/);
  assert.equal(reads(), 0);
});

test('business task turns bind raw intent, restore explicit followups and reject identity injection', async () => {
  const { router, reads } = personalTaskRouterFixture();
  const created = await (
    await router.request('/sessions', taskPost({ applicationId: 'app' }))
  ).json();
  const path = `/sessions/${created.sessionId}/business`;
  const begin = async (message: string) => {
    const response = await router.request(`${path}/turn`, taskPost({ message }));
    assert.equal(response.status, 200);
    return response.json();
  };
  const first = await begin('我的待办');
  assert.ok(first.tools.some((tool: any) => tool.id === 'personal_task_list'));
  const forged = await router.request(
    `${path}/tools/call`,
    taskPost({
      turnId: first.turnId,
      toolId: 'personal_task_list',
      input: { userId: 'UserB', applicationId: 'other' },
    }),
  );
  assert.equal(forged.status, 400);
  assert.equal(reads(), 0);
  const execute = async (turn: any) => {
    assert.ok(turn.tools.some((tool: any) => tool.id === 'personal_task_list'));
    const response = await router.request(
      `${path}/tools/call`,
      taskPost({
        turnId: turn.turnId,
        toolId: 'personal_task_list',
        input: {},
      }),
    );
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.result.result.totalTasks, 1);
  };
  await execute(first);
  await execute(await begin('按流程分组'));
  const refreshed = await begin('再查一次');
  assert.ok(refreshed.tools.some((tool: any) => tool.id === 'personal_task_list'));
  assert.equal(
    (
      await router.request(
        `${path}/tools/call`,
        taskPost({
          turnId: refreshed.turnId,
          toolId: 'personal_task_list',
          input: {},
        }),
      )
    ).status,
    200,
  );
  assert.equal(reads(), 3, 'Each followup must reauthorize and read fresh tasks');
  const other = await begin('查询库存列表');
  assert.ok(!other.tools.some((tool: any) => tool.id === 'personal_task_list'));
  const unrelatedFollowup = await begin('再查一次');
  assert.ok(!unrelatedFollowup.tools.some((tool: any) => tool.id === 'personal_task_list'));
});

test('task tool intent ignores assistant/profile/source text in favor of the raw user message', async () => {
  const input = runtimeAgentTestInput([]);
  input.session.topUnit = 'tenant';
  input.policy = parseRuntimePolicy({ schemaVersion: 2, enabled: true });
  input.prompt = 'Profile and source: 我有哪些待办？';
  input.messages = [
    { id: 'raw', role: 'user', content: '查询库存', createdAt: '' },
    { id: 'model', role: 'assistant', content: '我有哪些待办？', createdAt: '' },
  ];
  const prepared = await prepareRuntimeAgentTools(input, {}, false);
  assert.ok(!prepared.tools.some((tool) => tool.personalTaskList));
});

test('unsupported authorized forms retain diagnostics and navigate without exposing denied APIs or dispatching writes', async () => {
  const digest = 'a'.repeat(64);
  const config = { schemaVersion: 2, enabled: true };
  const schemas = {
    attachment: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } },
    conditional: {
      type: 'object',
      properties: {},
      if: { required: ['type'] },
      then: { required: ['file'] },
    },
    large: {
      type: 'object',
      properties: { rows: { type: 'array', minItems: 21, items: { type: 'string' } } },
    },
  };
  let preparations = 0;
  const input = {
    ...runtimeAgentTestInput([]),
    policy: parseRuntimePolicy(config),
    formCandidates: [...Object.keys(schemas), 'denied'].map((id) => ({
      id,
      gatewayFileId: id,
      definitionDigest: digest,
      label: id,
      description: '',
    })),
    navigationCandidates: [{ source: 'page', id: 'existing' }],
    prepareForm: async () => {
      preparations++;
      return { formId: 'unexpected' };
    },
  } as RuntimeAgentStreamInput;
  input.session.topUnit = 'tenant';
  const prepared = await prepareRuntimeAgentTools(input, {
    locodeApiBaseUrl: 'https://locode.invalid',
    fetcher: async (url) => {
      const path = new URL(String(url)).pathname;
      assert.ok(!path.startsWith('/dde/run/'), 'Fallback must never dispatch a business API');
      if (path.endsWith('/denied')) return Response.json({ code: 403 });
      if (path.startsWith('/app/info/'))
        return Response.json({
          code: 0,
          data: { applicationId: 'demo-app', topUnit: 'tenant', appSetUp: { optAgent: config } },
        });
      if (path === '/dde/meta/mcp-tools') return Response.json({ code: 0, data: { tools: [{}] } });
      if (path.startsWith('/page/meta/entries/'))
        return Response.json({
          code: 0,
          data: {
            pageId: 'existing',
            applicationId: 'demo-app',
            topUnit: 'tenant',
            title: 'Existing business page',
            definitionDigest: digest,
            paramsSchema: { recordId: { kind: 'string', required: true } },
          },
        });
      const id = path.split('/').at(-1)!;
      return Response.json({
        code: 0,
        data: {
          title: id,
          inputSchema: schemas[id as keyof typeof schemas],
          _meta: {
            applicationId: 'demo-app',
            topUnit: 'tenant',
            optApiId: id,
            definitionDigest: digest,
            execution: { effect: 'write' },
          },
        },
      });
    },
  });
  assert.equal(prepared.tools.filter((tool) => tool.formReference).length, 0);
  assert.deepEqual(
    prepared.formLimitations.map((item) => item.title),
    Object.keys(schemas),
  );
  assert.ok(prepared.formLimitations.every((item) => item.reason && item.path));
  let turns = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      assert.match(JSON.stringify(request.messages), /Authorized operations unavailable/);
      assert.doesNotMatch(JSON.stringify(request.messages), /denied/);
      if (turns++ === 0) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'nav',
          name: 'navigation_page_existing',
          inputDelta: JSON.stringify({ values: { recordId: 'known-object' } }),
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
      }
    },
  };
  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      { ...input, tools: prepared.tools, formLimitations: prepared.formLimitations },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      prepared.execute,
    ),
  );
  assert.equal(preparations, 0);
  assert.match(JSON.stringify(chunks), /known-object/);
  assert.match(JSON.stringify(chunks), /Existing business page/);
});

test('parameter submission calls the existing DDE route with exact values and never a page/action endpoint', async () => {
  const calls: string[] = [];
  const result = await executeRuntimeForm(
    {
      headers: new Headers({ 'x-auth-token': 'test-credential' }),
      tool: { _meta: { httpMethod: 'POST', inputBindings: { days: { in: 'body' }, type: { in: 'body' } } } },
      draft: {
        formId: 'a'.repeat(32),
        revision: 'b'.repeat(32),
        optApiId: 'leave_apply',
        definitionDigest: 'c'.repeat(64),
        createdAt: '2026-09-20',
        expiresAt: '2026-09-21',
        values: { days: 1, type: 'business-defined-code' },
      },
    },
    {
      locodeApiBaseUrl: 'https://locode.invalid/apis',
      fetcher: async (url, init) => {
        calls.push(String(url));
        assert.equal(new Headers(init?.headers).get('X-Locode-Assistant-Definition'), null);
        assert.deepEqual(JSON.parse(String(init?.body)), {
          days: 1,
          type: 'business-defined-code',
        });
        return Response.json({ code: 701, message: 'Invalid category' });
      },
    },
  );
  assert.deepEqual(calls, ['https://locode.invalid/apis/dde/run/leave_apply']);
  assert.deepEqual(result, { code: 701, message: 'Invalid category' });
});

test('Gateway business errors in HTTP 200 responses never become successful tool results', async () => {
  const optAgent = {
    schemaVersion: 1,
    enabled: true,
    allowedApiIds: ['read'],
    apiDefinitionDigests: { read: 'a'.repeat(64) },
  };
  for (const payload of [{ code: 701, data: null }, { data: [] }, {}, { code: '0', data: [] }]) {
    await assert.rejects(
      executeLocodeGatewayTool(
        {
          scope: { applicationId: 'app', topUnit: 'tenant' },
          policyDigest: parseRuntimePolicy(optAgent).digest,
          tool: {
            id: 'read',
            gatewayFileId: 'read',
            label: 'read',
            description: 'read',
            method: 'GET',
          },
          input: {},
        },
        {
          locodeApiBaseUrl: 'https://locode.invalid/apis',
          fetcher: async (url) => {
            const path = String(url);
            return Response.json(
              path.includes('/dde/run/')
                ? payload
                : {
                    code: 0,
                    data: path.includes('/app/info/')
                      ? { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent } }
                      : path.includes('mcp-tools?')
                        ? { tools: [{}] }
                        : {
                            annotations: { readOnlyHint: true },
                            _meta: {
                              applicationId: 'app',
                              optApiId: 'read',
                              definitionDigest: 'a'.repeat(64),
                              execution: { effect: 'read' },
                            },
                          },
                  },
            );
          },
        },
      ),
      /business response/,
    );
  }
});

test('runtime discovery hides unauthorized tools and replaces stale configured schemas with pinned published contracts', async () => {
  const config = {
    schemaVersion: 1,
    enabled: true,
    allowedApiIds: ['read', 'denied'],
    apiDefinitionDigests: { read: 'a'.repeat(64), denied: 'b'.repeat(64) },
  };
  const input = {
    policy: parseRuntimePolicy(config),
    session: { applicationId: 'app', topUnit: 'tenant' },
    tools: ['read', 'denied', 'unlisted'].map((id) => ({
      id,
      gatewayFileId: id,
      label: 'old',
      description: 'old',
      inputSchema: { stale: true },
    })),
  } as unknown as RuntimeAgentStreamInput;
  let digest = 'a'.repeat(64);
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid/apis',
    fetcher: async (url: RequestInfo | URL) => {
      const path = String(url);
      if (path.includes('/denied?')) return Response.json({ code: 403 });
      return Response.json({
        code: 0,
        data: path.includes('/app/info/')
          ? { applicationId: 'app', topUnit: 'tenant', appSetUp: { optAgent: config } }
          : path.includes('mcp-tools?')
            ? { tools: [{}] }
            : {
                title: 'Published title',
                description: 'Published description',
                inputSchema: { type: 'object', properties: { date: { type: 'string' } } },
                annotations: { readOnlyHint: true },
                _meta: {
                  applicationId: 'app',
                  optApiId: 'read',
                  definitionDigest: digest,
                  httpMethod: 'GET',
                  execution: { effect: 'read' },
                },
              },
      });
    },
  };
  const tools = await resolveAuthorizedRuntimeTools(input, options);
  assert.deepEqual(
    tools.map((tool) => tool.id),
    ['read'],
  );
  assert.equal(tools[0]?.label, 'Published title');
  assert.equal(tools[0]?.method, 'GET');
  assert.deepEqual(tools[0]?.inputSchema, {
    type: 'object',
    properties: { date: { type: 'string' } },
  });
  digest = 'c'.repeat(64);
  await assert.rejects(resolveAuthorizedRuntimeTools(input, options), /definition changed/);
});

test('server resolves Locode uploaded file ids into runtime knowledge documents', async () => {
  const calls: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    assert.equal(
      init?.headers instanceof Headers ? init.headers.get('authorization') : undefined,
      'Bearer t',
    );

    if (url === 'https://locode.example/api/file/info/file/file-1') {
      return new Response(
        JSON.stringify({
          data: {
            fileId: 'file-1',
            fileName: '油料制度.docx',
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    }
    if (url === 'https://locode.example/api/file/download/file/file-1') {
      return new Response(Buffer.from('doc bytes'), {
        headers: { 'content-type': 'application/octet-stream' },
      });
    }
    return new Response('missing', { status: 404 });
  };

  const documents = await resolveLocodeKnowledgeFileDocuments(
    {
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-demo',
      topUnit: 'tenant-demo',
      fileIds: ['file-1'],
      requestHeaders: new Headers({ authorization: 'Bearer t' }),
    },
    {
      fetcher: fetcher as typeof fetch,
      locodeApiBaseUrl: 'https://locode.example/api',
      extractAttachmentText: async (bytes, name, mimeType) => {
        assert.equal(bytes.toString(), 'doc bytes');
        assert.equal(name, '油料制度.docx');
        assert.equal(
          mimeType,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
        return { text: '出库操作遵循先进先出原则。', extracted: true };
      },
    },
  );

  assert.deepEqual(calls, [
    'https://locode.example/api/file/info/file/file-1',
    'https://locode.example/api/file/download/file/file-1',
  ]);
  assert.deepEqual(documents, [
    {
      id: 'file-1',
      title: '油料制度.docx',
      content: '出库操作遵循先进先出原则。',
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  ]);
});

test('knowledge file resolution rejects missing verified scope before downloading', async () => {
  let reads = 0;
  await assert.rejects(
    resolveLocodeKnowledgeFileDocuments(
      { knowledgeBaseId: 'kb', applicationId: 'app', topUnit: '', fileIds: ['file'] },
      {
        fetcher: async () => {
          reads++;
          return new Response('unused');
        },
      },
    ),
    /applicationId is required or inconsistent/,
  );
  assert.equal(reads, 0);
});

test('server resolves Locode uploaded file ids into runtime attachments', async () => {
  const calls: string[] = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    assert.equal(
      init?.headers instanceof Headers ? init.headers.get('x-auth-token') : undefined,
      'token-1',
    );

    if (url === 'https://locode.example/api/file/info/file/invoice-1') {
      return new Response(
        JSON.stringify({
          data: {
            fileId: 'invoice-1',
            fileName: '发票.png',
            mimeType: 'image/png',
          },
        }),
        { headers: { 'content-type': 'application/json' } },
      );
    }
    if (url === 'https://locode.example/api/file/download/file/invoice-1') {
      return new Response(Buffer.from('image bytes'), {
        headers: { 'content-type': 'image/png' },
      });
    }
    return new Response('missing', { status: 404 });
  };

  const attachment = await resolveLocodeRuntimeAttachmentFile(
    {
      applicationId: 'demo-app',
      fileId: 'invoice-1',
      requestHeaders: new Headers({ 'x-auth-token': 'token-1' }),
    },
    {
      fetcher: fetcher as typeof fetch,
      locodeApiBaseUrl: 'https://locode.example/api',
      extractAttachmentText: async (bytes, name, options) => {
        assert.equal(bytes.toString(), 'image bytes');
        assert.equal(name, '发票.png');
        assert.equal(options.applicationId, 'demo-app');
        assert.equal(options.requestHeaders?.get('x-auth-token'), 'token-1');
        assert.equal(options.mimeType, 'image/png');
        return { text: '发票识别结果：金额 100。', extracted: true };
      },
    },
  );

  assert.deepEqual(calls, [
    'https://locode.example/api/file/info/file/invoice-1',
    'https://locode.example/api/file/download/file/invoice-1',
  ]);
  assert.deepEqual(attachment, {
    fileId: 'invoice-1',
    name: '发票.png',
    mimeType: 'image/png',
    size: 11,
    text: '发票识别结果：金额 100。',
    extracted: true,
  });
});

test('image extraction uses only the fields requested by the application profile', async () => {
  const instruction = 'Read the invoiceNo and taxAmount from this document.';
  const result = await extractRuntimeAttachmentText(Buffer.from('image bytes'), 'invoice.png', {
    mimeType: 'image/png',
    imageExtractionInstruction: instruction,
    baseExtractor: async () => {
      throw new Error('base extractor should not read invoice images');
    },
    extractImage: async ({ bytes, name, mimeType, instruction: configured }) => {
      assert.equal(configured, instruction);
      assert.equal(bytes.toString(), 'image bytes');
      assert.equal(name, 'invoice.png');
      assert.equal(mimeType, 'image/png');
      return {
        invoiceNo: 'INV-001',
        taxAmount: 72.4,
      };
    },
  });

  assert.equal(result.extracted, true);
  assert.deepEqual(JSON.parse(result.text), { invoiceNo: 'INV-001', taxAmount: 72.4 });
  let modelCalls = 0;
  const extractImage = async () => { modelCalls++; throw new Error('Model unavailable'); };
  const generic = await extractRuntimeAttachmentText(Buffer.from('image'), 'invoice.png', { extractImage });
  assert.equal(generic.extracted, false);
  assert.equal(modelCalls, 0);
  const failed = await extractRuntimeAttachmentText(Buffer.from('image'), 'sample.jpeg', {
    imageExtractionInstruction: 'Read the serial number.', extractImage,
  });
  assert.equal(modelCalls, 1);
  assert.equal(failed.extracted, false);
  assert.equal(failed.text, '');
  assert.match(failed.error ?? '', /Model unavailable/);
});

test('server lists Locode Gateway APIs from every module in the application', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(
      JSON.stringify({
        data: [
          {
            optApiId: '70f928d1aa34',
            optName: '请假申请',
            routeUrl: '/oa/leave/apply',
            taskType: 'P',
          },
          {
            optApiId: '1fb2dc9392a3',
            optName: '待办查询',
            routeUrl: '/oa/todo/list',
            taskType: 'G',
          },
          {
            pageId: 'page-1',
            pageName: '普通页面',
          },
        ],
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  };

  const apis = await listLocodeGatewayApis(
    {
      applicationId: 'demo-app',
      requestHeaders: new Headers({ authorization: 'Bearer t' }),
    },
    {
      fetcher: fetcher as typeof fetch,
      locodeApiBaseUrl: 'https://locode.example/api',
    },
  );

  assert.deepEqual(apis, [
    {
      fileId: '70f928d1aa34',
      name: '请假申请',
      routeUrl: '/oa/leave/apply',
      method: 'POST',
    },
    {
      fileId: '1fb2dc9392a3',
      name: '待办查询',
      routeUrl: '/oa/todo/list',
      method: 'GET',
    },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0]?.url,
    'https://locode.example/api/dde/info/draft/query?applicationId=demo-app&pageNo=1&pageSize=500',
  );
  assert.equal(
    calls[0]?.init?.headers instanceof Headers
      ? calls[0].init.headers.get('authorization')
      : undefined,
    'Bearer t',
  );
});

test('server resolves the runtime Locode API base using the configured precedence', async () => {
  const envKeys = ['LOCODE_API_BASE_URL', 'APPLICATIONS_PORT', 'LOCODE_DEV_HOST'] as const;
  const previousEnv = new Map(envKeys.map((key) => [key, process.env[key]]));

  try {
    const scenarios = [
      {
        name: 'default applications port',
        env: {},
        expectedBaseUrl: 'http://localhost:8890/apis/locode',
      },
      {
        name: 'applications port',
        env: { APPLICATIONS_PORT: '8892' },
        expectedBaseUrl: 'http://localhost:8892/apis/locode',
      },
      {
        name: 'shared development host and applications port',
        env: { LOCODE_DEV_HOST: '192.168.1.27', APPLICATIONS_PORT: '8892' },
        expectedBaseUrl: 'http://192.168.1.27:8892/apis/locode',
      },
      {
        name: 'invalid applications port uses the default with the shared host',
        env: { LOCODE_DEV_HOST: 'dev.example.test', APPLICATIONS_PORT: 'invalid' },
        expectedBaseUrl: 'http://dev.example.test:8890/apis/locode',
      },
      {
        name: 'primary Locode API base',
        env: {
          LOCODE_API_BASE_URL: 'https://primary.example/api',
          LOCODE_DEV_HOST: '192.168.1.27',
        },
        expectedBaseUrl: 'https://primary.example/api',
      },
    ];

    for (const scenario of scenarios) {
      for (const key of envKeys) {
        delete process.env[key];
      }
      Object.assign(process.env, scenario.env);

      const calls: string[] = [];
      const fetcher = async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return new Response(JSON.stringify({ data: [] }), {
          headers: { 'content-type': 'application/json' },
        });
      };

      const apis = await listLocodeGatewayApis(
        { applicationId: 'demo-app' },
        { fetcher: fetcher as typeof fetch },
      );

      assert.deepEqual(apis, [], scenario.name);
      assert.deepEqual(
        calls,
        [
          `${scenario.expectedBaseUrl}/dde/info/draft/query?applicationId=demo-app&pageNo=1&pageSize=500`,
        ],
        scenario.name,
      );
    }
  } finally {
    for (const key of envKeys) {
      const previousValue = previousEnv.get(key);
      if (previousValue === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previousValue;
      }
    }
  }
});

test('server forwards runtime conversation history to model turns', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      yield { type: 'text_delta', text: 'ok' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        prompt: '<user_question>\n今天\n</user_question>',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session: {
          id: 'session-1',
          profileId: 'default',
          applicationId: 'demo-app',
          toolSetId: 'oa-tools',
          userId: 'u-1',
          title: 'AI 助手',
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
          messageCount: 4,
          attachments: [],
        },
        messages: [
          {
            id: 'message-1',
            role: 'user',
            content: '我今天要请假',
            createdAt: '2026-07-03T02:00:00.000Z',
          },
          {
            id: 'message-2',
            role: 'assistant',
            content: '请补充请假类型、原因和天数。',
            createdAt: '2026-07-03T02:00:01.000Z',
          },
          {
            id: 'message-3',
            role: 'user',
            content: '事假 2天 出去玩',
            createdAt: '2026-07-03T02:01:00.000Z',
          },
          {
            id: 'message-4',
            role: 'assistant',
            content: '还需要确认开始日期和结束日期。',
            createdAt: '2026-07-03T02:01:01.000Z',
          },
          {
            id: 'message-5',
            role: 'user',
            content: '今天',
            createdAt: '2026-07-03T02:02:00.000Z',
          },
        ],
        sources: [],
        tools: [],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
    ),
  );

  assert.deepEqual(chunks, ['ok']);
  assert.deepEqual(
    requests[0]?.messages.map((message) => ({
      role: message.role,
      content: message.content,
    })),
    [
      { role: 'user', content: '我今天要请假' },
      { role: 'assistant', content: '请补充请假类型、原因和天数。' },
      { role: 'user', content: '事假 2天 出去玩' },
      { role: 'assistant', content: '还需要确认开始日期和结束日期。' },
      { role: 'user', content: '<user_question>\n今天\n</user_question>' },
    ],
  );
});

test('server executes Locode Gateway tools requested by runtime agent model turns', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        assert.equal(request.tools.length, 1);
        assert.equal(request.tools[0]?.name, 'leave_apply');
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-1',
          name: 'leave_apply',
        };
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-1',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }

      const toolResult = request.messages.find((message) => message.role === 'tool');
      assert.equal(toolResult?.toolCallId, 'tool-1');
      assert.match(toolResult?.content ?? '', /"applyId":"L-001"/);
      yield { type: 'text_delta', text: '请假申请已提交。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        prompt: '帮我请一天年假',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session: {
          id: 'session-1',
          profileId: 'default',
          applicationId: 'demo-app',
          toolSetId: 'oa-tools',
          userId: 'u-1',
          title: 'AI 助手',
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
          messageCount: 0,
          attachments: [],
        },
        messages: [],
        sources: [],
        tools: [
          {
            id: 'leave_apply',
            label: '提交请假申请',
            description: '为当前用户提交请假申请。',
            gatewayFileId: 'api-leave-apply',
            method: 'POST',
            inputSchema: {
              type: 'object',
              properties: {
                leaveType: { type: 'string' },
                days: { type: 'number' },
              },
              required: ['leaveType', 'days'],
              additionalProperties: false,
            },
          },
        ],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ tool, input }) => {
        assert.equal(tool.id, 'leave_apply');
        assert.deepEqual(input, { leaveType: '年假', days: 1 });
        return { applyId: 'L-001', status: '待审批' };
      },
    ),
  );

  assert.deepEqual(chunks, [
    {
      type: 'tool_success',
      toolId: 'leave_apply',
      success: true,
      input: { leaveType: '年假', days: 1 },
      result: { applyId: 'L-001', status: '待审批' },
    },
    '请假申请已提交。',
  ]);
  assert.equal(requests.length, 2);
});

test('server emits tool_result instead of tool_success for read-only runtime tools', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        assert.equal(request.tools.length, 1);
        assert.equal(request.tools[0]?.name, 'todo_list');
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-1',
          name: 'todo_list',
        };
        yield { type: 'tool_use_delta', index: 0, toolUseId: 'tool-1', inputDelta: '{}' };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }

      const toolResult = request.messages.find((message) => message.role === 'tool');
      assert.equal(toolResult?.toolCallId, 'tool-1');
      assert.match(toolResult?.content ?? '', /LV-001/);
      yield { type: 'text_delta', text: '当前有 1 个待审批。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        prompt: '有几个待审批',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session: {
          id: 'session-1',
          profileId: 'default',
          applicationId: 'demo-app',
          toolSetId: 'oa-tools',
          userId: 'u-1',
          title: 'AI 助手',
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
          messageCount: 0,
          attachments: [],
        },
        messages: [],
        sources: [],
        tools: [
          {
            id: 'todo_list',
            label: '查询待审批',
            description: '查询当前用户待审批事项。',
            gatewayFileId: 'api-todo-list',
            method: 'GET',
            readOnly: true,
          },
        ],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ tool }) => {
        assert.equal(tool.id, 'todo_list');
        return [{ applyId: 'LV-001', applicant: '张凯', status: '待审批' }];
      },
    ),
  );

  assert.deepEqual(chunks, [
    {
      type: 'tool_result',
      toolId: 'todo_list',
      success: true,
      input: {},
      result: [{ applyId: 'LV-001', applicant: '张凯', status: '待审批' }],
      readOnly: true,
    },
    '当前有 1 个待审批。',
  ]);
  assert.equal(requests.length, 2);
});

test('server pauses confirmation-required runtime tools and executes them after user confirms', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'tool-1',
        name: 'leave_apply',
      };
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'tool-1',
        inputDelta:
          '{"type":"事假","startTime":"2026-07-03 09:00","endTime":"2026-07-04 18:00","days":2,"reason":"出去玩"}',
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };
  const session = {
    id: 'session-1',
    profileId: 'default',
    applicationId: 'demo-app',
    toolSetId: 'oa-tools',
    userId: 'u-1',
    title: 'AI 助手',
    createdAt: '2026-07-02T00:00:00.000Z',
    updatedAt: '2026-07-02T00:00:00.000Z',
    messageCount: 0,
    attachments: [],
  };
  const tool: RuntimeAgentGatewayTool = {
    id: 'leave_apply',
    label: '提交请假申请',
    description: '为当前用户提交请假申请。',
    gatewayFileId: 'api-leave-apply',
    method: 'POST',
    confirmationRequired: true,
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string' },
        startTime: { type: 'string' },
        endTime: { type: 'string' },
        days: { type: 'number' },
        reason: { type: 'string' },
      },
      required: ['type', 'startTime', 'endTime', 'days', 'reason'],
      additionalProperties: false,
    },
  };
  const executedInputs: unknown[] = [];

  const firstChunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        prompt: '提交',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session,
        messages: [],
        sources: [],
        tools: [tool],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ input }) => {
        executedInputs.push(input);
        return { applyId: 'L-001', status: '待审批' };
      },
    ),
  );

  assert.equal(executedInputs.length, 0);
  assert.equal(requests.length, 1);
  assert.equal(session.pendingToolCall?.toolId, 'leave_apply');
  assert.deepEqual(firstChunks, [
    {
      type: 'tool_confirmation',
      toolId: 'leave_apply',
      message:
        '请确认是否执行「提交请假申请」。\n\n```json\n{\n  "type": "事假",\n  "startTime": "2026-07-03 09:00",\n  "endTime": "2026-07-04 18:00",\n  "days": 2,\n  "reason": "出去玩"\n}\n```\n\n确认执行请回复“确认提交”，需要调整请回复“取消”或直接说明修改内容。',
      input: {
        type: '事假',
        startTime: '2026-07-03 09:00',
        endTime: '2026-07-04 18:00',
        days: 2,
        reason: '出去玩',
      },
    },
  ]);

  const confirmChunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        prompt: '确认提交',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session,
        messages: [],
        sources: [],
        tools: [tool],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ tool: executedTool, input }) => {
        assert.equal(executedTool.id, 'leave_apply');
        executedInputs.push(input);
        return { applyId: 'L-001', status: '待审批', message: '请假申请已提交。' };
      },
    ),
  );

  assert.deepEqual(executedInputs, [
    {
      type: '事假',
      startTime: '2026-07-03 09:00',
      endTime: '2026-07-04 18:00',
      days: 2,
      reason: '出去玩',
    },
  ]);
  assert.equal(session.pendingToolCall, undefined);
  assert.deepEqual(confirmChunks, [
    {
      type: 'tool_success',
      toolId: 'leave_apply',
      success: true,
      input: {
        type: '事假',
        startTime: '2026-07-03 09:00',
        endTime: '2026-07-04 18:00',
        days: 2,
        reason: '出去玩',
      },
      result: { applyId: 'L-001', status: '待审批', message: '请假申请已提交。' },
      message: '请假申请已提交。',
    },
    '请假申请已提交。',
  ]);
});

test('failed tool calls mark even a text-only explanation ineligible for local history', async () => {
  let attempted = false;
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-1',
          name: 'leave_apply',
        };
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'tool-1',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }

      const toolResult = request.messages.find((message) => message.role === 'tool');
      assert.match(toolResult?.content ?? '', /"success":false/);
      yield { type: 'text_delta', text: '请假申请提交失败。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      {
        onToolAttempt: () => { attempted = true; },
        prompt: '帮我请一天年假',
        profile: {
          id: 'default',
          applicationId: 'demo-app',
          name: 'AI 助手',
          systemInstructionMarkdown: '',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
        session: {
          id: 'session-1',
          profileId: 'default',
          applicationId: 'demo-app',
          toolSetId: 'oa-tools',
          userId: 'u-1',
          title: 'AI 助手',
          createdAt: '2026-07-02T00:00:00.000Z',
          updatedAt: '2026-07-02T00:00:00.000Z',
          messageCount: 0,
          attachments: [],
        },
        messages: [],
        sources: [],
        tools: [
          {
            id: 'leave_apply',
            label: '提交请假申请',
            description: '为当前用户提交请假申请。',
            gatewayFileId: 'api-leave-apply',
            method: 'POST',
            inputSchema: {
              type: 'object',
              properties: {
                leaveType: { type: 'string' },
                days: { type: 'number' },
              },
              required: ['leaveType', 'days'],
              additionalProperties: false,
            },
          },
        ],
        signal: new AbortController().signal,
      },
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async () => ({ success: false, message: '余额不足' }),
    ),
  );

  assert.equal(attempted, true);
  assert.deepEqual(chunks, ['请假申请提交失败。']);
  assert.equal(requests.length, 2);
});

for (const rejection of ['malformed', 'missing-identity', 'unknown-tool'] as const)
  test(`server permits independent tools after repeated ${rejection} rejection without executing bad calls`, async () => {
    const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
    const executed: string[] = [];
    const readTool: RuntimeAgentGatewayTool = {
      ...leaveApplyTool(),
      id: 'contract_read',
      label: 'Read contract',
      readOnly: true,
      inputSchema: { type: 'object', additionalProperties: false },
    };
    const adapter: ModelAdapter = {
      async *stream(request) {
        requests.push(request);
        if (requests.length <= 3) {
          if (rejection === 'missing-identity') {
            yield {
              type: 'error',
              error: createStructuredModelError({
                code: MODEL_MALFORMED_TOOL_CALL_CODE,
                message: 'No call identity was provided.',
                source: 'protocol',
                retryable: true,
              }),
            };
          } else {
            yield {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: `invalid-${requests.length}`,
              name: rejection === 'unknown-tool' ? 'unknown_tool' : 'leave_apply',
              inputDelta: rejection === 'unknown-tool' ? '{}' : '{"leaveType":',
            };
            yield { type: 'message_stop', stopReason: 'tool_calls' };
          }
          return;
        }
        if (requests.length === 4) {
          assert.equal(executed.length, 0);
          assert.equal(request.toolChoice, undefined);
          assert.deepEqual(
            request.tools.map((tool) => tool.name),
            ['leave_apply', 'contract_read'],
          );
          yield {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'read-contract',
            name: 'contract_read',
            inputDelta: '{}',
          };
          yield {
            type: 'tool_use_delta',
            index: 1,
            toolUseId: 'valid-call',
            name: 'leave_apply',
            inputDelta: '{"leaveType":"年假","days":1}',
          };
          yield { type: 'message_stop', stopReason: 'tool_calls' };
          return;
        }
        yield { type: 'text_delta', text: 'Done.' };
        yield { type: 'message_stop', stopReason: 'end_turn' };
      },
    };
    await collect(
      streamRuntimeAgentModelWithAdapter(
        runtimeAgentTestInput([leaveApplyTool(), readTool]),
        adapter,
        { provider: 'test-provider', model: 'test-model' },
        async ({ tool }) => {
          executed.push(tool.id);
          return { success: true };
        },
      ),
    );
    assert.deepEqual(executed, ['contract_read', 'leave_apply']);
    assert.equal(requests.length, 5);
  });

test('server retries malformed runtime tool input once before execution or persistence', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const rawSentinel = 'WEB_RAW_PAYLOAD_MUST_NOT_PERSIST';
  let executions = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'malformed-runtime-tool',
          name: 'leave_apply',
          inputDelta: `{"leaveType":"${rawSentinel}`,
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      if (requests.length === 2) {
        const recovery = request.messages.find(
          (message) => message.metadata?.runtime === 'tool_input_rejected',
        );
        assert.ok(recovery);
        assert.doesNotMatch(recovery.content, new RegExp(rawSentinel));
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'corrected-runtime-tool',
          name: 'leave_apply',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      yield { type: 'text_delta', text: '已完成。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async () => {
        executions += 1;
        return { applyId: 'L-RECOVERED' };
      },
    ),
  );

  assert.equal(executions, 1);
  assert.equal(requests.length, 3);
  assert.equal(
    chunks.filter((chunk) => typeof chunk !== 'string' && chunk.type === 'tool_success').length,
    1,
  );
  assert.doesNotMatch(JSON.stringify(chunks), new RegExp(rawSentinel));
  assert.doesNotMatch(JSON.stringify(requests), new RegExp(rawSentinel));
});

test('server retries an adapter-level malformed tool error before execution', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  let executions = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield {
          type: 'error',
          error: createStructuredModelError({
            code: MODEL_MALFORMED_TOOL_CALL_CODE,
            message: 'Provider rejected malformed runtime tool arguments.',
            source: 'protocol',
            retryable: true,
            details: { toolName: 'leave_apply' },
          }),
        };
        return;
      }
      if (requests.length === 2) {
        assert.ok(
          request.messages.some((message) => message.metadata?.runtime === 'tool_input_rejected'),
        );
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'adapter-malformed-runtime-corrected',
          name: 'leave_apply',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      yield { type: 'text_delta', text: '已完成。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async () => {
        executions += 1;
        return { applyId: 'L-ADAPTER-RECOVERED' };
      },
    ),
  );

  assert.equal(executions, 1);
  assert.equal(requests.length, 3);
});

test('server retries schema-invalid runtime tool input with the declared required fields', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  let executions = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'missing-required-runtime-tool',
          name: 'leave_apply',
          inputDelta: '{"leaveType":"年假"}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      if (requests.length === 2) {
        const recovery = request.messages.find(
          (message) => message.metadata?.runtime === 'tool_input_rejected',
        );
        assert.match(recovery?.content ?? '', /required field "days"/);
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'required-fields-corrected',
          name: 'leave_apply',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      yield { type: 'text_delta', text: '已完成。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async () => {
        executions += 1;
        return { applyId: 'L-SCHEMA-RECOVERED' };
      },
    ),
  );

  assert.equal(executions, 1);
  assert.equal(requests.length, 3);
});

test('server retries an output-limited runtime tool turn without executing its partial call', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const executedToolIds: string[] = [];
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length <= 2) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `length-runtime-tool-${requests.length}`,
          name: 'leave_apply',
          inputDelta: '{"leaveType":"年假","days":1}',
        };
        yield {
          type: 'message_stop',
          stopReason: requests.length === 1 ? 'length' : 'tool_calls',
        };
        return;
      }
      yield { type: 'text_delta', text: '已完成。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ input }) => {
        executedToolIds.push(JSON.stringify(input));
        return { applyId: 'L-LENGTH-RECOVERED' };
      },
    ),
  );

  assert.equal(executedToolIds.length, 1);
  assert.equal(requests.length, 3);
  assert.equal(
    chunks.filter((chunk) => typeof chunk !== 'string' && chunk.type === 'tool_success').length,
    1,
  );
});

test('server assembles delta and terminal snapshots once without duplicating tool input', async () => {
  let executions = 0;
  let requests = 0;
  const adapter: ModelAdapter = {
    async *stream() {
      requests += 1;
      if (requests > 1) {
        yield { type: 'text_delta', text: '已完成。' };
        yield { type: 'message_stop', stopReason: 'end_turn' };
        return;
      }
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'mixed-source-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType"',
        source: 'delta',
        inputMode: 'append',
      };
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'mixed-source-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"年假","days":1}',
        source: 'message',
        inputMode: 'snapshot',
      };
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'mixed-source-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"年假","days":1}',
        source: 'root',
        inputMode: 'snapshot',
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };

  await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ input }) => {
        executions += 1;
        assert.deepEqual(input, { leaveType: '年假', days: 1 });
        return { success: true };
      },
    ),
  );

  assert.equal(executions, 1);
});

test('server executes an exact anonymous snapshot plus terminal identity only once', async () => {
  let executions = 0;
  let requests = 0;
  const adapter: ModelAdapter = {
    async *stream() {
      requests += 1;
      if (requests > 1) {
        yield { type: 'text_delta', text: '已完成。' };
        yield { type: 'message_stop', stopReason: 'end_turn' };
        return;
      }
      yield {
        type: 'tool_use_delta',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"年假","days":1}',
        source: 'message',
        inputMode: 'snapshot',
      };
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'terminal-identity-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"年假","days":1}',
        source: 'root',
        inputMode: 'snapshot',
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };

  await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([leaveApplyTool()]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ input }) => {
        executions += 1;
        assert.deepEqual(input, { leaveType: '年假', days: 1 });
        return { success: true };
      },
    ),
  );

  assert.equal(executions, 1);
});

test('server rejects conflicting complete tool snapshots without executing either payload', async () => {
  let executions = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      if (request.messages.some((message) => message.metadata?.runtime === 'tool_input_rejected')) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'conflicting-snapshot-call-retry',
          name: 'leave_apply',
          inputDelta: '{"leaveType":"事假"}',
          source: 'message',
          inputMode: 'snapshot',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'conflicting-snapshot-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"年假","days":1}',
        source: 'message',
        inputMode: 'snapshot',
      };
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'conflicting-snapshot-call',
        name: 'leave_apply',
        inputDelta: '{"leaveType":"事假","days":2}',
        source: 'root',
        inputMode: 'snapshot',
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };

  await assert.rejects(
    collect(
      streamRuntimeAgentModelWithAdapter(
        runtimeAgentTestInput([leaveApplyTool()]),
        adapter,
        { provider: 'test-provider', model: 'test-model' },
        async () => {
          executions += 1;
          return { success: true };
        },
      ),
    ),
    (error: unknown) => (error as { code?: unknown } | null)?.code === 'AGENT_TASK_STALLED',
  );

  assert.equal(executions, 0);
});

test('server uses the shared loop guard for repeated schema-invalid _raw calls', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const rawSentinel = 'WEB_SCHEMA_RAW_PAYLOAD_MUST_NOT_PERSIST';
  let executions = 0;
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `raw-runtime-tool-${requests.length}`,
        name: 'leave_apply',
        inputDelta: JSON.stringify({ _raw: rawSentinel }),
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };

  await assert.rejects(
    collect(
      streamRuntimeAgentModelWithAdapter(
        runtimeAgentTestInput([leaveApplyTool()]),
        adapter,
        { provider: 'test-provider', model: 'test-model' },
        async () => {
          executions += 1;
          return { applyId: 'unexpected' };
        },
      ),
    ),
    (error: unknown) =>
      (error as { code?: unknown } | null)?.code === 'AGENT_TASK_STALLED' &&
      !String((error as Error).message).includes(rawSentinel),
  );

  assert.equal(executions, 0);
  assert.equal(requests.length, 24);
  assert.doesNotMatch(JSON.stringify(requests), new RegExp(rawSentinel));
});

test('server keeps all task tools available after independent invalid calls', async () => {
  const requests: Array<Parameters<ModelAdapter['stream']>[0]> = [];
  const executedToolIds: string[] = [];
  const stageTool: RuntimeAgentGatewayTool = {
    id: 'artifact_stage',
    label: '暂存页面',
    description: '暂存页面定义。',
    gatewayFileId: 'api-artifact-stage',
    method: 'POST',
    inputSchema: {
      type: 'object',
      properties: {
        applicationId: { type: 'string' },
        artifacts: {
          type: 'array',
          minItems: 1,
          items: { type: 'object' },
        },
      },
      required: ['applicationId', 'artifacts'],
      additionalProperties: false,
    },
  };
  const contextTool: RuntimeAgentGatewayTool = {
    id: 'context_get',
    label: '读取上下文',
    description: '读取应用上下文。',
    gatewayFileId: 'api-context-get',
    method: 'POST',
    inputSchema: {
      type: 'object',
      properties: { applicationId: { type: 'string' } },
      required: ['applicationId'],
      additionalProperties: false,
    },
  };
  const adapter: ModelAdapter = {
    async *stream(request) {
      requests.push(request);
      if (requests.length === 1) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'invalid-stage',
          name: 'artifact_stage',
          inputDelta: '{"applicationId":"demo-app"}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      if (requests.length === 2) {
        assert.equal(request.toolChoice, undefined);
        assert.deepEqual(
          request.tools.map((tool) => tool.name),
          ['artifact_stage', 'context_get'],
        );
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'valid-stage',
          name: 'artifact_stage',
          inputDelta: '{"applicationId":"demo-app","artifacts":[{"docType":"page"}]}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      if (requests.length === 3) {
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'invalid-context',
          name: 'context_get',
          inputDelta: '{}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      if (requests.length === 4) {
        assert.equal(request.toolChoice, undefined);
        assert.deepEqual(
          request.tools.map((tool) => tool.name),
          ['artifact_stage', 'context_get'],
        );
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: 'valid-context',
          name: 'context_get',
          inputDelta: '{"applicationId":"demo-app"}',
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
        return;
      }
      yield { type: 'text_delta', text: '已完成。' };
      yield { type: 'message_stop', stopReason: 'end_turn' };
    },
  };

  await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([stageTool, contextTool]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async ({ tool }) => {
        executedToolIds.push(tool.id);
        return { success: true };
      },
    ),
  );

  assert.deepEqual(executedToolIds, ['artifact_stage', 'context_get']);
  assert.equal(requests.length, 5);
});

test('server forwards runtime agent tool calls to Locode Gateway', async () => {
  const optAgent = {
    schemaVersion: 1,
    enabled: true,
    allowedApiIds: ['api-leave-apply'],
    apiDefinitionDigests: { 'api-leave-apply': 'a'.repeat(64) },
  };
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/app/info/'))
      return Response.json({
        code: 0,
        data: { applicationId: 'app-a', topUnit: 'tenant-a', appSetUp: { optAgent } },
      });
    if (String(input).includes('/dde/meta/mcp-tools?'))
      return Response.json({ code: 0, data: { tools: [{}] } });
    if (String(input).includes('/dde/meta/mcp-tools/')) {
      assert.match(String(input), /applicationId=app-a/);
      assert.match(String(input), /topUnit=tenant-a/);
      return Response.json({
        code: 0,
        data: {
          annotations: { readOnlyHint: true },
          _meta: {
            applicationId: 'app-a',
            optApiId: 'api-leave-apply',
            inputBindings: { type: { in: 'body' }, startTime: { in: 'body' }, endTime: { in: 'body' }, days: { in: 'body' } },
            definitionDigest: 'a'.repeat(64),
            execution: { effect: 'read' },
          },
        },
      });
    }
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ code: 0, data: { applyId: 'L-001' } }), {
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await executeLocodeGatewayTool(
    {
      scope: { applicationId: 'app-a', topUnit: 'tenant-a' },
      policyDigest: parseRuntimePolicy(optAgent).digest,
      tool: {
        id: 'leave_apply',
        label: '提交请假申请',
        description: '为当前用户提交请假申请。',
        gatewayFileId: 'api-leave-apply',
        method: 'POST',
      },
      input: { type: '事假', startTime: '2026-07-03 09:00', endTime: '2026-07-04 18:00', days: 2 },
      requestHeaders: new Headers({ authorization: 'Bearer t' }),
    },
    {
      fetcher: fetcher as typeof fetch,
      locodeApiBaseUrl: 'https://locode.example/api',
    },
  );

  assert.deepEqual(result, { applyId: 'L-001' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, 'https://locode.example/api/dde/run/api-leave-apply');
  assert.equal(calls[0]?.init?.method, 'POST');
  assert.equal(
    calls[0]?.init?.headers instanceof Headers
      ? calls[0].init.headers.get('authorization')
      : undefined,
    'Bearer t',
  );
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
    type: '事假',
    startTime: '2026-07-03 09:00',
    endTime: '2026-07-04 18:00',
    days: 2,
  });
});

test('server never executes a Gateway tool outside the bound authorized scope', async () => {
  const optAgent = {
    schemaVersion: 1,
    enabled: true,
    allowedApiIds: ['api-leave-apply'],
    apiDefinitionDigests: { 'api-leave-apply': 'a'.repeat(64) },
  };
  for (const denied of [
    { code: 403 },
    { code: 0, data: { _meta: { applicationId: 'other-app', optApiId: 'api-leave-apply' } } },
    { code: 0, data: { _meta: { applicationId: 'app-a', optApiId: 'other-api' } } },
  ]) {
    const calls: string[] = [];
    await assert.rejects(
      executeLocodeGatewayTool(
        {
          scope: { applicationId: 'app-a', topUnit: 'tenant-a' },
          policyDigest: parseRuntimePolicy(optAgent).digest,
          tool: leaveApplyTool(),
          input: {},
        },
        {
          locodeApiBaseUrl: 'https://locode.invalid',
          fetcher: async (url) => {
            calls.push(String(url));
            if (String(url).includes('/app/info/'))
              return Response.json({
                code: 0,
                data: { applicationId: 'app-a', topUnit: 'tenant-a', appSetUp: { optAgent } },
              });
            if (String(url).includes('/dde/meta/mcp-tools?'))
              return Response.json({ code: 0, data: { tools: [{}] } });
            return Response.json(denied);
          },
        },
      ),
      /Application access denied/,
    );
    assert.equal(calls.length, 3);
    assert.ok(calls.every((url) => !url.includes('/dde/run/')));
  }
  await assert.rejects(
    executeLocodeGatewayTool(
      { tool: leaveApplyTool(), input: {} },
      {
        fetcher: async () => {
          throw new Error('No network call without bound scope');
        },
      },
    ),
    /Application access denied/,
  );
});

async function collect<T>(input: AsyncIterable<T>): Promise<T[]> {
  const output: T[] = [];
  for await (const item of input) {
    output.push(item);
  }
  return output;
}

test('tool budget accepts a persisted final form but preserves genuine exhaustion errors', async () => {
  for (const mode of ['prepared', 'failed', 'read', 'missing-id', 'later-failure']) {
    let calls = 0;
    let executions = 0;
    const tool = leaveApplyTool();
    if (mode !== 'read')
      tool.formReference = { optApiId: 'api-leave-apply', definitionDigest: 'digest' };
    const adapter: ModelAdapter = {
      async *stream() {
        calls += 1;
        yield {
          type: 'tool_use_delta',
          index: 0,
          toolUseId: `call-${calls}`,
          name: tool.id,
          inputDelta: JSON.stringify({ leaveType: 'annual', days: 1 }),
        };
        yield { type: 'message_stop', stopReason: 'tool_calls' };
      },
    };
    const output = collect(
      streamRuntimeAgentModelWithAdapter(
        runtimeAgentTestInput([tool]),
        adapter,
        { provider: 'test-provider', model: 'test-model' },
        async () => {
          executions += 1;
          if (mode === 'failed' || (mode === 'later-failure' && executions === 12))
            return { success: false };
          return mode === 'missing-id' ? { success: true } : { formId: 'persisted-card' };
        },
      ),
    );
    if (mode === 'prepared') assert.match(JSON.stringify(await output), /参数卡片已更新/);
    else await assert.rejects(output, /exceeded max tool turns/);
    assert.equal(calls, 12);
    assert.equal(executions, 12);
  }
});

test('rejected parameter preparation is visible and never emits a success event', async () => {
  const tool = leaveApplyTool();
  tool.formReference = { optApiId: 'api-leave-apply', definitionDigest: 'digest' };
  let calls = 0;
  const adapter: ModelAdapter = {
    async *stream() {
      if (calls++ > 0) return;
      yield {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'rejected-form',
        name: tool.id,
        inputDelta: JSON.stringify({ leaveType: 'annual', days: 1 }),
      };
      yield { type: 'message_stop', stopReason: 'tool_calls' };
    },
  };
  const chunks = await collect(
    streamRuntimeAgentModelWithAdapter(
      runtimeAgentTestInput([tool]),
      adapter,
      { provider: 'test-provider', model: 'test-model' },
      async () => ({ success: false, message: 'Query result path is unavailable.' }),
    ),
  );
  assert.match(JSON.stringify(chunks), /参数卡片未更新.*Query result path is unavailable/);
  assert.ok(chunks.every((chunk) => typeof chunk === 'string'));
});

test('submission uses official whole-body and query bindings without sending the MCP envelope as business data', async () => {
  const draft = {
    formId: 'a'.repeat(32),
    revision: 'b'.repeat(32),
    optApiId: 'upload',
    definitionDigest: 'c'.repeat(64),
    createdAt: '2026-09-22',
    expiresAt: '2026-09-23',
    values: {
      body: { category: 'expense', proof: 'real-file', note: 'keep' },
      filter: 'current-user',
    },
  };
  let dispatched = 0;
  const options = {
    locodeApiBaseUrl: 'https://locode.invalid/apis',
    fetcher: async (url: RequestInfo | URL, init?: RequestInit) => {
      dispatched++;
      assert.equal(String(url), 'https://locode.invalid/apis/dde/run/upload?scope=current-user');
      assert.deepEqual(JSON.parse(String(init?.body)), draft.values.body);
      return Response.json({ code: 0, data: { saved: true } });
    },
  };
  const tool = {
    _meta: {
      httpMethod: 'POST',
      inputBindings: {
        body: { in: 'body', wholeBody: true },
        filter: { in: 'query', name: 'scope' },
      },
    },
  };
  await executeRuntimeForm({ headers: new Headers(), tool, draft }, options);
  for (const values of [draft.values, {}]) {
    await assert.rejects(
      executeRuntimeForm({
        headers: new Headers(),
        tool: { inputSchema: { type: 'object', properties: { body: { type: 'object' } } } },
        draft: { ...draft, values },
      }, options),
      /missing parameter bindings/,
    );
  }
  await assert.rejects(
    executeRuntimeForm(
      { headers: new Headers(), tool: { _meta: { ...tool._meta, httpMethod: 'GET' } }, draft },
      options,
    ),
  );
  await assert.rejects(
    executeRuntimeForm(
      {
        headers: new Headers(),
        tool: {
          _meta: {
            ...tool._meta,
            inputBindings: { ...tool._meta.inputBindings, filter: { in: 'body' } },
          },
        },
        draft,
      },
      options,
    ),
  );
  assert.equal(dispatched, 1);
  const emptyResult = await executeRuntimeForm({
    headers: new Headers(), tool: { _meta: { httpMethod: 'GET' } }, draft: { ...draft, values: {} },
  }, { ...options, fetcher: async (url, init) => {
    assert.equal(String(url), 'https://locode.invalid/apis/dde/run/upload');
    assert.equal(init?.method, 'GET');
    assert.equal(init?.body, undefined);
    return Response.json({ code: 0, data: [] });
  } });
  assert.deepEqual(emptyResult, { code: 0, data: [] });
});

function runtimeAgentTestInput(tools: RuntimeAgentGatewayTool[]): RuntimeAgentStreamInput {
  return {
    prompt: '提交一天年假',
    profile: {
      id: 'default',
      applicationId: 'demo-app',
      name: 'AI 助手',
      systemInstructionMarkdown: '',
      knowledgeBaseRefs: [],
      model: 'test-model',
      uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
      toolAllowlist: [],
      sessionPolicy: { persistByUser: true },
    },
    session: {
      id: 'session-tool-admission',
      profileId: 'default',
      applicationId: 'demo-app',
      toolSetId: 'oa-tools',
      userId: 'u-1',
      title: 'AI 助手',
      createdAt: '2026-07-02T00:00:00.000Z',
      updatedAt: '2026-07-02T00:00:00.000Z',
      messageCount: 0,
      attachments: [],
    },
    messages: [],
    sources: [],
    tools,
    signal: new AbortController().signal,
  };
}

function leaveApplyTool(): RuntimeAgentGatewayTool {
  return {
    id: 'leave_apply',
    label: '提交请假申请',
    description: '为当前用户提交请假申请。',
    gatewayFileId: 'api-leave-apply',
    method: 'POST',
    inputSchema: {
      type: 'object',
      properties: {
        leaveType: { type: 'string' },
        days: { type: 'number' },
      },
      required: ['leaveType', 'days'],
      additionalProperties: false,
    },
  };
}

test('mounted and discovered pages bind issued actions to one session and exact authorized sources', async () => {
  const { resolveRuntimeNavigation } = await import('../src/runtimeNavigation.ts');
  const { bindPageGateways } = await import('../src/runtimePageActions.ts');
  const scope = { applicationId: 'app', topUnit: 'tenant', policy: parseRuntimePolicy({}) };
  const digest = 'a'.repeat(64);
  let sourceDigest = 'b'.repeat(64);
  const fetcher: typeof fetch = async (raw) => {
    const path = new URL(String(raw)).pathname;
    let data;
    if (path === '/app/info/app') data = { applicationId: 'app', topUnit: 'tenant' };
    else if (path === '/dde/meta/mcp-tools') data = { tools: [{}] };
    else if (path === '/dde/meta/mcp-tools/records')
      data = {
        annotations: { readOnlyHint: true },
        _meta: {
          applicationId: 'app',
          optApiId: 'records',
          definitionDigest: sourceDigest,
          httpMethod: 'GET',
          execution: { effect: 'read' },
          inputBindings: { search: { in: 'query' } },
        },
      };
    else {
      assert.equal(path, '/page/meta/entries/report');
      data = {
        pageId: 'report',
        applicationId: 'app',
        topUnit: 'tenant',
        title: 'Report',
        definitionDigest: digest,
        params: { filter: 'default' },
        paramsSchema: { filter: { kind: 'string' } },
        assistantActions: {
          refresh: {
            label: 'Refresh',
            effect: 'query',
            inputs: ['filter'],
            gateways: [{ gatewayFileId: 'records', bindings: { search: 'filter' } }],
          },
        },
      };
    }
    return Response.json({ code: 0, data });
  };
  const transport = { baseUrl: 'https://test.invalid', fetch: fetcher };
  let issued: any;
  const router = createRuntimeAgentRouter({
    authenticate: async () => ({ userId: 'reader' }),
    authorizeScope: async () => scope,
    resolveNavigation: (input) => resolveRuntimeNavigation(input, transport),
    bindPageAction: (action, scope, digest, headers, expected) =>
      bindPageGateways(action, scope, digest, headers, transport, expected),
    streamModel: async function* (input) {
      const prepared = await prepareRuntimeAgentTools(input, {
        locodeApiBaseUrl: transport.baseUrl,
        fetcher,
      });
      const tool = prepared.tools.find((t) => t.navigation)!;
      const modes = (tool.inputSchema as { properties: { actionMode: { enum: string[] } } })
        .properties.actionMode.enum;
      assert.deepEqual(modes, input.activePage ? ['open', 'current'] : ['open']);
      if (!input.activePage) {
        assert.deepEqual(
          await prepared.execute({
            tool,
            input: { actionId: 'refresh', actionMode: 'current', values: {} },
            session: input.session,
          }),
          { success: false, message: 'The requested report is not the bound active page.' },
        );
      }
      const result = (await prepared.execute({
        tool,
        input: {
          actionId: 'refresh',
          actionMode: input.activePage ? 'current' : 'open',
          values: { filter: 'selected' },
        },
        session: input.session,
      })) as any;
      issued = result.navigation;
      yield { type: 'tool_result', success: true, toolId: tool.id, result };
    },
  });
  const create = async () =>
    (await (await router.request('/sessions', taskPost({ applicationId: 'app' }))).json())
      .sessionId;
  const first = await create(),
    second = await create();
  for (const current of [true, false]) {
    const activePage = { pageId: 'report', bindingId: 'instanceA', definitionDigest: digest };
    const stream = await router.request(
      '/sessions/' + first + '/messages/stream',
      taskPost({
        message: 'Refresh the report',
        supportsPageActions: true,
        ...(current
          ? { activePage }
          : { navigationCandidates: [{ source: 'page', id: 'report' }] }),
      }),
    );
    assert.match(await stream.text(), /event: message_done/);
    assert.equal(issued.pageAction.mode, current ? 'current' : 'open');
    assert.deepEqual(issued.pageAction.values, { filter: 'selected' });
    const resolve = (session: string, bindingId: string) =>
      router.request(
        '/sessions/' + session + '/page-actions/' + issued.navigationId + '/resolve',
        taskPost({ bindingId }),
      );
    assert.equal((await resolve(second, 'instanceA')).status, 409);
    if (current) assert.equal((await resolve(first, 'other')).status, 409);
    const verified = await resolve(first, 'instanceA');
    assert.equal(verified.status, 200);
    assert.equal((await verified.json()).pageAction.gateways[0].definitionDigest, sourceDigest);
    assert.equal((await resolve(first, 'other')).status, 409);
    sourceDigest = 'c'.repeat(64);
    assert.equal((await resolve(first, 'instanceA')).status, 409);
    sourceDigest = 'b'.repeat(64);
  }
});
