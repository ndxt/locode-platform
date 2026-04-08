import type { AgentDisplayMessage } from '../agent/types';

interface AgentMessageListProps {
  messages: AgentDisplayMessage[];
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AgentMessageList({ messages }: AgentMessageListProps) {
  return (
    <div className="flex flex-col gap-3">
      {messages.map((message) => {
        const isUser = message.role === 'user';
        const isSystem = message.role === 'system';
        return (
          <div key={message.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[92%] rounded-lg border px-3 py-2 text-[12px] leading-5 whitespace-pre-wrap ${
                isUser
                  ? 'border-primary/40 bg-primary/12 text-text-primary'
                  : isSystem
                    ? 'border-border-ide bg-bg-canvas text-text-secondary'
                    : 'border-border-ide bg-bg-panel text-text-primary'
              }`}
            >
              <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
                <span>{message.role}</span>
                <span>{formatTimestamp(message.timestamp)}</span>
              </div>
              <div>{message.content || (message.role === 'assistant' ? '...' : '')}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
