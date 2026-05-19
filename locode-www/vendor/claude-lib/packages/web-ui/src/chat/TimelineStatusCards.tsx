import { memo, useEffect, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FolderPlus,
  GitCompare,
  Layers,
  ListChecks,
  Loader2,
  Sparkles,
  TerminalSquare,
  Trash2,
  XCircle,
} from 'lucide-react'
import { DiffPreview } from './DiffPreview.js'
import { formatUnknown } from './format.js'
import { compactText } from './toolDisplay.js'
import {
  CardChevron,
  StatusPill,
  TimelineTime,
  assertNever,
  formatCompletedDuration,
  formatElapsed,
  formatResultSummary,
  getRunningElapsedMs,
  statusClass,
} from './timelineRenderUtils.js'
import type { TimelineItem } from './types.js'

export const FileChangeCard = memo(function FileChangeCard({
  item,
  onOpenFile,
}: {
  item: Extract<TimelineItem, { type: 'file_change' }>
  onOpenFile(path: string): void
}) {
  const isDelete = item.mode === 'delete_file' || item.mode === 'delete_directory'
  const isDirectoryCreate = item.mode === 'create_directory'
  return (
    <details className="timeline-card file-card">
      <summary>
        {isDelete ? <Trash2 size={15} /> : isDirectoryCreate ? <FolderPlus size={15} /> : <GitCompare size={15} />}
        <span>{fileChangeTitle(item.mode)}</span>
        <span className="file-card-path">{item.filePath}</span>
      </summary>
      {!isDelete && !isDirectoryCreate && (
        <button className="text-button file-card-open" onClick={() => onOpenFile(item.filePath)}>
          Open {item.filePath}
        </button>
      )}
      {item.structuredPatch && <DiffPreview preview={item.structuredPatch} compact={item.mode !== 'edit_preview'} />}
      {item.userModified && <div className="card-note">User modified content before apply.</div>}
    </details>
  )
})

export const SkillCard = memo(function SkillCard({ item }: {
  item: Extract<TimelineItem, { type: 'skill' }>
}) {
  return (
    <details className={`timeline-card skill-card ${statusClass(item.status)}`}>
      <summary>
        <Sparkles size={15} />
        Skill {item.skill}
        <StatusPill status={item.status} />
      </summary>
      {item.args && <pre>{item.args}</pre>}
      {item.result !== undefined && <pre>{formatUnknown(item.result)}</pre>}
    </details>
  )
})

export const SubagentCard = memo(function SubagentCard({ item }: {
  item: Extract<TimelineItem, { type: 'subagent' }>
}) {
  return (
    <details className={`timeline-card subagent-card ${statusClass(item.status)}`} open={item.status === 'running' || item.status === 'error'}>
      <summary>
        {item.status === 'running' ? <Loader2 className="spin" size={15} /> : <TerminalSquare size={15} />}
        <span className="subagent-label">Subagent</span>
        <span className="subagent-title">{item.agentType}: {item.description}</span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        <span>Events</span><strong>{item.eventCount}</strong>
        {item.latestActivity && <><span>Latest</span><strong title={item.latestEventType}>{compactText(item.latestActivity, 120)}</strong></>}
        {typeof item.durationMs === 'number' && <><span>Elapsed</span><strong>{formatCompletedDuration(item.durationMs)}</strong></>}
      </div>
      {item.result !== undefined && <pre>{compactText(formatUnknown(item.result), 1200)}</pre>}
    </details>
  )
})

export const TaskCard = memo(function TaskCard({
  item,
  onOpenFile,
}: {
  item: Extract<TimelineItem, { type: 'task' }>
  onOpenFile(path: string): void
}) {
  return (
    <article className={`timeline-card task-card ${statusClass(item.status)}`}>
      <div className="card-title">
        <ListChecks size={15} />
        <span>{item.summary ?? item.taskId}</span>
        <StatusPill status={item.status} />
      </div>
      {item.outputFile && <button className="text-button" onClick={() => onOpenFile(item.outputFile!)}>{item.outputFile}</button>}
    </article>
  )
})

