import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { changeLanguage } from '@shenbi/i18n';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatDirectory, ChatWorkspace } from './ChatWorkspace';
import type { ChatDirectoryItem, ChatDirectoryProps } from '../types';

const mocks = vi.hoisted(() => ({ panel: vi.fn() }));
vi.mock('./Panel', () => ({
  Panel: (props: unknown) => {
    const [draft, setDraft] = React.useState('');
    mocks.panel(props);
    return (
      <div data-testid="shared-chat-panel">
        <input
          aria-label="未发送草稿"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </div>
    );
  },
}));

beforeEach(async () => {
  await changeLanguage('zh-CN');
  vi.clearAllMocks();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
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
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

const items: ChatDirectoryItem[] = [
  {
    key: 'private:alice',
    target: { type: 'private', id: 'alice', title: 'Alice' },
    title: 'Alice',
    description: '用户消息',
    unreadCount: 3,
  },
  {
    key: 'group:alice',
    target: { type: 'group', id: 'alice', title: '讨论组' },
    title: '讨论组',
    description: '群消息',
  },
];
const directoryProps = (): ChatDirectoryProps => ({
  title: '历史消息',
  items,
  search: '',
  onSearchChange: vi.fn(),
  onRefresh: vi.fn(),
  emptyText: '没有会话',
  onSelect: vi.fn(),
});

describe('shared chat workspace', () => {
  it('preserves a conversation draft for the same host key and clears it for another target', () => {
    const workspace = (panelKey: string, title = 'Alice') => (
      <ChatWorkspace
        view="recent-chats"
        onViewChange={vi.fn()}
        directory={<span>目录</span>}
        panelKey={panelKey}
        panelProps={{
          members: [],
          groups: [],
          activeTarget: { type: 'private', id: panelKey, title },
        }}
      />
    );
    const view = render(workspace('private:alice'));
    fireEvent.change(screen.getByRole('textbox', { name: '未发送草稿' }), {
      target: { value: '尚未发送给 Alice' },
    });
    view.rerender(workspace('private:alice', 'Alice 新名称'));
    expect((screen.getByRole('textbox', { name: '未发送草稿' }) as HTMLInputElement).value).toBe(
      '尚未发送给 Alice',
    );
    view.rerender(workspace('private:bob', 'Bob'));
    expect((screen.getByRole('textbox', { name: '未发送草稿' }) as HTMLInputElement).value).toBe(
      '',
    );
  });

  it('uses one controlled directory rail and passes host capabilities to the shared panel', () => {
    const onViewChange = vi.fn();
    const panelProps = {
      applicationId: 'app',
      topUnit: 'tenant',
      currentUserCode: 'me',
      members: [],
      groups: [],
      autoSelectProjectGroup: false,
      allowGroupManagement: false,
    };
    render(
      <ChatWorkspace
        view="members"
        onViewChange={onViewChange}
        memberLabel="项目组员"
        directory={<span>当前目录</span>}
        panelProps={panelProps}
      />,
    );
    expect(screen.getByRole('navigation', { name: '聊天目录' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '项目组员' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: '工作组' }));
    expect(onViewChange).toHaveBeenCalledWith('work-groups');
    expect(screen.getByRole('button', { name: '项目组员' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: '机构/组织' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '群聊' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '历史消息' })).toBeTruthy();
    expect(mocks.panel).toHaveBeenCalledWith(panelProps);
  });

  it('updates navigation labels without changing the active directory or requesting a selection', async () => {
    const onViewChange = vi.fn();
    render(
      <ChatWorkspace
        view="recent-chats"
        onViewChange={onViewChange}
        directory={<span>目录数据</span>}
        panelProps={{ members: [], groups: [] }}
      />,
    );
    await changeLanguage('en-US');
    expect(
      (await screen.findByRole('button', { name: 'History' })).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByRole('button', { name: 'Contacts' })).toBeTruthy();
    expect(onViewChange).not.toHaveBeenCalled();
  });
});

describe('shared chat directory', () => {
  it('selects the exact conversation and distinguishes private and group targets with the same id', () => {
    const props = directoryProps();
    render(<ChatDirectory {...props} activeTarget={items[1]!.target} />);
    expect(
      screen.getByRole('button', { name: '打开与Alice的会话' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(
      screen.getByRole('button', { name: '打开与讨论组的会话' }).getAttribute('aria-pressed'),
    ).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '打开与Alice的会话' }));
    expect(props.onSelect).toHaveBeenCalledWith(items[0]!.target);
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('retains all host rows in their supplied order during a refresh or error', () => {
    const manyItems = Array.from({ length: 50 }, (_, index) => ({
      key: String(index),
      target: { type: 'private' as const, id: String(index), title: `用户 ${index}` },
      title: `用户 ${index}`,
    }));
    const props = directoryProps();
    render(<ChatDirectory {...props} items={manyItems} loading error="刷新失败" />);
    const rows = screen.getAllByRole('button', { name: /打开与用户/ });
    expect(rows).toHaveLength(50);
    expect(rows[0]!.getAttribute('aria-label')).toBe('打开与用户 0的会话');
    expect(rows[49]!.getAttribute('aria-label')).toBe('打开与用户 49的会话');
    expect(screen.getByText('刷新失败')).toBeTruthy();
    expect(rows[0]!.closest('[aria-busy]')?.getAttribute('aria-busy')).toBe('true');
  });

  it('delegates search and refresh while leaving directory actions separate from conversation selection', () => {
    const props = directoryProps();
    const onAction = vi.fn();
    const withAction = { ...items[0]!, trailing: <button onClick={onAction}>独立操作</button> };
    render(
      <ChatDirectory
        {...props}
        items={[withAction]}
        actions={<button onClick={onAction}>添加成员</button>}
      />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: '搜索联系人或群组' }), {
      target: { value: 'Alice' },
    });
    expect(props.onSearchChange).toHaveBeenCalledWith('Alice');
    fireEvent.click(screen.getByRole('button', { name: '刷新会话' }));
    expect(props.onRefresh).toHaveBeenCalledOnce();
    const trailing = screen.getByRole('button', { name: '独立操作' });
    expect(trailing.parentElement?.closest('button')).toBeNull();
    fireEvent.click(trailing);
    fireEvent.click(screen.getByRole('button', { name: '添加成员' }));
    expect(onAction).toHaveBeenCalledTimes(2);
    expect(props.onSelect).not.toHaveBeenCalled();
  });

  it('shows the host empty state after loading completes', () => {
    const props = directoryProps();
    const view = render(<ChatDirectory {...props} items={[]} loading />);
    expect(screen.queryByText('没有会话')).toBeNull();
    view.rerender(<ChatDirectory {...props} items={[]} />);
    expect(screen.getByText('没有会话')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /打开与/ })).toBeNull();
  });
});
