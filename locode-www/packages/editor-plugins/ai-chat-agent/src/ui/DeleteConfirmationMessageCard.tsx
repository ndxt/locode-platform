import type { AgentConfirmationRequestMessage, AgentPlanTarget } from '../agent/types';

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

function describeChange(change: AgentPlanTarget['change']): string {
  if (change === 'created') {
    return '新增';
  }
  if (change === 'deleted') {
    return '删除';
  }
  return '修改';
}

function describeDocType(docType: AgentPlanTarget['docType']): string {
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

function describeOwner(owner?: AgentPlanTarget['owner']): string | null {
  if (owner === 'page-specialist') {
    return '页面专家';
  }
  if (owner === 'api-specialist') {
    return '接口专家';
  }
  if (owner === 'model-specialist') {
    return '模型专家';
  }
  if (owner === 'cleanup-specialist') {
    return '清理专家';
  }
  return null;
}

function isDangerousConfirmation(message: AgentConfirmationRequestMessage): boolean {
  if (message.requestType === 'delete_shadow_docs') {
    return true;
  }
  return message.targets.some((target) => target.change === 'deleted');
}

function PendingIndicator() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
      <span>等待确认中</span>
    </span>
  );
}

export function DeleteConfirmationMessageCard({
  message,
  onConfirm,
  onCancel,
}: DeleteConfirmationMessageCardProps) {
  const isDangerous = isDangerousConfirmation(message);
  return (
    <div className="max-w-[92%] rounded-lg border border-amber-500/30 bg-amber-500/[0.04] px-3 py-2.5 text-[12px] text-text-primary">
      <div className="mb-1 flex items-center justify-between gap-3 text-[10px] tracking-wide text-text-secondary">
        <span>{message.title}</span>
        <div className="flex items-center gap-2">
          {message.state === 'pending' ? <PendingIndicator /> : null}
          <span>{describeState(message)}</span>
        </div>
      </div>
      <div className="text-[12px] leading-5">{message.description}</div>
      <div className="mt-2 rounded border border-border-ide bg-bg-panel px-2 py-1.5">
        {message.targets.map((target) => (
          <div
            key={`${target.change}-${target.name}`}
            className="min-w-0 border-b border-border-ide/70 py-1.5 last:border-b-0"
          >
            <div className="flex items-center gap-2 text-[10px] tracking-wide text-text-secondary">
              <span>{describeChange(target.change)}</span>
              <span>{describeDocType(target.docType)}</span>
              {describeOwner(target.owner) ? <span>{describeOwner(target.owner)}</span> : null}
            </div>
            <div className="truncate text-[12px] text-text-primary">{target.name}</div>
            {target.purpose ? (
              <div className="truncate text-[11px] text-text-secondary">{target.purpose}</div>
            ) : null}
            {target.acceptanceCriteria?.[0] ? (
              <div className="truncate text-[11px] text-text-secondary">
                {target.acceptanceCriteria[0]}
              </div>
            ) : null}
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
            onClick={() => onCancel(message.id)}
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
            onClick={() => onConfirm(message.id)}
          >
            {message.confirmLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
