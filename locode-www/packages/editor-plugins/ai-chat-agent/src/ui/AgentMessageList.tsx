import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  LoaderCircle,
  PauseCircle,
  Sparkles,
} from 'lucide-react';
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

interface AgentMessageListProps {
  messages: AgentDisplayMessage[];
  onOpenFile?: (file: AgentSummaryFileChange) => void;
  onToggleThought?(messageId: string): void;
  onToggleActivity?(messageId: string): void;
  onConfirmRequest?(messageId: string): void;
  onCancelRequest?(messageId: string): void;
}

type TurnFlowMessage =
  | AgentThoughtTraceMessage
  | AgentTurnActivityMessage
  | AgentStatusLogMessage
  | AgentConfirmationRequestMessage;

type TurnBlock =
  | { kind: 'single'; message: AgentDisplayMessage }
  | { kind: 'turn'; messages: TurnFlowMessage[] };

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
  if (level === 'error') {
    return '失败';
  }
  if (level === 'success') {
    return '结果';
  }
  return '过程';
}

function isTurnFlowMessage(message: AgentDisplayMessage): message is TurnFlowMessage {
  return (
    message.kind === 'thought_trace'
    || message.kind === 'turn_activity'
    || message.kind === 'status_log'
    || message.kind === 'confirmation_request'
  );
}

function describeFlowTitle(
  confirmation: AgentConfirmationRequestMessage | undefined,
  activity: AgentTurnActivityMessage | undefined,
): string {
  if (confirmation?.state === 'pending') {
    return '等待你确认';
  }
  if (confirmation?.state === 'cancelled') {
    return '本轮已取消';
  }
  if (confirmation?.state === 'confirmed' && !activity) {
    return '执行计划已确认';
  }
  if (!activity) {
    return '本轮执行';
  }
  switch (activity.status) {
    case 'waiting':
      return '等待你确认';
    case 'running':
      return '执行中';
    case 'failed':
      return '执行失败';
    case 'cancelled':
      return '本轮已取消';
    case 'completed':
      return '执行完成';
    default:
      return '本轮执行';
  }
}

function describeFlowAccent(
  confirmation: AgentConfirmationRequestMessage | undefined,
  activity: AgentTurnActivityMessage | undefined,
): string {
  if (confirmation?.state === 'cancelled' || activity?.status === 'cancelled') {
    return 'bg-slate-400';
  }
  if (confirmation?.state === 'pending' || activity?.status === 'waiting') {
    return 'bg-amber-400';
  }
  if (activity?.status === 'failed') {
    return 'bg-red-400';
  }
  if (activity?.status === 'running') {
    return 'bg-cyan-400';
  }
  if (confirmation?.state === 'confirmed' || activity?.status === 'completed') {
    return 'bg-emerald-400';
  }
  return 'bg-cyan-400';
}

function describeFlowState(
  confirmation: AgentConfirmationRequestMessage | undefined,
  activity: AgentTurnActivityMessage | undefined,
): string {
  if (confirmation?.state === 'pending') {
    return '待确认';
  }
  if (confirmation?.state === 'cancelled' || activity?.status === 'cancelled') {
    return '已取消';
  }
  if (activity?.status === 'waiting') {
    return '等待确认';
  }
  if (activity?.status === 'running') {
    return '执行中';
  }
  if (activity?.status === 'failed') {
    return '失败';
  }
  if (confirmation?.state === 'confirmed' || activity?.status === 'completed') {
    return '已完成';
  }
  return '处理中';
}

function describeThoughtLabel(message: AgentThoughtTraceMessage): string {
  return message.title;
}

