import { useEffect, useMemo, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  FileCode2,
  GitCompare,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquare,
  ShieldQuestion,
  Sparkles,
  TerminalSquare,
  XCircle,
} from 'lucide-react'
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser'
import { DiffPreview } from './DiffPreview.js'
import { formatUnknown } from './format.js'
import { compactText, isCompactToolName, summarizeFileRead, summarizeToolInput, summarizeToolResult } from './toolDisplay.js'
import type {
  FileReadTimelineItem,
  PermissionRequestEvent,
  TimelineItem,
  ToolTimelineItem,
} from './types.js'

type CompactGroupItem = ToolTimelineItem | FileReadTimelineItem

type TimelineBlock =
  | { type: 'single'; item: TimelineItem }
  | { type: 'tool_group'; id: string; items: CompactGroupItem[] }

export function ChatTimeline({
  items,
  running,
  pendingPermission,
  onResolvePermission,
  onOpenFile,
}: {
  items: TimelineItem[]
  running: boolean
  pendingPermission?: PermissionRequestEvent
  onResolvePermission(decision: PermissionDecision): void
  onOpenFile(path: string): void
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const blocks = useMemo(() => buildTimelineBlocks(items), [items])
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    element.scrollTop = element.scrollHeight
  }, [blocks.length, running])

  return (
    <div className="chat-timeline" ref={scrollRef}>
      {blocks.length === 0 && (
        <div className="empty-chat">
          <MessageSquare size={20} />
          <span>Start a workspace conversation</span>
        </div>
      )}
      {blocks.map(block => block.type === 'tool_group'
        ? <ToolGroupCard key={block.id} items={block.items} onOpenFile={onOpenFile} />
        : (
            <TimelineItemView
              key={block.item.id}
              item={block.item}
              pendingPermission={pendingPermission}
              onResolvePermission={onResolvePermission}
              onOpenFile={onOpenFile}
            />
          ))}
      {running && <RunningIndicator />}
    </div>
  )
}

