import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import { Bug, Copy, Download, Pause, Play, Search, Trash2, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { eventLabel, formatEvent } from './format.js';
import type {
  AgentDebugSnapshot,
  AgentTraceCaptureLevel,
  AgentTraceEventView,
} from './chatPanelTypes.js';
import type { RuntimeEventRecord } from './types.js';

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
  events: RuntimeEventRecord[];
  debug?: AgentDebugSnapshot;
  open: boolean;
  onClose(): void;
  onLevelChange(level: AgentTraceCaptureLevel): void;
  onConsoleMirrorChange(enabled: boolean): void;
  onTraceSelect(traceId: string, runId?: string): void;
  onExport(traceId?: string): void;
  onClear(traceId?: string): void;
}) {
  useCurrentLocale();
  const [query, setQuery] = useState('');
  const [source, setSource] = useState('all');
  const [level, setLevel] = useState('all');
  const [eventType, setEventType] = useState('all');
  const [agent, setAgent] = useState('all');
  const [tool, setTool] = useState('all');
  const [model, setModel] = useState('all');
  const [follow, setFollow] = useState(true);
  const [page, setPage] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const selectedTraceId = debug?.selectedTraceId ?? debug?.activeTraceId;
  const requestedRun = debug?.runs.find((run) => run.runId === debug?.selectedRunId);
  const selectedRunId =
    requestedRun && requestedRun.traceId !== selectedTraceId
      ? undefined
      : (debug?.selectedRunId ??
        debug?.runs.find((run) => run.traceId === selectedTraceId && !run.parentRunId)?.runId);
  const runOptions = useMemo(() => buildRunOptions(debug?.runs ?? []), [debug?.runs]);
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
  );
  const rawEvents = useMemo(
    () => (selectedTraceId === debug?.activeTraceId ? filterRawEvents(events, query, level) : []),
    [debug?.activeTraceId, events, level, query, selectedTraceId],
  );
  const sources = useMemo(
    () => [...new Set((debug?.events ?? []).map((event) => event.source))].sort(),
    [debug?.events],
  );
  const eventTypes = useMemo(
    () => [...new Set((debug?.events ?? []).map((event) => event.type))].sort(),
    [debug?.events],
  );
  const agents = useMemo(
    () => [...new Set((debug?.events ?? []).map((event) => event.agentId).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[];
  const tools = useMemo(
    () => [...new Set((debug?.events ?? []).map((event) => event.toolName).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[];
  const models = useMemo(
    () => [...new Set((debug?.events ?? []).map((event) => event.model).filter(Boolean))].sort(),
    [debug?.events],
  ) as string[];

  useEffect(() => {
    if (!open || !follow) return;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [follow, open, page, rawEvents.length, traceEvents.length]);
  useEffect(
    () => setPage(0),
    [selectedTraceId, selectedRunId, query, source, level, eventType, agent, tool, model],
  );
  useEffect(() => {
    if (open && follow)
      setPage(Math.max(0, Math.ceil((traceEvents.length + rawEvents.length) / 100) - 1));
  }, [follow, open, rawEvents.length, traceEvents.length]);

  if (!open) return null;
  const selectedRun = debug?.runs.find(
    (run) => run.traceId === selectedTraceId && run.runId === selectedRunId,
  );
  const awaitingSelectedRun = Boolean(selectedTraceId && !selectedRun);
  const runStatus = selectedRun?.status ?? (awaitingSelectedRun ? 'loading' : 'idle');
  const requestAttemptCount = traceEvents.filter((event) =>
    /model\.upstream\.attempt\.started$/i.test(event.type),
  ).length;
  const modelRequestCount = new Set(
    traceEvents.map((event) => event.modelRequestId).filter(Boolean),
  ).size;
  const retryCount = Math.max(0, requestAttemptCount - modelRequestCount);
  const visibleCount = traceEvents.length + rawEvents.length;
  const pageSize = 100;
  const pageCount = Math.max(1, Math.ceil(visibleCount / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const start = currentPage * pageSize;
  const pageTraceEvents = traceEvents.slice(start, start + pageSize);
  const pageRawEvents = rawEvents.slice(
    Math.max(0, start - traceEvents.length),
    Math.max(0, start + pageSize - traceEvents.length),
  );
  const traceWideEvents = (debug?.events ?? []).filter(
    (event) => event.traceId === selectedTraceId,
  );
  const causalSummary = summarizeTraceCause(traceWideEvents);

  return (
    <div
      className="debug-drawer"
      role="dialog"
      aria-label={i18n.t('debug.title', { ns: 'agentChat' })}
    >
      <div className="debug-drawer-header">
        <div className="inline-title">
          <Bug size={16} />
          <strong>{i18n.t('debug.title', { ns: 'agentChat' })}</strong>
          <span className={`trace-status trace-status-${runStatus}`}>
            {awaitingSelectedRun
              ? i18n.t('runtime.hostStatus.loading', { ns: 'agentChat' })
              : runStatus}
          </span>
        </div>
        <div className="debug-header-actions">
          <button
            className="icon-button"
            onClick={() => setFollow((current) => !current)}
            title={
              follow
                ? i18n.t('debug.pauseFollow', { ns: 'agentChat' })
                : i18n.t('debug.resumeFollow', { ns: 'agentChat' })
            }
          >
            {follow ? <Pause size={15} /> : <Play size={15} />}
          </button>
          <button
            className="icon-button"
            onClick={onClose}
            title={i18n.t('debug.close', { ns: 'agentChat' })}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      <div className="debug-toolbar">
        <label className="debug-field debug-field-wide">
          <span>{i18n.t('debug.run', { ns: 'agentChat' })}</span>
          <select
            value={selectedRunId ?? ''}
            onChange={(event) => {
              const run = debug?.runs.find((candidate) => candidate.runId === event.target.value);
              if (run) onTraceSelect(run.traceId, run.runId);
            }}
            disabled={!debug?.runs.length}
          >
            {!selectedRun ? (
              <option value={selectedRunId ?? ''}>
                {awaitingSelectedRun
                  ? `${i18n.t('runtime.hostStatus.loading', { ns: 'agentChat' })} · ${selectedRunId ?? selectedTraceId}`
                  : i18n.t('debug.memoryEvents', { ns: 'agentChat' })}
              </option>
            ) : null}
            {runOptions.map(({ run, depth }) => (
              <option value={run.runId} key={run.runId}>
                {'↳ '.repeat(depth)}
                {formatRunLabel(run)}
              </option>
            ))}
          </select>
        </label>
        <label className="debug-field">
          <span>{i18n.t('debug.capture', { ns: 'agentChat' })}</span>
          <select
            value={debug?.level ?? 'off'}
            onChange={(event) => onLevelChange(event.target.value as AgentTraceCaptureLevel)}
          >
            <option value="off">{i18n.t('debug.off', { ns: 'agentChat' })}</option>
            <option value="metadata">{i18n.t('debug.metadata', { ns: 'agentChat' })}</option>
            <option value="detailed">{i18n.t('debug.detailed', { ns: 'agentChat' })}</option>
          </select>
        </label>
        <label className="debug-console-toggle">
          <input
            type="checkbox"
            checked={debug?.consoleMirror === true}
            onChange={(event) => onConsoleMirrorChange(event.target.checked)}
          />{' '}
          {i18n.t('debug.console', { ns: 'agentChat' })}{' '}
        </label>
      </div>

      <div className="debug-trace-summary">
        <span>
          {i18n.t('debug.traceLabel', { ns: 'agentChat' })}{' '}
          {selectedTraceId ?? i18n.t('debug.notStarted', { ns: 'agentChat' })}
        </span>
        <span>
          {visibleCount} {i18n.t('debug.eventUnit', { ns: 'agentChat' })}
        </span>
        {selectedRun?.engineId ? <span>{selectedRun.engineId}</span> : null}
        {selectedRun?.displayName ? (
          <span>
            {selectedRun.displayName}
            {selectedRun.role ? ` · ${selectedRun.role}` : ''}
          </span>
        ) : null}
        {selectedRun?.subagentState ? (
          <span>
            {i18n.t('debug.subagent', { ns: 'agentChat' })} {selectedRun.subagentState}
          </span>
        ) : null}
        {selectedRun?.provider || selectedRun?.model ? (
          <span>{[selectedRun.provider, selectedRun.model].filter(Boolean).join(' / ')}</span>
        ) : null}
        {selectedRun?.durationMs !== undefined ? (
          <span>
            {i18n.t('debug.run', { ns: 'agentChat' })} {formatDuration(selectedRun.durationMs)}
          </span>
        ) : null}
        {selectedRun?.modelDurationMs !== undefined ? (
          <span>
            {i18n.t('debug.model', { ns: 'agentChat' })}{' '}
            {formatDuration(selectedRun.modelDurationMs)}
          </span>
        ) : null}
        {selectedRun?.firstTokenLatencyMs !== undefined ? (
          <span>
            {i18n.t('debug.firstToken', { ns: 'agentChat' })}{' '}
            {formatDuration(selectedRun.firstTokenLatencyMs)}
          </span>
        ) : null}
        {selectedRun?.inputTokens !== undefined || selectedRun?.outputTokens !== undefined ? (
          <span>
            {' '}
            {i18n.t('debug.tokenLabel', { ns: 'agentChat' })} {selectedRun.inputTokens ?? 0} →{' '}
            {selectedRun.outputTokens ?? 0}
          </span>
        ) : null}
        {modelRequestCount > 0 ? (
          <span>
            {i18n.t('debug.modelRequests', { ns: 'agentChat' })} {modelRequestCount}
          </span>
        ) : null}
        {retryCount > 0 ? (
          <span>
            {i18n.t('debug.retries', { ns: 'agentChat' })} {retryCount}
          </span>
        ) : null}
        {selectedRun?.transportEnd ? (
          <span>
            {i18n.t('debug.transport', { ns: 'agentChat' })} {selectedRun.transportEnd}
          </span>
        ) : null}
        {selectedRun?.protocolOutcome ? (
          <span>
            {i18n.t('debug.protocol', { ns: 'agentChat' })} {selectedRun.protocolOutcome}
          </span>
        ) : null}
        {selectedRun?.errorCode ? (
          <span>
            {i18n.t('debug.error', { ns: 'agentChat' })} {selectedRun.errorCode}
          </span>
        ) : null}
        {debug?.mirror ? (
          <span>
            {' '}
            {i18n.t('debug.mirrorLocal', { ns: 'agentChat' })} {debug.mirror.localEvents}{' '}
            {i18n.t('debug.mirrorServer', { ns: 'agentChat' })} {debug.mirror.serverAcceptedEvents}{' '}
            {i18n.t('debug.mirrorPending', { ns: 'agentChat' })} {debug.mirror.pendingEvents}
          </span>
        ) : null}
        {debug?.runtime ? (
          <span>
            {' '}
            {i18n.t('debug.runtimeLabel', { ns: 'agentChat' })}{' '}
            {debug.runtime.pageWorkflowProtocolVersion} · {debug.runtime.clientBuildId.slice(0, 12)}
          </span>
        ) : null}
        {selectedTraceId ? (
          <button
            className="text-button"
            onClick={() => void copyText(selectedTraceId)}
            title={i18n.t('debug.copyTraceId', { ns: 'agentChat' })}
          >
            <Copy size={13} /> {i18n.t('debug.copyId', { ns: 'agentChat' })}{' '}
          </button>
        ) : null}
      </div>

      {causalSummary ? (
        <div className="debug-warning">
          {i18n.t('debug.causalSummary', { ns: 'agentChat' })}
          {causalSummary}
        </div>
      ) : null}
      {debug?.runtime?.versionMismatch ? (
        <div className="debug-warning">
          {' '}
          {i18n.t('debug.versionMismatch', { ns: 'agentChat' })}{' '}
        </div>
      ) : null}
      {debug?.mirror?.lastError ? (
        <div className="debug-warning">
          {' '}
          {i18n.t('debug.mirrorRecovery', { ns: 'agentChat' })}
          {debug.mirror.lastErrorCode ?? 'MIRROR_FAILED'} · {debug.mirror.lastError}
        </div>
      ) : null}

      {debug?.warning ? <div className="debug-warning">{debug.warning}</div> : null}

      <div className="debug-filters">
        <div className="debug-filter-row debug-filter-row-primary">
          <label className="debug-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={i18n.t('debug.search', { ns: 'agentChat' })}
            />
          </label>
          <select value={source} onChange={(event) => setSource(event.target.value)}>
            <option value="all">{i18n.t('debug.allSources', { ns: 'agentChat' })}</option>
            {sources.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
          <select value={level} onChange={(event) => setLevel(event.target.value)}>
            <option value="all">{i18n.t('debug.allLevels', { ns: 'agentChat' })}</option>
            <option value="debug">debug</option>
            <option value="info">info</option>
            <option value="warn">warn</option>
            <option value="error">error</option>
          </select>
        </div>
        <div className="debug-filter-row">
          <select value={eventType} onChange={(event) => setEventType(event.target.value)}>
            <option value="all">{i18n.t('debug.allEvents', { ns: 'agentChat' })}</option>
            {eventTypes.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
          <select value={agent} onChange={(event) => setAgent(event.target.value)}>
            <option value="all">{i18n.t('debug.allAgents', { ns: 'agentChat' })}</option>
            {agents.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
          <select value={tool} onChange={(event) => setTool(event.target.value)}>
            <option value="all">{i18n.t('debug.allTools', { ns: 'agentChat' })}</option>
            {tools.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
          <select value={model} onChange={(event) => setModel(event.target.value)}>
            <option value="all">{i18n.t('debug.allModels', { ns: 'agentChat' })}</option>
            {models.map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>

      {pageCount > 1 ? (
        <div className="debug-drawer-pagination">
          <button
            type="button"
            className="text-button"
            disabled={currentPage === 0}
            onClick={() => {
              setFollow(false);
              setPage(currentPage - 1);
            }}
          >
            {i18n.t('debug.previousEvents', { ns: 'agentChat' })}
          </button>
          <span>
            {i18n.t('debug.eventPage', {
              ns: 'agentChat',
              page: currentPage + 1,
              pages: pageCount,
              count: visibleCount,
            })}
          </span>
          <button
            type="button"
            className="text-button"
            disabled={currentPage + 1 === pageCount}
            onClick={() => {
              setFollow(false);
              setPage(currentPage + 1);
            }}
          >
            {i18n.t('debug.nextEvents', { ns: 'agentChat' })}
          </button>
        </div>
      ) : null}
      <div className="debug-event-list" ref={listRef}>
        {visibleCount === 0 ? (
          <div className="muted">{i18n.t('debug.empty', { ns: 'agentChat' })}</div>
        ) : null}
        {pageTraceEvents.map((record) => (
          <TraceEventRow key={record.eventId} record={record} />
        ))}
        {pageRawEvents.map((record) => (
          <RawEventRow key={record.id} record={record} />
        ))}
      </div>

      <div className="debug-drawer-footer">
        <button
          className="secondary-button"
          onClick={() => onExport(selectedTraceId)}
          disabled={!selectedTraceId || debug?.exporting === true}
        >
          <Download size={14} />{' '}
          {i18n.t(debug?.exporting ? 'debug.exporting' : 'debug.export', { ns: 'agentChat' })}{' '}
        </button>
        <button
          className="secondary-button danger"
          onClick={() => {
            if (
              window.confirm(
                selectedTraceId
                  ? i18n.t('debug.clearCurrentConfirm', { ns: 'agentChat' })
                  : i18n.t('debug.clearAllConfirm', { ns: 'agentChat' }),
              )
            ) {
              onClear(selectedTraceId);
            }
          }}
        >
          <Trash2 size={14} /> {i18n.t('debug.clear', { ns: 'agentChat' })}{' '}
        </button>
      </div>
    </div>
  );
}

const TraceEventRow = memo(function TraceEventRow({ record }: { record: AgentTraceEventView }) {
  const [expanded, setExpanded] = useState(false);
  const formatted = useMemo(
    () => (expanded ? safeStringify(record) : undefined),
    [expanded, record],
  );
  return (
    <details
      className={`event-row ${record.level === 'error' ? 'error' : ''}`}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span className={`event-level event-level-${record.level}`}>{record.level}</span>
        <span>{record.type}</span>
        <span className="event-source">{record.source}</span>
        <time>{formatTimestamp(record.timestamp)}</time>
      </summary>
      {expanded ? (
        <>
          <div className="event-identifiers">
            {record.runId ? <span>run={record.runId}</span> : null}
            {record.turnId ? <span>turn={record.turnId}</span> : null}
            {record.modelRequestId ? <span>model={record.modelRequestId}</span> : null}
            {record.toolUseId ? <span>tool={record.toolUseId}</span> : null}
            {record.spanId ? <span>span={record.spanId}</span> : null}
            {record.parentSpanId ? <span>parentSpan={record.parentSpanId}</span> : null}
          </div>
          <pre>{formatted}</pre>
          <button className="text-button" onClick={() => void copyText(formatted ?? '')}>
            <Copy size={12} /> {i18n.t('debug.copyEvent', { ns: 'agentChat' })}
          </button>
        </>
      ) : null}
    </details>
  );
});

const RawEventRow = memo(function RawEventRow({ record }: { record: RuntimeEventRecord }) {
  const [expanded, setExpanded] = useState(false);
  const formatted = useMemo(
    () => (expanded ? formatEvent(record.event) : undefined),
    [expanded, record],
  );
  return (
    <details
      className={isErrorEvent(record) ? 'event-row error' : 'event-row'}
      onToggle={(event) => setExpanded(event.currentTarget.open)}
    >
      <summary>
        <span className="event-level event-level-info">raw</span>
        <span>{eventLabel(record.event)}</span>
        <span className="event-source">runtime</span>
        <time>{formatTimestamp(new Date(record.createdAt).toISOString())}</time>
      </summary>
      {expanded ? <pre>{formatted}</pre> : null}
    </details>
  );
});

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
  const normalized = query.trim().toLowerCase();
  return events.filter((event) => {
    if (traceId && event.traceId !== traceId) return false;
    if (runId && event.runId !== runId) return false;
    if (source !== 'all' && event.source !== source) return false;
    if (level !== 'all' && event.level !== level) return false;
    if (eventType !== 'all' && event.type !== eventType) return false;
    if (agent !== 'all' && event.agentId !== agent) return false;
    if (tool !== 'all' && event.toolName !== tool) return false;
    if (model !== 'all' && event.model !== model) return false;
    if (!normalized) return true;
    return safeStringify(event).toLowerCase().includes(normalized);
  });
}

function summarizeTraceCause(events: AgentTraceEventView[]): string | undefined {
  if (events.length === 0) return undefined;
  const hasEvent = (suffix: string) => events.some((event) => event.type.endsWith(suffix));
  const pageDelegateCount = events.filter((event) =>
    event.type.endsWith('page.delegate.started'),
  ).length;
  const delegateDecision = hasEvent('page.delegate.decision');
  const pageSubmitCount = events.filter((event) =>
    event.type.endsWith('page.submit.started'),
  ).length;
  const permissionRequests = events.filter((event) => /permission\.requested$/.test(event.type));
  const permissionClosed = events.filter((event) =>
    /permission\.(resolved|closed)$/.test(event.type),
  );
  if (pageDelegateCount === 0 && pageSubmitCount === 0) {
    return delegateDecision
      ? i18n.t('debug.cause.delegationUnused', { ns: 'agentChat' })
      : i18n.t('debug.cause.delegationMissing', { ns: 'agentChat' });
  }
  if (permissionRequests.length > permissionClosed.length) {
    return i18n.t('debug.cause.permissionsOpen', {
      ns: 'agentChat',
      count: permissionRequests.length - permissionClosed.length,
    });
  }
  if (hasEvent('page.atomic_write.completed') && hasEvent('page.validate.failed')) {
    return i18n.t('debug.cause.validationFailed', { ns: 'agentChat' });
  }
  if (hasEvent('page.atomic_write.completed') && hasEvent('page.diff.completed')) {
    return i18n.t('debug.cause.validated', { ns: 'agentChat' });
  }
  if (hasEvent('page.submit.rejected'))
    return i18n.t('debug.cause.submitRejected', { ns: 'agentChat' });
  if (hasEvent('page.atomic_write.failed'))
    return i18n.t('debug.cause.writeFailed', { ns: 'agentChat' });
  if (hasEvent('subagent.run.terminal'))
    return i18n.t('debug.cause.subagentTerminal', { ns: 'agentChat' });
  return undefined;
}

function buildRunOptions(
  runs: AgentDebugSnapshot['runs'],
): Array<{ run: AgentDebugSnapshot['runs'][number]; depth: number }> {
  const children = new Map<string, AgentDebugSnapshot['runs']>();
  const byId = new Map(runs.map((run) => [run.runId, run]));
  for (const run of runs) {
    if (!run.parentRunId || !byId.has(run.parentRunId)) continue;
    const siblings = children.get(run.parentRunId) ?? [];
    siblings.push(run);
    children.set(run.parentRunId, siblings);
  }
  const roots = runs.filter((run) => !run.parentRunId || !byId.has(run.parentRunId));
  const visited = new Set<string>();
  const result: Array<{ run: AgentDebugSnapshot['runs'][number]; depth: number }> = [];
  const visit = (run: AgentDebugSnapshot['runs'][number], depth: number) => {
    if (visited.has(run.runId)) return;
    visited.add(run.runId);
    result.push({ run, depth });
    for (const child of children.get(run.runId) ?? []) visit(child, depth + 1);
  };
  for (const root of roots) visit(root, 0);
  for (const run of runs) visit(run, 0);
  return result;
}

function filterRawEvents(events: RuntimeEventRecord[], query: string, level: string) {
  const normalized = query.trim().toLowerCase();
  return events.filter((record) => {
    if (level !== 'all' && (level === 'error') !== isErrorEvent(record)) return false;
    return !normalized || formatEvent(record.event).toLowerCase().includes(normalized);
  });
}

function formatRunLabel(run: NonNullable<AgentDebugSnapshot['runs']>[number]): string {
  const time = formatTimestamp(run.startedAt);
  const subject = run.displayName ?? run.agentId ?? run.model ?? run.engineId ?? run.runId;
  return `${time} · ${subject} · ${run.status}`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString();
}

function formatDuration(value: number): string {
  return value < 1_000 ? `${Math.round(value)}ms` : `${(value / 1_000).toFixed(2)}s`;
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function copyText(value: string): Promise<void> {
  await navigator.clipboard?.writeText(value).catch(() => undefined);
}

function isErrorEvent(record: RuntimeEventRecord): boolean {
  return (
    record.event.type === 'runtime_error' ||
    ('isError' in record.event && Boolean(record.event.isError))
  );
}
