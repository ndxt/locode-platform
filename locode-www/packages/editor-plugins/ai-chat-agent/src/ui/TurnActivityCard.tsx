import { CheckCircle2, ChevronDown, ChevronRight, CircleAlert, LoaderCircle, PauseCircle } from 'lucide-react';
import type { AgentTurnActivityEntry, AgentTurnActivityMessage } from '../agent/types';

interface TurnActivityCardProps {
  message: AgentTurnActivityMessage;
  onToggle(messageId: string): void;
  embedded?: boolean;
}

function describeStatus(status: AgentTurnActivityMessage['status']): string {
  if (status === 'failed') {
    return '失败';
  }
  if (status === 'cancelled') {
    return '已取消';
  }
  if (status === 'waiting') {
    return '等待确认';
  }
  if (status === 'completed') {
    return '已完成';
  }
  return '进行中';
}

function describeEntryAccent(entry: AgentTurnActivityEntry): string {
  if (entry.status === 'failed') {
    return 'border-red-400/30 bg-red-500/5';
  }
  if (entry.status === 'running') {
    return 'border-cyan-400/20 bg-cyan-500/5';
  }
  return 'border-border-ide bg-bg-panel';
}

function WaitingIndicator() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
      <span>等待确认中</span>
    </span>
  );
}

export function TurnActivityCard({ message, onToggle, embedded = false }: TurnActivityCardProps) {
  return (
    <div
      className={
        embedded
          ? 'rounded-md border border-border-ide bg-transparent px-2.5 py-2 text-[12px] text-text-primary'
          : 'max-w-[92%] rounded-md border border-border-ide bg-transparent px-2.5 py-2 text-[12px] text-text-primary'
      }
    >
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => onToggle(message.id)}
        aria-label={message.collapsed ? '展开执行过程' : '收起执行过程'}
      >
        {message.collapsed ? (
          <ChevronRight size={14} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={14} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] tracking-wide text-text-secondary">
            <span>{message.title}</span>
            <span>{describeStatus(message.status)}</span>
            {message.status === 'waiting' ? <WaitingIndicator /> : null}
          </div>
          <div className="mt-0.5 text-[12px] text-text-primary">{message.summary}</div>
        </div>
        {message.status === 'running' ? (
          <LoaderCircle size={12} className="mt-0.5 animate-spin text-cyan-400" />
        ) : message.status === 'waiting' ? (
          <PauseCircle size={12} className="mt-0.5 text-amber-400" />
        ) : message.status === 'failed' ? (
          <CircleAlert size={12} className="mt-0.5 text-red-400" />
        ) : (
          <CheckCircle2 size={12} className="mt-0.5 text-emerald-400" />
        )}
      </button>
      {!message.collapsed ? (
        <div className="mt-2 flex flex-col gap-1.5">
          {message.entries.map((entry) => (
            <div
              key={entry.id}
              className={`rounded-md border px-2.5 py-1.5 ${describeEntryAccent(entry)}`}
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
