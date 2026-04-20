import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Spin, Avatar } from 'antd';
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
  onClick,
}: {
  conv: ConversationItem;
  isOnline: boolean;
  onClick: () => void;
}) {
  const isGroup = conv.conversationType === 'G';
  return (
    <div
      className="flex items-center gap-3 px-4 py-3 hover:bg-gray-50 cursor-pointer border-b border-gray-100"
      onClick={onClick}
    >
      <div className="relative flex-shrink-0">
        <Avatar
          size={44}
          icon={isGroup ? <TeamOutlined /> : <UserOutlined />}
          className={isGroup ? 'bg-green-500' : 'bg-blue-500'}
        />
        {!isGroup && isOnline && (
          <span className="absolute bottom-0 right-0 w-3 h-3 bg-green-400 border-2 border-white rounded-full" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between">
          <span className="font-medium text-gray-800 truncate">{conv.targetName}</span>
          <span className="text-xs text-gray-400 flex-shrink-0 ml-2">
            {formatTime(conv.lastMsgTime)}
          </span>
        </div>
        <div className="flex items-center justify-between mt-0.5">
          <span className="text-sm text-gray-500 truncate">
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

export default function ConversationList() {
  const navigate = useNavigate();
  const {
    conversations,
    totalUnread,
    onlineUsers,
    setConversations,
    setTotalUnread,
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

  const handleClick = (conv: ConversationItem) => {
    if (conv.conversationType === 'C') {
      navigate(`/chat/${conv.targetId}`);
    } else {
      navigate(`/group/${conv.targetId}`);
    }
  };

  if (!authToken) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        未登录，请先认证
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* 头部 */}
      <div className="px-4 py-3 bg-white border-b border-gray-200 flex items-center justify-between">
        <span className="font-semibold text-gray-800 text-base">消息</span>
        {totalUnread > 0 && (
          <Badge count={totalUnread} size="small" />
        )}
      </div>

      {/* 列表 */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center h-32">
            <Spin />
          </div>
        ) : error ? (
          <div className="flex items-center justify-center h-32 text-red-400 text-sm px-4 text-center">
            {error}
          </div>
        ) : conversations.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-gray-400 text-sm">
            暂无会话
          </div>
        ) : (
          conversations.map((conv) => (
            <ConversationRow
              key={`${conv.conversationType}-${conv.targetId}`}
              conv={conv}
              isOnline={onlineUsers.has(conv.targetId)}
              onClick={() => handleClick(conv)}
            />
          ))
        )}
      </div>
    </div>
  );
}
