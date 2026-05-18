import { memo, useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  AlertTriangle,
  ArrowDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock3,
  FileCode2,
  FolderPlus,
  GitCompare,
  HelpCircle,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  MessageSquare,
  Search,
  ShieldQuestion,
  Sparkles,
  TerminalSquare,
  Trash2,
  XCircle,
} from 'lucide-react'
import { ASK_USER_QUESTION_TOOL_NAME } from '@local/claude-code-agent-runtime/browser'
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser'
import { AskUserQuestionPanel } from './AskUserQuestionPanel.js'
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
const FOLLOW_TAIL_THRESHOLD_PX = 48
const SCROLL_CHECK_THROTTLE_MS = 80
const USER_SCROLL_UP_THRESHOLD_PX = 2

export function ChatTimeline({
  items,
  running,
  runStartedAt,
  runElapsedOffsetMs = 0,
  pendingPermission,
  onResolvePermission,
  onOpenFile,
}: {
  items: TimelineItem[]
  running: boolean
  runStartedAt?: number
  runElapsedOffsetMs?: number
  pendingPermission?: PermissionRequestEvent
  onResolvePermission(decision: PermissionDecision, options?: { allowAll?: boolean }): void
  onOpenFile(path: string): void
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const followingTailRef = useRef(true)
  const scrollFrameRef = useRef<number | undefined>(undefined)
  const scrollFollowUpFrameRef = useRef<number | undefined>(undefined)
  const scrollCheckTimeoutRef = useRef<number | undefined>(undefined)
  const pendingScrollCheckProgrammaticRef = useRef(true)
  const lastScrollTopRef = useRef<number | undefined>(undefined)
  const programmaticScrollRef = useRef(false)
  const programmaticReleaseFrameRef = useRef<number | undefined>(undefined)
  const [followingTail, setFollowingTailState] = useState(true)
  const [canScrollToBottom, setCanScrollToBottom] = useState(false)
  const renderItems = useMemo(() => items.filter(item => !isEmptyTimelineItem(item)), [items])
  const blocks = useMemo(() => buildTimelineBlocks(renderItems), [renderItems])
  const working = running && !pendingPermission
  const autoFollowSignature = useMemo(
    () => buildTimelineAutoFollowSignature(renderItems, working),
    [renderItems, working],
  )
  const rowCount = blocks.length + (working ? 1 : 0)

  useEffect(() => {
    return () => {
      cancelScheduledScroll(scrollFrameRef, scrollFollowUpFrameRef)
      cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef)
      cancelScheduledScrollCheck(scrollCheckTimeoutRef)
    }
  }, [])

  useEffect(() => {
    if (rowCount === 0) {
      updateTailFollowState(true)
      return
    }
    if (followingTailRef.current) scheduleStickToBottom()
    else updateTailFollowState(false)
  }, [autoFollowSignature, rowCount])

  function setFollowingTail(next: boolean) {
    followingTailRef.current = next
    setFollowingTailState(next)
  }

  function updateTailFollowState(programmatic: boolean) {
    const scrollElement = scrollRef.current
    if (!scrollElement) return
    const next = getNextTailFollowState({
      followingTail: followingTailRef.current,
      previousScrollTop: lastScrollTopRef.current,
      scrollTop: scrollElement.scrollTop,
      scrollHeight: scrollElement.scrollHeight,
      clientHeight: scrollElement.clientHeight,
      programmatic,
    })
    lastScrollTopRef.current = next.scrollTop
    setFollowingTail(next.followingTail)
    setCanScrollToBottom(next.canScrollToBottom)
  }

  function scheduleTailFollowCheck(programmatic: boolean) {
    pendingScrollCheckProgrammaticRef.current = scrollCheckTimeoutRef.current === undefined
      ? programmatic
      : pendingScrollCheckProgrammaticRef.current && programmatic
    if (scrollCheckTimeoutRef.current !== undefined) return
    scrollCheckTimeoutRef.current = window.setTimeout(() => {
      scrollCheckTimeoutRef.current = undefined
      updateTailFollowState(pendingScrollCheckProgrammaticRef.current)
      pendingScrollCheckProgrammaticRef.current = true
    }, SCROLL_CHECK_THROTTLE_MS)
  }

  function markProgrammaticScroll() {
    programmaticScrollRef.current = true
    cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef)
    programmaticReleaseFrameRef.current = window.requestAnimationFrame(() => {
      programmaticReleaseFrameRef.current = undefined
      programmaticScrollRef.current = false
    })
  }

  function stickToBottom() {
    const scrollElement = scrollRef.current
    if (!scrollElement) return
    markProgrammaticScroll()
    scrollElement.scrollTop = scrollElement.scrollHeight
    updateTailFollowState(true)
  }

  function scheduleStickToBottom() {
    cancelScheduledScroll(scrollFrameRef, scrollFollowUpFrameRef)
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = undefined
      if (!followingTailRef.current) return
      stickToBottom()
      scrollFollowUpFrameRef.current = window.requestAnimationFrame(() => {
        scrollFollowUpFrameRef.current = undefined
        if (followingTailRef.current) stickToBottom()
      })
    })
  }

  function handleTimelineScroll() {
    scheduleTailFollowCheck(programmaticScrollRef.current)
  }

  function scrollToBottom() {
    if (rowCount === 0) return
    setFollowingTail(true)
    scheduleStickToBottom()
  }

  return (
    <div className="chat-timeline-shell">
      <div className="chat-timeline" ref={scrollRef} onScroll={handleTimelineScroll}>
        {blocks.length === 0 && (
          <div className="empty-chat">
            <MessageSquare size={20} />
            <span>Start a workspace conversation</span>
          </div>
        )}
        {rowCount > 0 && (
          <div className="chat-timeline-list">
            {blocks.map(block => block.type === 'tool_group'
              ? <ToolGroupCard key={block.id} items={block.items} />
              : (
                  <TimelineItemView
                    key={block.item.id}
                    item={block.item}
                    pendingPermission={pendingPermission}
                    onResolvePermission={onResolvePermission}
                    onOpenFile={onOpenFile}
                  />
                ))}
            {working && <RunningIndicator startedAt={runStartedAt} elapsedOffsetMs={runElapsedOffsetMs} />}
          </div>
        )}
      </div>
      {rowCount > 0 && canScrollToBottom && !followingTail && (
        <button className="scroll-to-bottom-button" type="button" onClick={scrollToBottom}>
          <ArrowDown size={15} />
          <span>Scroll to bottom</span>
        </button>
      )}
    </div>
  )
}

