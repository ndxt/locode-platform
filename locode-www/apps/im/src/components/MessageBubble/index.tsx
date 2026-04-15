import type { ImMessage } from '../../types/im';

interface Props {
  msg: ImMessage;
  currentUser: string;
}

function formatTime(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
}

export default function MessageBubble({ msg, currentUser }: Props) {
  if (msg.contentType !== 'text') return null;

  const isSelf = msg.sender === currentUser;

  return (
    <div className={`flex items-end gap-2 mb-3 ${isSelf ? 'flex-row-reverse' : 'flex-row'}`}>
      <div className="flex flex-col max-w-[70%]">
        {!isSelf && (
          <span className="text-xs text-gray-400 mb-1 px-1">
            {msg.senderName ?? msg.sender}
          </span>
        )}
        <div
          className={`px-3 py-2 rounded-2xl text-sm break-words whitespace-pre-wrap ${
            isSelf
              ? 'bg-blue-500 text-white rounded-br-sm'
              : 'bg-white text-gray-800 rounded-bl-sm shadow-sm'
          }`}
        >
          {msg.content}
        </div>
        <span className={`text-xs text-gray-400 mt-1 px-1 ${isSelf ? 'text-right' : 'text-left'}`}>
          {formatTime(msg.sendTime)}
        </span>
      </div>
    </div>
  );
}
