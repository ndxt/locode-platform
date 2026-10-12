import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import type { PageSchema } from '@shenbi/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimePageView } from '../RuntimePageView';
import { AgentBubble, getAgentMessageDisplayContent } from './AgentBubble';
import { AgentRuntimeContext } from './agent-runtime-context';
import { CapabilityStore } from './capability-store';
import { changeLanguage } from '@shenbi/i18n';
import { getConversationDraft } from './conversation-draft';

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver ??= ResizeObserverStub as typeof ResizeObserver;

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await changeLanguage('zh-CN');
});

describe('AgentBubble runtime component', () => {
  it('translates platform interruption wrappers and the default welcome while preserving message bodies', async () => {
    const message = Object.freeze({
      id: 'reply',
      role: 'assistant' as const,
      content: '原始 AI 输出',
      interruptionReason: '后台原始错误',
    });
    const welcome = Object.freeze({
      id: 'welcome',
      role: 'assistant' as const,
      content: '配置的欢迎正文',
    });
    await changeLanguage('zh-CN');
    expect(getAgentMessageDisplayContent(message)).toBe('原始 AI 输出\n\n回复中断：后台原始错误');
    await changeLanguage('en-US');
    expect(getAgentMessageDisplayContent(message)).toBe(
      '原始 AI 输出\n\nResponse interrupted: 后台原始错误',
    );
    expect(getAgentMessageDisplayContent(welcome)).toBe('配置的欢迎正文');
    expect(getAgentMessageDisplayContent({ ...welcome, platformWelcome: true })).toBe(
      'Hello, how can I help you?',
    );
    expect(message.content).toBe('原始 AI 输出');
    expect(message.interruptionReason).toBe('后台原始错误');
  });
  it('loads older metadata only on demand and keeps current messages and input', async () => {
    let olderReads = 0;
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/sessions?')) {
        if (url.includes('cursor=older')) {
          olderReads++;
          return jsonResponse({ sessions: [{ sessionId: 'older', title: '较早事项' }] });
        }
        return jsonResponse({
          sessions: [{ sessionId: 'recent', title: '最近事项' }],
          nextCursor: 'older',
        });
      }
      expect(url).toContain('/sessions/recent');
      return jsonResponse({
        session: { sessionId: 'recent', title: '最近事项', capabilityMode: 'dynamic' },
        busy: false,
        messages: [{ id: 'welcome', role: 'assistant', content: '保留当前回复', createdAt: '' }],
      });
    });
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'pages' },
      fetcher,
    );
    render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, applicationId: 'app', capabilityStore: scope }}
      >
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          width={900}
          conversationListCollapsible={false}
          allowUpload={false}
        />
      </AgentRuntimeContext.Provider>,
    );
    await screen.findByText('保留当前回复');
    expect(olderReads).toBe(0);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '未发送的问题' } });
    fireEvent.click(screen.getByRole('button', { name: '加载更多会话' }));
    await screen.findByText('较早事项');
    expect(olderReads).toBe(1);
    expect(screen.getByRole('textbox')).toHaveValue('未发送的问题');
    expect(screen.getByText('保留当前回复')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '加载更多会话' })).not.toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => String(url).endsWith('/sessions/older'))).toBe(false);
    const readsBeforeLanguageChange = fetcher.mock.calls.length;
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(fetcher.mock.calls).toHaveLength(readsBeforeLanguageChange);
    expect(screen.getByRole('textbox')).toHaveValue('未发送的问题');
    expect(screen.getByText('保留当前回复')).toBeInTheDocument();
    expect(screen.getByText('较早事项')).toBeInTheDocument();
  });

  it('keeps a failed initial restore attached to its saved item and retries without creating or submitting', async () => {
    let fail = true;
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.includes('/sessions?'))
        return jsonResponse({
          sessions: [
            { sessionId: 'newer', title: '另一事项' },
            { sessionId: 'saved', title: '原事项' },
          ],
        });
      expect(url).toContain('/sessions/saved');
      if (fail)
        return Response.json({ error: 'Identity verification unavailable' }, { status: 503 });
      return jsonResponse({
        session: { sessionId: 'saved', capabilityMode: 'dynamic' },
        busy: false,
        messages: [{ id: 'old', role: 'assistant', content: '原事项内容', createdAt: '' }],
      });
    });
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'retry-initial' },
      fetcher,
    );
    const draft = getConversationDraft(
      scope,
      JSON.stringify(['default', undefined, undefined, undefined]),
    )!;
    draft.sessionId = 'saved';
    draft.input = '原事项未发送内容';
    const view = render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, applicationId: 'app', capabilityStore: scope }}
      >
        <AgentBubble agentProfileId="default" displayMode="inline" showConversationList={false} />
      </AgentRuntimeContext.Provider>,
    );
    await screen.findByText('无法打开“原事项”');
    expect(screen.getByRole('textbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: '上传文件' })).toBeDisabled();
    expect(draft.sessionId).toBe('saved');
    expect(screen.getByRole('textbox')).toHaveValue('原事项未发送内容');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
    await screen.findByText('原事项内容');
    expect(screen.getByRole('textbox')).toBeEnabled();
    expect(screen.getByRole('textbox')).toHaveValue('原事项未发送内容');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(
      true,
    );
    view.unmount();
  });

  it('requires an explicit new conversation after a policy mismatch and preserves the original item', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) =>
      String(input).includes('/sessions?')
        ? jsonResponse({ sessions: [{ sessionId: 'old-policy', title: '历史事项' }] })
        : Response.json(
            { error: 'Assistant configuration changed; create a new session.' },
            { status: 409 },
          ),
    );
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'policy-recovery' },
      fetcher,
    );
    render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, applicationId: 'app', capabilityStore: scope }}
      >
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          showConversationList={false}
          allowUpload={false}
        />
      </AgentRuntimeContext.Provider>,
    );
    await screen.findByText('助手配置已变化，请新建会话；原会话和办理记录仍保留。');
    expect(screen.getByRole('textbox')).toBeDisabled();
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(
      screen.getByText(
        'Assistant settings changed. Start a new conversation; the original conversation and records are retained.',
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.getByRole('textbox')).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(
      true,
    );
  });

  it('offers an explicit new conversation when an active stream rejects stale permissions', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions') && init?.method === 'POST')
        return jsonResponse({ sessionId: 'old-policy' });
      if (url.endsWith('/api/agent/runtime/sessions/old-policy/messages/stream'))
        return new Response(
          'event: error\ndata: {"error":"Earlier conversation permissions or definitions changed; start a new conversation.","status":409}\n\n',
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      throw new Error(`Unexpected request: ${url}`);
    });
    render(
      <AgentRuntimeContext.Provider value={{ fetcher, applicationId: 'app' }}>
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          showConversationList={false}
          allowUpload={false}
        />
      </AgentRuntimeContext.Provider>,
    );

    const input = screen.getByPlaceholderText('输入问题，Shift + Enter 换行');
    fireEvent.change(input, { target: { value: '继续原事项' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await screen.findByText('助手配置已变化，请新建会话；原会话和办理记录仍保留。');
    expect(input).toBeDisabled();
    const newConversation = screen.getByRole('button', { name: '新会话' });
    await waitFor(() => expect(newConversation).toBeEnabled());
    fireEvent.click(newConversation);

    expect(input).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).endsWith('/messages/stream')),
    ).toHaveLength(1);
  });

  it('keeps independent unfinished forms and unsent questions when switching, and preserves the active form after a failed switch', async () => {
    const forms: Record<string, any> = Object.fromEntries(
      ['a', 'b'].map((id) => [
        id,
        {
          formId: id.repeat(32),
          revision: id.repeat(32),
          optApiId: 'save',
          definitionDigest: 'c'.repeat(64),
          title: `事项 ${id} 参数`,
          inputSchema: {
            type: 'object',
            properties: { purpose: { type: 'string', title: '用途' } },
            required: ['purpose'],
          },
          values: {},
          executionEnabled: false,
          expiresAt: '2099-01-01',
        },
      ]),
    );
    let denyB = false,
      denyList = false,
      saves = 0;
    const fetcher = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (denyList && url.includes('/sessions?'))
        return Response.json({ error: 'unavailable' }, { status: 503 });
      if (url.includes('/sessions?'))
        return jsonResponse({
          sessions: [
            { sessionId: 'a', title: '事项 A', workStatus: 'needs_input' },
            { sessionId: 'b', title: '事项 B', workStatus: 'ready' },
          ],
        });
      const id = url.includes('/sessions/a') ? 'a' : 'b';
      if (denyB && id === 'b') return Response.json({ error: 'unavailable' }, { status: 503 });
      if (url.endsWith('/form')) {
        if (init?.method === 'PUT') {
          const body = JSON.parse(String(init.body));
          expect(body.revision).toBe(forms[id].revision);
          forms[id] = { ...forms[id], values: body.values, revision: String(++saves).repeat(32) };
        }
        return jsonResponse({ form: forms[id] });
      }
      return jsonResponse({
        session: {
          sessionId: id,
          capabilityMode: 'dynamic',
          formReference: { formId: forms[id].formId, revision: forms[id].revision },
        },
        busy: false,
        messages: [{ id: `m-${id}`, role: 'assistant', content: `当前是 ${id}`, createdAt: '' }],
      });
    });
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'work-items' },
      fetcher,
    );
    render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, applicationId: 'app', capabilityStore: scope }}
      >
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          allowUpload={false}
          width={900}
        />
      </AgentRuntimeContext.Provider>,
    );
    const composer = () => screen.getByPlaceholderText('输入问题，Shift + Enter 换行');
    await screen.findByText('事项 a 参数');
    fireEvent.change(screen.getByLabelText('purpose', { exact: true }), {
      target: { value: 'A 保留' },
    });
    fireEvent.change(composer(), { target: { value: 'A 未发送' } });
    fireEvent.click(screen.getByText('事项 B', { exact: true }));
    await screen.findByText('事项 b 参数');
    expect(forms.a.values).toEqual({ purpose: 'A 保留' });
    expect(composer()).toHaveValue('');
    fireEvent.change(screen.getByLabelText('purpose', { exact: true }), {
      target: { value: 'B 保留' },
    });
    fireEvent.change(composer(), { target: { value: 'B 未发送' } });
    fireEvent.click(screen.getByText('事项 A', { exact: true }));
    await screen.findByText('事项 a 参数');
    expect(forms.b.values).toEqual({ purpose: 'B 保留' });
    expect(composer()).toHaveValue('A 未发送');
    expect(await screen.findByText('A 保留')).toBeInTheDocument();
    expect(screen.getByText('待补充参数')).toBeInTheDocument();
    expect(screen.getByText('参数已齐 · 待提交')).toBeInTheDocument();
    denyB = true;
    fireEvent.click(screen.getByText('事项 B', { exact: true }));
    await screen.findByText('无法打开“事项 B”');
    expect(screen.getByText('事项 a 参数')).toBeInTheDocument();
    expect(composer()).toHaveValue('A 未发送');
    denyList = true;
    fireEvent.click(screen.getByRole('button', { name: '刷新事项' }));
    expect(await screen.findByText('刷新失败，当前列表可能已过时，请重试。')).toBeInTheDocument();
    expect(screen.getByText('事项 A', { exact: true })).toBeInTheDocument();
    expect(screen.getByText('事项 a 参数')).toBeInTheDocument();
    denyList = false;
    fireEvent.click(screen.getByRole('button', { name: '刷新事项' }));
    await waitFor(() =>
      expect(screen.queryByText('刷新失败，当前列表可能已过时，请重试。')).not.toBeInTheDocument(),
    );
    expect(composer()).toHaveValue('A 未发送');
    expect(
      fetcher.mock.calls.some(
        ([url]) => String(url).includes('/submit') || String(url).includes('/messages/stream'),
      ),
    ).toBe(false);
  });

  it('localizes a restored interruption marker without translating user text or losing partial output', async () => {
    const marker = '[Response interrupted; no business completion is implied.]';
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/sessions?'))
        return jsonResponse({ sessions: [{ sessionId: 'interrupted-session' }] });
      return jsonResponse({
        session: { sessionId: 'interrupted-session', capabilityMode: 'dynamic' },
        busy: false,
        messages: [
          { id: 'user', role: 'user', content: marker, createdAt: '' },
          { id: 'reply', role: 'assistant', content: `已收到您的请求。\n${marker}`, createdAt: '' },
        ],
      });
    });
    const scope = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' },
      fetcher,
    );
    render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, capabilityStore: scope, applicationId: 'app' }}
      >
        <AgentBubble agentProfileId="default" displayMode="inline" allowUpload={false} />
      </AgentRuntimeContext.Provider>,
    );
    await screen.findByText('回复已中断，请查看申请回执或业务记录确认办理结果。');
    expect(screen.getByText('已收到您的请求。')).toBeInTheDocument();
    expect(screen.getAllByText(marker)).toHaveLength(1);
    await act(async () => {
      await changeLanguage('en-US');
    });
    await screen.findByText(
      'The reply was interrupted. Check the receipt or business record to confirm the outcome.',
    );
    expect(
      screen.queryByText('回复已中断，请查看申请回执或业务记录确认办理结果。'),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText(marker)).toHaveLength(1);
  });
  it('drops a pending page-parameter autosave when the account changes', async () => {
    const makeScope = (userCode: string) =>
      new CapabilityStore(
        { userCode, topUnit: 'tenant', applicationId: 'app', loginEpoch: userCode },
        vi.fn(),
      );
    const scopeA = makeScope('A'),
      scopeB = makeScope('B');
    const target = {
      source: 'page',
      id: 'detail',
      pageId: 'detail',
      applicationId: 'app',
      title: 'Project',
      navigationId: 'n',
      parameterRevision: 'r',
      definitionDigest: 'a'.repeat(64),
      params: {},
      parameterValues: {},
      inputSchema: {
        type: 'object',
        properties: { projectId: { type: 'string' } },
        required: ['projectId'],
        additionalProperties: false,
      },
    };
    const createFetch = (user: string) =>
      vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
        if (init?.method === 'PUT')
          throw new Error('Old input must not be sent during identity change');
        if (String(url).includes('/sessions?'))
          return jsonResponse({ sessions: [{ sessionId: `session-${user}` }] });
        return jsonResponse({
          session: { sessionId: `session-${user}`, capabilityMode: 'dynamic' },
          busy: false,
          messages: [
            {
              id: 'm',
              role: 'assistant',
              content: `Account ${user}`,
              createdAt: '',
              navigation: [target],
            },
          ],
        });
      });
    const fetchA = createFetch('A'),
      fetchB = createFetch('B');
    const view = (scope: CapabilityStore, fetcher: typeof fetch) => (
      <AgentRuntimeContext.Provider
        value={{ fetcher, capabilityStore: scope, applicationId: 'app' }}
      >
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          allowUpload={false}
          width={800}
        />
      </AgentRuntimeContext.Provider>
    );
    const { rerender } = render(view(scopeA, fetchA));
    fireEvent.change(await screen.findByLabelText('projectId'), {
      target: { value: 'A-private-project' },
    });
    rerender(view(scopeB, fetchB));
    await screen.findByText('Account B');
    expect(screen.getByLabelText('projectId')).toHaveValue('');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 550));
    });
    expect(
      [...fetchA.mock.calls, ...fetchB.mock.calls].filter(([, init]) => init?.method === 'PUT'),
    ).toHaveLength(0);
    expect(screen.queryByText('A-private-project')).not.toBeInTheDocument();
  });
  it('lets the user distinguish equal-title entries and revalidates only the selected identity', async () => {
    const targets = ['create', 'list'].map((id, index) => ({
      source: 'menu',
      id,
      applicationId: 'app',
      pageId: `page-${id}`,
      title: '申请',
      description: index === 0 ? '新增申请' : '查看已有申请',
      params: {},
      definitionDigest: 'a'.repeat(64),
    }));
    const navigate = vi.fn();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (String(url).endsWith('/navigation')) {
        expect(JSON.parse(String(init?.body)).reference).toEqual({ source: 'menu', id: 'list' });
        return jsonResponse(targets[1]);
      }
      if (String(url).includes('/sessions?'))
        return jsonResponse({ sessions: [{ sessionId: 'same-title' }] });
      return jsonResponse({
        session: { sessionId: 'same-title', capabilityMode: 'dynamic' },
        busy: false,
        messages: [
          {
            id: 'm',
            role: 'assistant',
            content: '请选择具体用途',
            createdAt: '',
            navigation: targets,
          },
        ],
      });
    });
    const capabilityStore = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: 'same-title' },
      vi.fn(),
    );
    render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, applicationId: 'app', capabilityStore, navigate }}
      >
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          allowUpload={false}
          width={800}
        />
      </AgentRuntimeContext.Provider>,
    );
    const selected = await screen.findByRole('button', { name: /选项 2.*查看已有申请/ });
    expect(screen.getByRole('button', { name: /选项 1.*新增申请/ })).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
    fireEvent.click(selected);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(targets[1]));
    expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/navigation'))).toHaveLength(
      1,
    );
  });
  it('restores committed messages and unsent input after returning to the page', async () => {
    const capabilityStore = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' },
      vi.fn(),
    );
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/sessions?'))
        return jsonResponse({ sessions: [{ sessionId: 'saved' }] });
      return jsonResponse({
        session: { sessionId: 'saved', capabilityMode: 'dynamic' },
        busy: false,
        messages: [
          {
            id: 'm1',
            role: 'assistant',
            content: '已持久保存的历史消息',
            createdAt: '2026-09-20T00:00:00Z',
          },
        ],
      });
    });
    const view = () => (
      <AgentRuntimeContext.Provider value={{ fetcher, applicationId: 'app', capabilityStore }}>
        <AgentBubble
          agentProfileId="default"
          displayMode="inline"
          allowUpload={false}
          width={800}
        />
      </AgentRuntimeContext.Provider>
    );
    const first = render(view());
    expect(await screen.findByText('已持久保存的历史消息')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      target: { value: '尚未发送的追问' },
    });
    first.unmount();
    render(view());
    expect(await screen.findByText('已持久保存的历史消息')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('输入问题，Shift + Enter 换行')).toHaveValue(
      '尚未发送的追问',
    );
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '新会话' }));
    expect(screen.queryByText('已持久保存的历史消息')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('输入问题，Shift + Enter 换行')).toHaveValue('');
  });

  it('discovers dynamic candidates without a tool set and sends only IDs and digests', async () => {
    const catalogFetch = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/sys/auth/modules/')) return jsonResponse({ code: 0, data: [] });
      if (String(url).includes('/flow/task/userTasks'))
        return jsonResponse({ code: 0, data: { objList: [] } });
      if (String(url).includes('/page/meta/entries'))
        return jsonResponse({
          code: 0,
          data: { applicationId: 'demo-app', topUnit: 'tenant', entries: [], hasMore: false },
        });
      return jsonResponse({
        code: 0,
        data: {
          tools: [
            {
              title: '我的申请',
              _meta: {
                optApiId: 'my-applications',
                topUnit: 'tenant',
                applicationId: 'demo-app',
                definitionDigest: 'a'.repeat(64),
                execution: { effect: 'read' },
              },
            },
          ],
        },
      });
    });
    const capabilityStore = new CapabilityStore(
      { userCode: 'A', topUnit: 'tenant', applicationId: 'demo-app', loginEpoch: '1' },
      catalogFetch,
    );
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
      if (String(input).includes('/sessions?')) return jsonResponse({ sessions: [] });
      if (String(input).endsWith('/sessions')) {
        expect(JSON.parse(String(init?.body))).not.toHaveProperty('toolSetId');
        return jsonResponse({ sessionId: 'dynamic-session', capabilityMode: 'dynamic' });
      }
      expect(JSON.parse(String(init?.body)).candidates).toEqual([
        { optApiId: 'my-applications', definitionDigest: 'a'.repeat(64) },
      ]);
      return new Response(
        'event: message_delta\ndata: {"text":"动态查询完成"}\n\nevent: message_done\ndata: {}\n\n',
      );
    });
    render(
      <AgentRuntimeContext.Provider value={{ fetcher, applicationId: 'demo-app', capabilityStore }}>
        <AgentBubble agentProfileId="default" displayMode="inline" allowUpload={false} />
      </AgentRuntimeContext.Provider>,
    );
    const input = screen.getByPlaceholderText('输入问题，Shift + Enter 换行');
    await waitFor(() => expect(input).not.toBeDisabled());
    fireEvent.change(input, { target: { value: '查我的申请' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(await screen.findByText('动态查询完成')).toBeInTheDocument();
    expect(catalogFetch).toHaveBeenCalledTimes(4);
  });

  it('passes editor DOM markers to a stable wrapper without creating a session eagerly', async () => {
    const fetcher = vi.fn(async () =>
      jsonResponse({ sessionId: 'unexpected' }),
    ) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: {
        id: 'agent-bubble-node',
        component: 'AgentBubble',
        className: 'agent-bubble-shell',
        style: { marginTop: 12 },
        props: {
          agentProfileId: 'support-agent',
          title: '业务助手',
          displayMode: 'inline',
          allowUpload: false,
        },
      },
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    expect((await screen.findAllByText('业务助手')).length).toBeGreaterThan(0);
    const wrapper = document.querySelector('[data-shenbi-node-id="agent-bubble-node"]');
    expect(wrapper).toHaveAttribute('data-shenbi-component-type', 'AgentBubble');
    expect(wrapper).toHaveClass('agent-bubble-shell');
    expect(wrapper).toHaveStyle({ marginTop: '12px' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('opens a floating chat and streams an assistant answer', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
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
      if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
        return new Response(
          [
            'event: source',
            'data: {"id":"doc-1","title":"报销制度"}',
            '',
            'event: message_delta',
            'data: {"text":"需要提交发票"}',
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
    const schema: PageSchema = {
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            title: '业务助手',
            defaultOpen: false,
            allowUpload: false,
            modelSelection: 'openai::gpt-4o',
            knowledgeBaseId: 'kb-hr',
            knowledgeFileIds: ['leave-policy', 'expense-policy'],
            toolSetId: 'oa-tools',
          },
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    fireEvent.click(await screen.findByRole('button', { name: '打开 AI 助手' }));
    expect((await screen.findAllByText('业务助手')).length).toBeGreaterThan(0);

    fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      target: { value: '报销要求是什么？' },
    });
    fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      key: 'Enter',
      code: 'Enter',
    });

    await waitFor(() => {
      expect(screen.getByText('需要提交发票')).toBeInTheDocument();
      expect(screen.getByText('报销制度')).toBeInTheDocument();
    });
  });

  it.each(['message_done', 'error'])(
    'renders partial replies and progress before %s without losing content',
    async (lastEvent) => {
      let streamController: ReadableStreamDefaultController<Uint8Array> | undefined;
      const encoder = new TextEncoder();
      const fetcher = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/api/agent/runtime/sessions')) {
          return jsonResponse({ sessionId: 'session-1' });
        }
        if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
          return new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                streamController = controller;
              },
            }),
            { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
          );
        }
        throw new Error(`Unexpected request: ${url}`);
      }) as unknown as typeof fetch;
      const schema: PageSchema = {
        id: 'agent-page',
        body: [
          {
            component: 'AgentBubble',
            props: {
              agentProfileId: 'support-agent',
              title: '业务助手',
              displayMode: 'inline',
              allowUpload: false,
              showConversationList: false,
            },
          },
        ],
      };

      render(
        <BrowserRouter>
          <RuntimePageView
            schema={schema}
            fetcher={fetcher}
            agentRuntimeFetcher={fetcher}
            gatewayExecutor={vi.fn()}
            applicationId="demo-app"
          />
        </BrowserRouter>,
      );

      fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
        target: { value: '你好' },
      });
      fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
        key: 'Enter',
        code: 'Enter',
      });

      await waitFor(() => {
        expect(streamController).toBeDefined();
      });

      // The pending status is visible even before the server sends its first event.
      expect(screen.getByRole('status')).toHaveTextContent('正在处理请求');
      expect(
        screen.getByRole('status').closest('.ant-bubble')?.querySelector('.ant-bubble-content'),
      ).not.toBeVisible();
      streamController?.enqueue(encoder.encode('event: progress\ndata: {"phase":"working"}\n\n'));
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('正在处理请求'));
      expect(
        screen.getByRole('status').closest('.ant-bubble')?.querySelector('.ant-bubble-content'),
      ).not.toBeVisible();

      streamController?.enqueue(
        encoder.encode(['event: message_delta', 'data: {"text":"第一段"}', '', ''].join('\n')),
      );

      await waitFor(() => {
        expect(screen.getByText('第一段')).toBeInTheDocument();
        expect(document.querySelectorAll('time')).toHaveLength(2);
        expect(screen.queryByText('正在处理请求，请稍候…')).not.toBeInTheDocument();
      });

      streamController?.enqueue(
        encoder.encode('event: progress\ndata: {"phase":"responding"}\n\n'),
      );
      await waitFor(() => {
        expect(screen.getByText('第一段')).toBeInTheDocument();
        expect(screen.getByText('第一段').closest('.ant-bubble-content')).toBeVisible();
        expect(screen.getByRole('status')).toHaveTextContent('正在整理回复');
      });

      const initialTimes = Array.from(document.querySelectorAll('time'), (time) =>
        time.getAttribute('datetime'),
      );

      streamController?.enqueue(
        encoder.encode(
          [
            'event: message_delta',
            'data: {"text":"\\n\\n**第二段**"}',
            '',
            `event: ${lastEvent}`,
            lastEvent === 'error'
              ? 'data: {"error":"Assistant turn timed out."}'
              : 'data: {"messageId":"message-1"}',
            '',
            '',
          ].join('\n'),
        ),
      );
      streamController?.close();

      await waitFor(() => {
        expect(screen.getByText('第二段')).toBeInTheDocument();
        expect(screen.getByText('第一段')).toBeInTheDocument();
        expect(screen.queryByText('正在整理回复 …')).not.toBeInTheDocument();
        if (lastEvent === 'error')
          expect(screen.getByText(/回复中断：Assistant turn timed out/)).toBeInTheDocument();
        expect(
          Array.from(document.querySelectorAll('time'), (time) => time.getAttribute('datetime')),
        ).toEqual(initialTimes);
      });
    },
  );

  it('runs onToolSuccess actions when a runtime tool succeeds', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/messages/stream')) {
        return new Response(
          [
            'event: tool_success',
            'data: {"toolId":"leave_apply","success":true,"input":{"type":"事假"},"result":{"applyId":"L-001"},"message":"已提交"}',
            '',
            'event: message_delta',
            'data: {"text":"请假申请已提交。"}',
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
    const schema: PageSchema = {
      id: 'agent-page',
      state: {
        refreshedTool: { default: '未刷新' },
      },
      body: {
        component: 'Container',
        children: [
          {
            component: 'Typography.Text',
            children: '{{state.refreshedTool}}',
          },
          {
            component: 'AgentBubble',
            events: {
              onToolSuccess: [
                {
                  type: 'setState',
                  key: 'refreshedTool',
                  value: '{{event.input.type}}',
                },
              ],
            },
            props: {
              agentProfileId: 'support-agent',
              title: '请假助手',
              displayMode: 'inline',
              allowUpload: false,
              showConversationList: false,
              toolSetId: 'leave-ai-tools',
            },
          },
        ],
      },
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    expect(await screen.findByText('未刷新')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      target: { value: '帮我申请明天年假' },
    });
    fireEvent.keyDown(screen.getByPlaceholderText('输入问题，Shift + Enter 换行'), {
      key: 'Enter',
      code: 'Enter',
    });

    await waitFor(() => {
      expect(screen.getByText('事假')).toBeInTheDocument();
      expect(screen.getByText('请假申请已提交。')).toBeInTheDocument();
    });
  });

  it('renders custom attachment copy and uploads accepted invoice images', async () => {
    const uploadedBodies: unknown[] = [];
    const locodeUploadBodies: unknown[] = [];
    const locodeFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/apis/locode/file/upload/whole?')) {
        expect(url).toContain('applicationId=demo-app');
        expect(url).toContain('libraryId=demo-app');
        expect(url).toContain('folderPath=agent-runtime');
        locodeUploadBodies.push(init?.body);
        return jsonResponse({
          code: 0,
          data: {
            fileId: 'locode-file-1',
            fileName: 'invoice.png',
          },
        });
      }
      throw new Error(`Unexpected locode request: ${url}`);
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', locodeFetch);
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/attachments')) {
        uploadedBodies.push(JSON.parse(String(init?.body)));
        return jsonResponse({
          attachmentId: 'attachment-1',
          fileId: 'locode-file-1',
          name: 'invoice.png',
          extracted: true,
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            title: '报销助手',
            displayMode: 'inline',
            accept: '.jpg,.jpeg,.png,.webp',
            allowUpload: true,
            maxFiles: 10,
            showConversationList: false,
            attachmentDisplay: 'dropzone',
            uploadTitle: '上传发票图片',
            uploadDescription: '支持 JPG、PNG、WEBP，可多张',
          },
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    expect((await screen.findAllByText('上传发票图片')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('支持 JPG、PNG、WEBP，可多张').length).toBeGreaterThan(0);

    const file = new File(['fake png'], 'invoice.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { files: [file] } });

    await waitFor(() => {
      expect(locodeUploadBodies).toHaveLength(1);
      expect(uploadedBodies).toHaveLength(1);
    });
    expect(uploadedBodies[0]).toEqual({ fileId: 'locode-file-1' });
  });

  it('keeps Locode uploaded invoice images visible when runtime recognition fails', async () => {
    const locodeFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/apis/locode/file/upload/whole?')) {
        return jsonResponse({
          code: 0,
          data: {
            fileId: 'locode-file-1',
            fileName: 'invoice.png',
          },
        });
      }
      throw new Error(`Unexpected locode request: ${url}`);
    }) as unknown as typeof fetch;
    vi.stubGlobal('fetch', locodeFetch);
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/agent/runtime/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/api/agent/runtime/sessions/session-1/attachments')) {
        expect(JSON.parse(String(init?.body))).toEqual({ fileId: 'locode-file-1' });
        return jsonResponse({
          attachmentId: 'attachment-1',
          fileId: 'locode-file-1',
          name: 'invoice.png',
          extracted: false,
          error: '发票图片识别失败：Model request failed (http_404): 404',
        });
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const schema: PageSchema = {
      id: 'agent-page',
      body: [
        {
          component: 'AgentBubble',
          props: {
            agentProfileId: 'support-agent',
            title: '报销助手',
            displayMode: 'inline',
            accept: '.jpg,.jpeg,.png,.webp',
            allowUpload: true,
            showConversationList: false,
            uploadTitle: '上传发票图片',
            uploadDescription: '支持 JPG、PNG、WEBP，可多张',
          },
        },
      ],
    };

    render(
      <BrowserRouter>
        <RuntimePageView
          schema={schema}
          fetcher={fetcher}
          agentRuntimeFetcher={fetcher}
          gatewayExecutor={vi.fn()}
          applicationId="demo-app"
        />
      </BrowserRouter>,
    );

    const file = new File(['fake png'], 'invoice.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { files: [file] } });

    expect(
      await screen.findByText('发票图片识别失败：Model request failed (http_404): 404'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('invoice.png')).toBeInTheDocument();
  });
});