function cancelScheduledScroll(
  scrollFrameRef: { current: number | undefined },
  scrollFollowUpFrameRef: { current: number | undefined },
) {
  if (scrollFrameRef.current !== undefined) {
    window.cancelAnimationFrame(scrollFrameRef.current)
    scrollFrameRef.current = undefined
  }
  if (scrollFollowUpFrameRef.current !== undefined) {
    window.cancelAnimationFrame(scrollFollowUpFrameRef.current)
    scrollFollowUpFrameRef.current = undefined
  }
}

function cancelScheduledProgrammaticRelease(programmaticReleaseFrameRef: { current: number | undefined }) {
  if (programmaticReleaseFrameRef.current === undefined) return
  window.cancelAnimationFrame(programmaticReleaseFrameRef.current)
  programmaticReleaseFrameRef.current = undefined
}

function cancelScheduledScrollCheck(scrollCheckTimeoutRef: { current: number | undefined }) {
  if (scrollCheckTimeoutRef.current === undefined) return
  window.clearTimeout(scrollCheckTimeoutRef.current)
  scrollCheckTimeoutRef.current = undefined
}

export function isNearBottom(
  scrollHeight: number,
  scrollTop: number,
  clientHeight: number,
  threshold = FOLLOW_TAIL_THRESHOLD_PX,
): boolean {
  return scrollHeight - scrollTop - clientHeight <= threshold
}

export interface TailFollowInput {
  followingTail: boolean
  previousScrollTop?: number
  scrollTop: number
  scrollHeight: number
  clientHeight: number
  programmatic?: boolean
  nearBottomThreshold?: number
  userScrollUpThreshold?: number
}

export interface TailFollowState {
  followingTail: boolean
  nearBottom: boolean
  canScrollToBottom: boolean
  scrollTop: number
}

