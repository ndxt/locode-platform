import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Panel } from './Panel';
import { changeLanguage } from '@shenbi/i18n';

const mocks = vi.hoisted(() => ({
  enabled: true,
  connected: true,
  listChatMessages: vi.fn(),
  listGroupMessages: vi.fn(),
  getGroup: vi.fn(),
  listGroupMembers: vi.fn(),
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
    messages: [],
    api: stableApi,
  }),
}));
const stableApi = {
  listChatMessages: mocks.listChatMessages,
  listGroupMessages: mocks.listGroupMessages,
  getGroup: mocks.getGroup,
  listGroupMembers: mocks.listGroupMembers,
  uploadImage: mocks.uploadImage,
  uploadFile: mocks.uploadFile,
};
vi.mock('@chatui/core', () => ({
  default: ({ onSend }: { onSend: (type: string, text: string) => void }) => (
    <button onClick={() => onSend('text', 'hello')}>发送测试消息</button>
  ),
  Bubble: () => null,
  FileCard: () => null,
}));
const props = {
  applicationId: 'app',
  topUnit: 'tenant',
  currentUserCode: 'me',
  members: [],
  groups: [],
  groupsLoaded: true,
  autoSelectProjectGroup: false,
  allowGroupManagement: false,
};
const privateTarget = { type: 'private' as const, id: 'alice', title: '小李' };
const panel = (target = privateTarget) => (
  <AntApp>
    <Panel {...props} activeTarget={target} />
  </AntApp>
);

beforeEach(async () => {
  await changeLanguage('zh-CN');
  vi.clearAllMocks();
  mocks.enabled = true;
  mocks.connected = true;
  mocks.listChatMessages.mockResolvedValue([]);
  mocks.listGroupMessages.mockResolvedValue([]);
  mocks.getGroup.mockResolvedValue({ groupId: 'group', groupName: '协作群', creator: 'me' });
  mocks.listGroupMembers.mockResolvedValue([]);
  mocks.uploadFile.mockResolvedValue({
    fileId: 'file1',
    fileName: 'notes.txt',
    url: '/files/notes.txt',
  });
  mocks.uploadImage.mockResolvedValue({ fileId: 'image1', url: '/files/photo.png' });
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
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await changeLanguage('zh-CN');
});

describe('shared chat panel', () => {
  it('shows a disabled connection separately from reconnecting while allowing history', async () => {
    mocks.enabled = false;
    mocks.connected = false;
    render(panel());
    expect(screen.getByRole('status', { name: '即时通讯连接未启用' })).toBeTruthy();
    expect(screen.queryByRole('status', { name: '重连中' })).toBeNull();
    await waitFor(() => expect(mocks.listChatMessages).toHaveBeenCalledWith('alice'));
    expect(mocks.sendPrivateMessage).not.toHaveBeenCalled();
  });

  it('updates group controls while preserving a notice draft and the active conversation', async () => {
    render(
      <AntApp>
        <Panel
          {...props}
          allowGroupManagement
          activeTarget={{ type: 'group', id: 'group', title: '协作群' }}
        />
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
    fireEvent.click(screen.getByText('发送测试消息'));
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
    await waitFor(() => expect(mocks.listChatMessages).toHaveBeenCalledWith('bob'));
    expect(mocks.markChatRead).not.toHaveBeenCalled();
    expect(mocks.setActiveConversation).not.toHaveBeenCalledWith('C:bob');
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

  it('supports joined group history and chat without exposing management controls', async () => {
    render(
      <AntApp>
        <Panel {...props} activeTarget={{ type: 'group', id: 'group', title: '协作群' }} />
      </AntApp>,
    );
    await waitFor(() => expect(mocks.listGroupMessages).toHaveBeenCalledWith('group'));
    fireEvent.click(screen.getByText('发送测试消息'));
    expect(mocks.sendGroupMessage).toHaveBeenCalledWith('group', 'hello', 'text');
    expect(screen.queryByLabelText('群成员列表')).toBeNull();
    expect(screen.queryByText('添加群成员')).toBeNull();
  });
});
