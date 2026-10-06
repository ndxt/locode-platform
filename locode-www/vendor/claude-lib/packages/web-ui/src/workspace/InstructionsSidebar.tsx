import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import { VscError, VscGoToFile, VscRefresh, VscSave } from 'react-icons/vsc';
import type { WebUiEventBus } from '../protocol.js';

export type InstructionFileStatus = 'missing' | 'saved' | 'dirty' | 'saving' | 'error';

export interface InstructionsSidebarSnapshot {
  content: string;
  status: InstructionFileStatus;
  error?: string;
}

export function InstructionsSidebar({
  snapshot,
  bus,
}: {
  snapshot: InstructionsSidebarSnapshot;
  bus: WebUiEventBus;
}) {
  useCurrentLocale();
  return (
    <InstructionsSidebarView
      {...snapshot}
      onChange={(value) => bus.publish({ type: 'instructions.change', value })}
      onRefresh={() => bus.publish({ type: 'instructions.refresh' })}
      onSave={() => bus.publish({ type: 'instructions.save' })}
      onOpen={() => bus.publish({ type: 'instructions.open' })}
    />
  );
}

export function InstructionsSidebarView({
  content,
  status,
  error,
  onChange,
  onRefresh,
  onSave,
  onOpen,
}: InstructionsSidebarSnapshot & {
  onChange(value: string): void;
  onRefresh(): void;
  onSave(): void;
  onOpen(): void;
}) {
  useCurrentLocale();
  const saving = status === 'saving';
  return (
    <aside className="sidebar instructions-sidebar">
      <div className="file-sidebar-header">
        <strong>AGENTS.md</strong>
        <div className="header-actions compact-actions">
          <button
            className="icon-button"
            disabled={saving}
            onClick={onRefresh}
            title={i18n.t('workspace.instructions.refresh', { ns: 'agentChat' })}
            type="button"
          >
            <VscRefresh />
          </button>
          <button
            className="icon-button"
            disabled={saving || status === 'saved'}
            onClick={onSave}
            title={i18n.t('workspace.instructions.save', { ns: 'agentChat' })}
            type="button"
          >
            <VscSave />
          </button>
          <button
            className="icon-button"
            disabled={saving}
            onClick={onOpen}
            title={i18n.t('workspace.instructions.open', { ns: 'agentChat' })}
            type="button"
          >
            <VscGoToFile />
          </button>
        </div>
      </div>
      <div className="instructions-status-row">
        <span className={`instructions-status ${status}`}>{statusLabel(status)}</span>
        <span className="instructions-path">/workspace/.claude/AGENTS.md</span>
      </div>
      {error ? (
        <div className="instructions-error">
          <VscError aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      <textarea
        className="instructions-editor"
        disabled={saving}
        onChange={(event) => onChange(event.target.value)}
        placeholder={i18n.t('workspace.instructions.example', { ns: 'agentChat' })}
        spellCheck={false}
        value={content}
      />
    </aside>
  );
}

function statusLabel(status: InstructionFileStatus): string {
  switch (status) {
    case 'missing':
      return i18n.t('workspace.instructions.status.missing', { ns: 'agentChat' });
    case 'saved':
      return i18n.t('workspace.instructions.status.saved', { ns: 'agentChat' });
    case 'dirty':
      return i18n.t('workspace.instructions.status.unsaved', { ns: 'agentChat' });
    case 'saving':
      return i18n.t('workspace.instructions.status.saving', { ns: 'agentChat' });
    case 'error':
      return i18n.t('workspace.instructions.status.error', { ns: 'agentChat' });
  }
}
