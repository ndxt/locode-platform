import type { AgentConfirmationRequestMessage } from '../agent/types';

interface DeleteConfirmationMessageCardProps {
  message: AgentConfirmationRequestMessage;
  onConfirm(messageId: string): void;
  onCancel(messageId: string): void;
}

function describeState(message: AgentConfirmationRequestMessage): string {
  if (message.state === 'confirmed') {
    return '已确认';
  }
  if (message.state === 'cancelled') {
    return '已取消';
  }
  return '待确认';
}

export function DeleteConfirmationMessageCard({
  message,
  onConfirm,
  onCancel,
}: DeleteConfirmationMessageCardProps) {
  return (
    <div className="max-w-[92%] rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-[12px] text-text-primary">
      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-text-secondary">
        <span>{message.title}</span>
        <span>{describeState(message)}</span>
      </div>
      <div className="text-[12px] leading-5">{message.description}</div>
      <div className="mt-2 flex flex-col gap-1 rounded border border-border-ide bg-bg-panel px-3 py-2">
        {message.targets.map((target) => (
          <div key={target.fileId} className="truncate text-[12px] text-text-primary">
            {target.name}
          </div>
        ))}
      </div>
      <div className="mt-2 text-[11px] leading-5 text-text-secondary">
        删除后不可恢复，当前只会删除这些 shadow docs。
      </div>
      {message.resultMessage ? (
        <div className="mt-2 text-[11px] leading-5 text-text-secondary">{message.resultMessage}</div>
      ) : null}
      {message.state === 'pending' ? (
        <div className="mt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            className="rounded border border-border-ide px-3 py-1.5 text-[12px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
            onClick={() => onCancel(message.id)}
          >
            {message.cancelLabel}
          </button>
          <button
            type="button"
            className="rounded px-3 py-1.5 text-[12px] transition-opacity hover:opacity-90"
            style={{
              background: 'var(--color-danger)',
              color: 'var(--color-text-inverse)',
            }}
            onClick={() => onConfirm(message.id)}
          >
            {message.confirmLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
