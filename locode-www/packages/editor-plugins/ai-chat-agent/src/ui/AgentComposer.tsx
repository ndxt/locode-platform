import React from 'react';

interface AgentComposerProps {
  value: string;
  onChange(value: string): void;
  onSend(): void;
  onCancel(): void;
  isRunning: boolean;
  disabled?: boolean;
}

export function AgentComposer({
  value,
  onChange,
  onSend,
  onCancel,
  isRunning,
  disabled = false,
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
        className="min-h-[96px] w-full resize-none border-0 bg-transparent text-[12px] leading-5 text-text-primary outline-none placeholder:text-text-muted"
        placeholder="Example: Create customer list page, customer API, and customer model shadow docs as JSON txt files."
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        disabled={disabled || isRunning}
      />
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex flex-col gap-0.5 text-[11px] text-text-secondary">
          <span>Enter to send, Shift+Enter for newline</span>
          <span>Writes shadow docs only: `.page.json.txt`, `.api.json.txt`, `.model.json.txt`</span>
        </div>
        {isRunning ? (
          <button
            type="button"
            className="rounded bg-bg-canvas px-3 py-1.5 text-[12px] text-text-primary transition-colors hover:bg-bg-activity-bar"
            onClick={onCancel}
            title="Stop the current agent run"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className="rounded bg-primary px-3 py-1.5 text-[12px] text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            onClick={onSend}
            disabled={disabled || !value.trim()}
            title={disabled ? 'Model is not ready' : 'Send prompt'}
          >
            Send
          </button>
        )}
      </div>
    </div>
  );
}
