import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Panel } from './Panel';
import { ChatWorkspace } from './ChatWorkspace';
import type { Message } from '../types';
import { changeLanguage } from '@shenbi/i18n';

const mocks = vi.hoisted(() => ({
  enabled: true,
  messages: [] as Message[],
  connected: true,
  listChatMessages: vi.fn(),
  listGroupMessages: vi.fn(),
  getGroup: vi.fn(),
  listGroupMembers: vi.fn(),
  addGroupMember: vi.fn(),
  removeGroupMember: vi.fn(),
  setGroupMemberRole: vi.fn(),
  deleteGroup: vi.fn(),
  leaveGroup: vi.fn(),
  uploadImage: vi.fn(),
  uploadFile: vi.fn(),
  mergeMessages: vi.fn(),
  setActiveConversation: vi.fn(),
  sendPrivateMessage: vi.fn(() => true),
  sendGroupMessage: vi.fn(() => true),
  markChatRead: vi.fn(),
  markGroupRead: vi.fn(),
}));
vi.mock('../core/connection-provider', () => ({
  useConnection: () => ({
    ...mocks,
    clearError: vi.fn(),
    api: stableApi,
  }),
}));
const stableApi = {
  listChatMessages: mocks.listChatMessages,
  listGroupMessages: mocks.listGroupMessages,
  getGroup: mocks.getGroup,
  listGroupMembers: mocks.listGroupMembers,
  addGroupMember: mocks.addGroupMember,
  removeGroupMember: mocks.removeGroupMember,
  setGroupMemberRole: mocks.setGroupMemberRole,
  deleteGroup: mocks.deleteGroup,
  leaveGroup: mocks.leaveGroup,
  uploadImage: mocks.uploadImage,
  uploadFile: mocks.uploadFile,
};
const props = {
  applicationId: 'app',
  topUnit: 'tenant',
  currentUserCode: 'me',
  members: [],
  groupsLoaded: true,
};
const privateTarget = { type: 'private' as const, id: 'alice', title: '小李' };
const groupTarget = { type: 'group' as const, id: 'group', title: '协作群' };
function enterMessage(text: string) {
  const input = screen.getByPlaceholderText<HTMLTextAreaElement>('输入消息');
  fireEvent.change(input, { target: { value: text } });
  fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
}

const panel = (target = privateTarget) => (
  <AntApp>
    <Panel {...props} activeTarget={target} />
  </AntApp>
);

beforeEach(async () => {
  await changeLanguage('zh-CN');
  vi.clearAllMocks();
  mocks.enabled = true;
  mocks.messages = [];
  mocks.connected = true;
  mocks.listChatMessages.mockResolvedValue([]);
  mocks.listGroupMessages.mockResolvedValue([]);
  mocks.getGroup.mockResolvedValue({
    groupId: 'group',
    groupName: '协作群',
    groupType: 'G',
    topUnit: 'tenant',
    creator: 'me',
  });
  mocks.listGroupMembers.mockResolvedValue([]);
  mocks.addGroupMember.mockResolvedValue(undefined);
  mocks.removeGroupMember.mockResolvedValue(undefined);
  mocks.setGroupMemberRole.mockResolvedValue(undefined);
  mocks.deleteGroup.mockResolvedValue(undefined);
  mocks.leaveGroup.mockResolvedValue(undefined);
  mocks.uploadFile.mockResolvedValue({
    fileId: 'file1',
    fileName: 'notes.txt',
    url: '/files/notes.txt',
  });
  mocks.uploadImage.mockResolvedValue({ fileId: 'image1', url: '/files/photo.png' });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(24);
  Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
    configurable: true,
    value: vi.fn(),
  });
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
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
  const getComputedStyle = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => getComputedStyle(element));
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

