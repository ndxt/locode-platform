import { useEffect, useRef } from 'react';
import { Alert } from 'antd';
import { createImClient } from '../../ws/imClient';
import { useImStore } from '../../store/imStore';
import MessageBubble from '../../components/MessageBubble';
import MessageInput from '../../components/MessageInput';
import type { ImMessage } from '../../types/im';

interface Props {
  receiver: string;
}

export default function ChatWindow({ receiver }: Props) {
  const { messages, currentUser, authToken, receiveMessage, sendMessage } = useImStore();
  const listRef = useRef<HTMLDivElement>(null);
  const conversationId = receiver;
  const msgList = messages[conversationId] ?? [];

  useEffect(() => {
    const client = createImClient(authToken ?? undefined);

    client.onMessage((msg: ImMessage) => {
      if (msg.msgType === 'C' || msg.msgType === 'G') {
        receiveMessage(msg);
      }
    });

    client.onOnline((msg: ImMessage) => {
      const { updateOnlineStatus } = useImStore.getState();
      if (msg.sender) {
        updateOnlineStatus(msg.sender, msg.msgType === 'O');
      }
    });

    client.connect();

    return () => {
      client.disconnect();
    };
  }, [authToken, receiveMessage]);

  // 滚动到底部
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [msgList.length]);

  const handleSend = (content: string) => {
    if (!currentUser || !authToken) return;
    const client = createImClient(authToken);
    client.sendChatMessage(receiver, content);
    const optimistic: ImMessage = {
      msgType: 'C',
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
        <Alert type="warning" message="未设置用户身份，请通过 URL 参数传入 userCode" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* 头部 */}
      <div className="px-4 py-3 bg-white border-b border-gray-200 font-medium text-gray-700">
        与 {receiver} 的对话
      </div>

      {/* 消息列表 */}
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-3">
        {msgList.length === 0 && (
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
