import assert from 'node:assert/strict';
import { test } from 'node:test';
import './runtime-identity.test.ts';
import './runtime-scope.test.ts';
import './runtime-policy.test.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import { buildRuntimeAgentSystemPrompt, createRuntimeAgentRouter as createRouter, type RuntimeAgentRouterOptions } from '../src/runtimeAgent.ts';

// Route behavior fixtures inject a trusted identity explicitly. Production never trusts these headers.
const createRuntimeAgentRouter = (options: RuntimeAgentRouterOptions) => createRouter({
  ...options,
  authenticate: async (headers) => ({ userId: headers.get('x-user-id') || 'fixture-user' }),
  authorizeScope: async ({ applicationId }) => ({ applicationId: applicationId || 'fixture-app', topUnit: 'fixture-tenant',
    policy: parseRuntimePolicy({ schemaVersion: 1, enabled: true, attachments: true,
      allowedApiIds: ['70f928d1aa34', '050ffffe8ee2', '89bc6b3eb9f0', 'df4c1688967f', '549c29536fcc',
        ...(options.toolSets ?? []).flatMap(set => set.tools.map(tool => tool.gatewayFileId)),
        ...(options.persistedState?.toolSets ?? []).flatMap(set => set.tools.map(tool => tool.gatewayFileId))] }) }),
});

const testModelOptions = {
  defaultProvider: 'openai',
  defaultModel: 'gpt-4o',
  providers: [
    {
      provider: 'openai',
      models: ['gpt-4o'],
      defaultModel: 'gpt-4o',
    },
    {
      provider: 'anthropic',
      models: ['claude-sonnet-4-20250514'],
      defaultModel: 'claude-sonnet-4-20250514',
    },
  ],
};

test('runtime agent exposes profile metadata, sessions, attachments, and SSE message stream', async () => {
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        applicationId: 'demo-app',
        name: '知识助手',
        systemInstructionMarkdown: '只回答用户能访问的资料。',
        knowledgeBaseRefs: [
          {
            id: 'handbook',
            title: '报销制度',
            content: '差旅报销需要提交发票和行程单。',
          },
        ],
        model: 'test-model',
        uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt,.md,.pdf,.doc,.docx' },
        toolAllowlist: ['runtime_docs.search', 'attachments.read', 'attachments.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    now: () => '2026-07-02T00:00:00.000Z',
    idFactory: (prefix) => `${prefix}-1`,
    extractAttachmentText: async () => ({
      text: '上传文件说明：发票抬头必须与公司主体一致。',
      extracted: true,
    }),
    streamModel: async function* ({ prompt }) {
      assert.match(prompt, /差旅报销需要提交发票和行程单/);
      assert.match(prompt, /上传文件说明：发票抬头必须与公司主体一致/);
      yield '可以';
      yield '报销。';
    },
  });

  const profileResponse = await app.request(
    '/profiles/support-agent/public?applicationId=demo-app',
  );
  assert.equal(profileResponse.status, 200);
  const profile = (await profileResponse.json()) as { id?: string; toolAllowlist?: unknown };
  assert.equal(profile.id, 'support-agent');
  assert.equal(profile.toolAllowlist, undefined);

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({ profileId: 'support-agent', applicationId: 'demo-app' }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };
  assert.equal(session.sessionId, 'session-1');

  const uploadResponse = await app.request('/sessions/session-1/attachments?name=invoice.txt', {
    method: 'POST',
    headers: { 'content-type': 'text/plain', 'x-user-id': 'u-1' },
    body: 'invoice',
  });
  assert.equal(uploadResponse.status, 200);
  const upload = (await uploadResponse.json()) as { attachmentId: string; extracted: boolean };
  assert.equal(upload.attachmentId, 'attachment-1');
  assert.equal(upload.extracted, true);

  const streamResponse = await app.request('/sessions/session-1/messages/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({ message: '我可以报销差旅费吗？' }),
  });
  assert.equal(streamResponse.status, 200);
  assert.equal(streamResponse.headers.get('content-type'), 'text/event-stream; charset=utf-8');
  const text = await streamResponse.text();

  assert.match(text, /event: source\ndata: \{"id":"handbook"/);
  assert.match(text, /event: message_delta\ndata: \{"text":"可以"\}/);
  assert.match(text, /event: message_delta\ndata: \{"text":"报销。"\}/);
  assert.match(text, /event: message_done/);
});

