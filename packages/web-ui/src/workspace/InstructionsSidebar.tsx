import {
  VscError,
  VscGoToFile,
  VscRefresh,
  VscSave,
} from 'react-icons/vsc'
import type { WebUiEventBus } from '../protocol.js'

export type InstructionFileStatus = 'missing' | 'saved' | 'dirty' | 'saving' | 'error'

export interface InstructionsSidebarSnapshot {
  content: string
  status: InstructionFileStatus
  error?: string
}

export function InstructionsSidebar({
  snapshot,
  bus,
}: {
  snapshot: InstructionsSidebarSnapshot
  bus: WebUiEventBus
}) {
  return (
    <InstructionsSidebarView
      {...snapshot}
      onChange={value => bus.publish({ type: 'instructions.change', value })}
      onRefresh={() => bus.publish({ type: 'instructions.refresh' })}
      onSave={() => bus.publish({ type: 'instructions.save' })}
      onOpen={() => bus.publish({ type: 'instructions.open' })}
    />
  )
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
  onChange(value: string): void
  onRefresh(): void
  onSave(): void
  onOpen(): void
}) {
  const saving = status === 'saving'
  return (
    <aside className="sidebar instructions-sidebar">
      <div className="file-sidebar-header">
        <strong>AGENTS.md</strong>
        <div className="header-actions compact-actions">
          <button className="icon-button" disabled={saving} onClick={onRefresh} title="Refresh AGENTS.md" type="button">
            <VscRefresh />
          </button>
          <button className="icon-button" disabled={saving || status === 'saved'} onClick={onSave} title="Save AGENTS.md" type="button">
            <VscSave />
          </button>
          <button className="icon-button" disabled={saving} onClick={onOpen} title="Open AGENTS.md in editor" type="button">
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
        onChange={event => onChange(event.target.value)}
        placeholder="Example: Always use the relevant workspace Skill before creating or editing generated files."
        spellCheck={false}
        value={content}
      />
    </aside>
  )
}

function statusLabel(status: InstructionFileStatus): string {
  switch (status) {
    case 'missing':
      return 'missing'
    case 'saved':
      return 'saved'
    case 'dirty':
      return 'unsaved'
    case 'saving':
      return 'saving'
    case 'error':
      return 'error'
  }
}
