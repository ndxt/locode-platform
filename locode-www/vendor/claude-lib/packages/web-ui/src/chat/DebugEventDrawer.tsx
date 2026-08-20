import { Bug, Copy, Download, Pause, Play, Search, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { eventLabel, formatEvent } from './format.js'
import type {
  AgentDebugSnapshot,
  AgentTraceCaptureLevel,
  AgentTraceEventView,
} from './chatPanelTypes.js'
import type { RuntimeEventRecord } from './types.js'

export function DebugEventDrawer({
  events,
  debug,
  open,
  onClose,
  onLevelChange,
  onConsoleMirrorChange,
  onTraceSelect,
  onExport,
  onClear,
}: {
  events: RuntimeEventRecord[]
  debug?: AgentDebugSnapshot
  open: boolean
  onClose(): void
  onLevelChange(level: AgentTraceCaptureLevel): void
  onConsoleMirrorChange(enabled: boolean): void
  onTraceSelect(traceId: string, runId?: string): void
  onExport(traceId?: string): void
  onClear(traceId?: string): void
}) {
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('all')
  const [level, setLevel] = useState('all')
  const [eventType, setEventType] = useState('all')
  const [agent, setAgent] = useState('all')
  const [tool, setTool] = useState('all')
  const [model, setModel] = useState('all')
  const [follow, setFollow] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)
  const selectedTraceId = debug?.selectedTraceId ?? debug?.activeTraceId
  const selectedRunId =
    debug?.selectedRunId ??
    debug?.runs.find(run => run.traceId === selectedTraceId && !run.parentRunId)?.runId
  const runOptions = useMemo(() => buildRunOptions(debug?.runs ?? []), [debug?.runs])
  const traceEvents = useMemo(
    () =>
      filterTraceEvents(
        debug?.events ?? [],
        selectedTraceId,
        selectedRunId,
        query,
        source,
        level,
        eventType,
        agent,
        tool,
        model,
      ),
    [
      agent,
      debug?.events,
      eventType,
      level,
      model,
      query,
      selectedRunId,
      selectedTraceId,
      source,
      tool,
    ],
  )
  const rawEvents = useMemo(
    () => (selectedTraceId === debug?.activeTraceId ? filterRawEvents(events, query, level) : []),
    [debug?.activeTraceId, events, level, query, selectedTraceId],
  )
  const sources = useMemo(
    () => [...new Set((debug?.events ?? []).map(event => event.source))].sort(),
    [debug?.events],
  )
  const eventTypes = useMemo(
    () => [...new Set((debug?.events ?? []).map(event => event.type))].sort(),
    [debug?.events],
  )
  const agents = useMemo(
    () => [...new Set((debug?.events ?? []).map(event => event.agentId).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[]
  const tools = useMemo(
    () => [...new Set((debug?.events ?? []).map(event => event.toolName).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[]
  const models = useMemo(
    () => [...new Set((debug?.events ?? []).map(event => event.model).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[]

  useEffect(() => {
    if (!open || !follow) return
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [follow, open, rawEvents.length, traceEvents.length])

  if (!open) return null
  const selectedRun = debug?.runs.find(run => run.runId === selectedRunId)
  const requestAttemptCount = traceEvents.filter(event =>
    /model\.upstream\.attempt\.started$/i.test(event.type),
  ).length
  const modelRequestCount = new Set(traceEvents.map(event => event.modelRequestId).filter(Boolean))
    .size
  const retryCount = Math.max(0, requestAttemptCount - modelRequestCount)
  const visibleCount = traceEvents.length + rawEvents.length
  const traceWideEvents = (debug?.events ?? []).filter(event => event.traceId === selectedTraceId)
  const causalSummary = summarizeTraceCause(traceWideEvents)

  return (
    <div className="debug-drawer" role="dialog" aria-label="Agent 调试">
      <div className="debug-drawer-header">
        <div className="inline-title">
          <Bug size={16} />
          <strong>Agent 调试</strong>
          <span className={`trace-status trace-status-${selectedRun?.status ?? 'idle'}`}>
            {selectedRun?.status ?? 'idle'}
          </span>
        </div>
        <div className="debug-header-actions">
          <button
            className="icon-button"
            onClick={() => setFollow(current => !current)}
            title={follow ? '暂停自动跟随' : '恢复自动跟随'}
          >
            {follow ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button className="icon-button" onClick={onClose} title="关闭 Agent 调试">
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="debug-toolbar">
        <label className="debug-field debug-field-wide">
          <span>运行</span>
          <select
            value={selectedRunId ?? ''}
            onChange={event => {
              const run = debug?.runs.find(candidate => candidate.runId === event.target.value)
              if (run) onTraceSelect(run.traceId, run.runId)
            }}
            disabled={!debug?.runs.length}
          >
            {!debug?.runs.length ? <option value="">当前内存事件</option> : null}
            {runOptions.map(({ run, depth }) => (
              <option value={run.runId} key={run.runId}>
                {'↳ '.repeat(depth)}
                {formatRunLabel(run)}
              </option>
            ))}
          </select>
        </label>
        <label className="debug-field">
          <span>捕获</span>
          <select
            value={debug?.level ?? 'off'}
            onChange={event => onLevelChange(event.target.value as AgentTraceCaptureLevel)}
          >
            <option value="off">关闭</option>
            <option value="metadata">元数据</option>
            <option value="detailed">详细</option>
          </select>
        </label>
        <label className="debug-console-toggle">
          <input
            type="checkbox"
            checked={debug?.consoleMirror === true}
            onChange={event => onConsoleMirrorChange(event.target.checked)}
          />
          Console
        </label>
      </div>

      <div className="debug-trace-summary">
        <span>Trace: {selectedTraceId ?? '尚未开始'}</span>
        <span>{visibleCount} 个事件</span>
        {selectedRun?.engineId ? <span>{selectedRun.engineId}</span> : null}
        {selectedRun?.displayName ? (
          <span>
            {selectedRun.displayName}
            {selectedRun.role ? ` · ${selectedRun.role}` : ''}
          </span>
        ) : null}
        {selectedRun?.subagentState ? <span>子 Agent {selectedRun.subagentState}</span> : null}
        {selectedRun?.provider || selectedRun?.model ? (
          <span>{[selectedRun.provider, selectedRun.model].filter(Boolean).join(' / ')}</span>
        ) : null}
        {selectedRun?.durationMs !== undefined ? (
          <span>运行 {formatDuration(selectedRun.durationMs)}</span>
        ) : null}
        {selectedRun?.modelDurationMs !== undefined ? (
          <span>模型 {formatDuration(selectedRun.modelDurationMs)}</span>
        ) : null}
        {selectedRun?.firstTokenLatencyMs !== undefined ? (
          <span>首 Token {formatDuration(selectedRun.firstTokenLatencyMs)}</span>
        ) : null}
        {selectedRun?.inputTokens !== undefined || selectedRun?.outputTokens !== undefined ? (
          <span>
            Token {selectedRun.inputTokens ?? 0} → {selectedRun.outputTokens ?? 0}
          </span>
        ) : null}
        {modelRequestCount > 0 ? <span>模型请求 {modelRequestCount}</span> : null}
        {retryCount > 0 ? <span>重试 {retryCount}</span> : null}
        {selectedRun?.transportEnd ? <span>传输 {selectedRun.transportEnd}</span> : null}
        {selectedRun?.protocolOutcome ? <span>协议 {selectedRun.protocolOutcome}</span> : null}
        {selectedRun?.errorCode ? <span>错误 {selectedRun.errorCode}</span> : null}
        {debug?.mirror ? (
          <span>
            镜像 本地 {debug.mirror.localEvents} / 服务端 {debug.mirror.serverAcceptedEvents} /
            待同步 {debug.mirror.pendingEvents}
          </span>
        ) : null}
        {debug?.runtime ? (
          <span>
            Runtime {debug.runtime.pageWorkflowProtocolVersion} ·{' '}
            {debug.runtime.clientBuildId.slice(0, 12)}
          </span>
        ) : null}
        {selectedTraceId ? (
          <button
            className="text-button"
            onClick={() => void copyText(selectedTraceId)}
            title="复制 Trace ID"
          >
            <Copy size={13} /> 复制 ID
          </button>
        ) : null}
      </div>

      {causalSummary ? <div className="debug-warning">因果摘要：{causalSummary}</div> : null}
      {debug?.runtime?.versionMismatch ? (
        <div className="debug-warning">
          浏览器与服务端构建版本不一致，请刷新页面或重启开发服务后再验证。
        </div>
      ) : null}
      {debug?.mirror?.lastError ? (
        <div className="debug-warning">
          Trace 镜像待恢复：{debug.mirror.lastErrorCode ?? 'MIRROR_FAILED'} ·{' '}
          {debug.mirror.lastError}
        </div>
      ) : null}

      {debug?.warning ? <div className="debug-warning">{debug.warning}</div> : null}

      <div className="debug-filters">
        <label className="debug-search">
          <Search size={14} />
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="搜索事件、错误码、工具或请求 ID"
          />
        </label>
        <select value={source} onChange={event => setSource(event.target.value)}>
          <option value="all">全部来源</option>
          {sources.map(value => (
            <option value={value} key={value}>
              {value}
            </option>
          ))}
        </select>
        <select value={level} onChange={event => setLevel(event.target.value)}>
          <option value="all">全部级别</option>
          <option value="debug">debug</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
        </select>
        <select value={eventType} onChange={event => setEventType(event.target.value)}>
          <option value="all">全部事件</option>
          {eventTypes.map(value => (
            <option value={value} key={value}>
              {value}
            </option>
          ))}
        </select>
        <select value={agent} onChange={event => setAgent(event.target.value)}>
          <option value="all">全部 Agent</option>
          {agents.map(value => (
            <option value={value} key={value}>
              {value}
            </option>
          ))}
        </select>
        <select value={tool} onChange={event => setTool(event.target.value)}>
          <option value="all">全部工具</option>
          {tools.map(value => (
            <option value={value} key={value}>
              {value}
            </option>
          ))}
        </select>
        <select value={model} onChange={event => setModel(event.target.value)}>
          <option value="all">全部模型</option>
          {models.map(value => (
            <option value={value} key={value}>
              {value}
            </option>
          ))}
        </select>
      </div>

      <div className="debug-event-list" ref={listRef}>
        {visibleCount === 0 ? <div className="muted">没有匹配的 Trace 事件</div> : null}
        {traceEvents.map(record => (
          <details
            className={`event-row ${record.level === 'error' ? 'error' : ''}`}
            key={record.eventId}
          >
            <summary>
              <span className={`event-level event-level-${record.level}`}>{record.level}</span>
              <span>{record.type}</span>
              <span className="event-source">{record.source}</span>
              <time>{formatTimestamp(record.timestamp)}</time>
            </summary>
            <div className="event-identifiers">
              {record.runId ? <span>run={record.runId}</span> : null}
              {record.turnId ? <span>turn={record.turnId}</span> : null}
              {record.modelRequestId ? <span>model={record.modelRequestId}</span> : null}
              {record.toolUseId ? <span>tool={record.toolUseId}</span> : null}
              {record.spanId ? <span>span={record.spanId}</span> : null}
              {record.parentSpanId ? <span>parentSpan={record.parentSpanId}</span> : null}
            </div>
            <pre>{safeStringify(record)}</pre>
            <button className="text-button" onClick={() => void copyText(safeStringify(record))}>
              <Copy size={12} /> 复制事件
            </button>
          </details>
        ))}
        {rawEvents.map(record => (
          <details
            className={isErrorEvent(record) ? 'event-row error' : 'event-row'}
            key={record.id}
          >
            <summary>
              <span className="event-level event-level-info">raw</span>
              <span>{eventLabel(record.event)}</span>
              <span className="event-source">runtime</span>
              <time>{formatTimestamp(new Date(record.createdAt).toISOString())}</time>
            </summary>
            <pre>{formatEvent(record.event)}</pre>
          </details>
        ))}
      </div>

      <div className="debug-drawer-footer">
        <button
          className="secondary-button"
          onClick={() => onExport(selectedTraceId)}
          disabled={!selectedTraceId}
        >
          <Download size={14} /> 导出 Trace
        </button>
        <button
          className="secondary-button danger"
          onClick={() => {
            if (window.confirm(selectedTraceId ? '清理当前 Trace？' : '清理全部本地 Trace？')) {
              onClear(selectedTraceId)
            }
          }}
        >
          <Trash2 size={14} /> 清理
        </button>
      </div>
    </div>
  )
}

function filterTraceEvents(
  events: AgentTraceEventView[],
  traceId: string | undefined,
  runId: string | undefined,
  query: string,
  source: string,
  level: string,
  eventType: string,
  agent: string,
  tool: string,
  model: string,
): AgentTraceEventView[] {
  const normalized = query.trim().toLowerCase()
  return events.filter(event => {
    if (traceId && event.traceId !== traceId) return false
    if (runId && event.runId !== runId) return false
    if (source !== 'all' && event.source !== source) return false
    if (level !== 'all' && event.level !== level) return false
    if (eventType !== 'all' && event.type !== eventType) return false
    if (agent !== 'all' && event.agentId !== agent) return false
    if (tool !== 'all' && event.toolName !== tool) return false
    if (model !== 'all' && event.model !== model) return false
    if (!normalized) return true
    return safeStringify(event).toLowerCase().includes(normalized)
  })
}

function summarizeTraceCause(events: AgentTraceEventView[]): string | undefined {
  if (events.length === 0) return undefined
  const hasEvent = (suffix: string) => events.some(event => event.type.endsWith(suffix))
  const pageDelegateCount = events.filter(event =>
    event.type.endsWith('page.delegate.started'),
  ).length
  const delegateDecision = hasEvent('page.delegate.decision')
  const pageSubmitCount = events.filter(event => event.type.endsWith('page.submit.started')).length
  const permissionRequests = events.filter(event => /permission\.requested$/.test(event.type))
  const permissionClosed = events.filter(event => /permission\.(resolved|closed)$/.test(event.type))
  if (pageDelegateCount === 0 && pageSubmitCount === 0) {
    return delegateDecision
      ? '本轮已记录委派能力，但模型没有启动页面子 Agent，也没有执行页面提交；历史失败不能代表当前 Runtime。'
      : '本轮没有页面委派能力快照，也没有执行页面提交，请检查子代理开关和 Runtime 版本。'
  }
  if (permissionRequests.length > permissionClosed.length) {
    return `存在 ${permissionRequests.length - permissionClosed.length} 个未关闭的权限请求。`
  }
  if (hasEvent('page.atomic_write.completed') && hasEvent('page.validate.failed')) {
    return '页面已原子写入，但后续页面校验失败。'
  }
  if (hasEvent('page.atomic_write.completed') && hasEvent('page.diff.completed')) {
    return '页面已原子写入，并完成 Validate / Diff。'
  }
  if (hasEvent('page.submit.rejected')) return '页面 Submit 在写入前被契约或工作订单校验拒绝。'
  if (hasEvent('page.atomic_write.failed')) return '页面 Submit 已通过，原子写入阶段失败。'
  if (hasEvent('subagent.run.terminal'))
    return '子 Agent 已产生权威终态，请查看主要错误码和终态来源。'
  return undefined
}

function buildRunOptions(
  runs: AgentDebugSnapshot['runs'],
): Array<{ run: AgentDebugSnapshot['runs'][number]; depth: number }> {
  const children = new Map<string, AgentDebugSnapshot['runs']>()
  const byId = new Map(runs.map(run => [run.runId, run]))
  for (const run of runs) {
    if (!run.parentRunId || !byId.has(run.parentRunId)) continue
    const siblings = children.get(run.parentRunId) ?? []
    siblings.push(run)
    children.set(run.parentRunId, siblings)
  }
  const roots = runs.filter(run => !run.parentRunId || !byId.has(run.parentRunId))
  const visited = new Set<string>()
  const result: Array<{ run: AgentDebugSnapshot['runs'][number]; depth: number }> = []
  const visit = (run: AgentDebugSnapshot['runs'][number], depth: number) => {
    if (visited.has(run.runId)) return
    visited.add(run.runId)
    result.push({ run, depth })
    for (const child of children.get(run.runId) ?? []) visit(child, depth + 1)
  }
  for (const root of roots) visit(root, 0)
  for (const run of runs) visit(run, 0)
  return result
}

function filterRawEvents(events: RuntimeEventRecord[], query: string, level: string) {
  const normalized = query.trim().toLowerCase()
  return events.filter(record => {
    if (level !== 'all' && (level === 'error') !== isErrorEvent(record)) return false
    return !normalized || formatEvent(record.event).toLowerCase().includes(normalized)
  })
}

function formatRunLabel(run: NonNullable<AgentDebugSnapshot['runs']>[number]): string {
  const time = formatTimestamp(run.startedAt)
  const subject = run.displayName ?? run.agentId ?? run.model ?? run.engineId ?? run.runId
  return `${time} · ${subject} · ${run.status}`
}

function formatTimestamp(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString()
}

function formatDuration(value: number): string {
  return value < 1_000 ? `${Math.round(value)}ms` : `${(value / 1_000).toFixed(2)}s`
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

async function copyText(value: string): Promise<void> {
  await navigator.clipboard?.writeText(value).catch(() => undefined)
}

function isErrorEvent(record: RuntimeEventRecord): boolean {
  return (
    record.event.type === 'runtime_error' ||
    ('isError' in record.event && Boolean(record.event.isError))
  )
}