function describeActivityIcon(
  confirmation: AgentConfirmationRequestMessage | undefined,
  activity: AgentTurnActivityMessage | undefined,
) {
  if (confirmation?.state === 'pending' || activity?.status === 'waiting') {
    return <PauseCircle size={14} className="text-amber-400" />;
  }
  if (activity?.status === 'running') {
    return <LoaderCircle size={14} className="animate-spin text-cyan-400" />;
  }
  if (activity?.status === 'failed') {
    return <CircleAlert size={14} className="text-red-400" />;
  }
  if (confirmation?.state === 'cancelled' || activity?.status === 'cancelled') {
    return <CircleAlert size={14} className="text-slate-400" />;
  }
  return <CheckCircle2 size={14} className="text-emerald-400" />;
}

function PendingIndicator() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
      <span>等待确认中</span>
    </span>
  );
}

function isDangerousConfirmation(message: AgentConfirmationRequestMessage): boolean {
  if (message.requestType === 'delete_shadow_docs') {
    return true;
  }
  return message.targets.some((target) => target.change === 'deleted');
}

function describePlanChange(change: AgentConfirmationRequestMessage['targets'][number]['change']): string {
  if (change === 'created') {
    return '新增';
  }
  if (change === 'deleted') {
    return '删除';
  }
  return '修改';
}

function describePlanDocType(docType: AgentConfirmationRequestMessage['targets'][number]['docType']): string {
  if (docType === 'page') {
    return 'Page';
  }
  if (docType === 'api') {
    return 'API';
  }
  if (docType === 'model') {
    return 'Model';
  }
  return 'Doc';
}