test('runtime agent rejects cross-application profile access and editor tools', async () => {
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        applicationId: 'demo-app',
        name: '知识助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'test-model',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['Write', 'runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    streamModel: async function* () {
      yield 'never';
    },
  });

  const profileResponse = await app.request(
    '/profiles/support-agent/public?applicationId=other-app',
  );
  assert.equal(profileResponse.status, 404);

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profileId: 'support-agent', applicationId: 'demo-app' }),
  });
  assert.equal(sessionResponse.status, 200);

  const streamResponse = await app.request('/sessions/session_1/messages/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: 'test' }),
  });
  assert.equal(streamResponse.status, 200);
  const text = await streamResponse.text();
  assert.doesNotMatch(text, /Write/);
});

test('runtime agent registers Locode file ids as session attachments', async () => {
  const app = createRuntimeAgentRouter({
    modelOptions: {
      defaultProvider: 'qwen',
      defaultModel: 'qwen3.6-plus',
      providers: [
        { provider: 'qwen', models: ['qwen3.6-plus'], defaultModel: 'qwen3.6-plus' },
        {
          provider: 'n1n',
          models: ['gemini-3.1-pro-preview'],
          defaultModel: 'gemini-3.1-pro-preview',
        },
      ],
    },
    profiles: [
      {
        id: 'expense-agent',
        applicationId: 'demo-app',
        name: '报销助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'test-model',
        uploadPolicy: { enabled: true, maxFiles: 3, accept: '.png' },
        toolAllowlist: [],
        sessionPolicy: { persistByUser: true },
      },
    ],
    idFactory: (prefix) => `${prefix}-1`,
    resolveAttachmentFile: async (input) => {
      const { fileId, applicationId, requestHeaders } = input;
      assert.equal(fileId, 'locode-file-1');
      assert.equal(applicationId, 'demo-app');
      assert.equal(requestHeaders?.get('x-auth-token'), 'token-1');
      assert.equal((input as { modelProvider?: string }).modelProvider, 'n1n');
      assert.equal((input as { model?: string }).model, 'gemini-3.1-pro-preview');
      return {
        fileId,
        name: 'invoice.png',
        mimeType: 'image/png',
        size: 9,
        text: '发票识别结果：金额 100，税额 6，发票号 INV-001。',
        extracted: true,
      };
    },
    streamModel: async function* ({ prompt }) {
      assert.match(prompt, /发票识别结果：金额 100/);
      yield '已识别发票。';
    },
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({
      profileId: 'expense-agent',
      applicationId: 'demo-app',
      modelProvider: 'n1n',
      model: 'gemini-3.1-pro-preview',
    }),
  });
  assert.equal(sessionResponse.status, 200);

  const uploadResponse = await app.request('/sessions/session-1/attachments', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-user-id': 'u-1',
      'x-auth-token': 'token-1',
    },
    body: JSON.stringify({ fileId: 'locode-file-1' }),
  });
  assert.equal(uploadResponse.status, 200);
  assert.deepEqual(await uploadResponse.json(), {
    attachmentId: 'attachment-1',
    fileId: 'locode-file-1',
    name: 'invoice.png',
    extracted: true,
  });

  const streamResponse = await app.request('/sessions/session-1/messages/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({ message: '识别发票', attachmentIds: ['attachment-1'] }),
  });
  assert.equal(streamResponse.status, 200);
  assert.match(await streamResponse.text(), /已识别发票/);
});

test('runtime agent keeps failed attachment extraction visible to the chat', async () => {
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'expense-agent',
        applicationId: 'demo-app',
        name: '报销助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'test-model',
        uploadPolicy: { enabled: true, maxFiles: 3, accept: '.png' },
        toolAllowlist: [],
        sessionPolicy: { persistByUser: true },
      },
    ],
    idFactory: (prefix) => `${prefix}-1`,
    resolveAttachmentFile: async ({ fileId }) => ({
      fileId,
      name: 'invoice.png',
      mimeType: 'image/png',
      size: 9,
      text: '',
      extracted: false,
      error: '发票图片识别失败：Model request failed (http_404): 404',
    }),
    streamModel: async function* ({ prompt }) {
      assert.match(prompt, /invoice\.png/);
      assert.match(prompt, /发票图片识别失败：Model request failed \(http_404\): 404/);
      yield '发票图片已经上传，但识别模型不可用。';
    },
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({ profileId: 'expense-agent', applicationId: 'demo-app' }),
  });
  assert.equal(sessionResponse.status, 200);

  const uploadResponse = await app.request('/sessions/session-1/attachments', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-user-id': 'u-1',
    },
    body: JSON.stringify({ fileId: 'locode-file-1' }),
  });
  assert.equal(uploadResponse.status, 200);
  assert.deepEqual(await uploadResponse.json(), {
    attachmentId: 'attachment-1',
    fileId: 'locode-file-1',
    name: 'invoice.png',
    extracted: false,
    error: '发票图片识别失败：Model request failed (http_404): 404',
  });

  const streamResponse = await app.request('/sessions/session-1/messages/stream', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': 'u-1' },
    body: JSON.stringify({ message: '识别发票', attachmentIds: ['attachment-1'] }),
  });
  assert.equal(streamResponse.status, 200);
  assert.match(await streamResponse.text(), /识别模型不可用/);
});

