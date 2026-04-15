import { create } from 'zustand';
import type { ImMessage } from '../types/im';

interface ImState {
  messages: Record<string, ImMessage[]>;
  onlineUsers: Set<string>;
  currentUser: string | null;
  authToken: string | null;

  receiveMessage: (msg: ImMessage) => void;
  sendMessage: (conversationId: string, msg: ImMessage) => void;
  setAuth: (token: string, userCode: string) => void;
  updateOnlineStatus: (userCode: string, online: boolean) => void;
}

export const useImStore = create<ImState>((set) => ({
  messages: {},
  onlineUsers: new Set(),
  currentUser: null,
  authToken: null,

  receiveMessage: (msg) => {
    const key = msg.groupId ?? msg.sender ?? 'unknown';
    set((state) => ({
      messages: {
        ...state.messages,
        [key]: [...(state.messages[key] ?? []), msg],
      },
    }));
  },

  sendMessage: (conversationId, msg) => {
    set((state) => ({
      messages: {
        ...state.messages,
        [conversationId]: [...(state.messages[conversationId] ?? []), msg],
      },
    }));
  },

  setAuth: (token, userCode) => {
    set({ authToken: token, currentUser: userCode });
  },

  updateOnlineStatus: (userCode, online) => {
    set((state) => {
      const next = new Set(state.onlineUsers);
      if (online) {
        next.add(userCode);
      } else {
        next.delete(userCode);
      }
      return { onlineUsers: next };
    });
  },
}));
