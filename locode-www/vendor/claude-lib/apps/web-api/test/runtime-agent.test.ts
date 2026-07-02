import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRuntimeAgentRouter } from '../src/runtimeAgent.ts';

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