test('runtime agent default profile follows configured runtime model options', async () => {
  const app = createRuntimeAgentRouter({
    modelOptions: testModelOptions,
    streamModel: async function* () {
      yield 'never';
    },
  });

  const profileResponse = await app.request('/profiles/default/public');

  assert.equal(profileResponse.status, 200);
  const profile = (await profileResponse.json()) as { model?: string; modelProvider?: string };
  assert.equal(profile.model, 'gpt-4o');
  assert.equal(profile.modelProvider, 'openai');

  const instructionsResponse = await app.request('/profiles/default/instructions');
  assert.equal(instructionsResponse.status, 200);
  const instructions = (await instructionsResponse.json()) as {
    systemInstructionMarkdown?: string;
  };
  assert.match(
    instructions.systemInstructionMarkdown ?? '',
    /只能根据当前 Agent 绑定的知识库文档回答/,
  );
  assert.match(instructions.systemInstructionMarkdown ?? '', /当前知识库没有相关依据，我不知道/);
  assert.match(instructions.systemInstructionMarkdown ?? '', /不要猜测、不要编造/);
});

test('runtime agent validates selected session model against runtime model options', async () => {
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        name: '知识助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'gpt-4o',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    modelOptions: testModelOptions,
    streamModel: async function* () {
      yield 'never';
    },
  });

  const response = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'support-agent',
      modelProvider: 'openai',
      model: 'not-supported',
    }),
  });

  assert.equal(response.status, 400);
  const payload = (await response.json()) as { error?: string };
  assert.match(payload.error ?? '', /not-supported/);
});

test('runtime agent exposes tool set options and isolates session tools by application', async () => {
  const seenToolSetIds: Array<string | undefined> = [];
  const app = createRuntimeAgentRouter({
    toolSets: [
      {
        id: 'oa-tools',
        applicationId: 'demo-app',
        name: '请假报销工具',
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
                startTime: { type: 'string' },
                endTime: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['leaveType', 'startTime', 'endTime'],
              additionalProperties: false,
            },
          },
        ],
      },
      {
        id: 'expense-tools',
        applicationId: 'other-app',
        name: '其他应用报销工具',
        tools: [],
      },
    ],
    streamModel: async function* ({ session, tools }) {
      seenToolSetIds.push(session.toolSetId);
      assert.equal(tools.length, 1);
      assert.equal(tools[0]?.id, 'leave_apply');
      yield 'ok';
    },
  });

  const optionsResponse = await app.request('/tool-sets/options?applicationId=demo-app');
  assert.equal(optionsResponse.status, 200);
  assert.deepEqual(await optionsResponse.json(), {
    options: [{ value: 'oa-tools', label: '请假报销工具', groupLabel: 'demo-app' }],
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'default',
      applicationId: 'demo-app',
      toolSetId: 'oa-tools',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as {
    sessionId: string;
    profileId?: string;
    toolSetId?: string;
  };
  assert.equal(session.toolSetId, 'oa-tools');

  const invalidResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'default',
      applicationId: 'demo-app',
      toolSetId: 'expense-tools',
    }),
  });
  assert.equal(invalidResponse.status, 400);
  const invalidPayload = (await invalidResponse.json()) as { error?: string };
  assert.match(invalidPayload.error ?? '', /Tool set "expense-tools" is not available/);

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '帮我申请明天年假' }),
  });
  assert.equal(streamResponse.status, 200);
  await streamResponse.text();
  assert.deepEqual(seenToolSetIds, ['oa-tools']);
});

