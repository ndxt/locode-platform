import { memo, useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  FileCode2,
  GitCompare,
  HelpCircle,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquare,
  ShieldQuestion,
  Sparkles,
  TerminalSquare,
  Trash2,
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

const MARKDOWN_PLUGINS = [remarkGfm]
const TIMELINE_ROW_GAP = 8
const FOLLOW_TAIL_THRESHOLD_PX = 48

export function ChatTimeline({
  items,
  running,
  runStartedAt,
  pendingPermission,
  onResolvePermission,
  onOpenFile,
}: {
  items: TimelineItem[]
  running: boolean
  runStartedAt?: number
  pendingPermission?: PermissionRequestEvent
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
  onOpenFile(path: string): void
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const followTailRef = useRef(true)
  const scrollFrameRef = useRef<number | undefined>(undefined)
  const [nearBottom, setNearBottom] = useState(true)
  const [canScrollToBottom, setCanScrollToBottom] = useState(false)
  const renderItems = useMemo(() => items.filter(item => !isEmptyTimelineItem(item)), [items])
  const blocks = useMemo(() => buildTimelineBlocks(renderItems), [renderItems])
  const rowCount = blocks.length + (running ? 1 : 0)
  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: index => estimateTimelineBlockSize(blocks[index]),
    getItemKey: index => {
      const block = blocks[index]
      if (!block) return 'running'
      return block.type === 'tool_group' ? block.id : block.item.id
    },
    gap: TIMELINE_ROW_GAP,
    overscan: 8,
  })

  useEffect(() => {
    return () => cancelScheduledScroll(scrollFrameRef)
  }, [])

  useEffect(() => {
    if (rowCount === 0 || !followTailRef.current) return
    cancelScheduledScroll(scrollFrameRef)
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = undefined
      if (!followTailRef.current) return
      virtualizer.scrollToIndex(rowCount - 1, { align: 'end' })
      setNearBottom(true)
    })
  }, [blocks, rowCount, running, virtualizer])

  function syncFollowTail() {
    const scrollElement = scrollRef.current
    if (!scrollElement) return
    const nextNearBottom = isNearBottom(
      scrollElement.scrollHeight,
      scrollElement.scrollTop,
      scrollElement.clientHeight,
    )
    followTailRef.current = nextNearBottom
    setNearBottom(nextNearBottom)
    setCanScrollToBottom(scrollElement.scrollHeight > scrollElement.clientHeight + FOLLOW_TAIL_THRESHOLD_PX)
  }

  function scrollToBottom() {
    if (rowCount === 0) return
    followTailRef.current = true
    setNearBottom(true)
    cancelScheduledScroll(scrollFrameRef)
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = undefined
      virtualizer.scrollToIndex(rowCount - 1, { align: 'end' })
    })
  }

  return (
    <div className="chat-timeline-shell">
      <div className="chat-timeline" ref={scrollRef} onScroll={syncFollowTail}>
        {blocks.length === 0 && (
          <div className="empty-chat">
            <MessageSquare size={20} />
            <span>Start a workspace conversation</span>
          </div>
        )}
        {rowCount > 0 && (
          <div
            className="virtual-timeline"
            style={{ height: `${virtualizer.getTotalSize()}px` }}
          >
            {virtualizer.getVirtualItems().map(virtualRow => {
              const block = blocks[virtualRow.index]
              return (
                <div
                  className="virtual-timeline-row"
                  data-index={virtualRow.index}
                  key={virtualRow.key}
                  ref={virtualizer.measureElement}
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  {block
                    ? block.type === 'tool_group'
                      ? <ToolGroupCard items={block.items} onOpenFile={onOpenFile} />
                      : (
                          <TimelineItemView
                            item={block.item}
                            pendingPermission={pendingPermission}
                            onResolvePermission={onResolvePermission}
                            onOpenFile={onOpenFile}
                          />
                        )
                    : <RunningIndicator startedAt={runStartedAt} />}
                </div>
              )
            })}
          </div>
        )}
      </div>
      {rowCount > 0 && canScrollToBottom && !nearBottom && (
        <button className="scroll-to-bottom-button" type="button" onClick={scrollToBottom}>
          <ArrowDown size={15} />
          <span>Scroll to bottom</span>
        </button>
      )}
    </div>
  )
}