function describePlanOwner(owner?: AgentConfirmationRequestMessage['targets'][number]['owner']): string | null {
  if (owner === 'page-specialist') {
    return '页面';
  }
  if (owner === 'api-specialist') {
    return '接口';
  }
  if (owner === 'model-specialist') {
    return '模型';
  }
  if (owner === 'cleanup-specialist') {
    return '清理';
  }
  return null;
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

function TurnThoughtItem({
  message,
  onToggleThought,
}: {
  message: AgentThoughtTraceMessage;
  onToggleThought: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="rounded-md border border-cyan-500/15 bg-cyan-500/[0.03] px-2.5 py-2">
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => onToggleThought?.(message.id)}
        aria-label={message.collapsed ? '展开思考' : '收起思考'}
      >
        {message.collapsed ? (
          <ChevronRight size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <Brain size={12} className="mt-0.5 shrink-0 text-cyan-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wide text-text-secondary">{describeThoughtLabel(message)}</div>
          <div className="text-[12px] leading-5 text-text-primary">{message.summary}</div>
        </div>
        {message.phase === 'streaming' ? (
          <LoaderCircle size={12} className="mt-0.5 animate-spin text-cyan-400" />
        ) : null}
      </button>
      {!message.collapsed ? (
        <div className="mt-2 whitespace-pre-wrap rounded-md border border-border-ide/80 bg-bg-panel/70 px-2.5 py-2 text-[12px] leading-5 text-text-secondary">
          {message.content}
        </div>
      ) : null}
    </div>
  );
}

function TurnActivityItem({
  message,
  onToggleActivity,
}: {
  message: AgentTurnActivityMessage;
  onToggleActivity: ((messageId: string) => void) | undefined;
}) {
  return (
    <div className="rounded-md border border-border-ide bg-bg-panel/60 px-2.5 py-2">
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => onToggleActivity?.(message.id)}
        aria-label={message.collapsed ? '展开执行细节' : '收起执行细节'}
      >
        {message.collapsed ? (
          <ChevronRight size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={13} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        {describeActivityIcon(undefined, message)}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wide text-text-secondary">{message.title}</div>
          <div className="text-[12px] leading-5 text-text-primary">{message.summary}</div>
        </div>
      </button>
      {!message.collapsed ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {message.entries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-md border px-2.5 py-1.5 ${
                entry.status === 'failed'
                  ? 'border-red-400/30 bg-red-500/5'
                  : entry.status === 'running'
                    ? 'border-cyan-400/20 bg-cyan-500/5'
                    : 'border-border-ide bg-bg-panel'
              }`}
            >
              <div className="text-[11px] leading-4 text-text-primary">{entry.label}</div>
              <div className="mt-0.5 text-[11px] leading-4 text-text-secondary">{entry.detail}</div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function TurnConfirmationSection({
  message,
  onConfirmRequest,
  onCancelRequest,
}: {
  message: AgentConfirmationRequestMessage;
  onConfirmRequest: ((messageId: string) => void) | undefined;
  onCancelRequest: ((messageId: string) => void) | undefined;
}) {
  const isDangerous = isDangerousConfirmation(message);

  return (
    <div className="rounded-md border border-amber-500/25 bg-amber-500/[0.04] px-2.5 py-2">
      <div className="mb-1 flex items-center justify-between gap-2 text-[10px] tracking-wide text-text-secondary">
        <span>执行计划确认</span>
        <div className="flex items-center gap-2">
          {message.state === 'pending' ? <PendingIndicator /> : null}
          <span>{message.state === 'pending' ? '待确认' : message.state === 'confirmed' ? '已确认' : '已取消'}</span>
        </div>
      </div>
      <div className="text-[12px] leading-5 text-text-primary">{message.description}</div>
      <div className="mt-2 rounded-md border border-border-ide bg-bg-panel px-2 py-1.5">
        {message.targets.map((target) => (
          <div
            key={`${target.change}-${target.name}`}
            className="grid grid-cols-[auto_auto_1fr] items-start gap-x-2 gap-y-0.5 border-b border-border-ide/70 py-1.5 last:border-b-0"
          >
            <span className="text-[10px] tracking-wide text-text-secondary">
              {describePlanChange(target.change)}
            </span>
            <span className="text-[10px] tracking-wide text-text-secondary">
              {describePlanDocType(target.docType)}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[12px] text-text-primary">{target.name}</div>
              <div className="truncate text-[11px] text-text-secondary">
                {[describePlanOwner(target.owner), target.purpose].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        ))}
      </div>
      {message.note ? (
        <div className="mt-2 text-[11px] leading-5 text-text-secondary">{message.note}</div>
      ) : null}
      {message.resultMessage ? (
        <div className="mt-2 text-[11px] leading-5 text-text-secondary">{message.resultMessage}</div>
      ) : null}
      {message.state === 'pending' ? (
        <div className="mt-2.5 flex items-center justify-end gap-2">
          <button
            type="button"
            className="rounded border border-border-ide px-2.5 py-1 text-[12px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
            onClick={() => onCancelRequest?.(message.id)}
          >
            {message.cancelLabel}
          </button>
          <button
            type="button"
            className="rounded px-2.5 py-1 text-[12px] transition-opacity hover:opacity-90"
            style={{
              background: isDangerous ? 'var(--color-danger)' : 'var(--color-primary)',
              color: 'var(--color-text-inverse)',
            }}
            onClick={() => onConfirmRequest?.(message.id)}
          >
            {message.confirmLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function UnifiedTurnFlowCard({
  messages,
  onToggleThought,
  onToggleActivity,
  onConfirmRequest,
  onCancelRequest,
}: {
  messages: TurnFlowMessage[];
  onToggleThought: ((messageId: string) => void) | undefined;
  onToggleActivity: ((messageId: string) => void) | undefined;
  onConfirmRequest: ((messageId: string) => void) | undefined;
  onCancelRequest: ((messageId: string) => void) | undefined;
}) {
  const activities = messages.filter((message): message is AgentTurnActivityMessage => message.kind === 'turn_activity');
  const latestActivity = activities.length > 0 ? activities[activities.length - 1] : undefined;
  const latestConfirmation = [...messages]
    .reverse()
    .find((message): message is AgentConfirmationRequestMessage => message.kind === 'confirmation_request');
  const latestTimestamp = messages[messages.length - 1]?.timestamp ?? Date.now();
  const title = describeFlowTitle(latestConfirmation, latestActivity);
  const state = describeFlowState(latestConfirmation, latestActivity);
  const accent = describeFlowAccent(latestConfirmation, latestActivity);
  const summary =
    latestConfirmation?.state === 'pending'
      ? '已生成执行计划，等待你确认后继续。'
      : latestConfirmation?.state === 'cancelled'
        ? latestConfirmation.resultMessage ?? '已取消执行，未进行变更。'
        : latestActivity?.summary
          ?? latestConfirmation?.description
          ?? '本轮正在处理中。';

  return (
    <section className="mr-6 ml-2 border-l border-border-ide/80 pl-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-[10px] tracking-wide text-text-secondary">
        <div className="flex items-center gap-2">
          <span className={`h-1.5 w-1.5 rounded-full ${accent}`} />
          <span>本轮任务</span>
        </div>
        <span>{formatTimestamp(latestTimestamp)}</span>
      </div>
      <div className="rounded-xl border border-border-ide bg-bg-canvas px-3 py-2.5">
        <div className="flex items-start gap-2">
          <Sparkles size={14} className="mt-0.5 shrink-0 text-cyan-400" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10px] tracking-wide text-text-secondary">
              <span>{title}</span>
              <span>{state}</span>
              {(latestConfirmation?.state === 'pending' || latestActivity?.status === 'waiting') ? (
                <PendingIndicator />
              ) : null}
            </div>
            <div className="mt-0.5 text-[12px] leading-5 text-text-primary">{summary}</div>
          </div>
          {describeActivityIcon(latestConfirmation, latestActivity)}
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {messages.map((message) => {
            switch (message.kind) {
              case 'thought_trace':
                return (
                  <TurnThoughtItem
                    key={message.id}
                    message={message}
                    onToggleThought={onToggleThought}
                  />
                );
              case 'confirmation_request':
                return (
                  <TurnConfirmationSection
                    key={message.id}
                    message={message}
                    onConfirmRequest={onConfirmRequest}
                    onCancelRequest={onCancelRequest}
                  />
                );
              case 'turn_activity':
                return (
                  <TurnActivityItem
                    key={message.id}
                    message={message}
                    onToggleActivity={onToggleActivity}
                  />
                );
              case 'status_log':
                return (
                  <div key={message.id} className="rounded-md border border-border-ide bg-bg-panel/60 px-2.5 py-2">
                    <div className="text-[10px] tracking-wide text-text-secondary">{describeStatusLevel(message.level)}</div>
                    <div className="mt-0.5 text-[11px] leading-4 text-text-secondary">{message.content}</div>
                  </div>
                );
              default:
                return null;
            }
          })}
        </div>
      </div>
    </section>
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
  const blocks: TurnBlock[] = [];

  for (const message of messages) {
    if (!isTurnFlowMessage(message)) {
      blocks.push({ kind: 'single', message });
      continue;
    }
    const previous = blocks[blocks.length - 1];
    if (previous?.kind === 'turn') {
      previous.messages.push(message);
      continue;
    }
    blocks.push({ kind: 'turn', messages: [message] });
  }

  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, index) => {
        if (block.kind === 'turn') {
          return (
            <UnifiedTurnFlowCard
              key={`turn-${index}`}
              messages={block.messages}
              onToggleThought={onToggleThought}
              onToggleActivity={onToggleActivity}
              onConfirmRequest={onConfirmRequest}
              onCancelRequest={onCancelRequest}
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
          case 'turn_summary':
            return (
              <div key={message.id} className="max-w-[92%]">
                <AgentTurnSummaryCard
                  summary={message.summary}
                  {...(onOpenFile ? { onOpenFile } : {})}
                />
              </div>
            );
          case 'thought_trace':
          case 'turn_activity':
          case 'confirmation_request':
            return null;
          default:
            return null;
        }
      })}
    </div>
  );
}
