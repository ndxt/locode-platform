import type {
  AgentAssistantTextMessage,
  AgentConfirmationRequestMessage,
  AgentDisplayMessage,
  AgentStatusLogMessage,
  AgentSummaryFileChange,
  AgentThoughtTraceMessage,
  AgentTurnActivityMessage,
  AgentUserTextMessage,
} from '../agent/types';
import { AgentTurnSummaryCard } from './AgentTurnSummaryCard';
import { DeleteConfirmationMessageCard } from './DeleteConfirmationMessageCard';
import { ThoughtTraceCard } from './ThoughtTraceCard';
import { TurnActivityCard } from './TurnActivityCard';

interface AgentMessageListProps {
  messages: AgentDisplayMessage[];
  onOpenFile?: (file: AgentSummaryFileChange) => void;
  onToggleThought?(messageId: string): void;
  onToggleActivity?(messageId: string): void;
  onConfirmRequest?(messageId: string): void;
  onCancelRequest?(messageId: string): void;
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function describeConversationRole(message: AgentUserTextMessage | AgentAssistantTextMessage): string {
  return message.role === 'user' ? '你' : 'AI Agent';
}

function describeStatusLevel(level: AgentStatusLogMessage['level']): string {
  if (level === 'success') {
    return '结果';
  }
  if (level === 'error') {
    return '错误';
  }
  return '过程';
}

function ConversationMessageCard({
  message,
}: {
  message: AgentUserTextMessage | AgentAssistantTextMessage;
}) {
  const isUser = message.role === 'user';
  if (!isUser && !message.content) {
    return null;
  }
  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[92%] rounded-lg border px-3 py-2 text-[12px] leading-5 whitespace-pre-wrap ${
          isUser
            ? 'border-primary/40 bg-primary/12 text-text-primary'
            : 'border-border-ide bg-bg-panel text-text-primary'
        }`}
      >
        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
          <span>{describeConversationRole(message)}</span>
          <span>{formatTimestamp(message.timestamp)}</span>
        </div>
        <div>{message.content}</div>
      </div>
    </div>
  );
}

function StatusLogCard({ message }: { message: AgentStatusLogMessage }) {
  const textClassName =
    message.level === 'error'
      ? 'text-red-400'
      : message.level === 'success'
        ? 'text-text-primary'
        : 'text-text-secondary';

  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] rounded-lg border border-border-ide bg-bg-canvas px-3 py-2 text-[12px] leading-5 whitespace-pre-wrap">
        <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
          <span>{describeStatusLevel(message.level)}</span>
          <span>{formatTimestamp(message.timestamp)}</span>
        </div>
        <div className={textClassName}>{message.content}</div>
      </div>
    </div>
  );
}

function ThoughtCard({
  message,
  onToggleThought,
}: {
  message: AgentThoughtTraceMessage;
  onToggleThought: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="flex justify-start">
      <ThoughtTraceCard
        message={message}
        onToggle={(messageId) => onToggleThought?.(messageId)}
      />
    </div>
  );
}

function ActivityCard({
  message,
  onToggleActivity,
}: {
  message: AgentTurnActivityMessage;
  onToggleActivity: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="flex justify-start">
      <TurnActivityCard
        message={message}
        onToggle={(messageId) => onToggleActivity?.(messageId)}
      />
    </div>
  );
}

function ConfirmationCard({
  message,
  onConfirmRequest,
  onCancelRequest,
}: {
  message: AgentConfirmationRequestMessage;
  onConfirmRequest: ((messageId: string) => void) | undefined;
  onCancelRequest: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="flex justify-start">
      <DeleteConfirmationMessageCard
        message={message}
        onConfirm={(messageId) => onConfirmRequest?.(messageId)}
        onCancel={(messageId) => onCancelRequest?.(messageId)}
      />
    </div>
  );
}

export function AgentMessageList({
  messages,
  onOpenFile,
  onToggleThought,
  onToggleActivity,
  onConfirmRequest,
  onCancelRequest,
}: AgentMessageListProps) {
  return (
    <div className="flex flex-col gap-3">
      {messages.map((message) => {
        switch (message.kind) {
          case 'user_text':
          case 'assistant_text':
            return <ConversationMessageCard key={message.id} message={message} />;
          case 'status_log':
            return <StatusLogCard key={message.id} message={message} />;
          case 'thought_trace':
            return (
              <ThoughtCard
                key={message.id}
                message={message}
                onToggleThought={onToggleThought}
              />
            );
          case 'turn_activity':
            return (
              <ActivityCard
                key={message.id}
                message={message}
                onToggleActivity={onToggleActivity}
              />
            );
          case 'turn_summary':
            return (
              <div key={message.id} className="max-w-[92%]">
                <AgentTurnSummaryCard
                  summary={message.summary}
                  {...(onOpenFile ? { onOpenFile } : {})}
                />
              </div>
            );
          case 'confirmation_request':
            return (
              <ConfirmationCard
                key={message.id}
                message={message}
                onConfirmRequest={onConfirmRequest}
                onCancelRequest={onCancelRequest}
              />
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
