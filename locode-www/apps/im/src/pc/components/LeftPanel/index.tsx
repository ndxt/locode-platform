import { useEffect, useState } from 'react';
import { Badge, Spin, Avatar, Tabs } from 'antd';
import { UserOutlined, TeamOutlined } from '@ant-design/icons';
import { useImStore } from '../../../store/imStore';
import { fetchConversations, fetchTotalUnread } from '../../../api/imApi';
import type { ConversationItem } from '../../../types/im';

function formatTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return isToday
    ? d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
}

function ConversationRow({
  conv,
  isOnline,
  isSelected,
  onClick,
}: {
  conv: ConversationItem;
  isOnline: boolean;
  isSelected: boolean;
  onClick: () => void;
}) {
  const isGroup = conv.conversationType === 'G';
  return (
    <div
      className={`flex items-center gap-3 px-3 py-2 cursor-pointer border-b border-gray-100 ${
        isSelected ? 'bg-blue-50' : 'hover:bg-gray-50'
      }`}
      onClick={onClick}
    >
      <div className="relative flex-shrink-0">
        <Avatar
          size={40}
          icon={isGroup ? <TeamOutlined /> : <UserOutlined />}
          className={isGroup ? 'bg-green-500' : 'bg-blue-500'}
        />
        {!isGroup && isOnline && (
          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-400 border-2 border-white rounded-full" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <span className="font-medium text-gray-800 truncate text-sm">{conv.targetName}</span>
          <span className="text-xs text-gray-400 flex-shrink-0 ml-2">
            {formatTime(conv.lastMsgTime)}
          </span>
        </div>
        <div className="flex items-center justify-between mt-0.5">
          <span className="text-xs text-gray-500 truncate">
            {conv.lastMsgContent ?? '暂无消息'}
          </span>
          {conv.unreadCount > 0 && (
            <Badge count={conv.unreadCount} size="small" className="flex-shrink-0 ml-2" />
          )}
        </div>
      </div>
    </div>
  );
}

export default function LeftPanel() {
  const {
    conversations,
    totalUnread,
    onlineUsers,
    selectedConversation,
    setConversations,
    setTotalUnread,
    setSelectedConversation,
    authToken,
  } = useImStore();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authToken) return;

    setLoading(true);
    setError(null);
    Promise.all([
      fetchConversations().then((res) => setConversations(res.objList)),
      fetchTotalUnread().then((res) => setTotalUnread(res.totalUnreadCount ?? 0)),
    ])
      .catch((e: unknown) => setError(e instanceof Error ? e.message : '加载失败'))
      .finally(() => setLoading(false));
  }, [authToken, setConversations, setTotalUnread]);

  const handleSelectConversation = (conv: ConversationItem) => {
    setSelectedConversation(conv);
  };

  if (!authToken) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        未登录
      </div>
    );
  }

  const contactConversations = conversations.filter((c) => c.conversationType === 'C');
  const groupConversations = conversations.filter((c) => c.conversationType === 'G');

  const items = [
    {
      key: 'contacts',
      label: '联系人',
      children: (
        <div className="flex flex-col h-full">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Spin size="small" />
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-32 text-red-400 text-xs px-2 text-center">
              {error}
            </div>
          ) : contactConversations.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
              暂无联系人
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {contactConversations.map((conv) => (
                <ConversationRow
                  key={`${conv.conversationType}-${conv.targetId}`}
                  conv={conv}
                  isOnline={onlineUsers.has(conv.targetId)}
                  isSelected={selectedConversation?.targetId === conv.targetId}
                  onClick={() => handleSelectConversation(conv)}
                />
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'groups',
      label: '群聊',
      children: (
        <div className="flex flex-col h-full">
          {loading ? (
            <div className="flex items-center justify-center h-32">
              <Spin size="small" />
            </div>
          ) : groupConversations.length === 0 ? (
            <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
              暂无群聊
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              {groupConversations.map((conv) => (
                <ConversationRow
                  key={`${conv.conversationType}-${conv.targetId}`}
                  conv={conv}
                  isOnline={false}
                  isSelected={selectedConversation?.targetId === conv.targetId}
                  onClick={() => handleSelectConversation(conv)}
                />
              ))}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'calls',
      label: '通话',
      children: (
        <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
          通话功能开发中
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col h-full bg-white border-r border-gray-200">
      {/* 头部 */}
      <div className="px-3 py-2 border-b border-gray-200 flex items-center justify-between">
        <span className="font-semibold text-gray-800 text-sm">消息</span>
        {totalUnread > 0 && <Badge count={totalUnread} size="small" />}
      </div>

      {/* 标签页 */}
      <div className="flex-1 overflow-hidden">
        <Tabs
          items={items}
          size="small"
          tabBarStyle={{ margin: 0, padding: '0 8px' }}
          style={{ height: '100%' }}
        />
      </div>
    </div>
  );
}