test('runtime agent provides built-in leave and expense tool sets', async () => {
  const app = createRuntimeAgentRouter({
    streamModel: async function* ({ session, tools }) {
      assert.equal(session.toolSetId, 'leave-ai-tools');
      assert.ok(tools.some((tool) => tool.id === 'leave_apply'));
      yield 'ok';
    },
  });

  const optionsResponse = await app.request('/tool-sets/options?applicationId=Pl15669g');
  assert.equal(optionsResponse.status, 200);
  const optionsPayload = (await optionsResponse.json()) as {
    options: Array<{ value: string; label: string }>;
  };
  assert.ok(optionsPayload.options.some((option) => option.value === 'leave-ai-tools'));
  assert.ok(optionsPayload.options.some((option) => option.value === 'expense-ai-tools'));

  const expenseProfileResponse = await app.request(
    '/profiles/expense-ai-agent/public?applicationId=Pl15669g',
  );
  assert.equal(expenseProfileResponse.status, 200);
  const expenseProfile = (await expenseProfileResponse.json()) as {
    uploadPolicy?: { maxFiles?: number; accept?: string };
  };
  assert.equal(expenseProfile.uploadPolicy?.maxFiles, 10);
  assert.equal(expenseProfile.uploadPolicy?.accept, '.jpg,.jpeg,.png,.webp');

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'leave-ai-agent',
      applicationId: 'Pl15669g',
      toolSetId: 'leave-ai-tools',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as {
    sessionId: string;
    profileId?: string;
    toolSetId?: string;
  };
  assert.equal(session.profileId, 'leave-ai-agent');
  assert.equal(session.toolSetId, 'leave-ai-tools');

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '今天我要请假' }),
  });
  assert.equal(streamResponse.status, 200);
  assert.match(await streamResponse.text(), /ok/);
});

test('runtime agent streams tool success events from model tools', async () => {
  const app = createRuntimeAgentRouter({
    toolSets: [
      {
        id: 'leave-ai-tools',
        applicationId: 'demo-app',
        name: '请假 AI 工具',
        tools: [
          {
            id: 'leave_apply',
            label: '提交请假申请',
            description: '为当前用户提交请假申请。',
            gatewayFileId: 'api-leave-apply',
            method: 'POST',
          },
        ],
      },
    ],
    streamModel: async function* () {
      yield {
        type: 'tool_success',
        toolId: 'leave_apply',
        success: true,
        result: { applyId: 'L-001', status: '待审批' },
        message: '请假申请已提交。',
      };
      yield '请假申请已提交。';
    },
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'default',
      applicationId: 'demo-app',
      toolSetId: 'leave-ai-tools',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '帮我申请明天年假' }),
  });

  assert.equal(streamResponse.status, 200);
  const body = await streamResponse.text();
  assert.match(body, /event: tool_success/);
  assert.match(body, /"toolId":"leave_apply"/);
  assert.match(body, /"applyId":"L-001"/);
  assert.match(body, /event: message_delta/);
});

test('runtime agent streams read-only model tool results without tool_success events', async () => {
  const app = createRuntimeAgentRouter({
    toolSets: [
      {
        id: 'leave-ai-tools',
        applicationId: 'demo-app',
        name: '请假 AI 工具',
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
      },
    ],
    streamModel: async function* () {
      yield {
        type: 'tool_success',
        toolId: 'todo_list',
        success: true,
        result: [{ applyId: 'LV-001', status: '待审批' }],
        message: '待审批查询完成。',
      };
      yield '您当前有 1 个待审批。';
    },
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'default',
      applicationId: 'demo-app',
      toolSetId: 'leave-ai-tools',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '有几个待审批' }),
  });

  assert.equal(streamResponse.status, 200);
  const body = await streamResponse.text();
  assert.doesNotMatch(body, /event: tool_success/);
  assert.match(body, /event: tool_result/);
  assert.match(body, /"toolId":"todo_list"/);
  assert.match(body, /"readOnly":true/);
  assert.match(body, /event: message_delta/);
});

test('runtime agent persists tool set admin state', async () => {
  const persistedStates: unknown[] = [];
  const app = createRuntimeAgentRouter({
    onPersistState: async (state) => {
      persistedStates.push(JSON.parse(JSON.stringify(state)));
    },
    streamModel: async function* () {
      yield 'ok';
    },
  });

  const response = await app.request('/tool-sets/oa-tools', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'demo-app',
      name: '请假报销工具',
      tools: [
        {
          id: 'leave_status',
          label: '查询请假状态',
          description: '查询当前用户请假申请状态。',
          gatewayFileId: 'api-leave-status',
          method: 'GET',
          readOnly: true,
          inputSchema: {
            type: 'object',
            properties: {},
            additionalProperties: false,
          },
        },
      ],
    }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    id: 'oa-tools',
    applicationId: 'demo-app',
    name: '请假报销工具',
    toolCount: 1,
  });

  const replay = createRuntimeAgentRouter({
    persistedState: persistedStates.at(-1),
    streamModel: async function* () {
      yield 'ok';
    },
  });
  const replayOptions = await replay.request('/tool-sets/options?applicationId=demo-app');
  assert.equal(replayOptions.status, 200);
  assert.deepEqual(await replayOptions.json(), {
    options: [{ value: 'oa-tools', label: '请假报销工具', groupLabel: 'demo-app' }],
  });
});