export function getNextTailFollowState({
  followingTail,
  previousScrollTop,
  scrollTop,
  scrollHeight,
  clientHeight,
  programmatic = false,
  nearBottomThreshold = FOLLOW_TAIL_THRESHOLD_PX,
  userScrollUpThreshold = USER_SCROLL_UP_THRESHOLD_PX,
}: TailFollowInput): TailFollowState {
  const nearBottom = isNearBottom(scrollHeight, scrollTop, clientHeight, nearBottomThreshold)
  const canScrollToBottom = scrollHeight > clientHeight + nearBottomThreshold
  const userScrolledUp = previousScrollTop !== undefined && scrollTop < previousScrollTop - userScrollUpThreshold
  let nextFollowingTail = followingTail
  if (nearBottom) {
    nextFollowingTail = true
  } else if (!programmatic && userScrolledUp) {
    nextFollowingTail = false
  }
  return {
    followingTail: nextFollowingTail,
    nearBottom,
    canScrollToBottom,
    scrollTop,
  }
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
      return <ThinkingCard item={item} />
    case 'tool':
      return <ToolCallCard item={item} />
    case 'file_read':
      return <FileReadCard item={item} />
    case 'file_change':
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

const ThinkingCard = memo(function ThinkingCard({ item }: { item: Extract<TimelineItem, { type: 'thinking' }> }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="thinking-card" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>
        <Lightbulb size={15} />
        <span className="card-main">
          <span>Thinking</span>
          {item.redacted && <small>redacted</small>}
        </span>
        <ChevronRight size={15} className="card-chevron" />
      </summary>
      {open && (
        <>
          <pre>{item.redacted && !item.text ? 'Thinking content was redacted by the provider.' : item.text}</pre>
          <MessageMeta createdAt={item.createdAt} />
        </>
      )}
    </details>
  )
})

