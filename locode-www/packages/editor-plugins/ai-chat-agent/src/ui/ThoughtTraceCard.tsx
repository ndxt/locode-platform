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
          ? 'rounded-md border border-cyan-500/15 bg-transparent px-2.5 py-2 text-[12px] text-text-primary'
          : 'max-w-[92%] rounded-md border border-cyan-500/15 bg-transparent px-2.5 py-2 text-[12px] text-text-primary'
      }
    >
      <button
        type="button"
        className="flex w-full items-start gap-2 text-left"
        onClick={() => onToggle(message.id)}
        aria-label={message.collapsed ? '展开思考' : '收起思考'}
      >
        {message.collapsed ? (
          <ChevronRight size={14} className="mt-0.5 shrink-0 text-text-secondary" />
        ) : (
          <ChevronDown size={14} className="mt-0.5 shrink-0 text-text-secondary" />
        )}
        <Brain size={14} className="mt-0.5 shrink-0 text-cyan-400" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] tracking-wide text-text-secondary">
            <span>{message.title}</span>
            <span>思考过程</span>
          </div>
          <div className="truncate text-[12px] leading-5 text-text-primary">{message.summary}</div>
        </div>
        {message.phase === 'streaming' ? (
          <LoaderCircle size={12} className="mt-0.5 animate-spin text-cyan-400" />
        ) : null}
      </button>
      {!message.collapsed ? (
        <div className="mt-2 whitespace-pre-wrap rounded-md border border-border-ide/80 bg-bg-panel/70 px-3 py-2 text-[12px] leading-5 text-text-secondary">
          {message.content}
        </div>
      ) : null}
    </div>
  );
}
