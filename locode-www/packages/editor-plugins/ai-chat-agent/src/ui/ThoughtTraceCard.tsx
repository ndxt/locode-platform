import { Brain, ChevronDown, ChevronRight, LoaderCircle } from 'lucide-react';
import type { AgentThoughtTraceMessage } from '../agent/types';

interface ThoughtTraceCardProps {
  message: AgentThoughtTraceMessage;
  onToggle(messageId: string): void;
  embedded?: boolean;
}

export function ThoughtTraceCard({ message, onToggle, embedded = false }: ThoughtTraceCardProps) {
  return (
    <div
      className={
        embedded
          ? 'rounded-md border border-cyan-500/15 bg-cyan-500/[0.03] px-2.5 py-2 text-[12px] text-text-primary'
          : 'max-w-[92%] rounded-lg border border-cyan-500/20 bg-cyan-500/5 px-3 py-2 text-[12px] text-text-primary'
      }
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left"
        onClick={() => onToggle(message.id)}
        aria-label={message.collapsed ? '展开思考' : '收起思考'}
      >
        {message.collapsed ? (
          <ChevronRight size={14} className="shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={14} className="shrink-0 text-text-secondary" />
        )}
        <Brain size={14} className="shrink-0 text-cyan-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[10px] tracking-wide text-text-secondary">{message.title}</div>
          <div className="truncate text-[12px] text-text-primary">{message.summary}</div>
        </div>
        {message.phase === 'streaming' ? (
          <LoaderCircle size={12} className="animate-spin text-cyan-400" />
        ) : null}
      </button>
      {!message.collapsed ? (
        <div className="mt-2 whitespace-pre-wrap rounded border border-border-ide/80 bg-bg-panel px-3 py-2 text-[12px] leading-5 text-text-secondary">
          {message.content}
        </div>
      ) : null}
    </div>
  );
}