function TimelineItemView({
  item,
  pendingPermission,
  onResolvePermission,
  onOpenFile,
}: {
  item: TimelineItem
  pendingPermission?: PermissionRequestEvent
  onResolvePermission(decision: PermissionDecision): void
  onOpenFile(path: string): void
}) {
  switch (item.type) {
    case 'user':
      return (
        <article className="timeline-message user-message">
          <div className="message-role">You</div>
          <pre>{item.text}</pre>
          {item.attachments.length > 0 && (
            <div className="attachment-summary">
              {item.attachments.map(attachment => attachment.name ?? attachment.uri ?? attachment.type).join(', ')}
            </div>
          )}
        </article>
      )
    case 'assistant':
      return (
        <article className={item.streaming ? 'assistant-message streaming' : 'assistant-message'}>
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{item.text}</ReactMarkdown>
        </article>
      )
    case 'thinking':
      return (
        <details className="timeline-card thinking-card">
          <summary>
            <Lightbulb size={15} />
            Thinking {item.redacted && <span className="status-pill neutral">redacted</span>}
          </summary>
          <pre>{item.redacted && !item.text ? 'Thinking content was redacted by the provider.' : item.text}</pre>
        </details>
      )
    case 'tool':
      return <ToolCallCard item={item} />
    case 'file_read':
      return <FileReadCard item={item} onOpenFile={onOpenFile} />
    case 'file_change':
      return (
        <details className="timeline-card file-card" open={item.mode === 'edit_preview'}>
          <summary>
            <GitCompare size={15} />
            <span>{fileChangeTitle(item.mode)}</span>
            <button className="text-button" onClick={event => {
              event.preventDefault()
              onOpenFile(item.filePath)
            }}>{item.filePath}</button>
          </summary>
          <DiffPreview preview={item.structuredPatch} compact={item.mode !== 'edit_preview'} />
          {item.userModified && <div className="card-note">User modified content before apply.</div>}
        </details>
      )
    case 'permission':
      return (
        <PermissionPanel
          item={item}
          active={pendingPermission?.requestId === item.requestId}
          onResolvePermission={onResolvePermission}
        />
      )
    case 'skill':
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
    case 'subagent':
      return (
        <details className={`timeline-card subagent-card ${statusClass(item.status)}`}>
          <summary>
            <Bot size={15} />
            {item.agentType}: {item.description}
            <StatusPill status={item.status} />
          </summary>
          <div className="card-grid">
            <span>Events</span><strong>{item.eventCount}</strong>
            {item.latestEventType && <><span>Latest</span><strong>{item.latestEventType}</strong></>}
          </div>
          {item.result !== undefined && <pre>{formatUnknown(item.result)}</pre>}
        </details>
      )
    case 'task':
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
    case 'context':
      return <ContextUsageBar item={item} />
    case 'system':
      return (
        <article className="timeline-card system-card">
          <div className="card-title">
            <CheckCircle2 size={15} />
            <span>{item.title}</span>
          </div>
          {item.detail && <div className="card-note">{item.detail}</div>}
        </article>
      )
    case 'runtime_error':
      return (
        <details className="timeline-card error-card" open>
          <summary>
            <AlertTriangle size={15} />
            {item.message}
          </summary>
          {item.code && <div className="card-note">{item.code}</div>}
          {item.error !== undefined && <pre>{formatUnknown(item.error)}</pre>}
        </details>
      )
    case 'result':
      return (
        <article className={item.isError ? 'timeline-card result-card error' : 'timeline-card result-card'}>
          <div className="card-title">
            {item.isError ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
            <span>{item.isError ? 'Run finished with errors' : 'Run complete'}</span>
          </div>
          {item.stopReason && <div className="card-note">Stop: {item.stopReason}</div>}
          {typeof item.costUsd === 'number' && <div className="card-note">Cost: ${item.costUsd.toFixed(4)}</div>}
          {item.errors?.length ? <pre>{item.errors.join('\n')}</pre> : null}
        </article>
      )
    case 'compact':
      return (
        <details className="timeline-card system-card">
          <summary>
            <ChevronDown size={15} />
            Context compacted
          </summary>
          <pre>{formatUnknown(item.metadata)}</pre>
        </details>
      )
    default:
      return assertNever(item)
  }
}

function ToolCallCard({ item }: { item: ToolTimelineItem }) {
  const result = summarizeToolResult(item)
  return (
    <details className={`timeline-card tool-card ${statusClass(item.status)}`} open={item.status === 'waiting_permission' || item.status === 'error'}>
      <summary>
        <TerminalSquare size={15} />
        <span>{item.toolName}</span>
        <span className="tool-summary">{summarizeToolInput(item)}</span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        <span>Input</span><pre>{formatUnknown(item.input)}</pre>
        {item.progress.length > 0 && <><span>Progress</span><pre>{formatUnknown(item.progress.at(-1))}</pre></>}
        {item.preview !== undefined && <><span>Preview</span><pre>{formatUnknown(item.preview)}</pre></>}
        {result && <><span>Result</span><pre>{result}</pre></>}
      </div>
    </details>
  )
}

function ToolGroupCard({ items, onOpenFile }: { items: CompactGroupItem[]; onOpenFile(path: string): void }) {
  const running = items.some(item => item.type === 'tool' && ['running', 'preview', 'waiting_permission'].includes(item.status))
  const errors = items.filter(item => item.type === 'tool' && item.status === 'error').length
  return (
    <details className={`timeline-card tool-group-card ${errors > 0 ? 'error' : ''}`} open={running || errors > 0}>
      <summary>
        {running ? <Loader2 className="spin" size={15} /> : errors > 0 ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
        <span>{items.length} workspace operations</span>
        {errors > 0 && <span className="status-pill error">{errors} errors</span>}
      </summary>
      <div className="tool-group-list">
        {items.map(item => item.type === 'file_read'
          ? <FileReadCard key={item.id} item={item} onOpenFile={onOpenFile} compact />
          : <CompactToolRow key={item.id} item={item} />)}
      </div>
    </details>
  )
}

function CompactToolRow({ item }: { item: ToolTimelineItem }) {
  return (
    <div className={`compact-tool-row ${statusClass(item.status)}`}>
      <StatusIcon status={item.status} />
      <strong>{item.toolName}</strong>
      <span>{summarizeToolInput(item)}</span>
    </div>
  )
}

function FileReadCard({
  item,
  onOpenFile,
  compact = false,
}: {
  item: FileReadTimelineItem
  onOpenFile(path: string): void
  compact?: boolean
}) {
  if (compact) {
    return (
      <button className="compact-tool-row file-read-row" onClick={() => onOpenFile(item.filePath)}>
        <FileCode2 size={14} />
        <strong>Read</strong>
        <span>{summarizeFileRead(item)}</span>
      </button>
    )
  }
  return (
    <article className="timeline-card file-read-card">
      <div className="card-title">
        <FileCode2 size={15} />
        <span>Read file</span>
        {item.truncated && <span className="status-pill warning">truncated</span>}
      </div>
      <button className="text-button" onClick={() => onOpenFile(item.filePath)}>
        {summarizeFileRead(item)}
      </button>
    </article>
  )
}

function PermissionPanel({
  item,
  active,
  onResolvePermission,
}: {
  item: Extract<TimelineItem, { type: 'permission' }>
  active: boolean
  onResolvePermission(decision: PermissionDecision): void
}) {
  return (
    <details className={active ? 'timeline-card permission-card active' : 'timeline-card permission-card'} open={active || item.status !== 'pending'}>
      <summary>
        <ShieldQuestion size={15} />
        <span>{item.toolName}</span>
        <StatusPill status={item.status} />
      </summary>
      <p>{item.message}</p>
      {item.preview !== undefined ? <DiffPreview preview={item.preview} /> : <pre>{formatUnknown(item.input)}</pre>}
      {active && (
        <div className="permission-actions">
          <button className="secondary-button" onClick={() => onResolvePermission({ behavior: 'deny', message: 'Denied by web user.' })}>Deny</button>
          <button className="primary-button" onClick={() => onResolvePermission({ behavior: 'allow' })}>Allow</button>
        </div>
      )}
    </details>
  )
}

function ContextUsageBar({ item }: { item: Extract<TimelineItem, { type: 'context' }> }) {
  const percent = item.maxInputTokens ? Math.min(100, Math.round((item.inputTokensEstimate / item.maxInputTokens) * 100)) : undefined
  return (
    <article className={`context-usage ${item.status}`}>
      <span>Context {item.status}</span>
      <strong>{item.inputTokensEstimate.toLocaleString()} tokens</strong>
      {percent !== undefined && <div className="context-meter"><span style={{ width: `${percent}%` }} /></div>}
    </article>
  )
}

function RunningIndicator() {
  return (
    <div className="running-indicator">
      <Loader2 className="spin" size={15} />
      <span>Agent is working</span>
    </div>
  )
}

function StatusPill({ status }: { status: string }) {
  return <span className={`status-pill ${statusClass(status)}`}>{statusLabel(status)}</span>
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'running' || status === 'preview' || status === 'waiting_permission') return <Clock3 size={14} />
  if (status === 'error' || status === 'failed' || status === 'deny') return <XCircle size={14} />
  if (status === 'pending' || status === 'ask') return <HelpCircle size={14} />
  if (status === 'completed' || status === 'succeeded' || status === 'allow') return <CheckCircle2 size={14} />
  return <Circle size={14} />
}

function buildTimelineBlocks(items: TimelineItem[]): TimelineBlock[] {
  const blocks: TimelineBlock[] = []
  let group: CompactGroupItem[] = []
  for (const item of items) {
    if (isCompactGroupItem(item)) {
      group.push(item)
      continue
    }
    flushGroup(blocks, group)
    group = []
    blocks.push({ type: 'single', item })
  }
  flushGroup(blocks, group)
  return blocks
}

function flushGroup(blocks: TimelineBlock[], group: CompactGroupItem[]) {
  if (group.length === 0) return
  if (group.length === 1) {
    blocks.push({ type: 'single', item: group[0] })
    return
  }
  blocks.push({ type: 'tool_group', id: `tool_group_${group[0].id}_${group.at(-1)?.id}`, items: group })
}

function isCompactGroupItem(item: TimelineItem): item is CompactGroupItem {
  return item.type === 'file_read' || (item.type === 'tool' && isCompactToolName(item.toolName))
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
    default:
      return assertNever(mode)
  }
}

function statusLabel(status: string): string {
  return compactText(status.replaceAll('_', ' '), 28)
}

function statusClass(status: string): string {
  if (['error', 'failed', 'deny'].includes(status)) return 'error'
  if (['waiting_permission', 'pending', 'ask', 'preview'].includes(status)) return 'warning'
  if (['succeeded', 'completed', 'allow'].includes(status)) return 'success'
  return 'neutral'
}

function assertNever(value: never): never {
  throw new Error(`Unhandled value: ${JSON.stringify(value)}`)
}
