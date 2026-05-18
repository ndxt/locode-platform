import { memo } from 'react'
import { ChevronDown, ChevronRight, GitCompare, ShieldQuestion, TerminalSquare } from 'lucide-react'
import { ASK_USER_QUESTION_TOOL_NAME } from '@local/claude-code-agent-runtime/browser'
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser'
import { AskUserQuestionPanel } from './AskUserQuestionPanel.js'
import { DiffPreview } from './DiffPreview.js'
import { formatUnknown } from './format.js'
import { StatusPill } from './timelineRenderUtils.js'
import type { TimelineItem } from './types.js'

export const PermissionPanel = memo(function PermissionPanel({
  item,
  active,
  onResolvePermission,
}: {
  item: Extract<TimelineItem, { type: 'permission' }>
  active: boolean
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
}) {
  const isUserQuestion = item.toolName === ASK_USER_QUESTION_TOOL_NAME
  const dangerous = isDangerousPermissionTool(item.toolName)
  const cardClassName = [
    'timeline-card',
    'permission-card',
    dangerous ? 'danger' : undefined,
    active ? 'active' : undefined,
  ].filter(Boolean).join(' ')
  const allowMainClassName = [
    'primary-button',
    dangerous ? 'danger-primary-button' : undefined,
    'permission-allow-main',
  ].filter(Boolean).join(' ')
  const allowToggleClassName = [
    'primary-button',
    dangerous ? 'danger-primary-button' : undefined,
    'permission-allow-toggle',
  ].filter(Boolean).join(' ')
  return (
    <details className={cardClassName} open={active || item.status !== 'pending'}>
      <summary>
        <ShieldQuestion size={15} />
        <span>{item.toolName}</span>
        <StatusPill status={item.status} />
      </summary>
      <p>{item.message}</p>
      {isUserQuestion ? (
        <AskUserQuestionPanel
          input={item.input}
          active={active}
          decision={item.decision}
          onResolvePermission={decision => onResolvePermission(decision)}
        />
      ) : (
        <>
          {active && (
            <div className="permission-actions">
              <button className="secondary-button" onClick={() => onResolvePermission({ behavior: 'deny', message: 'Denied by web user.' })}>Deny</button>
              <div className="permission-allow-split">
                <button className={allowMainClassName} onClick={() => onResolvePermission({ behavior: 'allow' })}>Allow</button>
                <details className="permission-allow-menu">
                  <summary className={allowToggleClassName} title="More allow options">
                    <ChevronDown size={14} />
                  </summary>
                  <div className="permission-allow-options">
                    <button onClick={() => onResolvePermission({ behavior: 'allow' }, { allowAll: true })}>
                      {allowAllLabel(item.toolName)}
                    </button>
                  </div>
                </details>
              </div>
            </div>
          )}
          {item.preview !== undefined ? (
            <details className="permission-preview-details">
              <summary>
                <GitCompare size={14} />
                <span>Show changes</span>
                <ChevronRight size={14} className="card-chevron" />
              </summary>
              <DiffPreview preview={item.preview} compact />
            </details>
          ) : (
            <details className="permission-preview-details">
              <summary>
                <TerminalSquare size={14} />
                <span>Show input</span>
                <ChevronRight size={14} className="card-chevron" />
              </summary>
              <pre>{formatUnknown(item.input)}</pre>
            </details>
          )}
        </>
      )}
    </details>
  )
})

function isDangerousPermissionTool(toolName: string): boolean {
  return toolName === 'Delete'
}

function allowAllLabel(toolName: string): string {
  if (toolName === 'Delete') return 'Allow all deletes'
  if (toolName === 'Write' || toolName === 'Edit' || toolName === 'CreateDirectory') {
    return 'Allow all creates/edits'
  }
  return `Allow all ${toolName}`
}
