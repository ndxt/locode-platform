import React from 'react';

interface AgentComposerProps {
  value: string;
  onChange(value: string): void;
  onSend(): void;
  onCancel(): void;
  isRunning: boolean;
  disabled?: boolean;
  suggestions?: string[];
  onPickSuggestion?: (suggestion: string) => void;
}

export function AgentComposer({
  value,
  onChange,
  onSend,
  onCancel,
  isRunning,
  disabled = false,
  suggestions = [],
  onPickSuggestion,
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
      {suggestions.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-2">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="rounded-full border border-border-ide bg-bg-canvas px-2.5 py-1 text-[11px] text-text-secondary transition-colors hover:border-cyan-500/40 hover:text-cyan-300"
              onClick={() => onPickSuggestion?.(suggestion)}
              disabled={disabled || isRunning}
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
      <textarea
        className="min-h-[96px] w-full resize-none border-0 bg-transparent text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted"
        placeholder="例如：创建一个客户管理模块，先生成列表页、接口和数据模型，再补充关键字段与权限。"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isRunning}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 text-[11px] text-text-secondary">
          <span>建议直接描述业务目标、页面、接口、字段、权限或流程要求</span>
          <span>仅生成 shadow docs：`.page.json.txt`、`.api.json.txt`、`.model.json.txt`</span>
        </div>
        {isRunning ? (
          <button
            type="button"
            className="rounded bg-bg-canvas px-3 py-1.5 text-[12px] text-text-primary transition-colors hover:bg-bg-activity-bar"
            onClick={onCancel}
            title="停止当前执行"
          >
            取消
          </button>
        ) : (
          <button
            type="button"
            className="rounded bg-primary px-3 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onSend}
            disabled={disabled || !value.trim()}
            title={disabled ? '模型暂不可用' : '发送需求'}
          >
            发送
          </button>
        )}
      </div>
    </div>
  );
}