test('runtime agent lists and deletes application-owned tool sets', async () => {
  const persistedStates: unknown[] = [];
  const app = createRuntimeAgentRouter({
    toolSets: [
      {
        id: 'global-tools',
        name: '共享工具',
        tools: [],
      },
      {
        id: 'oa-tools',
        applicationId: 'demo-app',
        name: '请假报销工具',
        tools: [
          {
            id: 'leave_apply',
            label: '提交请假申请',
            description: '为当前用户提交请假申请。',
            gatewayFileId: 'api-leave-apply',
            method: 'POST',
          },
        ],
      },
      {
        id: 'other-tools',
        applicationId: 'other-app',
        name: '其他应用工具',
        tools: [],
      },
    ],
    onPersistState: async (state) => {
      persistedStates.push(JSON.parse(JSON.stringify(state)));
    },
    streamModel: async function* () {
      yield 'ok';
    },
  });

  const listResponse = await app.request('/tool-sets?applicationId=demo-app');
  assert.equal(listResponse.status, 200);
  assert.deepEqual(await listResponse.json(), {
    toolSets: [
      {
        id: 'global-tools',
        name: '共享工具',
        toolCount: 0,
      },
      {
        id: 'oa-tools',
        applicationId: 'demo-app',
        name: '请假报销工具',
        toolCount: 1,
      },
    ],
  });

  const globalDeleteResponse = await app.request('/tool-sets/global-tools?applicationId=demo-app', {
    method: 'DELETE',
  });
  assert.equal(globalDeleteResponse.status, 403);
  const globalDeletePayload = (await globalDeleteResponse.json()) as { error?: string };
  assert.match(globalDeletePayload.error ?? '', /Application access denied/);

  const deleteResponse = await app.request('/tool-sets/oa-tools?applicationId=demo-app', {
    method: 'DELETE',
  });
  assert.equal(deleteResponse.status, 200);
  assert.deepEqual(await deleteResponse.json(), { ok: true, id: 'oa-tools' });

  const detailResponse = await app.request('/tool-sets/oa-tools?applicationId=demo-app');
  assert.equal(detailResponse.status, 404);

  const replay = createRuntimeAgentRouter({
    persistedState: persistedStates.at(-1),
    streamModel: async function* () {
      yield 'ok';
    },
  });
  const replayResponse = await replay.request('/tool-sets?applicationId=demo-app');
  assert.equal(replayResponse.status, 200);
  assert.deepEqual(await replayResponse.json(), {
    toolSets: [
      {
        id: 'global-tools',
        name: '共享工具',
        toolCount: 0,
      },
    ],
  });
});

test('runtime agent registers knowledge bases and uses configured documents in sessions', async () => {
  const seen: Array<{
    knowledgeBaseId?: string;
    knowledgeFileIds?: string[];
    sourceIds: string[];
  }> = [];
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        applicationId: 'demo-app',
        name: '知识助手',
        systemInstructionMarkdown: '只回答用户能访问的资料。',
        knowledgeBaseRefs: [],
        model: 'gpt-4o',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    streamModel: async function* ({ prompt, session, sources }) {
      assert.match(prompt, /年假请假需要提前一天提交申请/);
      assert.doesNotMatch(prompt, /报销需要发票原件/);
      seen.push({
        knowledgeBaseId: session.knowledgeBaseId,
        knowledgeFileIds: session.knowledgeFileIds,
        sourceIds: sources.map((source) => source.id),
      });
      yield '请提前一天提交申请。';
    },
  });

  const baseResponse = await app.request('/knowledge/bases', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      knowledgeBaseId: 'kb-hr',
      applicationId: 'demo-app',
      name: '人事制度',
    }),
  });
  assert.equal(baseResponse.status, 200);

  const leaveFileResponse = await app.request('/knowledge/bases/kb-hr/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'leave-policy',
      title: '请假制度',
      content: '年假请假需要提前一天提交申请。',
      type: 'txt',
    }),
  });
  assert.equal(leaveFileResponse.status, 200);

  const expenseFileResponse = await app.request('/knowledge/bases/kb-hr/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'expense-policy',
      title: '报销制度',
      content: '报销需要发票原件。',
      type: 'txt',
    }),
  });
  assert.equal(expenseFileResponse.status, 200);

  const optionsResponse = await app.request('/knowledge/bases/options?applicationId=demo-app');
  assert.equal(optionsResponse.status, 200);
  assert.deepEqual(await optionsResponse.json(), {
    options: [{ value: 'kb-hr', label: '人事制度', groupLabel: 'demo-app' }],
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'support-agent',
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-hr',
      knowledgeFileIds: ['leave-policy'],
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as {
    sessionId: string;
    knowledgeBaseId?: string;
    knowledgeFileIds?: string[];
  };
  assert.equal(session.knowledgeBaseId, 'kb-hr');
  assert.deepEqual(session.knowledgeFileIds, ['leave-policy']);

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '年假怎么请？' }),
  });
  assert.equal(streamResponse.status, 200);
  const streamText = await streamResponse.text();
  assert.match(streamText, /event: source\ndata: \{"id":"leave-policy","title":"请假制度"/);
  assert.doesNotMatch(streamText, /expense-policy/);
  assert.deepEqual(seen, [
    {
      knowledgeBaseId: 'kb-hr',
      knowledgeFileIds: ['leave-policy'],
      sourceIds: ['leave-policy'],
    },
  ]);
});

