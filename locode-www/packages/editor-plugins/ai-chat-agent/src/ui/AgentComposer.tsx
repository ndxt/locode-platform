import React from 'react';
import { CircleStop, SendHorizontal } from 'lucide-react';

interface AgentComposerProps {
  value: string;
  onChange(value: string): void;
  onSend(): void;
  onCancel(): void;
  isRunning: boolean;
  disabled?: boolean;
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function AgentComposer({
  value,
  onChange,
  onSend,
  onCancel,
  isRunning,
  disabled = false,
  textareaRef,
}: AgentComposerProps) {
  const handleKeyDown = React.useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        if (!isRunning) {
          onSend();
        }
      }
    },
    [isRunning, onSend],
  );

  return (
    <div className="rounded-lg border border-border-ide bg-bg-panel p-2">
      <textarea
        ref={textareaRef}
        className="min-h-[96px] w-full resize-none border-0 bg-transparent text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted"
        placeholder="例如：创建一个客户管理模块，先生成列表页、接口和数据模型，再补充关键字段与权限。"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isRunning}
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        {isRunning ? (
          <button
            type="button"
            className="rounded p-2 text-text-primary transition-colors hover:bg-bg-activity-bar"
            onClick={onCancel}
            title="停止当前执行"
            aria-label="停止当前执行"
          >
            <CircleStop size={16} />
          </button>
        ) : (
          <button
            type="button"
            className="rounded p-2 transition-opacity disabled:cursor-not-allowed disabled:opacity-50"
            style={{
              background: 'var(--color-primary)',
              color: 'var(--color-text-inverse)',
            }}
            onClick={onSend}
            disabled={disabled || !value.trim()}
            title={disabled ? '模型暂不可用' : '发送'}
            aria-label="发送"
          >
            <SendHorizontal size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
