import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ConnectionProvider } from '@shenbi/im/connection';
import { ChatWindow } from '@shenbi/im/runtime-chat';
import type { BackendRequest, ChatFocusTarget, Conversation, PanelProps } from '@shenbi/im';

const mocks = vi.hoisted(() => ({ panel: vi.fn() }));
const scrollIntoView = vi.fn();

vi.mock('../../../../packages/im/src/pc/Panel', () => ({
  Panel: (props: PanelProps) => {
    const { activeTarget, onStartGroupFromPrivate } = props;
    mocks.panel(props);
    return (
      <div data-testid="shared-chat-panel">
        {activeTarget?.title}
        {activeTarget?.type === 'private' && onStartGroupFromPrivate && (
          <button onClick={() => onStartGroupFromPrivate(activeTarget)}>发起群聊</button>
        )}
      </div>
    );
  },
}));

vi.mock('../../../../packages/im/src/core/stomp-client', () => ({
  StompClient: class {
    addListener = () => () => {};
    connect = async () => {};
    disconnect = () => {};
  },
}));

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv('VITE_IM_CONNECTION_ENABLED', undefined);
  await changeLanguage('zh-CN');
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: scrollIntoView,
  });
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
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await changeLanguage('zh-CN');
});

const applicationId = 'project-current';
const topUnit = 'project-tenant';
const currentUserCode = 'me';

const projectGroup: ChatFocusTarget = {
  type: 'group',
  id: applicationId,
  title: '当前项目',
  groupType: 'W',
};
const projectGroupTitle = '当前项目-项目群';
const discussionConversation: Conversation = {
  conversationType: 'G',
  targetId: 'discussion',
  targetName: '讨论群聊',
  lastMsgTime: '2026-11-19T02:00:00Z',
};

function mount(
  focusTarget = projectGroup,
  {
    currentUserName,
    includeSelf = true,
    accountOnly = false,
    showWorkGroups = !accountOnly,
    unitAsImGroup = false,
    accountConversations = [discussionConversation],
  }: {
    currentUserName?: string;
    includeSelf?: boolean;
    accountOnly?: boolean;
    showWorkGroups?: boolean;
    unitAsImGroup?: boolean;
    accountConversations?: Conversation[];
  } = {},
) {
  let created = false;
  const request = vi.fn<BackendRequest>(
    async <T,>(path: string, options?: { query?: Record<string, unknown> }) => {
      if (path === '/im/message/unread/count') return { totalUnreadCount: 0 } as T;
      if (path === '/im/message/conversations')
        return [
          ...accountConversations,
          ...(created
            ? [
                {
                  conversationType: 'G',
                  targetId: 'created',
                  targetName: '新协作群',
                  lastMsgContent: '当前用户创建了一个群聊',
                },
              ]
            : []),
        ] as T;
      if (path === '/sys/org/list/unit')
        return {
          objList: [
            { unitCode: 'department', unitName: '研发部', parentUnit: topUnit, topUnit },
            { unitCode: 'engineering', unitName: '工程组', parentUnit: 'department', topUnit },
            { unitCode: 'finance', unitName: '财务部', parentUnit: topUnit, topUnit },
          ],
        } as T;
      if (path === `/sys/org/userUnits/${topUnit}/${currentUserCode}`)
        return [{ unitCode: 'department', userCode: currentUserCode, topUnit }] as T;
      if (path === '/sys/user' && options?.query?.unitCode)
        return {
          objList:
            options.query.unitCode === 'department'
              ? [{ userCode: 'alice', userName: '项目开发人员' }]
              : [{ userCode: 'bob', userName: '项目测试人员' }],
        } as T;
      if (path === '/sys/user')
        return {
          objList: [
            ...(includeSelf ? [{ userCode: currentUserCode, userName: '当前用户' }] : []),
            { userCode: 'alice', userName: '项目开发人员' },
            { userCode: 'bob', userName: '项目测试人员' },
          ],
        } as T;
      if (path === '/im/group') {
        created = true;
        return { groupId: 'created', groupName: '新协作群', creator: currentUserCode } as T;
      }
      if (path === '/im/message/chat/conversation') return undefined as T;
      if (path === '/im/group/unit/department/open')
        return { groupId: 'department', groupName: '研发部', groupType: 'U', topUnit } as T;
      if (path === '/im/group/my') {
        switch (options?.query?.groupType) {
          case 'W':
            return [
              { groupId: 'another-project', groupName: '其他项目-项目群', groupType: 'W', topUnit },
              { groupId: applicationId, groupName: projectGroupTitle, groupType: 'W', topUnit },
              {
                groupId: 'cross-project',
                groupName: '跨租户工作组',
                groupType: 'W',
                topUnit: 'other',
              },
            ] as T;
        }
      }
      throw new Error(`Unexpected backend request: ${path}`);
    },
  );
  const onClose = vi.fn();
  const window = (open: boolean, target: ChatFocusTarget) => (
    <AntApp>
      <ConnectionProvider currentUserCode={currentUserCode} request={request}>
        <ChatWindow
          open={open}
          onClose={onClose}
          focusTarget={target}
          applicationId={accountOnly ? undefined : applicationId}
          topUnit={accountOnly ? undefined : topUnit}
          currentUserCode={currentUserCode}
          currentUserName={currentUserName}
          showWorkGroups={showWorkGroups}
          unitAsImGroup={unitAsImGroup}
          request={request}
        />
      </ConnectionProvider>
    </AntApp>
  );
  const view = render(window(true, focusTarget));
  return {
    request,
    update: (open: boolean, target = focusTarget) => view.rerender(window(open, target)),
  };
}