test('runtime agent manages knowledge documents and profile instructions for admin pages', async () => {
  const prompts: string[] = [];
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        applicationId: 'demo-app',
        name: '知识助手',
        systemInstructionMarkdown: '旧指令',
        knowledgeBaseRefs: [],
        model: 'gpt-4o',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    streamModel: async function* ({ prompt }) {
      prompts.push(prompt);
      yield 'ok';
    },
  });

  await app.request('/knowledge/bases', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      knowledgeBaseId: 'kb-admin',
      applicationId: 'demo-app',
      name: '管理知识库',
    }),
  });
  await app.request('/knowledge/bases/kb-admin/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'warehouse-doc',
      title: '仓储制度',
      content: '油料入库需要双人复核。',
      type: 'text/plain',
    }),
  });

  const listResponse = await app.request(
    '/knowledge/bases/kb-admin/documents?applicationId=demo-app',
  );
  assert.equal(listResponse.status, 200);
  assert.deepEqual(await listResponse.json(), {
    knowledgeBaseId: 'kb-admin',
    documents: [
      {
        id: 'warehouse-doc',
        title: '仓储制度',
        type: 'text/plain',
        contentLength: 11,
      },
    ],
  });

  const detailResponse = await app.request(
    '/knowledge/bases/kb-admin/documents/warehouse-doc?applicationId=demo-app',
  );
  assert.equal(detailResponse.status, 200);
  assert.deepEqual(await detailResponse.json(), {
    id: 'warehouse-doc',
    title: '仓储制度',
    type: 'text/plain',
    content: '油料入库需要双人复核。',
    contentLength: 11,
  });

  const missingDetailResponse = await app.request(
    '/knowledge/bases/kb-admin/documents/missing-doc?applicationId=demo-app',
  );
  assert.equal(missingDetailResponse.status, 404);

  const crossApplicationDetailResponse = await app.request(
    '/knowledge/bases/kb-admin/documents/warehouse-doc?applicationId=other-app',
  );
  assert.equal(crossApplicationDetailResponse.status, 404);

  const instructionsResponse = await app.request(
    '/profiles/support-agent/instructions?applicationId=demo-app',
  );
  assert.equal(instructionsResponse.status, 200);
  assert.deepEqual(await instructionsResponse.json(), {
    profileId: 'support-agent',
    systemInstructionMarkdown: '旧指令',
  });

  const updateInstructionsResponse = await app.request('/profiles/support-agent/instructions', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'demo-app',
      systemInstructionMarkdown: '只允许依据仓储制度回答。',
    }),
  });
  assert.equal(updateInstructionsResponse.status, 200);
  assert.deepEqual(await updateInstructionsResponse.json(), {
    profileId: 'support-agent',
    systemInstructionMarkdown: '只允许依据仓储制度回答。',
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'support-agent',
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-admin',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };
  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '入库要求是什么？' }),
  });
  assert.equal(streamResponse.status, 200);
  await streamResponse.text();
  assert.match(prompts.at(-1) ?? '', /只允许依据仓储制度回答/);

  const deleteResponse = await app.request(
    '/knowledge/bases/kb-admin/documents/warehouse-doc?applicationId=demo-app',
    {
      method: 'DELETE',
    },
  );
  assert.equal(deleteResponse.status, 200);
  assert.deepEqual(await deleteResponse.json(), {
    knowledgeBaseId: 'kb-admin',
    documentId: 'warehouse-doc',
    documentCount: 0,
  });

  const listAfterDeleteResponse = await app.request(
    '/knowledge/bases/kb-admin/documents?applicationId=demo-app',
  );
  assert.equal(listAfterDeleteResponse.status, 200);
  assert.deepEqual(await listAfterDeleteResponse.json(), {
    knowledgeBaseId: 'kb-admin',
    documents: [],
  });
});

