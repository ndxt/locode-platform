import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { DebugEventDrawer } from '../../../../vendor/claude-lib/packages/web-ui/src/chat/DebugEventDrawer';
import { InstructionsSidebarView } from '../../../../vendor/claude-lib/packages/web-ui/src/workspace/InstructionsSidebar';
import { CLAUDE_AGENT_DESCRIPTOR } from '../../../../packages/agent-runtime/src/index';
import { createImPlugin } from '../../../../packages/editor-plugins/im/src/plugin';
import { ChatWindow } from '@shenbi/im/runtime-chat';
import { ConnectionProvider } from '@shenbi/im/connection';
import type { BackendRequest } from '@shenbi/im';

vi.mock('../../../../packages/im/src/core/stomp-client', () => ({
  StompClient: class {
    addListener = () => () => {};
    connect = async () => {};
    disconnect = () => {};
  },
}));

beforeEach(() => {
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
Object.defineProperty(HTMLElement.prototype, 'scrollTo', { writable: true, value: vi.fn() });
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  }),
});
it('preserves the agent debug query and raw event object while refreshing fixed chrome', async () => {
  const debug = {
    openToken: 0,
    level: 'metadata' as const,
    consoleMirror: false,
    runs: [],
    events: [],
  };
  const raw = JSON.stringify(debug);
  const onLevelChange = vi.fn();
  render(
    <DebugEventDrawer
      events={[]}
      debug={debug}
      open
      onClose={vi.fn()}
      onLevelChange={onLevelChange}
      onConsoleMirrorChange={vi.fn()}
      onTraceSelect={vi.fn()}
      onExport={vi.fn()}
      onClear={vi.fn()}
    />,
  );
  const search = screen.getByPlaceholderText('搜索事件、错误码、工具或请求 ID');
  fireEvent.change(search, { target: { value: '用户原始诊断' } });
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByRole('dialog', { name: 'Agent debug' })).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Search events, error codes, tools, or request IDs')).toBe(
    search,
  );
  expect(search).toHaveValue('用户原始诊断');
  expect(JSON.stringify(debug)).toBe(raw);
  expect(onLevelChange).not.toHaveBeenCalled();
});
it('keeps authored instruction content and callbacks untouched when labels refresh', async () => {
  const onChange = vi.fn();
  const onSave = vi.fn();
  render(
    <InstructionsSidebarView
      content="用户原始规则正文"
      status="dirty"
      onChange={onChange}
      onRefresh={vi.fn()}
      onSave={onSave}
      onOpen={vi.fn()}
    />,
  );
  const editor = screen.getByRole('textbox');
  const descriptor = CLAUDE_AGENT_DESCRIPTOR;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByTitle('Save AGENTS.md')).toBeInTheDocument();
  expect(screen.getByRole('textbox')).toBe(editor);
  expect(editor).toHaveValue('用户原始规则正文');
  expect(onChange).not.toHaveBeenCalled();
  expect(onSave).not.toHaveBeenCalled();
  expect(CLAUDE_AGENT_DESCRIPTOR).toBe(descriptor);
  expect(descriptor.description).toContain('Fully featured');
});
it('updates the shared IM messages directory without resetting search or reloading conversations', async () => {
  vi.stubEnv('VITE_IM_CONNECTION_ENABLED', undefined);
  const request = vi.fn<BackendRequest>(async <T,>(path: string) => {
    if (path === '/im/message/unread/count') return { totalUnreadCount: 0 } as T;
    if (path === '/im/message/conversations')
      return [{ conversationType: 'C', targetId: 'other', targetName: '用户原名' }] as T;
    return [] as T;
  });
  const plugin = createImPlugin({ commands: { executeAppCommand: vi.fn() } });
  const activity = plugin.contributes!.activityBarItems![0]!;
  render(
    <AntdApp>
      <ConnectionProvider request={request} currentUserCode="me">
        <ChatWindow
          open
          onClose={vi.fn()}
          applicationId="project-i18n"
          topUnit="tenant-i18n"
          currentUserCode="me"
          request={request}
        />
      </ConnectionProvider>
    </AntdApp>,
  );
  await screen.findByRole('button', { name: '消息' });
  expect(screen.getByText('IM 即时通讯')).toBeInTheDocument();
  const search = await screen.findByPlaceholderText('搜索联系人或群组');
  fireEvent.change(search, { target: { value: '用户' } });
  await waitFor(() => expect(screen.getByText('用户原名')).toBeInTheDocument());
  const calls = request.mock.calls.length;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByPlaceholderText('Search contacts or groups')).toBe(search);
  expect(search).toHaveValue('用户');
  expect(screen.getByText('用户原名')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Messages' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Instant Messaging')).toBeInTheDocument();
  expect(request).toHaveBeenCalledTimes(calls);
  expect(activity.label).toBe('Team chat');
});