it('reserves attachment slots across pending uploads and omits attachments when disabled', async () => {
  let resolveSession!: (response: Response) => void;
  const session = new Promise<Response>((resolve) => {
    resolveSession = resolve;
  });
  let fileCount = 0;
  let attachmentCount = 0;
  const sent: unknown[] = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/agent/runtime/sessions')) return session;
    if (url.includes('/file/upload/whole?'))
      return jsonResponse({ code: 0, data: { fileId: `file-${++fileCount}` } });
    if (url.endsWith('/attachments'))
      return jsonResponse({ attachmentId: `attachment-${++attachmentCount}` });
    if (url.endsWith('/messages/stream')) {
      sent.push(JSON.parse(String(init?.body)));
      return new Response('event: message_done\ndata: {"messageId":"done"}\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetcher);
  const { rerender } = render(
    <AgentBubble agentProfileId="support" displayMode="inline" maxFiles={2} />,
  );
  const choose = (name: string) =>
    fireEvent.change(screen.getByLabelText('选择聊天附件'), {
      target: { files: [new File(['text'], name, { type: 'text/plain' })] },
    });
  choose('first.txt');
  choose('second.txt');
  choose('third.txt');
  expect(screen.getByRole('alert')).toHaveTextContent('最多添加 2 个附件');
  expect(fetcher.mock.calls.filter(([url]) => String(url).endsWith('/sessions'))).toHaveLength(1);
  await act(async () => resolveSession(jsonResponse({ sessionId: 'session-1' })));
  await waitFor(() =>
    expect(screen.getAllByRole('link', { name: '已添加 · 查看文件' })).toHaveLength(2),
  );
  expect(fileCount).toBe(2);
  rerender(
    <AgentBubble agentProfileId="support" displayMode="inline" maxFiles={2} allowUpload={false} />,
  );
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'hello' } });
  fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', code: 'Enter' });
  await waitFor(() => expect(sent).toEqual([{ message: 'hello' }]));
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}