test('runtime agent isolates default profile instructions per application and persists admin state', async () => {
  const persistedStates: unknown[] = [];
  const app = createRuntimeAgentRouter({
    onPersistState: async (state) => {
      persistedStates.push(JSON.parse(JSON.stringify(state)));
    },
    streamModel: async function* () {
      yield 'ok';
    },
  });

  const updateAppA = await app.request('/profiles/default/instructions', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'app-a',
      systemInstructionMarkdown: '只回答 A 应用资料。',
    }),
  });
  assert.equal(updateAppA.status, 200);

  const updateAppB = await app.request('/profiles/default/instructions', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'app-b',
      systemInstructionMarkdown: '只回答 B 应用资料。',
    }),
  });
  assert.equal(updateAppB.status, 200);

  await app.request('/knowledge/bases', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'app-a',
      knowledgeBaseId: 'app-a-kb',
      name: 'A 应用知识库',
    }),
  });
  await app.request('/knowledge/bases/app-a-kb/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'doc-a',
      title: 'A 文档',
      content: 'A 应用专属制度。',
      type: 'text/plain',
    }),
  });

  const appAInstructions = await app.request('/profiles/default/instructions?applicationId=app-a');
  assert.deepEqual(await appAInstructions.json(), {
    profileId: 'default',
    systemInstructionMarkdown: '只回答 A 应用资料。',
  });
  const appBInstructions = await app.request('/profiles/default/instructions?applicationId=app-b');
  assert.deepEqual(await appBInstructions.json(), {
    profileId: 'default',
    systemInstructionMarkdown: '只回答 B 应用资料。',
  });

  assert.ok(persistedStates.length >= 3);
  const replay = createRuntimeAgentRouter({
    persistedState: persistedStates.at(-1),
    streamModel: async function* () {
      yield 'ok';
    },
  });

  const replayInstructions = await replay.request(
    '/profiles/default/instructions?applicationId=app-a',
  );
  assert.deepEqual(await replayInstructions.json(), {
    profileId: 'default',
    systemInstructionMarkdown: '只回答 A 应用资料。',
  });

  const replayDocuments = await replay.request(
    '/knowledge/bases/app-a-kb/documents?applicationId=app-a',
  );
  assert.equal(replayDocuments.status, 200);
  assert.deepEqual(await replayDocuments.json(), {
    knowledgeBaseId: 'app-a-kb',
    documents: [{ id: 'doc-a', title: 'A 文档', type: 'text/plain', contentLength: 9 }],
  });
});

test('runtime agent system prompt includes profile instructions', () => {
  const prompt = buildRuntimeAgentSystemPrompt(
    {
      id: 'default',
      applicationId: 'app-a',
      name: 'AI 助手',
      systemInstructionMarkdown: '必须依据知识库回答。',
      knowledgeBaseRefs: [],
      model: 'gpt-4o',
      uploadPolicy: { enabled: true, maxFiles: 5, accept: '.txt' },
      toolAllowlist: [],
      sessionPolicy: { persistByUser: true },
    },
    { now: new Date('2026-07-03T06:30:00.000Z'), timeZone: 'Asia/Shanghai' },
  );

  assert.match(prompt, /必须依据知识库回答/);
  assert.match(prompt, /Current date: 2026-07-03/);
  assert.match(prompt, /today\/今天, tomorrow\/明天, the day after tomorrow\/后天/);
  assert.match(prompt, /convert resolved dates to YYYY-MM-DD/);
});

test('runtime agent only injects relevant knowledge documents into prompts', async () => {
  const prompts: string[] = [];
  const app = createRuntimeAgentRouter({
    streamModel: async function* ({ prompt }) {
      prompts.push(prompt);
      yield 'ok';
    },
  });

  await app.request('/knowledge/bases', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-oil',
      name: '油料知识库',
    }),
  });
  await app.request('/knowledge/bases/kb-oil/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'outbound',
      title: '出库制度',
      content: '出库操作遵循先进先出原则。',
    }),
  });
  await app.request('/knowledge/bases/kb-oil/files', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      fileId: 'inbound',
      title: '入库制度',
      content: '入库验收需要绑定 RFID 标签。',
    }),
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'default',
      applicationId: 'demo-app',
      knowledgeBaseId: 'kb-oil',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '出库原则是什么？' }),
  });
  assert.equal(streamResponse.status, 200);
  await streamResponse.text();

  assert.match(prompts.at(-1) ?? '', /先进先出/);
  assert.doesNotMatch(prompts.at(-1) ?? '', /入库验收/);
});

