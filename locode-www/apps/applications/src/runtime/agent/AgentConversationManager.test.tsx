import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AgentConversationManager } from './AgentConversationManager';
import { createAgentRuntimeClient } from './agent-runtime-client';
import { changeLanguage } from '@shenbi/i18n';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as typeof ResizeObserver;

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});

it('requires explicit confirmation and sends both observed versions without reading history or submitting business', async () => {
  const deleted = vi.fn();
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input);
    if (url.includes('/sessions?'))
      return Response.json({ sessions: [{ sessionId: 'old', title: '旧事项' }] });
    if (url.endsWith('/summary'))
      return Response.json({
        sessionId: 'old',
        title: '旧事项',
        revision: 'r1',
        formRevision: 'f1',
        canDelete: true,
      });
    expect(init?.method).toBe('DELETE');
    expect(JSON.parse(String(init?.body))).toEqual({ revision: 'r1', discardFormRevision: 'f1' });
    return Response.json({ ok: true });
  });
  render(
    <AgentConversationManager
      client={createAgentRuntimeClient({ fetcher })}
      applicationId="app"
      onClose={vi.fn()}
      onDeleted={deleted}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: '旧事项' }));
  fireEvent.click(await screen.findByRole('button', { name: '删除会话记录' }));
  expect(fetcher.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(false);
  fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));
  await waitFor(() => expect(deleted).toHaveBeenCalledExactlyOnceWith('old'));
  expect(fetcher.mock.calls).toHaveLength(3);
});

it('retains records after a revision conflict and requires reinspection rather than automatic deletion retry', async () => {
  let attempts = 0;
  const deleted = vi.fn();
  const fetcher = vi.fn<typeof fetch>(async (input, init) => {
    if (String(input).includes('/sessions?'))
      return Response.json({ sessions: [{ sessionId: 's', title: '待清理事项' }] });
    if (String(input).endsWith('/summary'))
      return Response.json({ sessionId: 's', title: '待清理事项', revision: 'r', canDelete: true });
    expect(init?.method).toBe('DELETE');
    attempts++;
    return Response.json({ error: 'Conversation changed' }, { status: 409 });
  });
  render(
    <AgentConversationManager
      client={createAgentRuntimeClient({ fetcher })}
      applicationId="app"
      onClose={vi.fn()}
      onDeleted={deleted}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: '待清理事项' }));
  fireEvent.click(await screen.findByRole('button', { name: '删除会话记录' }));
  fireEvent.click(await screen.findByRole('button', { name: '确认删除' }));
  await screen.findByText('会话已变化或正在执行，请重新读取后确认；本次未删除。');
  expect(screen.queryByRole('button', { name: '删除会话记录' })).not.toBeInTheDocument();
  expect(deleted).not.toHaveBeenCalled();
  expect(attempts).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: '待清理事项' }));
  await screen.findByRole('button', { name: '删除会话记录' });
  expect(attempts).toBe(1);
});

it.each(['unknown', 'busy'] as const)('does not offer deletion for %s outcomes', async (reason) => {
  const fetcher = vi.fn<typeof fetch>(async (input) =>
    String(input).includes('/sessions?')
      ? Response.json({ sessions: [{ sessionId: 's', title: '待清理事项' }] })
      : Response.json({
          sessionId: 's',
          title: '待清理事项',
          revision: 'r',
          canDelete: false,
          reason,
        }),
  );
  render(
    <AgentConversationManager
      client={createAgentRuntimeClient({ fetcher })}
      applicationId="app"
      onClose={vi.fn()}
      onDeleted={vi.fn()}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: '待清理事项' }));
  await screen.findByRole('alert');
  expect(screen.queryByRole('button', { name: '删除会话记录' })).not.toBeInTheDocument();
  expect(fetcher.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true);
});

it('loads more metadata explicitly and retains earlier rows when a page fails', async () => {
  let fail = true;
  const fetcher = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    expect(url).toContain('/sessions?');
    if (!url.includes('cursor='))
      return Response.json({
        sessions: [{ sessionId: 'a', title: '较新会话' }],
        nextCursor: 'next',
      });
    if (fail) return Response.json({ error: 'unavailable' }, { status: 503 });
    return Response.json({ sessions: [{ sessionId: 'b', title: '较早会话' }] });
  });
  render(
    <AgentConversationManager
      client={createAgentRuntimeClient({ fetcher })}
      applicationId="app"
      onClose={vi.fn()}
      onDeleted={vi.fn()}
    />,
  );
  fireEvent.click(await screen.findByRole('button', { name: '加载更多会话' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: '较新会话' })).toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole('button', { name: '加载更多会话' }));
  await screen.findByRole('button', { name: '较早会话' });
  expect(screen.getByRole('button', { name: '较新会话' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '加载更多会话' })).not.toBeInTheDocument();
});
