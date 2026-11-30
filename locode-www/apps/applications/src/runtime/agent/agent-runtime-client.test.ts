import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAgentRuntimeClient,
  parseAgentRuntimeSse,
  resolveAgentRuntimeBasePath,
  type AgentRuntimeStreamEvent,
} from './agent-runtime-client';

describe('agent runtime client', () => {
  it('saves page parameters with their issued identity and revision without sending schema or choices', async () => {
    const target = {
      source: 'page' as const,
      id: 'detail',
      pageId: 'detail',
      applicationId: 'app',
      title: 'Project',
      definitionDigest: 'a'.repeat(64),
      navigationId: 'issued',
      parameterRevision: 'r1',
      params: {},
      parameterValues: { projectId: 'P2' },
      parameterOptions: { projectId: [{ value: 'P2', label: 'Project [P2]' }] },
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse({ ...target, parameterRevision: 'r2' }));
    const client = createAgentRuntimeClient({ fetcher });
    const saved = await client.saveNavigation('s1', target);
    expect(saved.parameterRevision).toBe('r2');
    expect(fetcher.mock.calls[0]![1]?.method).toBe('PUT');
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      reference: { source: 'page', id: 'detail' },
      definitionDigest: target.definitionDigest,
      navigationId: 'issued',
      parameterRevision: 'r1',
      params: { projectId: 'P2' },
    });
    await client.resolveNavigation('s1', saved);
    expect(fetcher.mock.calls[1]![1]?.method).toBe('POST');
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body)).parameterRevision).toBe('r2');
  });
  it.each(['menu', 'task', 'page'] as const)(
    'streams %s navigation and revalidates its reference before opening',
    async (source) => {
      const navigation = {
        source,
        id: 'menu1',
        applicationId: 'app',
        pageId: 'page1',
        title: '申请',
        params: {},
        definitionDigest: 'a'.repeat(64),
      };
      const events = Array.from(
        parseAgentRuntimeSse(
          `event: tool_result\ndata: ${JSON.stringify({ success: true, result: { navigation } })}\n\n`,
        ),
      );
      expect(events).toEqual([{ type: 'navigation', navigation }]);
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(navigation));
      const client = createAgentRuntimeClient({ fetcher });
      await expect(client.resolveNavigation('session1', navigation)).resolves.toEqual(navigation);
      expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
        reference: { source, id: 'menu1' },
        definitionDigest: navigation.definitionDigest,
      });
      fetcher.mockResolvedValue(
        new Response(JSON.stringify({ error: 'Application access denied.' }), { status: 403 }),
      );
      await expect(client.resolveNavigation('session1', navigation)).rejects.toMatchObject({
        status: 403,
      });
    },
  );

  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.pushState({}, '', '/');
    localStorage.clear();
  });

  it('loads the authorized application model catalog and profile default', async () => {
    const catalog = {
      defaultProvider: 'one',
      defaultModel: 'first',
      providers: [{ provider: 'one', models: ['first', 'second'] }],
    };
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(catalog))
      .mockResolvedValueOnce(jsonResponse({ modelProvider: 'one', model: 'second' }))
      .mockResolvedValueOnce(jsonResponse({ ...catalog, defaultModel: 'removed' }))
      .mockResolvedValueOnce(jsonResponse({ providers: [null] }));
    const client = createAgentRuntimeClient({ fetcher, basePath: '/tenant-proxy/agents/runtime' });
    await expect(client.listModelOptions('app B')).resolves.toEqual(catalog);
    await expect(client.getProfileModel('profile/A', 'app B')).resolves.toMatchObject({
      model: 'second',
    });
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      '/tenant-proxy/agents/runtime/model/options?applicationId=app+B',
      '/tenant-proxy/agents/runtime/profiles/profile%2FA/public?applicationId=app+B',
    ]);
    await expect(client.listModelOptions('app B')).rejects.toThrow();
    await expect(client.listModelOptions('app B')).rejects.toThrow();
  });

  it.each(['https://example.test/service/agents/', 'relative/agents/'])(
    'keeps the catalog and profile under the configured Agent service %s',
    async (prefix) => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
      const client = createAgentRuntimeClient({ fetcher, basePath: prefix + 'runtime/' });
      await expect(client.listModelOptions('app B')).rejects.toMatchObject({ status: 503 });
      await expect(client.getProfileModel('default', 'app')).rejects.toMatchObject({ status: 503 });
      expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
        prefix + 'runtime/model/options?applicationId=app+B',
        prefix + 'runtime/profiles/default/public?applicationId=app',
      ]);
    },
  );

  it('parses runtime SSE events from the agent API', () => {
    const events = Array.from(
      parseAgentRuntimeSse(
        [
          'event: source',
          'data: {"id":"doc-1","title":"报销制度"}',
          '',
          'event: progress',
          'data: {"phase":"working"}',
          '',
          'event: message_delta',
          'data: {"text":"可以"}',
          '',
          'event: tool_success',
          'data: {"toolId":"leave_apply","success":true,"input":{"type":"事假"},"result":{"applyId":"L-001"},"message":"已提交"}',
          '',
          'event: message_done',
          'data: {"messageId":"message-1"}',
          '',
        ].join('\n'),
      ),
    );

    expect(events).toEqual<AgentRuntimeStreamEvent[]>([
      { type: 'source', source: { id: 'doc-1', title: '报销制度' } },
      { type: 'progress', phase: 'working' },
      { type: 'message_delta', text: '可以' },
      {
        type: 'tool_success',
        toolId: 'leave_apply',
        success: true,
        input: { type: '事假' },
        result: { applyId: 'L-001' },
        message: '已提交',
      },
      { type: 'message_done', messageId: 'message-1' },
    ]);
  });

  it('creates sessions, uploads attachments, and reads streamed messages', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'token-1' }));
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('x-auth-token')).toBe('token-1');
      expect(init?.credentials).toBe('include');
      const url = String(input);
      if (url.endsWith('/sessions')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          profileId: 'support-agent',
          applicationId: 'demo-app',
          modelProvider: 'openai',
          model: 'gpt-4o',
          knowledgeBaseId: 'kb-hr',
          knowledgeFileIds: ['leave-policy', 'expense-policy'],
        });
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/sessions/session-1/attachments?name=invoice.txt&mimeType=text%2Fplain')) {
        return jsonResponse({ attachmentId: 'attachment-1', name: 'invoice.txt', extracted: true });
      }
      if (url.endsWith('/sessions/session-1/messages/stream')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          message: '报销要求是什么？',
          modelProvider: 'alternate',
          model: 'other',
          attachmentIds: ['attachment-1'],
        });
        return new Response(
          [
            'event: message_delta',
            'data: {"text":"需要发票"}',
            '',
            'event: message_done',
            'data: {"messageId":"message-1"}',
            '',
          ].join('\n'),
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const client = createAgentRuntimeClient({ fetcher });

    const session = await client.createSession({
      profileId: 'support-agent',
      applicationId: 'demo-app',
      modelProvider: 'openai',
      model: 'gpt-4o',
      knowledgeBaseId: 'kb-hr',
      knowledgeFileIds: ['leave-policy', 'expense-policy'],
    });
    const attachment = await client.uploadAttachment(
      session.sessionId,
      new File(['x'], 'invoice.txt', {
        type: 'text/plain',
      }),
    );
    const events = await collect(
      client.streamMessage(session.sessionId, {
        message: '报销要求是什么？',
        modelProvider: 'alternate',
        model: 'other',
        attachmentIds: [attachment.attachmentId],
      }),
    );

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(events).toEqual([
      { type: 'message_delta', text: '需要发票' },
      { type: 'message_done', messageId: 'message-1' },
    ]);
  });

  it('registers Locode uploaded files as runtime attachments', async () => {
    localStorage.setItem('locode2_store', JSON.stringify({ accessToken: 'token-1' }));
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/sessions/session-1/attachments')) {
        expect(init?.method).toBe('POST');
        expect(JSON.parse(String(init?.body))).toEqual({ fileId: 'locode-file-1' });
        const headers = new Headers(init?.headers);
        expect(headers.get('content-type')).toBe('application/json');
        expect(headers.get('x-auth-token')).toBe('token-1');
        return jsonResponse({
          attachmentId: 'attachment-1',
          fileId: 'locode-file-1',
          name: 'invoice.png',
          extracted: true,
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const client = createAgentRuntimeClient({ fetcher });

    await expect(
      client.attachLocodeFile('session-1', { fileId: 'locode-file-1' }),
    ).resolves.toEqual({
      attachmentId: 'attachment-1',
      fileId: 'locode-file-1',
      name: 'invoice.png',
      extracted: true,
    });
  });

  it('resolves the local agent runtime API path by default', () => {
    window.history.pushState({}, '', '/applications/');

    expect(resolveAgentRuntimeBasePath()).toBe('/api/agent/runtime');
  });

  it('resolves the deployed Locode agent proxy path', () => {
    vi.stubEnv('PROD', true);
    window.history.pushState({}, '', '/applications/');

    expect(resolveAgentRuntimeBasePath()).toBe('/locode2/agents/runtime');
  });

  it('resolves a configured cloud agent prefix', () => {
    vi.stubEnv('VITE_LOCODE_AGENT_PREFIX', '/locode/shenbi/api/agent');
    window.history.pushState({}, '', '/locode/shenbi/applications/');

    expect(resolveAgentRuntimeBasePath()).toBe('/locode/shenbi/api/agent/runtime');
  });

  it('uses nested JSON error messages from failed runtime requests', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error: {
              message: '模型 gpt-4.1-mini 不可用，请重新选择模型',
            },
          }),
          {
            status: 400,
            statusText: 'Bad Request',
            headers: { 'content-type': 'application/json' },
          },
        ),
    ) as unknown as typeof fetch;
    const client = createAgentRuntimeClient({ fetcher });

    await expect(
      client.createSession({
        profileId: 'support-agent',
      }),
    ).rejects.toThrow('模型 gpt-4.1-mini 不可用，请重新选择模型');
  });
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}

async function collect<T>(input: AsyncIterable<T>): Promise<T[]> {
  const output: T[] = [];
  for await (const item of input) {
    output.push(item);
  }
  return output;
}
