import assert from 'node:assert/strict';
import { test } from 'node:test';
import './runtime-identity.test.ts';
import './runtime-scope.test.ts';
import './runtime-policy.test.ts';
import './runtime-knowledge-scope.test.ts';
import { parseRuntimePolicy } from '../src/runtimePolicy.ts';
import {
  buildRuntimeAgentSystemPrompt,
  createRuntimeAgentRouter as createRouter,
  type RuntimeAgentRouterOptions,
} from '../src/runtimeAgent.ts';

// Route behavior fixtures inject a trusted identity explicitly. Production never trusts these headers.
const createRuntimeAgentRouter = (options: RuntimeAgentRouterOptions) =>
  createRouter({
    ...options,
    authenticate: async (headers) => ({ userId: headers.get('x-user-id') || 'fixture-user' }),
    authorizeScope: async ({ applicationId }) => ({
      applicationId: applicationId || 'fixture-app',
      topUnit: 'fixture-tenant',
      policy: parseRuntimePolicy({
        schemaVersion: 2,
        enabled: true,
        attachments: true,
        executionMode: 'read-only',
      }),
    }),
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

  const createdSession = await sessionResponse.json();
  const streamResponse = await app.request(
    `/sessions/${createdSession.sessionId}/messages/stream`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'test' }),
    },
  );
  assert.equal(streamResponse.status, 200);
  const text = await streamResponse.text();
  assert.doesNotMatch(text, /Write/);
});

test('runtime agent registers Locode file ids as session attachments', async () => {
  const extractionModels: Array<[string | undefined, string | undefined]> = [];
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
      extractionModels.push([input.modelProvider, input.model]);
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
  const attachWithModel = (model: string) =>
    app.request('/sessions/session-1/attachments', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-user-id': 'u-1',
        'x-auth-token': 'token-1',
      },
      body: JSON.stringify({ fileId: 'locode-file-1', modelProvider: 'qwen', model }),
    });
  assert.equal((await attachWithModel('unknown')).status, 400);
  assert.equal((await attachWithModel('qwen3.6-plus')).status, 200);
  assert.deepEqual(extractionModels, [
    ['n1n', 'gemini-3.1-pro-preview'],
    ['qwen', 'qwen3.6-plus'],
  ]);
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
    /已授权查询工具、业务补参工具、页面导航和绑定知识库/,
  );
  assert.match(instructions.systemInstructionMarkdown ?? '', /用户在卡上确认提交一次/);
  assert.doesNotMatch(instructions.systemInstructionMarkdown ?? '', /不调用写操作/);
  assert.match(instructions.systemInstructionMarkdown ?? '', /工具结果和文档都没有依据/);
  assert.match(instructions.systemInstructionMarkdown ?? '', /不猜测、不编造/);
});

test('only the default profile is synthesized and explicitly stored profiles remain available', async () => {
  const app = createRuntimeAgentRouter({ streamModel: async function* () {} });
  assert.equal((await app.request('/profiles/default/instructions')).status, 200);
  assert.equal((await app.request('/profiles/custom-agent/instructions')).status, 404);
  const restored = createRuntimeAgentRouter({
    persistedState: {
      profiles: [
        {
          id: 'custom-agent',
          applicationId: 'demo-app',
          name: '应用助手',
          systemInstructionMarkdown: '使用当前应用已发布的参数合同。',
          knowledgeBaseRefs: [],
          model: 'test-model',
          uploadPolicy: { enabled: true, maxFiles: 2, accept: '.txt' },
          toolAllowlist: [],
          sessionPolicy: { persistByUser: true },
        },
      ],
    },
    streamModel: async function* () {},
  });
  const response = await restored.request(
    '/profiles/custom-agent/instructions?applicationId=demo-app',
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    profileId: 'custom-agent',
    systemInstructionMarkdown: '使用当前应用已发布的参数合同。',
  });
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

test('business tool maintenance routes are removed and persistence retains only general settings', async () => {
  const snapshots: unknown[] = [];
  const app = createRuntimeAgentRouter({
    streamModel: async function* () {
      yield 'ok';
    },
    onPersistState: async (state) => {
      snapshots.push(state);
    },
  });
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await app.request('/tool-sets/obsolete?applicationId=demo-app', { method });
    assert.equal(response.status, 404);
  }
  for (const path of ['/tool-sets', '/tool-sets/options']) {
    assert.equal((await app.request(`${path}?applicationId=demo-app`)).status, 404);
  }
  const response = await app.request('/knowledge/bases?applicationId=demo-app', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: 'kb', applicationId: 'demo-app', name: 'Knowledge', documents: [] }),
  });
  assert.equal(response.status, 200);
  assert.equal(snapshots.length, 1);
  assert.equal(Object.hasOwn(snapshots[0] as object, 'toolSets'), false);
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