test('runtime agent syncs uploaded file ids through a configured knowledge resolver', async () => {
  const app = createRuntimeAgentRouter({
    knowledgeBases: [
      {
        id: 'kb-docs',
        applicationId: 'demo-app',
        name: '文档库',
        documents: [],
      },
    ],
    resolveKnowledgeFileDocuments: async ({ fileIds, knowledgeBaseId, applicationId }) => {
      assert.equal(knowledgeBaseId, 'kb-docs');
      assert.equal(applicationId, 'demo-app');
      return fileIds.map((fileId) => ({
        id: fileId,
        title: `${fileId}.txt`,
        content: `文档 ${fileId} 的正文。`,
        type: 'text/plain',
      }));
    },
    streamModel: async function* () {
      yield 'never';
    },
  });

  const response = await app.request('/knowledge/bases/kb-docs/documents/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'demo-app',
      fileIds: ['file-a', 'file-b'],
    }),
  });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    knowledgeBaseId: 'kb-docs',
    documents: [
      { id: 'file-a', title: 'file-a.txt', type: 'text/plain', contentLength: 14 },
      { id: 'file-b', title: 'file-b.txt', type: 'text/plain', contentLength: 14 },
    ],
    documentCount: 2,
  });
});

test('runtime agent explains uploaded file sync when no knowledge resolver is configured', async () => {
  const app = createRuntimeAgentRouter({
    knowledgeBases: [
      {
        id: 'kb-docs',
        applicationId: 'demo-app',
        name: '文档库',
        documents: [],
      },
    ],
    streamModel: async function* () {
      yield 'never';
    },
  });

  const response = await app.request('/knowledge/bases/kb-docs/documents/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'demo-app',
      fileIds: ['file-a'],
    }),
  });

  assert.equal(response.status, 500);
  const payload = (await response.json()) as { error?: string };
  assert.match(payload.error ?? '', /knowledge file resolver/i);
});

test('runtime agent rejects sessions with unavailable knowledge bases', async () => {
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        applicationId: 'demo-app',
        name: '知识助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'gpt-4o',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    streamModel: async function* () {
      yield 'never';
    },
  });

  const response = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'support-agent',
      applicationId: 'demo-app',
      knowledgeBaseId: 'missing-kb',
    }),
  });

  assert.equal(response.status, 400);
  const payload = (await response.json()) as { error?: string };
  assert.match(payload.error ?? '', /Knowledge base "missing-kb" is not available/);
});

test('runtime agent streams with selected session provider and model', async () => {
  const seen: Array<{
    modelProvider?: string;
    model?: string;
    sessionModelProvider?: string;
    sessionModel?: string;
  }> = [];
  const app = createRuntimeAgentRouter({
    profiles: [
      {
        id: 'support-agent',
        name: '知识助手',
        systemInstructionMarkdown: '',
        knowledgeBaseRefs: [],
        model: 'gpt-4o',
        uploadPolicy: { enabled: true, maxFiles: 1, accept: '.txt' },
        toolAllowlist: ['runtime_docs.search'],
        sessionPolicy: { persistByUser: true },
      },
    ],
    modelOptions: testModelOptions,
    streamModel: async function* ({ profile, session }) {
      seen.push({
        modelProvider: profile.modelProvider,
        model: profile.model,
        sessionModelProvider: session.modelProvider,
        sessionModel: session.model,
      });
      yield 'ok';
    },
  });

  const sessionResponse = await app.request('/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      profileId: 'support-agent',
      modelProvider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
    }),
  });
  assert.equal(sessionResponse.status, 200);
  const session = (await sessionResponse.json()) as { sessionId: string };

  const streamResponse = await app.request(`/sessions/${session.sessionId}/messages/stream`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: '你好' }),
  });

  assert.equal(streamResponse.status, 200);
  await streamResponse.text();
  assert.deepEqual(seen, [
    {
      modelProvider: 'anthropic',
      model: 'claude-sonnet-4-20250514',
      sessionModelProvider: 'anthropic',
      sessionModel: 'claude-sonnet-4-20250514',
    },
  ]);
});
