import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AgentBubble } from './AgentBubble';
import { AgentRuntimeContext } from './agent-runtime-context';
import { CapabilityStore } from './capability-store';
import type { AgentRuntimeForm } from './agent-runtime-client';
import { createLocalChatHistory } from './local-chat-history';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as typeof ResizeObserver;
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
});

it('restores eligible chat on the original device, sends bounded text only, and reopens a synced card on an empty device', async () => {
  const scope = { applicationId: 'app', topUnit: 'tenant', userCode: 'u', loginEpoch: '1' };
  const localDevice = new IDBFactory();
  vi.stubGlobal('indexedDB', localDevice);
  let offline = false;
  let card = false;
  const requests: Record<string, unknown>[] = [];
  const session = {
    sessionId: 'same',
    profileId: 'p',
    title: 'Profile',
    capabilityMode: 'dynamic',
  };
  const form: AgentRuntimeForm = {
    formId: 'f',
    revision: 'r',
    optApiId: 'op',
    definitionDigest: 'a'.repeat(64),
    title: 'Synced operation',
    inputSchema: { type: 'object', properties: { label: { type: 'string', title: 'Label' } } },
    values: { label: 'Already entered' },
    expiresAt: new Date(Date.now() + 600000).toISOString(),
    executionEnabled: true,
  };
  const fetcher = vi.fn<typeof fetch>(async (path, init) => {
    const url = String(path);
    if (offline) throw new TypeError('Network unavailable');
    if (url.includes('/model/options'))
      return Response.json({
        defaultModel: 'm',
        defaultProvider: 'v',
        providers: [{ provider: 'v', models: ['m'] }],
      });
    if (url.includes('/profiles/')) return Response.json({ model: 'm', modelProvider: 'v' });
    if (url.includes('/sessions?')) {
      const applicationWide =
        new URL(url, 'https://local.invalid').searchParams.get('profileId') === '';
      return Response.json({
        sessions: applicationWide
          ? [session, { sessionId: 'other', profileId: 'other-profile', title: 'Other assistant' }]
          : [session],
      });
    }
    if (url.endsWith('/sessions/same'))
      return Response.json({
        session: card
          ? { ...session, formReference: { formId: form.formId, revision: form.revision } }
          : session,
        busy: false,
        messages: [],
      });
    if (url.endsWith('/sessions/same/form')) {
      if (init?.method === 'PUT') {
        const saved = JSON.parse(String(init.body));
        expect(saved.revision).toBe(form.revision);
        form.values = saved.values;
        form.revision = 'r2';
      }
      return Response.json({ form });
    }
    if (url.endsWith('/form/submit')) {
      expect(JSON.parse(String(init?.body))).toEqual({ revision: 'r2' });
      expect(form.values).toEqual({ label: 'User reviewed' });
      form.execution = { status: 'received', result: { code: 0, message: 'Receipt 42' } };
      return Response.json({ form });
    }
    if (url.endsWith('/messages/stream')) {
      requests.push(JSON.parse(String(init?.body)));
      const n = requests.length;
      const events = [
        ['message_start', { userMessageId: 'user' + n, assistantMessageId: 'answer' + n }],
        ...(n === 2
          ? [['source', { id: 'private', snippet: 'sensitive attachment excerpt' }]]
          : []),
        ['message_delta', { text: n === 1 ? 'Device answer' : 'Transient material answer' }],
        ['message_done', { messageId: 'answer' + n, localHistoryEligible: n === 1 }],
      ];
      return new Response(
        events
          .map(([type, data]) => 'event: ' + type + '\ndata: ' + JSON.stringify(data) + '\n\n')
          .join(''),
      );
    }
    throw new Error('Unexpected ' + url);
  });
  const mount = () => {
    const store = new CapabilityStore(scope, fetcher);
    return render(
      <AgentRuntimeContext.Provider
        value={{ fetcher, capabilityStore: store, applicationId: 'app' }}
      >
        <AgentBubble
          agentProfileId="p"
          displayMode="inline"
          width={900}
          allowUpload={false}
          showConversationList
          conversationListCollapsible={false}
        />
      </AgentRuntimeContext.Provider>,
    );
  };
  const history = createLocalChatHistory(scope, 'p')!;
  const first = mount();
  await screen.findByText(/本机没有保存/);
  async function send(message: string) {
    const box = screen.getByRole('textbox');
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.change(box, { target: { value: message } });
    fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
  }
  await send('Local question');
  await waitFor(async () =>
    expect((await history.read('same')).map((line) => line.id)).toEqual(['user1', 'answer1']),
  );
  await send('Read this attachment');
  await screen.findByText('Transient material answer');
  expect(requests[1]?.localHistory).toEqual([
    { role: 'user', content: 'Local question' },
    { role: 'assistant', content: 'Device answer' },
  ]);
  first.unmount();
  const restored = mount();
  await screen.findByText('Device answer');
  expect(screen.queryByText('Transient material answer')).not.toBeInTheDocument();
  expect(screen.queryByText('Read this attachment')).not.toBeInTheDocument();
  restored.unmount();
  offline = true;
  const disconnected = mount();
  await screen.findByText(/当前显示本机/);
  expect(screen.getByText('Device answer')).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toBeDisabled();
  disconnected.unmount();
  offline = false;
  card = true;
  vi.stubGlobal('indexedDB', new IDBFactory());
  const otherDevice = mount();
  await screen.findByText('Already entered');
  expect(screen.queryByText('Device answer')).not.toBeInTheDocument();
  expect(requests.length).toBe(2);
  const writes = () => fetcher.mock.calls.filter(([url]) => String(url).endsWith('/submit'));
  expect(writes()).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '修改Label' }));
  fireEvent.change(screen.getByLabelText('label'), { target: { value: 'User reviewed' } });
  const submit = screen.getByRole('button', { name: /提\s*交/ });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  await screen.findByText('Receipt 42');
  expect(writes()).toHaveLength(1);
  otherDevice.unmount();
  vi.stubGlobal('indexedDB', localDevice);
  await createLocalChatHistory(scope, 'other-profile')!.saveTurn(
    'other',
    { id: 'q', role: 'user', content: 'Private other assistant title', createdAt: 1 },
    { id: 'a', role: 'assistant', content: 'Other answer', createdAt: 2 },
  );
  mount();
  await screen.findByText('Receipt 42');
  expect(screen.getByText('Device answer')).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByRole('combobox', { name: '筛选办理事项' }));
  fireEvent.click(await screen.findByText('管理会话'));
  expect(await screen.findByRole('button', { name: 'Other assistant' })).toBeInTheDocument();
  expect(screen.queryByText('Private other assistant title')).not.toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: '清除本机文字' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '清除本机文字' }));
  fireEvent.click(await screen.findByRole('button', { name: '确认清除本机文字' }));
  await screen.findByText('本机问答文字已清除。');
  expect(await history.read('same')).toEqual([]);
  expect(screen.getByText('Receipt 42')).toBeInTheDocument();
  expect(writes()).toHaveLength(1);
  expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
}, 25000);