function ToolCallCard({ item }: { item: ToolTimelineItem }) {
  if (item.toolName === 'WebSearch') return <WebSearchCard item={item} />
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

function WebSearchCard({ item }: { item: ToolTimelineItem }) {
  const result = asRecord(item.result)
  const latestProgress = asRecord(item.progress.at(-1))
  const input = asRecord(item.input)
  const query = stringField(result, 'query') ?? stringField(latestProgress, 'query') ?? stringField(input, 'query')
  const resultCount = numberField(result, 'resultCount') ?? numberField(latestProgress, 'resultCount')
  const resultSources = sourceList(result?.sources) ?? []
  const progressSources = sourceList(latestProgress?.sources) ?? []
  const sources = resultSources.length > 0 ? resultSources : progressSources
  const statusText = item.status === 'running'
    ? query ? `Searching: ${query}` : 'Searching the web'
    : resultCount !== undefined
      ? `Found ${resultCount} result${resultCount === 1 ? '' : 's'}`
      : 'Web search completed'
  return (
    <details className={`timeline-card tool-card web-search-card ${statusClass(item.status)}`} open={item.status === 'running'}>
      <summary>
        <Search size={15} />
        <span>WebSearch</span>
        <span className="tool-summary">{query ?? statusText}</span>
        <StatusPill status={item.status} />
      </summary>
      <div className="card-grid">
        {query && <><span>Query</span><pre>{query}</pre></>}
        <span>Status</span><pre>{statusText}</pre>
        {sources.length > 0 && <>
          <span>Sources</span>
          <div className="web-search-sources">
            {sources.map(source => (
              <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                {source.title || source.url}
              </a>
            ))}
          </div>
        </>}
      </div>
    </details>
  )
}

function ToolGroupCard({ items }: { items: CompactGroupItem[] }) {
  const running = items.some(item => item.type === 'tool' && ['running', 'preview', 'waiting_permission'].includes(item.status))
  const errors = items.filter(item => item.type === 'tool' && item.status === 'error').length
  return (
    <details className={`timeline-card tool-group-card ${errors > 0 ? 'error' : ''}`}>
      <summary>
        {running ? <Loader2 className="spin" size={15} /> : errors > 0 ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
        <span>{items.length} workspace operations</span>
        {errors > 0 && <span className="status-pill error">{errors} errors</span>}
      </summary>
      <div className="tool-group-list">
        {items.map(item => item.type === 'file_read'
          ? <FileReadCard key={item.id} item={item} compact />
          : <CompactToolRow key={item.id} item={item} />)}
      </div>
    </details>
  )
}

function CompactToolRow({ item }: { item: ToolTimelineItem }) {
  const inputSummary = summarizeToolInput(item)
  const errorSummary = item.status === 'error' ? summarizeToolResult(item) : ''
  return (
    <div
      className={`compact-tool-row ${statusClass(item.status)}${errorSummary ? ' has-detail' : ''}`}
      title={errorSummary || inputSummary}
    >
      <StatusIcon status={item.status} />
      <strong>{item.toolName}</strong>
      <span>{inputSummary}</span>
      {errorSummary && <small className="compact-tool-error">{errorSummary}</small>}
    </div>
  )
}

function FileReadCard({
  item,
  compact = false,
}: {
  item: FileReadTimelineItem
  compact?: boolean
}) {
  if (compact) {
    return (
      <div className="compact-tool-row file-read-row">
        <FileCode2 size={14} />
        <strong>Read</strong>
        <span>{summarizeFileRead(item)}</span>
      </div>
    )
  }
  return (
    <article className="timeline-card file-read-card">
      <div className="card-title">
        <FileCode2 size={15} />
        <span>Read file</span>
        {item.truncated && <span className="status-pill warning">truncated</span>}
      </div>
      <div className="file-read-path">
        {summarizeFileRead(item)}
      </div>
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
}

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

function RunningIndicator({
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

export function getRunningElapsedMs(startedAt: number | undefined, now: number, elapsedOffsetMs = 0): number {
  return Math.max(0, elapsedOffsetMs + (startedAt === undefined ? 0 : now - startedAt))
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

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = record?.[key]
  return typeof value === 'string' && value ? value : undefined
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function sourceList(value: unknown): Array<{ title?: string; url: string }> | undefined {
  if (!Array.isArray(value)) return undefined
  return value.flatMap(item => {
    const record = asRecord(item)
    const url = stringField(record, 'url')
    if (!url) return []
    return [{ url, title: stringField(record, 'title') }]
  })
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

export function buildTimelineAutoFollowSignature(items: TimelineItem[], running: boolean): string {
  const blocks = buildTimelineBlocks(items.filter(item => !isEmptyTimelineItem(item)))
  return [
    running ? 'running' : 'idle',
    ...blocks.map(block => block.type === 'tool_group'
      ? `group:${block.id}:${block.items.map(timelineItemAutoFollowSignature).join(',')}`
      : timelineItemAutoFollowSignature(block.item)),
  ].join('|')
}

function timelineItemAutoFollowSignature(item: TimelineItem): string {
  switch (item.type) {
    case 'assistant':
      return `assistant:${item.id}:${item.text.length}:${item.streaming ? 1 : 0}`
    case 'thinking':
      return `thinking:${item.id}:${item.redacted ? 1 : 0}`
    case 'user':
      return `user:${item.id}:${item.text.length}:${item.attachments.length}`
    case 'tool':
      return `tool:${item.id}:${item.toolName}:${item.status}:${item.progress.length}:${item.preview === undefined ? 0 : 1}:${item.result === undefined ? 0 : 1}:${item.isError ? 1 : 0}`
    case 'file_read':
      return `file_read:${item.id}:${item.filePath}:${item.startLine}:${item.numLines}:${item.totalLines}:${item.truncated ? 1 : 0}`
    case 'file_change':
      return `file_change:${item.id}:${item.mode}:${item.filePath}:${item.userModified ? 1 : 0}:${item.structuredPatch?.length ?? 0}`
    case 'permission':
      return `permission:${item.id}:${item.status}:${item.toolName}:${item.message.length}:${item.preview === undefined ? 0 : 1}`
    case 'skill':
      return `skill:${item.id}:${item.skill}:${item.status}:${item.args?.length ?? 0}:${item.result === undefined ? 0 : 1}`
    case 'subagent':
      return `subagent:${item.id}:${item.status}:${item.eventCount}:${item.latestEventType ?? ''}:${item.result === undefined ? 0 : 1}`
    case 'task':
      return `task:${item.id}:${item.status}:${item.summary?.length ?? 0}:${item.outputFile ?? ''}`
    case 'context':
      return `context:${item.id}:${item.status}:${item.inputTokensEstimate}:${item.maxInputTokens ?? ''}`
    case 'system':
      return `system:${item.id}:${item.title.length}:${item.detail?.length ?? 0}`
    case 'runtime_error':
      return `runtime_error:${item.id}:${item.message.length}:${item.code ?? ''}:${item.error === undefined ? 0 : 1}`
    case 'result':
      return `result:${item.id}:${item.isError ? 1 : 0}:${item.stopReason ?? ''}:${item.durationMs ?? ''}:${item.errors?.length ?? 0}`
    case 'compact':
      return `compact:${item.id}`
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
    case 'create_directory':
      return 'Directory created'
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
