import {
  getConversationKey,
  getMessageClientId,
  getMessageTimestamp,
  sortMessages,
  uniqueMessages,
} from '@shenbi/im/message-utils';
import type { ChatTarget, Conversation, Group, GroupMember, Message } from '@shenbi/im/types';
import { chatText } from './strings';

export interface Contact {
  userCode: string;
  userName: string;
  loginName?: string;
  avatar?: string;
}
export interface History {
  items: Message[];
  page: number;
  hasMore: boolean;
  loading: boolean;
  error?: string;
}
export interface NativeImState {
  status: 'connecting' | 'connected' | 'disconnected';
  userCode: string;
  userName: string;
  topUnit: string;
  conversations: Conversation[];
  inboxPage: number;
  inboxMore: boolean;
  inboxLoading: boolean;
  totalUnread: number;
  histories: Record<string, History>;
  drafts: Record<string, string>;
  contacts: Contact[];
  contactPage: number;
  contactsMore: boolean;
  contactsLoading: boolean;
  contactSearch: string;
  groups: Group[];
  directoryError?: string;
  error?: string;
  notification?: { target: ChatTarget; message: Message };
}
export const emptyState = (): NativeImState => ({
  status: 'connecting',
  userCode: '',
  userName: '',
  topUnit: '',
  conversations: [],
  inboxPage: 0,
  inboxMore: true,
  inboxLoading: false,
  totalUnread: 0,
  histories: {},
  drafts: {},
  contacts: [],
  contactPage: 0,
  contactsMore: true,
  contactsLoading: false,
  contactSearch: '',
  groups: [],
});
export const targetKey = (target: ChatTarget) =>
  (target.type === 'group' ? 'G:' : 'C:') + target.id;
