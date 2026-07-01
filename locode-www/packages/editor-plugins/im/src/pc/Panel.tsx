import React from 'react';
import Chat, { Bubble, FileCard, Image, type MessageProps } from '@chatui/core';
import '@chatui/core/dist/index.css';
import { Alert, Button, Empty, Spin, Tooltip } from 'antd';
import { RadioTower, RefreshCw } from 'lucide-react';
import { useConnection } from '../core/connection-provider';
import {
  getMessageTimestamp,
  isGroupMessageForTarget,
  isPrivateMessageForTarget,
  sortMessages,
} from '../core/message-utils';
import type { ChatTarget, Group, Message, PanelProps, Member } from '../types';
import { UploadButton } from './Upload';
import '../style.css';

type LocalAttachmentMessage = MessageProps & {
  targetKey: string;
  objectUrl?: string | undefined;
};

type LoadMessagesOptions = {
  silent?: boolean;
  markRead?: boolean;
};

const DISCONNECTED_REFRESH_INTERVAL = 30000;

function getMemberName(members: Member[], userCode?: string): string {
  if (!userCode) {
    return '';
  }
  const member = members.find((item) => item.userCode === userCode);
  return member?.userName?.trim() || userCode;
}

function toChatMessage(
  message: Message,
  input: { currentUserCode?: string | undefined; members: Member[] },
): MessageProps {
  const sender = message.sender ?? '';
  const isSelf = sender && sender === input.currentUserCode;
  const createdAt = getMessageTimestamp(message);
  return {
    _id:
      message.msgId ||
      `${message.msgType || 'M'}-${sender}-${message.receiver || message.groupId || ''}-${createdAt || Date.now()}`,
    type: message.contentType || 'text',
    content: {
      text: message.content || '',
      raw: message,
    },
    ...(createdAt ? { createdAt } : {}),
    position: message.msgType === 'S' ? 'center' : isSelf ? 'right' : 'left',
    hasTime: true,
    status: message.failed ? 'fail' : message.pending ? 'pending' : 'sent',
    user: {
      name: isSelf ? '我' : message.senderName?.trim() || getMemberName(input.members, sender),
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getContentRecord(message: MessageProps): Record<string, unknown> {
  return isRecord(message.content) ? message.content : {};
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(?:png|jpe?g|gif|webp|bmp|svg|avif|heic|heif)$/i.test(file.name)
  );
}

function renderMessageContent(message: MessageProps) {
  if (message.type === 'image') {
    const content = getContentRecord(message);
    const src =
      typeof content.url === 'string'
        ? content.url
        : typeof content.text === 'string'
          ? content.text
          : '';
    if (src) {
      return (
        <Image
          className="chat-panel__image-message"
          src={src}
          alt={typeof content.name === 'string' ? content.name : '图片'}
          fluid
        />
      );
    }
  }
  if (message.type === 'file') {
    const content = getContentRecord(message);
    const file = content.file;
    if (typeof File !== 'undefined' && file instanceof File) {
      return <FileCard file={file} />;
    }
    const name = typeof content.name === 'string' ? content.name : '文件';
    return <Bubble content={`文件：${name}`} />;
  }
  const text = String(message.content?.text ?? '');
  return <Bubble content={text} />;
}

export function Panel({
  applicationId,
  topUnit,
  currentUserCode,
  projectName,
  members,
  activeTarget,
}: PanelProps) {
  const {
    api,
    connected,
    error: connectionError,
    clearError: clearConnectionError,
    messages,
    mergeMessages,
    setActiveConversation,
    sendPrivateMessage,
    sendGroupMessage,
    markChatRead,
    markGroupRead,
  } = useConnection();
  const [loading, setLoading] = React.useState(false);
  const [groupLoading, setGroupLoading] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [projectGroup, setProjectGroup] = React.useState<Group | undefined>(undefined);
  const [localAttachmentMessages, setLocalAttachmentMessages] = React.useState<
    LocalAttachmentMessage[]
  >([]);
  const messageSyncingRef = React.useRef(false);
  const objectUrlsRef = React.useRef<string[]>([]);
  const activeError = error ?? connectionError;

  const resolvedTarget = React.useMemo<ChatTarget | undefined>(() => {
    if (activeTarget?.type === 'private') {
      return activeTarget;
    }
    if (projectGroup?.groupId) {
      return {
        type: 'group',
        id: projectGroup.groupId,
        title: projectGroup.groupName || projectName || '项目群聊',
      };
    }
    return undefined;
  }, [activeTarget, projectGroup, projectName]);

  const resolvedTargetKey = React.useMemo(() => {
    if (!resolvedTarget) {
      return undefined;
    }
    return `${resolvedTarget.type === 'group' ? 'G' : 'C'}:${resolvedTarget.id}`;
  }, [resolvedTarget]);

  const chatMessages = React.useMemo(
    () =>
      sortMessages(messages).map((message) => toChatMessage(message, { currentUserCode, members })),
    [currentUserCode, members, messages],
  );

  React.useEffect(() => {
    if (!api || !applicationId || !topUnit) {
      setProjectGroup(undefined);
      return;
    }
    let cancelled = false;
    setProjectGroup(undefined);
    setGroupLoading(true);
    setError(undefined);
    api
      .ensureProjectGroup({
        applicationId,
        topUnit,
        projectName,
        members,
        currentUserCode,
      })
      .then((group) => {
        if (!cancelled) {
          setProjectGroup(group);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : '项目群初始化失败');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGroupLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api, applicationId, currentUserCode, members, projectName, topUnit]);

  const loadMessages = React.useCallback(
    async (options: LoadMessagesOptions = {}) => {
      if (!api || !resolvedTarget) {
        return;
      }
      if (messageSyncingRef.current) {
        return;
      }
      const silent = options.silent === true;
      messageSyncingRef.current = true;
      if (!silent) {
        setLoading(true);
        setError(undefined);
      }
      try {
        const result =
          resolvedTarget.type === 'group'
            ? await api.listGroupMessages(resolvedTarget.id)
            : await api.listChatMessages(resolvedTarget.id);
        mergeMessages(result);
        if (options.markRead !== false) {
          if (resolvedTarget.type === 'group') {
            await api.markGroupRead(resolvedTarget.id);
            markGroupRead(resolvedTarget.id);
          } else {
            await api.markChatRead(resolvedTarget.id);
            markChatRead(resolvedTarget.id);
          }
        }
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : '消息加载失败');
        }
      } finally {
        messageSyncingRef.current = false;
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [api, markChatRead, markGroupRead, mergeMessages, resolvedTarget],
  );

  React.useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  React.useEffect(() => {
    if (!api || !resolvedTarget || connected) {
      return undefined;
    }
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      void loadMessages({ silent: true, markRead: false });
    }, DISCONNECTED_REFRESH_INTERVAL);
    return () => window.clearInterval(intervalId);
  }, [api, connected, loadMessages, resolvedTarget]);

  React.useEffect(() => {
    if (!resolvedTarget) {
      return;
    }
    const latestMessage = messages[messages.length - 1];
    if (!latestMessage) {
      return;
    }
    if (
      resolvedTarget.type === 'group' &&
      isGroupMessageForTarget(latestMessage, resolvedTarget.id)
    ) {
      markGroupRead(resolvedTarget.id);
    }
    if (
      resolvedTarget.type === 'private' &&
      isPrivateMessageForTarget(latestMessage, resolvedTarget.id, currentUserCode)
    ) {
      markChatRead(resolvedTarget.id);
    }
  }, [currentUserCode, markChatRead, markGroupRead, messages, resolvedTarget]);

  const visibleMessages = React.useMemo(() => {
    if (!resolvedTarget) {
      return [];
    }
    return chatMessages.filter((message) => {
      const raw = message.content?.raw as Message | undefined;
      if (!raw) {
        return true;
      }
      return resolvedTarget.type === 'group'
        ? isGroupMessageForTarget(raw, resolvedTarget.id)
        : isPrivateMessageForTarget(raw, resolvedTarget.id, currentUserCode);
    });
  }, [chatMessages, currentUserCode, resolvedTarget]);

  const visibleLocalAttachmentMessages = React.useMemo(() => {
    if (!resolvedTargetKey) {
      return [];
    }
    return localAttachmentMessages.filter((message) => message.targetKey === resolvedTargetKey);
  }, [localAttachmentMessages, resolvedTargetKey]);

  const renderedMessages = React.useMemo(
    () =>
      [...visibleMessages, ...visibleLocalAttachmentMessages].sort(
        (left, right) => (left.createdAt ?? 0) - (right.createdAt ?? 0),
      ),
    [visibleLocalAttachmentMessages, visibleMessages],
  );

  React.useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current = [];
    };
  }, []);

  React.useEffect(() => {
    if (!resolvedTarget) {
      setActiveConversation(undefined);
      return;
    }
    setActiveConversation(`${resolvedTarget.type === 'group' ? 'G' : 'C'}:${resolvedTarget.id}`);
    return () => setActiveConversation(undefined);
  }, [resolvedTarget, setActiveConversation]);

  const handleSend = React.useCallback(
    (type: string, content: string) => {
      const text = content.trim();
      if (!resolvedTarget || !text) {
        return;
      }
      const contentType = type || 'text';
      const sent =
        resolvedTarget.type === 'group'
          ? sendGroupMessage(resolvedTarget.id, text, contentType)
          : sendPrivateMessage(resolvedTarget.id, text, contentType);
      if (!sent) {
        setError('即时通讯未连接，消息暂未发送');
      }
    },
    [resolvedTarget, sendGroupMessage, sendPrivateMessage],
  );

  const appendLocalAttachmentMessage = React.useCallback(
    (file: File) => {
      if (!resolvedTargetKey) {
        setError('请先选择会话');
        return;
      }
      const messageType = isImageFile(file) ? 'image' : 'file';
      const objectUrl = messageType === 'image' ? URL.createObjectURL(file) : undefined;
      if (objectUrl) {
        objectUrlsRef.current.push(objectUrl);
      }
      const now = Date.now();
      const message: LocalAttachmentMessage = {
        _id: `local-attachment-${now}-${Math.random().toString(36).slice(2)}`,
        type: messageType,
        content: {
          file,
          name: file.name,
          size: file.size,
          mime: file.type,
          localOnly: true,
          ...(objectUrl ? { url: objectUrl } : {}),
        },
        createdAt: now,
        position: 'right',
        hasTime: true,
        status: 'sent',
        user: { name: '我' },
        targetKey: resolvedTargetKey,
        ...(objectUrl ? { objectUrl } : {}),
      };
      setLocalAttachmentMessages((previous) => [...previous, message]);
    },
    [resolvedTargetKey],
  );

  const handleAttachmentFiles = React.useCallback(
    (files: File[]) => {
      if (files.length === 0) {
        return;
      }
      files.forEach((file) => appendLocalAttachmentMessage(file));
    },
    [appendLocalAttachmentMessage],
  );

  if (!api) {
    return (
      <div className="chat-panel chat-panel--empty">
        <Empty description="当前宿主未提供后端服务" />
      </div>
    );
  }

  if (!applicationId || !topUnit) {
    return (
      <div className="chat-panel chat-panel--empty">
        <Empty description="缺少项目或租户上下文" />
      </div>
    );
  }

  return (
    <div className="chat-panel">
      <div className="chat-panel__header">
        <div className="chat-panel__title">{resolvedTarget?.title || '项目群聊'}</div>
        <div className="chat-panel__actions">
          <Tooltip title={connected ? '已连接' : '重连中'}>
            <span
              className={
                connected ? 'chat-panel__status chat-panel__status--online' : 'chat-panel__status'
              }
            >
              <RadioTower size={14} />
            </span>
          </Tooltip>
          <Tooltip title="刷新消息">
            <Button
              size="small"
              type="text"
              icon={<RefreshCw size={14} />}
              loading={loading}
              onClick={() => void loadMessages()}
            />
          </Tooltip>
        </div>
      </div>
      {activeError ? (
        <Alert
          className="chat-panel__alert"
          type="warning"
          showIcon
          title={activeError}
          closable={{
            onClose: () => {
              setError(undefined);
              clearConnectionError();
            },
          }}
        />
      ) : null}
      {groupLoading && !resolvedTarget ? (
        <div className="chat-panel__loading">
          <Spin />
        </div>
      ) : !resolvedTarget ? (
        <div className="chat-panel__empty">
          <Empty description="正在准备项目会话" />
        </div>
      ) : (
        <div className="chat-panel__chat">
          <UploadButton onFilesSelected={handleAttachmentFiles} />
          <Chat
            messages={renderedMessages}
            renderMessageContent={renderMessageContent}
            placeholder={connected ? '输入消息' : '连接中...'}
            onSend={handleSend}
            loadMoreText={loading ? '正在加载...' : '下拉刷新'}
            onRefresh={loadMessages}
          />
        </div>
      )}
    </div>
  );
}
