import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelAdapter } from '@local/claude-code-agent-runtime/node';
import {
  executeLocodeGatewayTool,
  listLocodeGatewayApis,
  resolveLocodeKnowledgeFileDocuments,
  streamRuntimeAgentModelWithAdapter,
} from '../src/server.ts';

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

test('server lists Locode Gateway APIs from application file module', async () => {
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
  assert.equal(calls[0]?.url, 'https://locode.example/api/dde/info/draft/module/demo-app_files');
  assert.equal(
    calls[0]?.init?.headers instanceof Headers
      ? calls[0].init.headers.get('authorization')
      : undefined,
    'Bearer t',
  );
});

test('server defaults Locode API base to localhost for runtime integration', async () => {
  const previousLocodeApiBaseUrl = process.env.LOCODE_API_BASE_URL;
  const previousAgentLocodeApiBaseUrl = process.env.AGENT_LOCODE_API_BASE_URL;
  delete process.env.LOCODE_API_BASE_URL;
  delete process.env.AGENT_LOCODE_API_BASE_URL;

  try {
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

    assert.deepEqual(apis, []);
    assert.deepEqual(calls, [
      'http://localhost:8888/apis/locode/dde/info/draft/module/demo-app_files',
    ]);
  } finally {
    if (previousLocodeApiBaseUrl === undefined) {
      delete process.env.LOCODE_API_BASE_URL;
    } else {
      process.env.LOCODE_API_BASE_URL = previousLocodeApiBaseUrl;
    }
    if (previousAgentLocodeApiBaseUrl === undefined) {
      delete process.env.AGENT_LOCODE_API_BASE_URL;
    } else {
      process.env.AGENT_LOCODE_API_BASE_URL = previousAgentLocodeApiBaseUrl;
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
      result: { applyId: 'L-001', status: '待审批' },
    },
    '请假申请已提交。',
  ]);
  assert.equal(requests.length, 2);
});

test('server does not stream tool_success when a runtime tool reports failure', async () => {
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

  assert.deepEqual(chunks, ['请假申请提交失败。']);
  assert.equal(requests.length, 2);
});

test('server forwards runtime agent tool calls to Locode Gateway', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ data: { applyId: 'L-001' } }), {
      headers: { 'content-type': 'application/json' },
    });
  };

  const result = await executeLocodeGatewayTool(
    {
      tool: {
        id: 'leave_apply',
        label: '提交请假申请',
        description: '为当前用户提交请假申请。',
        gatewayFileId: 'api-leave-apply',
        method: 'POST',
      },
      input: { leaveType: '年假', days: 1 },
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
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { leaveType: '年假', days: 1 });
});

async function collect<T>(input: AsyncIterable<T>): Promise<T[]> {
  const output: T[] = [];
  for await (const item of input) {
    output.push(item);
  }
  return output;
}
