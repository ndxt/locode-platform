import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSessionTitleMessages, sanitizeGeneratedSessionTitle } from '../src/sessionTitle.ts';

test('sanitizes generated session titles', () => {
  assert.equal(sanitizeGeneratedSessionTitle('标题：考勤管理系统搭建。'), '考勤管理系统搭建');
  assert.equal(sanitizeGeneratedSessionTitle('"员工档案维护"'), '员工档案维护');
  assert.equal(sanitizeGeneratedSessionTitle('session_abc123'), '');
  assert.equal(
    sanitizeGeneratedSessionTitle(
      '<locode-context>applicationId: app</locode-context> 考勤页面生成',
    ),
    '考勤页面生成',
  );
});

test('builds title generation prompt without tool instructions', () => {
  const messages = buildSessionTitleMessages('创建考勤申请和审批页面');

  assert.equal(messages.length, 1);
  assert.equal(messages[0]?.role, 'user');
  assert.match(messages[0]?.content ?? '', /只返回标题文本/);
  assert.match(messages[0]?.content ?? '', /创建考勤申请和审批页面/);
});

test('title and WebFetch routes preserve the owning session in provider requests', async (context) => {
  const { app } = await import('../src/server.ts');
  const environment = {
    AI_PROVIDER: 'openai',
    OPENAI_BASE_URL: 'https://opencode.ai/zen/go/v1',
    OPENAI_API_KEY: 'test-key',
    OPENAI_API_FORMAT: 'openai',
  };
  const previous = new Map(Object.keys(environment).map((key) => [key, process.env[key]]));
  Object.assign(process.env, environment);
  const providerSessions: Array<string | null> = [];
  context.mock.method(
    globalThis,
    'fetch',
    async (url: string | URL | Request, init?: RequestInit) => {
      assert.equal(String(url), 'https://opencode.ai/zen/go/v1/chat/completions');
      providerSessions.push(new Headers(init?.headers).get('x-opencode-session'));
      return new Response(
        'data: {"id":"auxiliary","choices":[{"delta":{"content":"Workspace summary"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n',
        { headers: { 'content-type': 'text/event-stream' } },
      );
    },
  );
  try {
    const routes = ['/api/agent/session/title', '/api/agent/webfetch/apply', '/api/webfetch/apply'];
    for (const [index, route] of routes.entries()) {
      const response = await app.request(route, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt: 'Summarize this workspace',
          markdown: '# Workspace',
          model: 'test-model',
          sessionId: `auxiliary_session_${index}`,
        }),
      });
      assert.equal(response.status, 200, await response.text());
    }
    assert.deepEqual(providerSessions, [
      'auxiliary_session_0',
      'auxiliary_session_1',
      'auxiliary_session_2',
    ]);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
