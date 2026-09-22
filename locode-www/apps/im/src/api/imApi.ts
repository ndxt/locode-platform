import type { ConversationItem, ImMessage, PageResult } from '../types/im';
import { useImStore } from '../store/imStore';

const BASE = '/apis';

function getToken(): string | null {
  return useImStore.getState().authToken;
}

function headers(extra?: Record<string, string>): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) h['x-auth-token'] = token;
  return { ...h, ...extra };
}

async function get<T>(path: string, params?: Record<string, string | number>): Promise<T> {
  const token = getToken();
  const url = new URL(BASE + path, window.location.origin);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, String(v)));
  }
  const res = await fetch(url.toString(), { credentials: 'include', headers: headers() });
  const json = (await res.json()) as { code: number; data: T; message?: string };
  if (getToken() !== token) throw new Error('登录身份已变化');
  if (json.code !== 0) throw new Error(json.message ?? '请求失败');
  return json.data;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    method: 'POST',
    credentials: 'include',
    headers: headers(),
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as { code: number; data: T; message?: string };
  if (getToken() !== token) throw new Error('登录身份已变化');
  if (json.code !== 0) throw new Error(json.message ?? '请求失败');
  return json.data;
}

// ── 会话列表 ──────────────────────────────────────────────────────────────────

export function fetchConversations(pageSize = 20, currentPage = 1) {
  return get<PageResult<ConversationItem>>('/im/message/conversations', {
    pageSize,
    currentPage,
  });
}

// ── 消息历史 ──────────────────────────────────────────────────────────────────

export function fetchChatMessages(otherUser: string, pageSize = 20, currentPage = 1) {
  return get<PageResult<ImMessage>>('/im/message/chat', {
    otherUser,
    pageSize,
    currentPage,
  });
}

// ── 标记已读 ──────────────────────────────────────────────────────────────────

export function markChatRead(sender: string) {
  return post<void>('/im/message/chat/read', { sender });
}

// ── 未读数 ────────────────────────────────────────────────────────────────────

export interface UnreadCountResult {
  totalUnreadCount?: number;
  chatUnreadCount?: number;
  groupUnreadCount?: number;
}

export function fetchTotalUnread() {
  return get<UnreadCountResult>('/im/message/unread/count');
}

export function fetchChatUnread(sender: string) {
  return get<UnreadCountResult>('/im/message/unread/count', { sender });
}
