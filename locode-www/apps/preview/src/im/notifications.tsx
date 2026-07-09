import { useCallback, useMemo, useRef } from 'react';
import type { NotificationInstance } from 'antd/es/notification/interface';
import { MessageCircleMore } from 'lucide-react';
import { createApi, getMessageKey, type ChatTarget, type Message as ImMessage } from '@shenbi/editor-plugin-im';
import { getProjectDisplayName, type ActiveProjectConfig } from '../constants';

function getImNotificationDescription(message: ImMessage): string {
  if (message.contentType === 'markdown' && message.content?.trim()) {
    return message.content.trim();
  }
  if (message.contentType === 'image') {
    return '[图片]';
  }
  if (message.contentType === 'file') {
    return '[文件]';
  }
  return message.content?.trim() || '你有一条新的聊天消息';
}

export interface UseImNotificationsOptions {
  backendRequest?: (<T>(
    path: string,
    options?: { method?: string; query?: Record<string, unknown>; body?: unknown },
  ) => Promise<T>) | undefined;
  notificationApi: NotificationInstance;
  activeProjectConfig?: ActiveProjectConfig | null | undefined;
  runtimeProjectId?: string | undefined;
  title?: string | undefined;
  onOpenChat: (target?: ChatTarget | undefined) => void;
}

export function useImNotifications({
  backendRequest,
  notificationApi,
  activeProjectConfig,
  runtimeProjectId,
  title,
  onOpenChat,
}: UseImNotificationsOptions) {
  const imApi = useMemo(() => (backendRequest ? createApi(backendRequest) : undefined), [backendRequest]);
  const groupTitleCacheRef = useRef(new Map<string, string>());
  const recentImNotificationKeysRef = useRef(new Map<string, number>());
  const activeImNotificationKeysRef = useRef(new Set<string>());

  const handleIncomingImMessage = useCallback(
    async (message: ImMessage) => {
      if (document.visibilityState === 'hidden') {
        return;
      }

      const messageKey = getMessageKey(message);
      const now = Date.now();
      const previousNotifyAt = recentImNotificationKeysRef.current.get(messageKey);
      if (previousNotifyAt && now - previousNotifyAt < 5000) {
        return;
      }
      recentImNotificationKeysRef.current.set(messageKey, now);
      for (const [key, timestamp] of recentImNotificationKeysRef.current) {
        if (now - timestamp > 60000) {
          recentImNotificationKeysRef.current.delete(key);
        }
      }

      const sender = message.sender?.trim();
      const groupId = message.groupId?.trim();
      const isGroupMessage = message.msgType === 'G';
      if (!sender && !isGroupMessage) {
        return;
      }

      const activeProjectTitle = title ?? getProjectDisplayName(activeProjectConfig) ?? runtimeProjectId;
      let groupTitle = activeProjectTitle || '项目群聊';
      if (isGroupMessage && groupId) {
        const cachedTitle = groupTitleCacheRef.current.get(groupId);
        if (cachedTitle) {
          groupTitle = cachedTitle;
        } else if (imApi) {
          try {
            const group = await imApi.getGroup(groupId);
            const resolvedGroupTitle = group.groupName?.trim() || activeProjectTitle || '项目群聊';
            groupTitleCacheRef.current.set(groupId, resolvedGroupTitle);
            groupTitle = resolvedGroupTitle;
          } catch {
            groupTitle = activeProjectTitle || '项目群聊';
          }
        }
      }

      const senderName = message.senderName?.trim() || sender || '新消息';
      const notificationTitle = isGroupMessage ? `${groupTitle} · ${senderName}` : senderName;
      const description = getImNotificationDescription(message);
      const target: ChatTarget | undefined = isGroupMessage
        ? groupId
          ? {
            type: 'group',
            id: groupId,
            title: groupTitle,
          }
          : undefined
        : sender
          ? {
            type: 'private',
            id: sender,
            title: notificationTitle,
          }
          : undefined;

      const key = `im-message-${messageKey}`;
      activeImNotificationKeysRef.current.add(key);
      notificationApi.success({
        key,
        title: notificationTitle,
        description,
        icon: <MessageCircleMore size={20} />,
        duration: 10,
        className: 'preview-im-notification',
        onClick: () => {
          for (const activeKey of activeImNotificationKeysRef.current) {
            notificationApi.destroy(activeKey);
          }
          activeImNotificationKeysRef.current.clear();
          onOpenChat(target);
        },
        onClose: () => {
          activeImNotificationKeysRef.current.delete(key);
        },
      });
    },
    [activeProjectConfig, imApi, notificationApi, onOpenChat, runtimeProjectId, title],
  );

  return {
    handleIncomingImMessage,
  };
}