function cancelScheduledScroll(scrollFrameRef: { current: number | undefined }) {
  if (scrollFrameRef.current === undefined) return
  window.cancelAnimationFrame(scrollFrameRef.current)
  scrollFrameRef.current = undefined
}

export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = FOLLOW_TAIL_THRESHOLD_PX,
): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold
}

const TimelineItemView = memo(function TimelineItemView({
  item,
  pendingPermission,
  onResolvePermission,
  onOpenFile,
}: {
  item: TimelineItem
  pendingPermission?: PermissionRequestEvent
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
  onOpenFile(path: string): void
}) {
  switch (item.type) {
    case 'user':
      return (
        <article className="chat-bubble-row user-bubble-row">
          <div className="timeline-message user-message">
            <pre>{item.text}</pre>
            {item.attachments.length > 0 && (
              <div className="attachment-summary">
                {item.attachments.map(attachment => attachment.name ?? attachment.uri ?? attachment.type).join(', ')}
              </div>
            )}
            <MessageMeta createdAt={item.createdAt} />
          </div>
        </article>
      )
    case 'assistant':
      return (
        <article className={item.streaming ? 'assistant-message streaming' : 'assistant-message'}>
          <div className="assistant-bubble">
            <MarkdownMessage text={item.text} />
            <MessageMeta createdAt={item.createdAt} />
          </div>
        </article>
      )
    case 'thinking':
      return (
        <details className="thinking-card">
          <summary>
            <Lightbulb size={15} />
            <span className="card-main">
              <span>Thinking</span>
              {item.redacted && <small>redacted</small>}
            </span>
            <ChevronRight size={15} className="card-chevron" />
          </summary>
          <pre>{item.redacted && !item.text ? 'Thinking content was redacted by the provider.' : item.text}</pre>
          <MessageMeta createdAt={item.createdAt} />
        </details>
      )
    case 'tool':
      return <ToolCallCard item={item} />
    case 'file_read':
      return <FileReadCard item={item} onOpenFile={onOpenFile} />
    case 'file_change':
      const isDelete = item.mode === 'delete_file' || item.mode === 'delete_directory'
      return (
        <details className="timeline-card file-card">
          <summary>
            {isDelete ? <Trash2 size={15} /> : <GitCompare size={15} />}
            <span>{fileChangeTitle(item.mode)}</span>
            <span className="file-card-path">{item.filePath}</span>
          </summary>
          {!isDelete && (
            <button className="text-button file-card-open" onClick={() => onOpenFile(item.filePath)}>
              Open {item.filePath}
            </button>
          )}
          {item.structuredPatch && <DiffPreview preview={item.structuredPatch} compact={item.mode !== 'edit_preview'} />}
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
            <TerminalSquare size={15} />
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
            <span className="card-main">
              <span>{item.title}</span>
              {item.detail && <small>{item.detail}</small>}
            </span>
            <TimelineTime createdAt={item.createdAt} />
            <ChevronRight size={15} className="card-chevron" />
          </div>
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
    case 'result': {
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
            <ChevronRight size={15} className="card-chevron" />
          </div>
          {item.errors?.length ? <pre>{item.errors.join('\n')}</pre> : null}
        </article>
      )
    }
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
})

const MarkdownMessage = memo(function MarkdownMessage({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={MARKDOWN_PLUGINS}>{text}</ReactMarkdown>
})

function ToolCallCard({ item }: { item: ToolTimelineItem }) {
  const result = summarizeToolResult(item)
  return (
    <details className={`timeline-card tool-card ${statusClass(item.status)}`}>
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
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
}) {
  return (
    <details className={active ? 'timeline-card permission-card active' : 'timeline-card permission-card'} open={active || item.status !== 'pending'}>
      <summary>
        <ShieldQuestion size={15} />
        <span>{item.toolName}</span>
        <StatusPill status={item.status} />
      </summary>
      <p>{item.message}</p>
      {active && (
        <div className="permission-actions">
          <button className="secondary-button" onClick={() => onResolvePermission({ behavior: 'deny', message: 'Denied by web user.' })}>Deny</button>
          <div className="permission-allow-split">
            <button className="primary-button permission-allow-main" onClick={() => onResolvePermission({ behavior: 'allow' })}>Allow</button>
            <details className="permission-allow-menu">
              <summary className="primary-button permission-allow-toggle" title="More allow options">
                <ChevronDown size={14} />
              </summary>
              <div className="permission-allow-options">
                <button onClick={() => onResolvePermission({ behavior: 'allow' }, { allowAll: true })}>
                  Allow all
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
    </details>
  )
}

function ContextUsageBar({ item }: { item: Extract<TimelineItem, { type: 'context' }> }) {
  const percent = item.maxInputTokens ? Math.min(100, Math.round((item.inputTokensEstimate / item.maxInputTokens) * 100)) : undefined
  return (
    <article className={`context-usage ${item.status}`}>
      <Layers size={15} />
      <span className="card-main">
        <span>Context {item.status}</span>
      </span>
      <strong>{item.inputTokensEstimate.toLocaleString()} tokens</strong>
      <ChevronRight size={15} className="card-chevron" />
      {percent !== undefined && <div className="context-meter"><span style={{ width: `${percent}%` }} /></div>}
    </article>
  )
}

function RunningIndicator({ startedAt }: { startedAt?: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [])
  const elapsedMs = Math.max(0, now - (startedAt ?? now))
  return (
    <div className="running-indicator">
      <Loader2 className="spin" size={15} />
      <span>Agent is working</span>
      <span className="running-elapsed">{formatElapsed(elapsedMs)}</span>
    </div>
  )
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000)
  if (totalSeconds < 60) return `${Math.max(1, totalSeconds)}s`
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  if (minutes < 60) return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remainingMinutes = minutes % 60
  return remainingMinutes > 0 ? `${hours}h ${remainingMinutes}m` : `${hours}h`
}

export function formatResultSummary(item: Extract<TimelineItem, { type: 'result' }>): string {
  const parts: string[] = []
  if (item.stopReason) parts.push(`Stop: ${item.stopReason}`)
  if (typeof item.durationMs === 'number' && Number.isFinite(item.durationMs)) {
    parts.push(`Elapsed: ${formatCompletedDuration(item.durationMs)}`)
  }
  return parts.join(' · ')
}

function formatCompletedDuration(ms: number): string {
  if (ms < 1000) return '<1s'
  return formatElapsed(ms)
}

function StatusPill({ status }: { status: string }) {
  if (['succeeded', 'completed', 'allow'].includes(status)) {
    return (
      <span className="status-pill success icon-only" aria-label={statusLabel(status)} title={statusLabel(status)}>
        <CheckCircle2 size={14} />
      </span>
    )
  }
  return <span className={`status-pill ${statusClass(status)}`}>{statusLabel(status)}</span>
}

function StatusIcon({ status }: { status: string }) {
  if (status === 'running' || status === 'preview' || status === 'waiting_permission') return <Clock3 size={14} />
  if (status === 'error' || status === 'failed' || status === 'deny') return <XCircle size={14} />
  if (status === 'pending' || status === 'ask') return <HelpCircle size={14} />
  if (status === 'completed' || status === 'succeeded' || status === 'allow') return <CheckCircle2 size={14} />
  return <Circle size={14} />
}

function isEmptyTimelineItem(item: TimelineItem): boolean {
  if (item.type === 'assistant') return item.text.trim().length === 0
  return false
}

function MessageMeta({ createdAt }: { createdAt: number }) {
  const time = formatTimelineTime(createdAt)
  if (!time) return null
  return (
    <div className="message-meta">
      <span>{time}</span>
    </div>
  )
}

function TimelineTime({ createdAt }: { createdAt: number }) {
  const time = formatTimelineTime(createdAt)
  return time ? <span className="timeline-time">{time}</span> : null
}

function formatTimelineTime(createdAt: number): string {
  if (!Number.isFinite(createdAt) || createdAt < 946684800000) return ''
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(createdAt))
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

function estimateTimelineBlockSize(block: TimelineBlock | undefined): number {
  if (!block) return 42
  if (block.type === 'tool_group') return Math.min(320, 56 + block.items.length * 34)
  const item = block.item
  switch (item.type) {
    case 'assistant':
      return Math.min(520, Math.max(96, item.text.length / 3))
    case 'user':
      return Math.min(260, Math.max(72, item.text.length / 5))
    case 'thinking':
    case 'tool':
    case 'file_change':
    case 'permission':
    case 'skill':
    case 'subagent':
    case 'runtime_error':
      return 150
    case 'file_read':
    case 'task':
    case 'context':
    case 'system':
    case 'result':
    case 'compact':
      return 74
    default:
      return assertNever(item)
  }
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
    case 'delete_file':
      return 'File deleted'
    case 'delete_directory':
      return 'Directory deleted'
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