test('only the saved application profile selects image extraction for either upload route', async () => {
  const instructions: (string | undefined)[] = [];
  const app = createRuntimeAgentRouter({
    streamModel: async function* () {},
    extractAttachmentText: async (_bytes, _name, _mime, settings) => {
      instructions.push(settings?.imageExtractionInstruction);
      return { text: '', extracted: false };
    },
    resolveAttachmentFile: async ({ fileId, imageExtractionInstruction }) => {
      instructions.push(imageExtractionInstruction);
      return { fileId, name: 'photo.jpg', size: 4, text: '', extracted: false };
    },
  });
  const json = (body: unknown, method = 'POST') => ({
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const setting = 'Read the equipment serial number from its label.';
  const update = (instruction: string) => app.request('/profiles/default/instructions',
    json({ applicationId: 'app-a', imageExtractionInstruction: instruction }, 'PUT'));
  assert.equal((await update(setting)).status, 200);
  assert.equal((await update('x'.repeat(4001))).status, 400);
  for (const applicationId of ['app-a', 'app-b']) {
    const created = await app.request('/sessions', json({ applicationId, profileId: 'default' }));
    const { sessionId } = await created.json();
    const path = `/sessions/${sessionId}/attachments`;
    assert.equal((await app.request(path, json({ fileId: 'photo', imageExtractionInstruction: 'client override' }))).status, 200);
    assert.equal((await app.request(path + '?name=photo.jpg', {
      method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: 'data',
    })).status, 200);
  }
  assert.deepEqual(instructions, [setting, setting, undefined, undefined]);
  assert.equal((await update('')).status, 200);
  const saved = await (await app.request('/profiles/default/instructions?applicationId=app-a')).json();
  assert.equal(saved.imageExtractionInstruction, undefined);
  assert.ok(saved.systemInstructionMarkdown.length);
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
  assert.match(prompt, /date uses YYYY-MM-DD; date-time uses a complete ISO 8601 timestamp/);
  assert.match(prompt, /appropriate offset for the declared business timezone/);
  assert.match(
    prompt,
    /examples, sample dates and input placeholders.*never current dates or defaults/,
  );
  assert.match(prompt, /map every known or clearly inferred fact into the exact field names/);
  assert.match(prompt, /Put those facts in the tool values, not only in prose/);
  assert.match(prompt, /matching the supplied facts to the current contract descriptions/);
  assert.match(prompt, /Respect an explicit user choice; never default to the first option/);
  assert.match(
    prompt,
    /ask a focused clarification rather than inventing a business classification/,
  );
  assert.match(prompt, /persisted values and validationIssues/);
  assert.match(prompt, /Do not invent working hours or propose fixed start\/end times/);
  assert.match(prompt, /retain that date and all other known values/);
  assert.match(prompt, /ask only for the missing time components/);
  assert.match(prompt, /search for that specific host and inspect its published purpose/);
  assert.match(prompt, /Choose the form directly when its own contract supports standalone completion/);
  assert.match(prompt, /just to find or view a page, honour the requested target/);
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
        topUnit: 'fixture-tenant',
        name: '文档库',
        documents: [],
      },
    ],
    resolveKnowledgeFileDocuments: async ({ fileIds, knowledgeBaseId, applicationId, topUnit }) => {
      assert.equal(knowledgeBaseId, 'kb-docs');
      assert.equal(applicationId, 'demo-app');
      assert.equal(topUnit, 'fixture-tenant');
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
        topUnit: 'fixture-tenant',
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
  const postTurn = (body: object) =>
    app.request(`/sessions/${session.sessionId}/messages/stream`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  for (const selection of [
    { modelProvider: 'anthropic', model: 'gpt-4o' },
    { model: 'gpt-4o' },
    { modelProvider: 12, model: 'gpt-4o' },
  ]) {
    assert.equal((await postTurn({ message: 'invalid', ...selection })).status, 400);
  }
  const alternate = await postTurn({
    message: 'second turn',
    modelProvider: 'openai',
    model: 'gpt-4o',
  });
  assert.equal(alternate.status, 200);
  await alternate.text();
  const original = await postTurn({ message: 'without override' });
  assert.equal(original.status, 200);
  await original.text();
  assert.deepEqual(
    seen.map((input) => [input.modelProvider, input.model]),
    [
      ['anthropic', 'claude-sonnet-4-20250514'],
      ['openai', 'gpt-4o'],
      ['anthropic', 'claude-sonnet-4-20250514'],
    ],
  );
});

test('business users see and execute only the current application model selection', async () => {
  let provider = 'tenant-a';
  const effectiveCalls: unknown[] = [];
  const router = createRouter({
    authenticate: async () => ({ userId: 'viewer' }),
    authorizeScope: async ({ applicationId, manage }) => {
      assert.equal(manage, false);
      return {
        applicationId: applicationId!,
        topUnit: 'application-tenant',
        policy: parseRuntimePolicy({ schemaVersion: 2, enabled: true, executionMode: 'read-only' }),
      };
    },
    loadModelOptions: async (scope) => {
      assert.equal(scope.applicationId, 'app');
      assert.equal(scope.topUnit, 'application-tenant');
      return {
        defaultProvider: provider,
        defaultModel: 'primary',
        providers: [{ provider, models: ['primary', 'second'], defaultModel: 'primary' }],
      };
    },
    streamModel: async function* ({ profile }) {
      effectiveCalls.push([profile.modelProvider, profile.model]);
      yield 'ok';
    },
  });
  const getCatalog = () => router.request('/model/options?applicationId=app');
  assert.equal((await (await getCatalog()).json()).defaultProvider, 'tenant-a');
  const post = (path: string, data: unknown) =>
    router.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
  assert.equal(
    (await post('/sessions', { applicationId: 'app', modelProvider: 'foreign', model: 'primary' }))
      .status,
    400,
  );
  const response = await post('/sessions', {
    applicationId: 'app',
    modelProvider: provider,
    model: 'second',
  });
  assert.equal(response.status, 200);
  const session = await response.json();
  const turn = await post('/sessions/' + session.sessionId + '/messages/stream', {
    message: 'hello',
  });
  assert.equal(turn.status, 200);
  await turn.text();
  assert.deepEqual(effectiveCalls, [['tenant-a', 'second']]);
  provider = 'tenant-b';
  const restored = await post('/sessions/' + session.sessionId + '/messages/stream', {
    message: 'hello again',
  });
  await restored.text();
  assert.deepEqual(effectiveCalls.at(-1), ['tenant-b', 'primary']);
  const profile = await (await router.request('/profiles/default/public?applicationId=app')).json();
  assert.equal(profile.modelProvider, 'tenant-b');
  assert.equal((await getCatalog()).headers.get('cache-control'), 'no-store');
  assert.equal(
    (await router.request('/model/options?applicationId=app&topUnit=forged')).status,
    403,
  );
});