describe('shared chat panel', () => {
  it('loads and sends only the selected account conversation without project attachments', async () => {
    mocks.messages = [
      { msgId: 'incoming', msgType: 'C', sender: 'alice', receiver: 'reviewer', content: '你好' },
    ];
    render(
      <AntApp>
        <Panel currentUserCode="reviewer" members={[]} groupsLoaded activeTarget={privateTarget} />
      </AntApp>,
    );
    await waitFor(() => expect(mocks.setActiveConversation).toHaveBeenCalledWith('C:alice'));
    expect(mocks.listChatMessages).toHaveBeenCalledWith('alice');
    expect(mocks.listGroupMessages).not.toHaveBeenCalled();
    expect(document.querySelector('.Message-author')?.textContent).toBe('小李');
    expect(document.querySelector('input[type=file]')).toBeNull();
    enterMessage('hello');
    expect(mocks.sendPrivateMessage).toHaveBeenCalledWith('alice', 'hello', 'text');
    expect(mocks.uploadFile).not.toHaveBeenCalled();
  });

  it('keeps the draft when transport refuses a send, then sends to the selected peer after reconnecting', async () => {
    const workspace = (peer = privateTarget) => (
      <AntApp>
        <ChatWorkspace
          view="messages"
          directory={null}
          onViewChange={vi.fn()}
          panelKey={peer.id}
          panelProps={{ currentUserCode: 'me', members: [], activeTarget: peer }}
        />
      </AntApp>
    );
    mocks.connected = false;
    const view = render(workspace());
    const input = screen.getByPlaceholderText<HTMLTextAreaElement>('输入消息');
    mocks.sendPrivateMessage.mockReturnValueOnce(false);
    enterMessage('第一条草稿');
    await screen.findByText('即时通讯未连接，消息暂未发送');
    expect(input.value).toBe('第一条草稿');

    mocks.connected = true;
    view.rerender(workspace());
    expect(screen.getByRole('status', { name: '已连接' })).toBeTruthy();
    expect(screen.getByPlaceholderText('输入消息')).toBe(input);
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 13 });
    await waitFor(() => expect(input.value).toBe(''));
    expect(mocks.sendPrivateMessage).toHaveBeenLastCalledWith('alice', '第一条草稿', 'text');

    fireEvent.change(input, { target: { value: '仅给小李的未发送草稿' } });
    view.rerender(workspace({ type: 'private', id: 'bob', title: '小王' }));
    const nextInput = screen.getByRole<HTMLTextAreaElement>('textbox');
    expect(nextInput.value).toBe('');
    nextInput.focus();
    expect(document.activeElement).toBe(nextInput);
    fireEvent.change(nextInput, { target: { value: '第二条消息' } });
    fireEvent.mouseDown(screen.getByRole('button', { name: '发送' }));
    expect(mocks.sendPrivateMessage).toHaveBeenLastCalledWith('bob', '第二条消息', 'text');
    expect(mocks.sendPrivateMessage).toHaveBeenCalledTimes(3);
  });

  it('shows a disabled connection separately from reconnecting while allowing history', async () => {
    mocks.enabled = false;
    mocks.connected = false;
    render(panel());
    expect(screen.getByRole('status', { name: '即时通讯连接未启用' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: '重连中' })).toBeNull();
    await waitFor(() => expect(mocks.listChatMessages).toHaveBeenCalledWith('alice'));
    expect(mocks.sendPrivateMessage).not.toHaveBeenCalled();
  });

  it('starts a group chat from the active private conversation before the connection indicator', () => {
    const startGroup = vi.fn();
    render(
      <AntApp>
        <Panel {...props} activeTarget={privateTarget} onStartGroupFromPrivate={startGroup} />
      </AntApp>,
    );
    const startButton = screen.getByRole('button', { name: '发起群聊' });
    expect(
      startButton.compareDocumentPosition(screen.getByRole('status', { name: '已连接' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    fireEvent.click(startButton);
    expect(startGroup).toHaveBeenCalledWith(privateTarget);
  });

  it('updates group controls while preserving a notice draft and the active conversation', async () => {
    render(
      <AntApp>
        <Panel {...props} activeTarget={{ type: 'group', id: 'group', title: '协作群' }} />
      </AntApp>,
    );
    await waitFor(() => expect(mocks.setActiveConversation).toHaveBeenCalledWith('G:group'));
    fireEvent.click(await screen.findByRole('button', { name: '编辑群公告' }));
    const input = screen.getByPlaceholderText('请输入群公告');
    fireEvent.change(input, { target: { value: '用户草稿 source English' } });
    const activations = mocks.setActiveConversation.mock.calls.length;
    await act(() => changeLanguage('en-US'));
    expect(screen.getByRole('button', { name: 'Save group notice' })).toBeTruthy();
    expect((screen.getByPlaceholderText('Enter a group notice') as HTMLTextAreaElement).value).toBe(
      '用户草稿 source English',
    );
    expect(screen.getByText('协作群')).toBeTruthy();
    expect(mocks.setActiveConversation).toHaveBeenCalledTimes(activations);
  });
  it('loads history before activating the visible conversation, and sends text/files/images through the host', async () => {
    render(panel());
    await waitFor(() => expect(mocks.setActiveConversation).toHaveBeenCalledWith('C:alice'));
    expect(mocks.listChatMessages).toHaveBeenCalledWith('alice');
    enterMessage('hello');
    expect(mocks.sendPrivateMessage).toHaveBeenCalledWith('alice', 'hello', 'text');
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [new File(['notes'], 'notes.txt', { type: 'text/plain' })] },
    });
    await waitFor(() =>
      expect(mocks.sendPrivateMessage).toHaveBeenCalledWith(
        'alice',
        expect.stringContaining('notes.txt'),
        'file',
      ),
    );
    expect(mocks.uploadFile).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'app', topUnit: 'tenant' }),
    );
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [new File(['image'], 'photo.png', { type: 'image/png' })] },
    });
    await waitFor(() =>
      expect(mocks.sendPrivateMessage).toHaveBeenCalledWith('alice', '/files/photo.png', 'image'),
    );
  });

  it('does not mark messages read if history fails or the panel is hidden', async () => {
    mocks.listChatMessages.mockRejectedValueOnce(new Error('无法加载历史消息'));
    const view = render(panel());
    await screen.findByText('无法加载历史消息');
    expect(mocks.setActiveConversation).not.toHaveBeenCalledWith('C:alice');
    view.rerender(
      <AntApp>
        <Panel {...props} activeTarget={{ ...privateTarget, id: 'bob' }} visible={false} />
      </AntApp>,
    );
    expect(mocks.listChatMessages).not.toHaveBeenCalledWith('bob');
    expect(mocks.markChatRead).not.toHaveBeenCalled();
    expect(mocks.setActiveConversation).not.toHaveBeenCalledWith('C:bob');
    view.rerender(panel({ ...privateTarget, id: 'bob' }));
    await waitFor(() => expect(mocks.listChatMessages).toHaveBeenCalledWith('bob'));
  });

  it('does not send a pending upload after the panel/session is destroyed', async () => {
    let resolveUpload!: (value: unknown) => void;
    mocks.uploadFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        }),
    );
    const view = render(panel());
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [new File(['notes'], 'notes.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(mocks.uploadFile).toHaveBeenCalled());
    view.unmount();
    await act(async () => resolveUpload({ fileId: 'file1', url: '/files/notes.txt' }));
    expect(mocks.sendPrivateMessage).not.toHaveBeenCalled();
  });

  it.each(['W', 'U'])(
    'shows joined %s group members without management controls',
    async (groupType) => {
      mocks.getGroup.mockResolvedValue({
        groupId: 'group',
        groupName: '协作群',
        groupType,
        topUnit: 'tenant',
        creator: 'me',
      });
      mocks.listGroupMembers.mockResolvedValue([
        { userCode: 'me', roleCode: 'O' },
        { userCode: 'alice', roleCode: 'M' },
      ]);
      render(
        <AntApp>
          <Panel
            {...props}
            members={[
              { userCode: 'me', userName: '当前用户姓名' },
              { userCode: 'alice', userName: '小李' },
            ]}
            activeTarget={{ type: 'group', id: 'group', title: '协作群' }}
          />
        </AntApp>,
      );
      await waitFor(() => expect(mocks.listGroupMessages).toHaveBeenCalledWith('group'));
      enterMessage('hello');
      expect(mocks.sendGroupMessage).toHaveBeenCalledWith('group', 'hello', 'text');
      expect(await screen.findByText('小李')).toBeTruthy();
      const selfName = await screen.findByText('当前用户姓名');
      expect(
        within(selfName.closest<HTMLElement>('.chat-panel__members-row')!).getByText('我'),
      ).toBeTruthy();
      await waitFor(() => expect(mocks.listGroupMembers).toHaveBeenCalledWith('group'));
      expect(screen.queryByRole('button', { name: '添加成员' })).toBeNull();
      expect(screen.queryByRole('button', { name: '删除成员' })).toBeNull();
      expect(screen.queryByRole('button', { name: '编辑群公告' })).toBeNull();
      expect(screen.queryByText('群主')).toBeNull();
      expect(screen.queryByText('群管理员')).toBeNull();
      if (groupType === 'U') expect(await screen.findByText('协作群默认群')).toBeTruthy();
    },
  );

  it('lets a group administrator remove another administrator while protecting the owner and self', async () => {
    mocks.getGroup.mockResolvedValue({
      groupId: 'group',
      groupType: 'G',
      topUnit: 'tenant',
      creator: 'owner',
    });
    mocks.listGroupMembers.mockResolvedValue([
      { userCode: 'owner', roleCode: 'O' },
      { userCode: 'me', roleCode: 'M' },
      { userCode: 'alice', roleCode: 'M' },
    ]);
    render(
      <AntApp>
        <Panel
          {...props}
          members={[{ userCode: 'alice', userName: '小李' }]}
          activeTarget={groupTarget}
        />
      </AntApp>,
    );
    fireEvent.click(await screen.findByRole('button', { name: '删除成员' }));
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    expect(mocks.removeGroupMember).toHaveBeenCalledWith('group', 'alice');
    await waitFor(() => expect(screen.queryByText('小李')).toBeNull());
  });

  it.each(['O', 'M'] as const)(
    'lets role %s promote a member and reserves demotion for the owner',
    async (roleCode) => {
      mocks.getGroup.mockResolvedValue({
        groupId: 'group',
        topUnit: 'tenant',
        groupType: 'G',
        creator: roleCode === 'O' ? 'me' : 'owner',
      });
      mocks.listGroupMembers.mockResolvedValue([
        { userCode: 'me', roleCode },
        { userCode: 'alice', roleCode: 'U' },
      ]);
      render(
        <AntApp>
          <Panel {...props} activeTarget={groupTarget} />
        </AntApp>,
      );
      fireEvent.click(await screen.findByRole('button', { name: '设为群管理员' }));
      await waitFor(() =>
        expect(mocks.setGroupMemberRole).toHaveBeenCalledWith('group', 'alice', 'M'),
      );
      const row = within(
        screen.getByText('alice').closest<HTMLElement>('.chat-panel__members-row')!,
      );
      expect(await row.findByText('群管理员')).toBeTruthy();
      if (roleCode === 'O') {
        const demote = row.getByRole('button', { name: '取消群管理员' });
        await waitFor(() => expect(demote.classList.contains('ant-btn-loading')).toBe(false));
        fireEvent.click(demote);
        await waitFor(() =>
          expect(mocks.setGroupMemberRole).toHaveBeenCalledWith('group', 'alice', 'U'),
        );
        await waitFor(() => expect(row.queryByText('群管理员')).toBeNull());
      } else expect(row.queryByRole('button', { name: '取消群管理员' })).toBeNull();
    },
  );

  it('lets a regular member invite multiple people and retries only users absent after readback', async () => {
    const joined = new Set(['me', 'owner']);
    mocks.getGroup.mockResolvedValue({
      groupId: 'group',
      topUnit: 'tenant',
      groupType: 'G',
      creator: 'owner',
    });
    mocks.listGroupMembers.mockImplementation(async () =>
      [...joined].map((userCode) => ({ userCode, roleCode: userCode === 'owner' ? 'O' : 'U' })),
    );
    let failedOnce = false;
    mocks.addGroupMember.mockImplementation(async (_groupId: string, userCode: string) => {
      if (userCode === 'bob' && !failedOnce) {
        failedOnce = true;
        throw new Error('Temporarily unable to add Bob');
      }
      joined.add(userCode);
    });
    render(
      <AntApp>
        <Panel
          {...props}
          activeTarget={groupTarget}
          members={[
            { userCode: 'alice', userName: '小李' },
            { userCode: 'bob', userName: '小王' },
          ]}
        />
      </AntApp>,
    );
    fireEvent.click(await screen.findByRole('button', { name: '添加成员' }));
    const dialog = await screen.findByRole('dialog');
    const selector = within(dialog).getByRole('combobox');
    fireEvent.mouseDown(selector);
    fireEvent.click(await screen.findByText('小李 (alice)'));
    if (selector.getAttribute('aria-expanded') === 'false') fireEvent.mouseDown(selector);
    fireEvent.click(await screen.findByText('小王 (bob)'));
    expect(within(dialog).getByText('小李 (alice)')).toBeTruthy();
    expect(within(dialog).getByText('小王 (bob)')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(mocks.addGroupMember).toHaveBeenCalledWith('group', 'bob'));
    expect(await within(dialog).findByText('未能添加以下人员，可重试：小王 (bob)')).toBeTruthy();
    expect(await screen.findByText('小李')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'OK' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(mocks.addGroupMember.mock.calls).toEqual([
      ['group', 'alice'],
      ['group', 'bob'],
      ['group', 'bob'],
    ]);
    expect(await screen.findByText('小王')).toBeTruthy();
  });

  it.each([
    ['me', '删除群聊', mocks.deleteGroup],
    ['owner', '退出群聊', mocks.leaveGroup],
  ] as const)('uses the header action for a group owned by %s', async (creator, label, request) => {
    const onGroupRemoved = vi.fn();
    mocks.getGroup.mockResolvedValue({
      groupId: 'group',
      topUnit: 'tenant',
      groupType: 'G',
      creator,
    });
    mocks.listGroupMembers.mockResolvedValue([{ userCode: 'me', roleCode: 'U' }]);
    render(
      <AntApp>
        <Panel {...props} activeTarget={groupTarget} onGroupRemoved={onGroupRemoved} />
      </AntApp>,
    );
    const button = await screen.findByRole('button', { name: label });
    expect(button.closest('.chat-panel__header')).toBeTruthy();
    fireEvent.click(button);
    fireEvent.click(await screen.findByRole('button', { name: 'OK' }));
    await waitFor(() => expect(onGroupRemoved).toHaveBeenCalledWith('group'));
    expect(request).toHaveBeenCalledWith('group');
  });
});
