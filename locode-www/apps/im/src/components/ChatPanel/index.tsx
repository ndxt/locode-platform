import { useEffect, useRef, useCallback, useState } from 'react';
import { Alert, Spin } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { createImClient } from '../../ws/imClient';
import { useImStore } from '../../store/imStore';
import { fetchChatMessages, markChatRead } from '../../api/imApi';
import MessageBubble from '../MessageBubble';
import MessageInput from '../MessageInput';
import type { ImMessage } from '../../types/im';

const PAGE_SIZE = 20;

interface ChatPanelProps {
  receiver: string;
  conversationType: 'C' | 'G';
  targetName?: string;
  onBack?: () => void; // 移动端用，PC 端不传
}

export default function ChatPanel({
  receiver,
  conversationType,
  targetName,
  onBack,
}: ChatPanelProps) {
  const {
    messages,
    currentUser,
    authToken,
    onlineUsers,
    historyPage,
    historyHasMore,
    receiveMessage,
    sendMessage,
    prependMessages,
    setHistoryPage,
    setHistoryHasMore,
    markConversationRead,
    setActiveConversation,
  } = useImStore();

  const listRef = useRef<HTMLDivElement>(null);
  const clientRef = useRef<ReturnType<typeof createImClient> | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [initialLoaded, setInitialLoaded] = useState(false);

  const conversationId = receiver;
  const msgList = messages[conversationId] ?? [];
  const isOnline = onlineUsers.has(receiver);
  const currentPage = historyPage[conversationId] ?? 0;
  const hasMore = historyHasMore[conversationId] ?? true;

  // 标记当前会话为活跃，进入时清零未读
  useEffect(() => {
    if (!receiver) return;
    setActiveConversation(receiver);
    return () => setActiveConversation('');
  }, [receiver, setActiveConversation]);

  // 加载历史消息（首次）
  useEffect(() => {
    if (!authToken || !receiver || initialLoaded) return;

    setLoadingHistory(true);
    fetchChatMessages(receiver, PAGE_SIZE, 1)
      .then((res) => {
        // 后端倒序返回，需要翻转为正序
        prependMessages(conversationId, [...res.objList].reverse());
        setHistoryPage(conversationId, 1);
        setHistoryHasMore(conversationId, res.objList.length >= PAGE_SIZE);
        setInitialLoaded(true);
        // 滚动到底部
        requestAnimationFrame(() => {
          if (listRef.current) {
            listRef.current.scrollTop = listRef.current.scrollHeight;
          }
        });
      })
      .catch(console.error)
      .finally(() => setLoadingHistory(false));
  }, [
    authToken,
    receiver,
    initialLoaded,
    conversationId,
    prependMessages,
    setHistoryPage,
    setHistoryHasMore,
  ]);

  // 进入会话标记已读
  useEffect(() => {
    if (!authToken || !receiver) return;
    markChatRead(receiver)
      .then(() => markConversationRead(receiver))
      .catch(console.error);
  }, [authToken, receiver, markConversationRead]);

  // WebSocket 连接
  useEffect(() => {
    const client = createImClient(authToken ?? undefined);
    clientRef.current = client;

    client.onMessage((msg: ImMessage) => {
      if (useImStore.getState().authToken !== authToken) return;
      if (msg.msgType === 'C' || msg.msgType === 'G') {
        receiveMessage(msg);
        if (msg.sender === receiver) {
          markChatRead(receiver).catch(console.error);
        }
      }
    });

    client.onOnline((msg: ImMessage) => {
      if (useImStore.getState().authToken !== authToken) return;
      const { updateOnlineStatus } = useImStore.getState();
      if (msg.sender) updateOnlineStatus(msg.sender, msg.msgType === 'O');
    });

    client.connect();
    return () => {
      clientRef.current = null;
      client.disconnect();
    };
  }, [authToken, receiver, receiveMessage]);

  // 滚动到顶部加载更多历史
  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el || loadingHistory || !hasMore || !initialLoaded) return;
    if (el.scrollTop > 60) return;

    const prevScrollHeight = el.scrollHeight;
    setLoadingHistory(true);
    const nextPage = currentPage + 1;

    fetchChatMessages(receiver, PAGE_SIZE, nextPage)
      .then((res) => {
        if (res.objList.length === 0) {
          setHistoryHasMore(conversationId, false);
          return;
        }
        prependMessages(conversationId, [...res.objList].reverse());
        setHistoryPage(conversationId, nextPage);
        setHistoryHasMore(conversationId, res.objList.length >= PAGE_SIZE);
        // 保持滚动位置
        requestAnimationFrame(() => {
          if (listRef.current) {
            listRef.current.scrollTop = listRef.current.scrollHeight - prevScrollHeight;
          }
        });
      })
      .catch(console.error)
      .finally(() => setLoadingHistory(false));
  }, [
    loadingHistory,
    hasMore,
    initialLoaded,
    currentPage,
    receiver,
    conversationId,
    prependMessages,
    setHistoryPage,
    setHistoryHasMore,
  ]);

  // 新消息到达时滚动到底部
  useEffect(() => {
    const el = listRef.current;
    if (!el || !initialLoaded) return;
    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    if (isNearBottom) {
      el.scrollTop = el.scrollHeight;
    }
  }, [msgList.length, initialLoaded]);

  const handleSend = (content: string) => {
    if (!currentUser || !authToken) return;
    const client = clientRef.current;
    if (!client?.connected) return;
    client.sendChatMessage(receiver, content);
    const optimistic: ImMessage = {
      msgType: conversationType,
      sender: currentUser,
      receiver,
      content,
      contentType: 'text',
      sendTime: new Date().toISOString(),
      msgState: 'U',
    };
    sendMessage(conversationId, optimistic);
  };

  if (!currentUser) {
    return (
      <div className="flex items-center justify-center h-full">
        <Alert type="warning" title="未设置用户身份" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* 头部 */}
      <div className="px-4 py-3 bg-white border-b border-gray-200 flex items-center gap-3">
        {onBack && <ArrowLeftOutlined className="text-gray-500 cursor-pointer" onClick={onBack} />}
        <div className="flex items-center gap-2 flex-1">
          <span className="font-medium text-gray-800">{targetName || receiver}</span>
          {conversationType === 'C' && isOnline && (
            <span className="text-xs text-green-500">在线</span>
          )}
        </div>
      </div>

      {/* 消息列表 */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3" onScroll={handleScroll}>
        {loadingHistory && (
          <div className="flex justify-center py-2">
            <Spin size="small" />
          </div>
        )}
        {!hasMore && msgList.length > 0 && (
          <div className="text-center text-gray-400 text-xs py-2">已加载全部消息</div>
        )}
        {msgList.length === 0 && !loadingHistory && (
          <div className="text-center text-gray-400 text-sm mt-8">暂无消息，发送第一条吧</div>
        )}
        {msgList.map((msg, i) => (
          <MessageBubble key={msg.msgId ?? i} msg={msg} currentUser={currentUser} />
        ))}
      </div>

      {/* 输入框 */}
      <MessageInput onSend={handleSend} />
    </div>
  );
}
