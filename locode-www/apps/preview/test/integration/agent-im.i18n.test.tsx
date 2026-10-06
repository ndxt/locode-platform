import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntdApp } from 'antd';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { DebugEventDrawer } from '../../../../vendor/claude-lib/packages/web-ui/src/chat/DebugEventDrawer';
import { InstructionsSidebarView } from '../../../../vendor/claude-lib/packages/web-ui/src/workspace/InstructionsSidebar';
import { MobileAgentPairingControl } from '../../../../vendor/claude-lib/packages/locode-bridge/src/MobileAgentPairingControl';
import { CLAUDE_AGENT_DESCRIPTOR } from '../../../../packages/agent-runtime/src/index';
import { createImPlugin } from '../../../../packages/editor-plugins/im/src/plugin';
import { MembersModal } from '../../../../packages/editor-plugins/im/src/pc/Modal';
import { ConnectionProvider } from '../../../../packages/im/src/core/connection-provider';

beforeEach(() => {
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
  vi.unstubAllGlobals();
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
it('refreshes pairing status without creating a pairing or changing the session snapshot', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const snapshot = {
    projectId: 'project',
    sessionId: 'session',
    sessionTitle: '用户会话',
    running: false,
    canSend: false,
    items: [],
  };
  const raw = JSON.stringify(snapshot);
  render(
    <MobileAgentPairingControl
      projectId="project"
      sessionTitle="用户会话"
      snapshot={snapshot}
      onRemoteSendText={vi.fn()}
      onRemoteStopRun={vi.fn()}
      onRemoteResolvePermission={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByTitle('手机接入'));
  const dialog = screen.getByRole('dialog', { name: '手机接入' });
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByRole('dialog', { name: 'Mobile connection' })).toBe(dialog);
  expect(screen.getByText('Waiting for a session and login')).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  expect(JSON.stringify(snapshot)).toBe(raw);
});
it('updates the real editor IM directory while preserving its search and member requests', async () => {
  const execute = vi.fn(async (id: string) =>
    id === 'locode.projectMembers.list' ? [{ userCode: 'other', userName: '用户原名' }] : [],
  );
  const context = { commands: { execute } };
  const plugin = createImPlugin({ commands: { executeAppCommand: vi.fn() } });
  const activity = plugin.contributes!.activityBarItems![0]!;
  render(
    <AntdApp>
      <ConnectionProvider enabled={false}>
        <MembersModal
          open
          onClose={vi.fn()}
          pluginContext={context}
          applicationId="project-i18n"
          projectName="用户项目"
        />
      </ConnectionProvider>
    </AntdApp>,
  );
  await screen.findByText('历史消息');
  fireEvent.click(screen.getByRole('button', { name: '组员' }));
  const search = await screen.findByPlaceholderText('搜索成员');
  fireEvent.change(search, { target: { value: '用户' } });
  await waitFor(() => expect(screen.getByText('用户原名')).toBeInTheDocument());
  const calls = execute.mock.calls.length;
  await act(async () => {
    await changeLanguage('en-US');
  });
  expect(screen.getByPlaceholderText('Search members')).toBe(search);
  expect(search).toHaveValue('用户');
  expect(screen.getByText('用户原名')).toBeInTheDocument();
  expect(execute).toHaveBeenCalledTimes(calls);
  expect(activity.label).toBe('Team chat');
});