function panelProps() {
  return mocks.panel.mock.calls.at(-1)![0] as PanelProps;
}

describe('shared IM window hosted by the editor', () => {
  it('opens my work groups across tenants without loading an organization in the specialty center', async () => {
    const { request } = mount(
      { type: 'private', id: 'alice', title: '项目开发人员' },
      { accountOnly: true, showWorkGroups: true },
    );
    const rail = within(await screen.findByRole('navigation', { name: '聊天目录' }));
    expect(rail.getAllByRole('button')).toHaveLength(2);
    expect(rail.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(rail.getByRole('button', { name: '工作组' }));
    expect(
      await screen.findByRole('button', { name: `打开与${projectGroupTitle}的会话` }),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: '打开与跨租户工作组的会话' }));
    expect(panelProps().activeTarget).toMatchObject({ type: 'group', id: 'cross-project' });
    expect(request).toHaveBeenCalledWith('/im/group/my', { query: { groupType: 'W' } });
    expect(request.mock.calls.some(([path]) => path.startsWith('/sys/'))).toBe(false);
  });

  it('focuses a named account outside the first inbox page and reuses its persisted row on refresh', async () => {
    const peer: ChatFocusTarget = { type: 'private', id: 'external', title: '最新申请人' };
    const inbox: Conversation[] = Array.from({ length: 50 }, (_, index) => ({
      conversationType: 'C',
      targetId: 'user-' + index,
    }));
    const { request, update } = mount(peer, { accountOnly: true, accountConversations: inbox });
    const item = { name: '打开与最新申请人的会话' };
    expect(await screen.findByRole('button', item)).toHaveAttribute('aria-pressed', 'true');
    expect(panelProps().activeTarget).toEqual(peer);
    expect(screen.queryByRole('button', { name: '组织/机构' })).toBeNull();
    expect(request.mock.calls.some(([path]) => path === '/sys/user')).toBe(false);
    expect(screen.getByRole('button', { name: '打开与user-0的会话' })).toBeTruthy();

    inbox.unshift({
      conversationType: 'C',
      targetId: peer.id,
      targetName: '历史显示名',
      lastMsgContent: '已有消息',
    });
    update(true, { ...peer });
    await screen.findByText('已有消息');
    expect(screen.getAllByRole('button', item)).toHaveLength(1);
    expect(screen.getByRole('button', item)).toHaveAttribute('aria-pressed', 'true');
    expect(panelProps().activeTarget).toEqual(peer);

    update(true, { ...peer, title: peer.id });
    expect(screen.getByRole('button', { name: '打开与历史显示名的会话' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(panelProps().activeTarget?.title).toBe('历史显示名');
  });

  it('maximizes and restores the window while keeping the selected conversation', async () => {
    mount();
    const dialog = await screen.findByRole('dialog', { name: /IM 即时通讯/ });
    const selectedGroup = await within(dialog).findByRole('button', {
      name: `打开与${projectGroupTitle}的会话`,
    });
    fireEvent.click(within(dialog).getByRole('button', { name: '最大化窗口' }));
    expect(dialog).toHaveClass('application-im-window--maximized');
    expect(selectedGroup).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dialog).getByRole('button', { name: '还原窗口' }));
    expect(dialog).not.toHaveClass('application-im-window--maximized');
    expect(selectedGroup).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the exact project work group, including when reopened after another selection', async () => {
    const { request, update } = mount();
    const dialog = await screen.findByRole('dialog', { name: /IM 即时通讯/ });
    const rail = within(dialog).getByRole('navigation', { name: '聊天目录' });
    expect(within(rail).getAllByRole('button')).toHaveLength(3);
    await screen.findByRole('button', { name: '打开与跨租户工作组的会话' });
    expect(within(rail).getByRole('button', { name: '工作组' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const selectedGroup = await screen.findByRole('button', {
      name: `打开与${projectGroupTitle}的会话`,
    });
    expect(selectedGroup).toHaveAttribute('aria-pressed', 'true');
    expect(scrollIntoView.mock.contexts).toContain(selectedGroup);
    expect(screen.getByRole('button', { name: '打开与其他项目-项目群的会话' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    expect(panelProps()).toMatchObject({
      applicationId,
      topUnit,
      currentUserCode,
      activeTarget: { type: 'group', id: applicationId, title: projectGroupTitle },
      visible: true,
    });
    expect(request).toHaveBeenCalledWith('/im/group/my', { query: { groupType: 'W' } });

    fireEvent.click(screen.getByRole('button', { name: '打开与其他项目-项目群的会话' }));
    expect(panelProps().activeTarget?.id).toBe('another-project');
    update(false);
    update(true);
    const reopened = await screen.findByRole('button', {
      name: `打开与${projectGroupTitle}的会话`,
    });
    expect(reopened).toHaveAttribute('aria-pressed', 'true');
    expect(panelProps().activeTarget?.id).toBe(applicationId);
  });

  it('opens a notification target in Messages without resetting subsequent navigation', async () => {
    const { update } = mount();
    await screen.findByRole('button', { name: `打开与${projectGroupTitle}的会话` });

    update(true, { type: 'group', id: 'department', title: '部门群聊' });
    expect(screen.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
    expect(panelProps().activeTarget).toMatchObject({
      type: 'group',
      id: 'department',
      title: '部门群聊',
    });

    fireEvent.click(await screen.findByRole('button', { name: '打开与讨论群聊的会话' }));
    expect(panelProps().activeTarget?.id).toBe('discussion');
    fireEvent.click(screen.getByRole('button', { name: '组织/机构' }));
    expect(await screen.findByText('研发部', { exact: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '组织/机构' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('opens private chats from the organization tree without changing the account message list', async () => {
    const { request } = mount(projectGroup, {
      accountConversations: [
        discussionConversation,
        {
          conversationType: 'C',
          targetId: 'alice',
          targetName: '项目开发人员',
          lastMsgTime: '2026-11-19T01:00:00Z',
          lastMsgContent: '已有私聊消息',
        },
      ],
    });
    const messageListLabels = () =>
      screen
        .getAllByRole('button', { name: /^打开与/ })
        .map((row) => row.getAttribute('aria-label'));
    fireEvent.click(await screen.findByRole('button', { name: '消息' }));
    await screen.findByRole('button', { name: '打开与项目开发人员的会话' });
    const initialMessageLabels = ['打开与讨论群聊的会话', '打开与项目开发人员的会话'];
    expect(messageListLabels()).toEqual(initialMessageLabels);
    expect(screen.getByText('已有私聊消息')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: '组织/机构' }));
    const department = await screen.findByText('研发部', { exact: true });
    expect(request).toHaveBeenCalledWith(
      '/sys/org/list/unit',
      expect.objectContaining({ query: expect.objectContaining({ topUnit }) }),
    );
    expect(request.mock.calls.some(([, options]) => options?.query?.unitCode)).toBe(false);
    expect(screen.queryByRole('button', { name: '打开研发部的机构群聊' })).not.toBeInTheDocument();
    expect(request.mock.calls.some(([path]) => path.startsWith('/sys/org/userUnits/'))).toBe(false);
    expect(panelProps().members).toContainEqual({
      userCode: currentUserCode,
      userName: '当前用户',
    });

    fireEvent.click(department);
    await screen.findByRole('button', { name: '打开与项目开发人员的会话' });
    expect(screen.getByText('工程组', { exact: true })).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/sys/user',
      expect.objectContaining({
        query: expect.objectContaining({ topUnit, unitCode: 'department' }),
      }),
    );
    expect(
      screen.queryByRole('button', { name: '打开与项目测试人员的会话' }),
    ).not.toBeInTheDocument();
    // The tree ignores expansion clicks during a preceding node's animation.
    const setExpanded = (name: string, expanded: boolean) =>
      waitFor(() => {
        const title = screen.getByText(name, { exact: true });
        const node = title.closest('[role="treeitem"]');
        if (node?.getAttribute('aria-expanded') !== String(expanded)) fireEvent.click(title);
        expect(node).toHaveAttribute('aria-expanded', String(expanded));
      });
    await setExpanded('研发部', false);
    await setExpanded('研发部', true);
    await setExpanded('工程组', true);
    await screen.findByRole('button', { name: '打开与项目测试人员的会话' });
    fireEvent.click(await screen.findByRole('button', { name: '打开与项目开发人员的会话' }));
    expect(
      request.mock.calls.filter(
        ([path, options]) => path === '/sys/user' && options?.query?.unitCode === 'department',
      ),
    ).toHaveLength(1);
    await waitFor(() => {
      expect(panelProps().activeTarget).toEqual({
        type: 'private',
        id: 'alice',
        title: '项目开发人员',
      });
    });
    expect(screen.getByRole('button', { name: '组织/机构' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: '打开与项目开发人员的会话' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '打开与项目测试人员的会话' }));
    await waitFor(() =>
      expect(panelProps().activeTarget).toEqual({
        type: 'private',
        id: 'bob',
        title: '项目测试人员',
      }),
    );
    expect(screen.getByRole('button', { name: '组织/机构' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(request.mock.calls.every(([path]) => !path.startsWith('/sys/group'))).toBe(true);
    expect(request.mock.calls.some(([path]) => path === '/im/message/chat/conversation')).toBe(
      false,
    );
    expect(screen.queryByRole('button', { name: '添加成员' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '删除成员' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '消息' }));
    expect(messageListLabels()).toEqual(initialMessageLabels);
    expect(screen.getByText('已有私聊消息')).toBeInTheDocument();
  });

  it('opens an organization group for a direct member only when enabled', async () => {
    const { request } = mount(projectGroup, { unitAsImGroup: true });
    fireEvent.click(await screen.findByRole('button', { name: '组织/机构' }));
    const openGroup = await screen.findByRole('button', { name: '打开研发部的机构群聊' });
    expect(screen.queryByRole('button', { name: '打开财务部的机构群聊' })).not.toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(`/sys/org/userUnits/${topUnit}/${currentUserCode}`);
    expect(
      request.mock.calls
        .filter(([path]) => path === '/im/group/my')
        .every(([, options]) => options?.query?.groupType === 'W'),
    ).toBe(true);

    fireEvent.click(openGroup);
    await waitFor(() =>
      expect(panelProps().activeTarget).toMatchObject({ type: 'group', id: 'department' }),
    );
    expect(request).toHaveBeenCalledWith('/im/group/unit/department/open', {
      method: 'POST',
      body: { applicationId },
    });
    expect(request.mock.calls.some(([, options]) => options?.query?.unitCode)).toBe(false);
  });

  it('uses the signed-in name for the group roster when the tenant directory omits the user', async () => {
    const { request } = mount(projectGroup, {
      currentUserName: '会话用户姓名',
      includeSelf: false,
    });
    await screen.findByRole('button', { name: `打开与${projectGroupTitle}的会话` });
    expect(panelProps().members).toContainEqual({
      userCode: currentUserCode,
      userName: '会话用户姓名',
    });
    fireEvent.click(screen.getByRole('button', { name: '消息' }));
    fireEvent.click(screen.getByRole('button', { name: '新建会话' }));
    const contact = await screen.findByRole('combobox', { name: '联系人' });
    fireEvent.mouseDown(contact);
    const developer = await screen.findByText(/项目开发人员/);
    expect(screen.queryByText(/会话用户姓名/)).not.toBeInTheDocument();
    fireEvent.click(developer);
    const dialog = contact.closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(panelProps().activeTarget).toMatchObject({ type: 'private', id: 'alice' }),
    );
    expect(request).toHaveBeenCalledWith('/im/message/chat/conversation', {
      method: 'POST',
      body: { otherUser: 'alice' },
    });
  });

  it('creates an ordinary group chat with selected contacts from the target tenant', async () => {
    const { request } = mount();
    fireEvent.click(await screen.findByRole('button', { name: '消息' }));
    fireEvent.click(await screen.findByRole('button', { name: '创建群聊' }));
    const name = await screen.findByRole('textbox', { name: '群名称' });
    const dialog = name.closest('[role="dialog"]') as HTMLElement;
    fireEvent.change(name, {
      target: { value: '新协作群' },
    });
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: /^群成员/ }));
    expect(screen.queryByText('当前用户 (me)')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText('项目开发人员 (alice)'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    expect(await screen.findByRole('button', { name: '打开与新协作群的会话' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(request).toHaveBeenCalledWith(
      '/im/group',
      expect.objectContaining({
        method: 'POST',
        body: expect.objectContaining({ groupName: '新协作群', topUnit, userCodes: ['alice'] }),
      }),
    );
    expect(await screen.findByText('当前用户创建了一个群聊')).toBeInTheDocument();
    expect(request.mock.calls.some(([path]) => path === '/im/group/created/members')).toBe(false);
  });

  it('opens a reviewer in Messages with the project work groups and organization available', async () => {
    const reviewer: ChatFocusTarget = { type: 'private', id: 'reviewer', title: '模板审核人' };
    const { request } = mount(reviewer);
    const rail = within(await screen.findByRole('navigation', { name: '聊天目录' }));
    expect(rail.getAllByRole('button').map((tab) => tab.getAttribute('aria-label'))).toEqual([
      '消息',
      '工作组',
      '组织/机构',
    ]);
    expect(rail.getByRole('button', { name: '消息' })).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByRole('button', { name: '打开与模板审核人的会话' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(panelProps()).toMatchObject({ applicationId, topUnit, activeTarget: reviewer });

    fireEvent.click(rail.getByRole('button', { name: '工作组' }));
    await screen.findByRole('button', { name: `打开与${projectGroupTitle}的会话` });
    fireEvent.click(screen.getByRole('button', { name: '打开与跨租户工作组的会话' }));
    expect(panelProps().activeTarget).toMatchObject({ type: 'group', id: 'cross-project' });
    expect(request).toHaveBeenCalledWith('/im/group/my', { query: { groupType: 'W' } });
    fireEvent.click(rail.getByRole('button', { name: '组织/机构' }));
    await screen.findByText('研发部', { exact: true });
    expect(request).toHaveBeenCalledWith(
      '/sys/org/list/unit',
      expect.objectContaining({ query: expect.objectContaining({ topUnit }) }),
    );
  });

  it('includes the private conversation peer when starting a new group', async () => {
    const { request } = mount({ type: 'private', id: 'alice', title: '项目开发人员' });
    await waitFor(() =>
      expect(panelProps().members).toContainEqual({ userCode: 'alice', userName: '项目开发人员' }),
    );
    fireEvent.click(await screen.findByRole('button', { name: '发起群聊' }));
    const groupName = await screen.findByRole('textbox', { name: '群名称' });
    const dialog = groupName.closest('[role="dialog"]') as HTMLElement;
    expect(within(dialog).getByDisplayValue('项目开发人员')).toHaveAttribute('readonly');
    fireEvent.change(groupName, { target: { value: '新协作群' } });
    fireEvent.mouseDown(within(dialog).getByRole('combobox', { name: /^群成员/ }));
    fireEvent.click(await screen.findByText('项目测试人员 (bob)'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        '/im/group',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({ topUnit, userCodes: ['alice', 'bob'] }),
        }),
      ),
    );
    expect(panelProps().activeTarget?.id).toBe('created');
  });
});
