import { create } from 'zustand';
import type { ConversationItem, ImMessage } from '../types/im';
import {
  getLocodeCache,
  setLocodeCache,
  clearLocodeAuthCache,
} from '../../../locode-shell/src/locode/client';

interface ImState {
  // 认证
  currentUser: string | null;
  authToken: string | null;

  // 会话列表
  conversations: ConversationItem[];
  totalUnread: number;
  activeConversationId: string | null;
  selectedConversation: ConversationItem | null; // PC 端选中的会话

  // 消息缓存：key = targetId（私聊为对方 userCode，群聊为 groupId）
  messages: Record<string, ImMessage[]>;

  // 在线用户
  onlineUsers: Set<string>;

  // 历史消息分页状态
  historyPage: Record<string, number>; // 当前已加载页
  historyHasMore: Record<string, boolean>; // 是否还有更多

  // actions
  setAuth: (token: string, userCode: string) => void;
  setConversations: (convs: ConversationItem[]) => void;
  setTotalUnread: (count: number) => void;
  setActiveConversation: (id: string) => void;
  setSelectedConversation: (conv: ConversationItem | null) => void;
  markConversationRead: (targetId: string) => void;
  receiveMessage: (msg: ImMessage) => void;
  sendMessage: (conversationId: string, msg: ImMessage) => void;
  prependMessages: (conversationId: string, msgs: ImMessage[]) => void;
  setHistoryPage: (conversationId: string, page: number) => void;
  setHistoryHasMore: (conversationId: string, hasMore: boolean) => void;
  updateOnlineStatus: (userCode: string, online: boolean) => void;
}

export const useImStore = create<ImState>((set, get) => ({
  currentUser: null,
  authToken: null,
  conversations: [],
  totalUnread: 0,
  activeConversationId: null,
  selectedConversation: null,
  messages: {},
  onlineUsers: new Set(),
  historyPage: {},
  historyHasMore: {},

  setAuth: (token, userCode) => {
    const cachedUser = getLocodeCache().user as Record<string, unknown> | undefined;
    if (token) {
      if (cachedUser?.userCode !== userCode) clearLocodeAuthCache();
      setLocodeCache({
        accessToken: token,
        user: cachedUser?.userCode === userCode ? cachedUser : { userCode },
      });
    } else clearLocodeAuthCache();
    if (get().authToken === token && get().currentUser === userCode) return;
    // A new login cannot inherit another user's conversation or in-flight UI state.
    set({
      authToken: token,
      currentUser: userCode,
      conversations: [],
      totalUnread: 0,
      activeConversationId: null,
      selectedConversation: null,
      messages: {},
      onlineUsers: new Set(),
      historyPage: {},
      historyHasMore: {},
    });
  },

  setConversations: (convs) => set({ conversations: convs }),

  setTotalUnread: (count) => set({ totalUnread: count }),

  setActiveConversation: (id) => set({ activeConversationId: id }),

  setSelectedConversation: (conv) => set({ selectedConversation: conv }),

  markConversationRead: (targetId) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.targetId === targetId ? { ...c, unreadCount: 0 } : c,
      ),
      totalUnread: Math.max(
        0,
        state.totalUnread -
          (state.conversations.find((c) => c.targetId === targetId)?.unreadCount ?? 0),
      ),
    })),

  receiveMessage: (msg) => {
    const key = msg.groupId ?? msg.sender ?? 'unknown';
    const { activeConversationId } = get();
    set((state) => {
      // 追加消息
      const updated: ImState['messages'] = {
        ...state.messages,
        [key]: [...(state.messages[key] ?? []), msg],
      };

      // 更新会话列表摘要
      const isActive = activeConversationId === key;
      const conversations = state.conversations.map((c): ConversationItem => {
        if (c.targetId !== key) return c;
        return {
          ...c,
          ...(msg.content !== undefined && { lastMsgContent: msg.content }),
          ...(msg.sendTime !== undefined && { lastMsgTime: msg.sendTime }),
          ...(msg.contentType !== undefined && { lastMsgType: msg.contentType }),
          unreadCount: isActive ? 0 : c.unreadCount + 1,
        };
      });

      // 若会话不在列表中（首次收到该用户消息），不在此处新增，等下次刷新会话列表
      const totalUnread = isActive ? state.totalUnread : state.totalUnread + 1;

      return { messages: updated, conversations, totalUnread };
    });
  },

  sendMessage: (conversationId, msg) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [conversationId]: [...(state.messages[conversationId] ?? []), msg],
      },
    })),

  prependMessages: (conversationId, msgs) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [conversationId]: [...msgs, ...(state.messages[conversationId] ?? [])],
      },
    })),

  setHistoryPage: (conversationId, page) =>
    set((state) => ({ historyPage: { ...state.historyPage, [conversationId]: page } })),

  setHistoryHasMore: (conversationId, hasMore) =>
    set((state) => ({
      historyHasMore: { ...state.historyHasMore, [conversationId]: hasMore },
    })),

  updateOnlineStatus: (userCode, online) =>
    set((state) => {
      const next = new Set(state.onlineUsers);
      if (online) next.add(userCode);
      else next.delete(userCode);
      return { onlineUsers: next };
    }),
}));
