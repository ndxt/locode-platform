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

type InlineSystemMessage =
  | AgentThoughtTraceMessage
  | AgentTurnActivityMessage
  | AgentStatusLogMessage;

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

function CompactStatusLogRow({ message }: { message: AgentStatusLogMessage }) {
  const textClassName =
    message.level === 'error'
      ? 'text-red-400'
      : message.level === 'success'
        ? 'text-text-primary'
        : 'text-text-secondary';

  return (
    <div className="rounded-md border border-border-ide bg-bg-panel px-2.5 py-2">
      <div className="flex items-center justify-between gap-3 text-[10px] tracking-wide text-text-secondary">
        <span>{describeStatusLevel(message.level)}</span>
        <span>{formatTimestamp(message.timestamp)}</span>
      </div>
      <div className={`mt-0.5 text-[11px] leading-4 ${textClassName}`}>{message.content}</div>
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

function isInlineSystemMessage(message: AgentDisplayMessage): message is InlineSystemMessage {
  return (
    message.kind === 'thought_trace'
    || message.kind === 'turn_activity'
    || message.kind === 'status_log'
  );
}

function AgentSystemGroup({
  messages,
  onToggleThought,
  onToggleActivity,
}: {
  messages: InlineSystemMessage[];
  onToggleThought: ((messageId: string) => void) | undefined;
  onToggleActivity: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="flex justify-start">
      <div className="max-w-[92%] rounded-xl border border-border-ide bg-bg-canvas px-2.5 py-2">
        <div className="mb-2 flex items-center justify-between gap-3 text-[10px] tracking-wide text-text-secondary">
          <span>本轮执行</span>
          <span>{formatTimestamp(messages[messages.length - 1]?.timestamp ?? Date.now())}</span>
        </div>
        <div className="flex flex-col gap-1.5">
          {messages.map((message) => {
            switch (message.kind) {
              case 'thought_trace':
                return (
                  <ThoughtTraceCard
                    key={message.id}
                    message={message}
                    embedded
                    onToggle={(messageId) => onToggleThought?.(messageId)}
                  />
                );
              case 'turn_activity':
                return (
                  <TurnActivityCard
                    key={message.id}
                    message={message}
                    embedded
                    onToggle={(messageId) => onToggleActivity?.(messageId)}
                  />
                );
              case 'status_log':
                return <CompactStatusLogRow key={message.id} message={message} />;
              default:
                return null;
            }
          })}
        </div>
      </div>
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
  const blocks: Array<
    | { kind: 'single'; message: AgentDisplayMessage }
    | { kind: 'system-group'; messages: InlineSystemMessage[] }
  > = [];

  for (const message of messages) {
    if (!isInlineSystemMessage(message)) {
      blocks.push({ kind: 'single', message });
      continue;
    }
    const previous = blocks[blocks.length - 1];
    if (previous?.kind === 'system-group') {
      previous.messages.push(message);
      continue;
    }
    blocks.push({ kind: 'system-group', messages: [message] });
  }

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, index) => {
        if (block.kind === 'system-group') {
          return (
            <AgentSystemGroup
              key={`system-group-${index}`}
              messages={block.messages}
              onToggleThought={onToggleThought}
              onToggleActivity={onToggleActivity}
            />
          );
        }

        const { message } = block;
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
