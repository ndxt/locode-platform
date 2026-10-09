import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PanelProps } from '../../../../packages/im/src/types';
import { MembersModal } from '../../../../packages/editor-plugins/im/src/pc/Modal';

const mocks = vi.hoisted(() => ({
  panel: vi.fn(),
  refreshConversations: vi.fn(),
  connection: {
    enabled: false,
    connected: false,
    conversations: [
      {
        conversationType: 'C',
        targetId: 'dev',
        targetName: '项目开发人员',
        lastMsgContent: '私聊历史',
        lastMsgTime: '2026-10-09T09:10:00Z',
        unreadCount: 2,
      },
      {
        conversationType: 'G',
        targetId: 'group-G',
        targetName: '项目讨论群',
        lastMsgContent: '群聊历史',
        lastMsgTime: '2026-10-09T09:00:00Z',
      },
    ],
    refreshConversations: () => mocks.refreshConversations(),
  },
}));

vi.mock('../../../../packages/im/src/core/connection-provider', () => ({
  useOptionalConnection: () => mocks.connection,
  useConnection: () => mocks.connection,
}));
vi.mock('../../../../packages/im/src/pc/Panel', () => ({
  Panel: (props: PanelProps) => {
    mocks.panel(props);
    return <div data-testid="shared-chat-panel">{props.activeTarget?.title}</div>;
  },
}));

beforeEach(async () => {
  vi.clearAllMocks();
  await changeLanguage('zh-CN');
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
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
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value: vi.fn(),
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
  vi.restoreAllMocks();
  await changeLanguage('zh-CN');
});

const members = [
  { userCode: 'manager', userName: '项目管理员', roleCode: 'manager' },
  { userCode: 'dev', userName: '项目开发人员', roleCode: 'developer' },
];
const groupNames = { W: '项目工作组', U: '部门组织群', G: '项目讨论群' };

async function mount(project: string) {
  const execute = vi.fn(async (id: string) => {
    if (id === 'locode.projectMembers.list') return members;
    if (id === 'locode.admin.user.list')
      return [...members, { userCode: 'new', userName: '待添加成员' }];
    return undefined;
  });
  const request = vi.fn(async (path: string, options?: { query?: Record<string, unknown> }) => {
    if (path === '/im/group/my') {
      const groupType = options?.query?.groupType as keyof typeof groupNames;
      return [
        {
          groupId: `group-${groupType}`,
          groupName: groupNames[groupType],
          groupType,
          topUnit: `tenant-${project}`,
          creator: 'manager',
        },
      ];
    }
    throw new Error(`Unexpected backend request: ${path}`);
  });
  render(
    <AntApp>
      <MembersModal
        open
        onClose={vi.fn()}
        applicationId={project}
        projectName="用户项目"
        pluginContext={{
          commands: { execute },
          backend: { request, topUnit: `tenant-${project}`, userCode: 'manager' },
        }}
      />
    </AntApp>,
  );
  await screen.findByRole('navigation', { name: '聊天目录' });
  return { execute, request };
}

function panelProps() {
  return mocks.panel.mock.calls.at(-1)![0] as PanelProps;
}

describe('editor IM shared workspace integration', () => {
  it('retains all five directories and selects exact private/group history targets', async () => {
    await mount('workspace-history');
    const rail = screen.getByRole('navigation', { name: '聊天目录' });
    expect(within(rail).getAllByRole('button')).toHaveLength(5);
    for (const name of ['历史消息', '组员', '群聊', '工作组', '机构/组织'])
      expect(within(rail).getByRole('button', { name })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '打开与项目开发人员的会话' }));
    expect(panelProps()).toMatchObject({
      applicationId: 'workspace-history',
      topUnit: 'tenant-workspace-history',
      currentUserCode: 'manager',
      activeTarget: { type: 'private', id: 'dev', title: '项目开发人员' },
      visible: true,
    });
    fireEvent.click(screen.getByRole('button', { name: '打开与项目讨论群的会话' }));
    expect(panelProps().activeTarget).toEqual({
      type: 'group',
      id: 'group-G',
      title: '项目讨论群',
    });
    fireEvent.click(screen.getByRole('button', { name: '刷新会话' }));
    expect(mocks.refreshConversations).toHaveBeenCalled();
    expect(panelProps().onGroupMemberSelect).toEqual(expect.any(Function));
    expect(panelProps().onGroupMemberRemove).toEqual(expect.any(Function));
    expect(panelProps().onGroupUpdated).toEqual(expect.any(Function));
  });

  it('keeps project member commands and refreshes each group directory with its original type', async () => {
    const { execute, request } = await mount('workspace-directories');
    execute.mockClear();
    request.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '组员' }));
    await screen.findByText('项目开发人员');
    expect(execute).toHaveBeenCalledWith('locode.projectMembers.list', {
      applicationId: 'workspace-directories',
    });
    fireEvent.click(screen.getByText('项目开发人员'));
    expect(panelProps().activeTarget).toMatchObject({ type: 'private', id: 'dev' });

    for (const [name, groupType] of [
      ['工作组', 'W'],
      ['机构/组织', 'U'],
      ['群聊', 'G'],
    ] as const) {
      request.mockClear();
      fireEvent.click(screen.getByRole('button', { name }));
      await screen.findByText(groupNames[groupType]);
      expect(request).toHaveBeenCalledExactlyOnceWith('/im/group/my', {
        query: { topUnit: 'tenant-workspace-directories', groupType },
      });
      fireEvent.click(screen.getByText(groupNames[groupType]));
      expect(panelProps().activeTarget).toMatchObject({ type: 'group', id: `group-${groupType}` });
    }
  });

  it('preserves project member and group management dialogs with command-based member creation', async () => {
    const { execute } = await mount('workspace-management');
    fireEvent.click(screen.getByRole('button', { name: '组员' }));
    await screen.findByText('项目开发人员');
    const memberHeader = screen.getByPlaceholderText('搜索成员').closest('.members__pane-header')!;
    const addButton = memberHeader.querySelector('.lucide-user-plus')!.closest('button')!;
    fireEvent.click(addButton);
    const addDialog = await screen.findByRole('dialog', { name: '添加成员' });
    fireEvent.mouseDown(within(addDialog).getByRole('combobox'));
    fireEvent.click(await screen.findByText('待添加成员 (new)'));
    const saveMember = within(addDialog).getByRole('button', { name: 'OK' });
    await waitFor(() => expect(saveMember).toBeEnabled());
    fireEvent.click(saveMember);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith('locode.projectMembers.add', {
        applicationId: 'workspace-management',
        userCode: 'new',
        roleCode: 'developer',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '添加成员' })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: '群聊' }));
    await screen.findByText('项目讨论群');
    const groupHeader = screen.getByPlaceholderText('搜索群聊').closest('.members__pane-header')!;
    fireEvent.click(groupHeader.querySelector('.lucide-message-circle-plus')!.closest('button')!);
    const groupDialog = await screen.findByRole('dialog', { name: '创建群聊' });
    expect(within(groupDialog).getByRole('textbox', { name: '群名称' })).toBeInTheDocument();
    expect(within(groupDialog).getByRole('combobox', { name: '群成员' })).toBeInTheDocument();
    expect(document.querySelector('.members__group-item .members__remove-button')).toBeTruthy();
    expect(
      document.querySelector('.members__group-item .members__remove-button')?.closest('button'),
    ).toBeTruthy();
  });
});