it.each(['http', 'envelope'])(
  'hides an already visible local conversation on %s denial, even if the next retry is offline',
  async (kind) => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const scope = { applicationId: 'app', topUnit: 'tenant', userCode: 'u', loginEpoch: '1' };
    const history = createLocalChatHistory(scope, 'p')!;
    await history.saveTurn(
      's',
      { id: 'q', role: 'user', content: 'Private title', createdAt: 1 },
      { id: 'a', role: 'assistant', content: 'Private answer', createdAt: 2 },
    );
    const session = { sessionId: 's', profileId: 'p', title: 'Profile' };
    let mode: 'malformed' | 'allowed' | 'denied' | 'offline' = 'malformed';
    const fetcher = vi.fn<typeof fetch>(async (path) => {
      const url = String(path);
      if (url.includes('/sessions')) {
        if (mode === 'offline') throw new TypeError('Network unavailable');
        if (mode === 'malformed') return Response.json({ unexpected: true });
        if (mode === 'denied')
          return kind === 'http'
            ? Response.json({ error: 'Access revoked' }, { status: 403 })
            : Response.json({ code: 403, message: 'Access revoked' });
        if (url.includes('/sessions?')) return Response.json({ sessions: [session] });
        return Response.json({ session, messages: [], busy: false });
      }
      if (url.includes('/model/options'))
        return Response.json({
          defaultModel: 'm',
          defaultProvider: 'v',
          providers: [{ provider: 'v', models: ['m'] }],
        });
      return Response.json({ model: 'm', modelProvider: 'v' });
    });
    render(
      <AgentRuntimeContext.Provider
        value={{
          fetcher,
          applicationId: 'app',
          capabilityStore: new CapabilityStore(scope, fetcher),
        }}
      >
        <AgentBubble
          agentProfileId="p"
          displayMode="inline"
          width={900}
          showConversationList
          conversationListCollapsible={false}
        />
      </AgentRuntimeContext.Provider>,
    );
    const retry = await screen.findByRole('button', { name: '重新读取' });
    expect(screen.queryByText(/当前显示本机/)).not.toBeInTheDocument();
    expect(screen.queryByText('Private answer')).not.toBeInTheDocument();
    mode = 'allowed';
    fireEvent.click(retry);
    await screen.findByText('Private answer');
    mode = 'denied';
    fireEvent.click(screen.getByRole('button', { name: '刷新事项' }));
    await screen.findByText('Access revoked');
    expect(screen.queryByText('Private title')).not.toBeInTheDocument();
    expect(screen.queryByText('Private answer')).not.toBeInTheDocument();
    mode = 'offline';
    fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
    await screen.findByText('Network unavailable');
    expect(screen.queryByText(/当前显示本机/)).not.toBeInTheDocument();
    expect(screen.queryByText('Private answer')).not.toBeInTheDocument();
    mode = 'allowed';
    fireEvent.click(screen.getByRole('button', { name: '重新读取' }));
    await screen.findByText('Private answer');
  },
);
