import React from 'react';
import Chat, { Bubble, type MessageProps } from '@chatui/core';
import '@chatui/core/dist/index.css';
import { Alert, Button, Empty, Spin, Tooltip } from 'antd';
import { MessageCircle, RadioTower, RefreshCw, Users } from 'lucide-react';
import { useImConnection } from '../core/ImConnectionProvider';
import {
  getImMessageTimestamp,
  isGroupImMessageForTarget,
  isPrivateImMessageForTarget,
  sortImMessages,
} from '../core/message-utils';
import type { ImChatTarget, ImGroup, ImMessage, ImProjectMember } from '../core/types';
import './style.css';

interface ProjectImPanelProps {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  currentUserCode?: string | undefined;
  projectName?: string | undefined;
  members: ImProjectMember[];
  activeTarget?: ImChatTarget | undefined;
  onOpenGroupChat?: (() => void) | undefined;
}

function getMemberName(members: ImProjectMember[], userCode?: string): string {
  if (!userCode) {
    return '';
  }
  const member = members.find((item) => item.userCode === userCode);
  return member?.userName?.trim() || userCode;
}

function toChatMessage(
  message: ImMessage,
  input: { currentUserCode?: string | undefined; members: ImProjectMember[] },
): MessageProps {
  const sender = message.sender ?? '';
  const isSelf = sender && sender === input.currentUserCode;
  const createdAt = getImMessageTimestamp(message);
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
    status: 'sent',
    user: {
      name: isSelf ? '我' : message.senderName?.trim() || getMemberName(input.members, sender),
    },
  };
}

function renderMessageContent(message: MessageProps) {
  const text = String(message.content?.text ?? '');
  return <Bubble content={text} />;
}

export function ProjectImPanel({
  applicationId,
  topUnit,
  currentUserCode,
  projectName,
  members,
  activeTarget,
  onOpenGroupChat,
}: ProjectImPanelProps) {
  const {
    api,
    connected,
    error: connectionError,
    clearError: clearConnectionError,
    messages,
    mergeMessages,
    sendPrivateMessage,
    sendGroupMessage,
    markChatRead,
    markGroupRead,
  } = useImConnection();
  const [loading, setLoading] = React.useState(false);
  const [groupLoading, setGroupLoading] = React.useState(false);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [projectGroup, setProjectGroup] = React.useState<ImGroup | undefined>(undefined);
  const activeError = error ?? connectionError;

  const resolvedTarget = React.useMemo<ImChatTarget | undefined>(() => {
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

  const chatMessages = React.useMemo(
    () =>
      sortImMessages(messages).map((message) => toChatMessage(message, { currentUserCode, members })),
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

  const loadMessages = React.useCallback(async () => {
    if (!api || !resolvedTarget) {
      return;
    }
    setLoading(true);
    setError(undefined);
    try {
      const result =
        resolvedTarget.type === 'group'
          ? await api.listGroupMessages(resolvedTarget.id)
          : await api.listChatMessages(resolvedTarget.id);
      mergeMessages(result);
      if (resolvedTarget.type === 'group') {
        await api.markGroupRead(resolvedTarget.id);
        markGroupRead(resolvedTarget.id);
      } else {
        await api.markChatRead(resolvedTarget.id);
        markChatRead(resolvedTarget.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '消息加载失败');
    } finally {
      setLoading(false);
    }
  }, [api, markChatRead, markGroupRead, mergeMessages, resolvedTarget]);

  React.useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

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
      isGroupImMessageForTarget(latestMessage, resolvedTarget.id)
    ) {
      markGroupRead(resolvedTarget.id);
    }
    if (
      resolvedTarget.type === 'private' &&
      isPrivateImMessageForTarget(latestMessage, resolvedTarget.id, currentUserCode)
    ) {
      markChatRead(resolvedTarget.id);
    }
  }, [currentUserCode, markChatRead, markGroupRead, messages, resolvedTarget]);

  const visibleMessages = React.useMemo(() => {
    if (!resolvedTarget) {
      return [];
    }
    return chatMessages.filter((message) => {
      const raw = message.content?.raw as ImMessage | undefined;
      if (!raw) {
        return true;
      }
      return resolvedTarget.type === 'group'
        ? isGroupImMessageForTarget(raw, resolvedTarget.id)
        : isPrivateImMessageForTarget(raw, resolvedTarget.id, currentUserCode);
    });
  }, [chatMessages, currentUserCode, resolvedTarget]);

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

  if (!api) {
    return (
      <div className="project-im-panel project-im-panel--empty">
        <Empty description="当前宿主未提供后端服务" />
      </div>
    );
  }

  if (!applicationId || !topUnit) {
    return (
      <div className="project-im-panel project-im-panel--empty">
        <Empty description="缺少项目或租户上下文" />
      </div>
    );
  }

  return (
    <div className="project-im-panel">
      <div className="project-im-panel__header">
        <div className="project-im-panel__title">
          {resolvedTarget?.type === 'private' ? (
            <MessageCircle size={16} />
          ) : (
            <Users size={16} />
          )}
          <span>{resolvedTarget?.title || '项目群聊'}</span>
        </div>
        <div className="project-im-panel__actions">
          {activeTarget?.type === 'private' ? (
            <Button size="small" icon={<Users size={14} />} onClick={onOpenGroupChat}>
              群聊
            </Button>
          ) : null}
          <Tooltip title={connected ? '长连接已连接' : '长连接重连中'}>
            <span
              className={
                connected
                  ? 'project-im-panel__status project-im-panel__status--online'
                  : 'project-im-panel__status'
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
          className="project-im-panel__alert"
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
        <div className="project-im-panel__loading">
          <Spin />
        </div>
      ) : !resolvedTarget ? (
        <div className="project-im-panel__empty">
          <Empty description="正在准备项目会话" />
        </div>
      ) : (
        <div className="project-im-panel__chat">
          <Chat
            messages={visibleMessages}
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