export const ContextUsageBar = memo(function ContextUsageBar({ item }: {
  item: Extract<TimelineItem, { type: 'context' }>
}) {
  const percent = item.maxInputTokens ? Math.min(100, Math.round((item.inputTokensEstimate / item.maxInputTokens) * 100)) : undefined
  return (
    <article className={`context-usage ${item.status}`}>
      <Layers size={15} />
      <span className="card-main">
        <span>Context {item.status}</span>
      </span>
      <strong>{item.inputTokensEstimate.toLocaleString()} tokens</strong>
      <CardChevron />
      {percent !== undefined && <div className="context-meter"><span style={{ width: `${percent}%` }} /></div>}
    </article>
  )
})

export const SystemCard = memo(function SystemCard({ item }: {
  item: Extract<TimelineItem, { type: 'system' }>
}) {
  return (
    <article className="timeline-card system-card">
      <div className="card-title">
        <CheckCircle2 size={15} />
        <span className="card-main">
          <span>{item.title}</span>
          {item.detail && <small>{item.detail}</small>}
        </span>
        <TimelineTime createdAt={item.createdAt} />
        <CardChevron />
      </div>
    </article>
  )
})

export const RuntimeErrorCard = memo(function RuntimeErrorCard({ item }: {
  item: Extract<TimelineItem, { type: 'runtime_error' }>
}) {
  return (
    <details className="timeline-card error-card" open>
      <summary>
        <AlertTriangle size={15} />
        <span className="card-summary-text">{item.message}</span>
      </summary>
      {item.code && <div className="card-note">{item.code}</div>}
      {item.error !== undefined && <pre>{formatUnknown(item.error)}</pre>}
    </details>
  )
})

export const ResultCard = memo(function ResultCard({ item }: {
  item: Extract<TimelineItem, { type: 'result' }>
}) {
  const summary = formatResultSummary(item)
  return (
    <article className={item.isError ? 'timeline-card result-card error' : 'timeline-card result-card'}>
      <div className="card-title">
        {item.isError ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
        <span className="card-main">
          <span>{item.isError ? 'Run finished with errors' : 'Run complete'}</span>
          {summary && <small>{summary}</small>}
          {typeof item.costUsd === 'number' && <small>Cost: ${item.costUsd.toFixed(4)}</small>}
        </span>
        <TimelineTime createdAt={item.createdAt} />
        <CardChevron />
      </div>
      {item.errors?.length ? <pre>{item.errors.join('\n')}</pre> : null}
    </article>
  )
})

export const CompactCard = memo(function CompactCard({ item }: {
  item: Extract<TimelineItem, { type: 'compact' }>
}) {
  return (
    <details className="timeline-card system-card">
      <summary>
        <ChevronDown size={15} />
        Context compacted
      </summary>
      <pre>{formatUnknown(item.metadata)}</pre>
    </details>
  )
})

export function RunningIndicator({
  startedAt,
  elapsedOffsetMs = 0,
}: {
  startedAt?: number
  elapsedOffsetMs?: number
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])
  const elapsedMs = getRunningElapsedMs(startedAt, now, elapsedOffsetMs)
  return (
    <div className="running-indicator">
      <Loader2 className="spin" size={15} />
      <span>Agent is working</span>
      <span className="running-elapsed">{formatElapsed(elapsedMs)}</span>
    </div>
  )
}

function fileChangeTitle(mode: Extract<TimelineItem, { type: 'file_change' }>['mode']): string {
  switch (mode) {
    case 'edit_preview':
      return 'Edit preview'
    case 'edit_applied':
      return 'Edit applied'
    case 'write_create':
      return 'File created'
    case 'write_update':
      return 'File updated'
    case 'delete_file':
      return 'File deleted'
    case 'delete_directory':
      return 'Directory deleted'
    case 'create_directory':
      return 'Directory created'
    default:
      return assertNever(mode)
  }
}