export const newHistory = (): History => ({ items: [], page: 0, hasMore: true, loading: false });
export function rows<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  for (const name of ['objList', 'rows', 'records', 'list', 'data']) {
    if (Array.isArray(record[name])) return record[name] as T[];
  }
  return [];
}
export function normalizeConversation(row: Conversation): Conversation {
  const raw = row as Record<string, unknown>;
  const field = (key: string) => raw[key] ?? raw[key.toLowerCase()];
  return {
    conversationType: String(field('conversationType') || ''),
    targetId: String(field('targetId') || ''),
    targetName: String(field('targetName') || ''),
    lastMsgContent: String(field('lastMsgContent') || ''),
    lastMsgType: String(field('lastMsgType') || ''),
    lastMsgTime: field('lastMsgTime') as Conversation['lastMsgTime'],
    unreadCount: Math.max(0, Number(field('unreadCount')) || 0),
  };
}
export function conversationTarget(row: Conversation): ChatTarget {
  return {
    type: row.conversationType === 'G' ? 'group' : 'private',
    id: row.targetId || '',
    title: row.targetName || row.targetId || '',
  };
}
export function mergeHistory(previous: Message[], incoming: Message[]): Message[] {
  return sortMessages(uniqueMessages([...previous, ...incoming]));
}
export function messageSummary(message: Pick<Message, 'content' | 'contentType'>): string {
  if (message.contentType === 'image') return chatText('image');
  if (message.contentType === 'file') return chatText('file');
  if (!message.contentType || message.contentType === 'text') return message.content || '';
  return chatText('unknownMessage');
}
export function groupPermissions(group: Group, member: GroupMember | undefined, userCode: string) {
  const ordinary = group.groupType === 'G';
  const owner = group.creator === userCode;
  const admin = owner || member?.roleCode === 'O' || member?.roleCode === 'M';
  return {
    invite: ordinary && Boolean(member),
    edit: ordinary && admin,
    remove: ordinary && admin,
    dissolve: ordinary && owner,
    leave: ordinary && Boolean(member) && !owner,
  };
}
export function applyIncoming(
  state: NativeImState,
  message: Message,
  readingKey?: string,
): NativeImState {
  const key = getConversationKey(message, state.userCode);
  if (!key) return state;
  const history = state.histories[key] || newHistory();
  const clientId = getMessageClientId(message);
  const duplicate = history.items.some(
    (row) =>
      (row.msgId && row.msgId === message.msgId) ||
      (clientId && getMessageClientId(row) === clientId),
  );
  const incoming = message.sender !== state.userCode;
  const bump = incoming && !duplicate && readingKey !== key;
  const old = state.conversations.find((row) => targetKey(conversationTarget(row)) === key);
  const next: Conversation = {
    ...old,
    conversationType: message.msgType,
    targetId: key.slice(2),
    targetName:
      old?.targetName ||
      (message.msgType === 'G'
        ? state.groups.find((g) => g.groupId === message.groupId)?.groupName
        : state.contacts.find((contact) => contact.userCode === key.slice(2))?.userName ||
          (incoming ? message.senderName : undefined)) ||
      key.slice(2),
    lastMsgContent: message.content,
    lastMsgType: message.contentType,
    lastMsgTime: message.sendTime,
    unreadCount: readingKey === key ? 0 : Number(old?.unreadCount || 0) + (bump ? 1 : 0),
  };
  const isLatest =
    !old?.lastMsgTime ||
    (getMessageTimestamp(message) || 0) >=
      (getMessageTimestamp({ sendTime: old.lastMsgTime }) || 0);
  const conversations = [
    isLatest ? next : { ...old, unreadCount: next.unreadCount },
    ...state.conversations.filter((row) => targetKey(conversationTarget(row)) !== key),
  ].sort(
    (a, b) =>
      (getMessageTimestamp({ sendTime: b.lastMsgTime }) || 0) -
      (getMessageTimestamp({ sendTime: a.lastMsgTime }) || 0),
  );
  return {
    ...state,
    histories: {
      ...state.histories,
      [key]: { ...history, items: mergeHistory(history.items, [message]) },
    },
    conversations,
    totalUnread: state.totalUnread + (bump ? 1 : 0),
    ...(bump ? { notification: { target: conversationTarget(next), message } } : {}),
  };
}
export interface FilePayload {
  url: string;
  fileId?: string;
  name: string;
  size?: number;
  mime?: string;
}
export function parseFile(message: Message): FilePayload {
  if (message.contentType === 'file') {
    try {
      const data = JSON.parse(message.content || '{}') as FilePayload;
      return {
        ...data,
        url: typeof data.url === 'string' ? data.url : '',
        name: data.name || chatText('file'),
      };
    } catch {
      /* Treat historical plain URLs as files. */
    }
  }
  return {
    url: message.content || '',
    name: chatText(message.contentType === 'image' ? 'image' : 'file'),
  };
}
export function resolveFileUrl(baseUrl: string, input: string, fileId?: string): string {
  try {
    if (fileId)
      return baseUrl.replace(/\/$/, '') + '/file/download/file/' + encodeURIComponent(fileId);
    if (/^(https?:|data:)/i.test(input)) {
      const url = new URL(input);
      // Files shared by the web runtime may use its reverse-proxy prefix.
      const marker = url.pathname.indexOf('/file/download/');
      if (marker >= 0) return baseUrl.replace(/\/$/, '') + url.pathname.slice(marker);
      return url.toString();
    }
    const marker = input.indexOf('/file/download/');
    return marker >= 0
      ? baseUrl.replace(/\/$/, '') + input.slice(marker)
      : new URL(input, baseUrl + '/').toString();
  } catch {
    return '';
  }
}
export function fileHeaders(baseUrl: string, url: string, token: string): Record<string, string> {
  try {
    return new URL(url).origin === new URL(baseUrl).origin ? { 'x-auth-token': token } : {};
  } catch {
    return {};
  }
}
export function formatSize(bytes?: number): string {
  if (!bytes) return '';
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
}
