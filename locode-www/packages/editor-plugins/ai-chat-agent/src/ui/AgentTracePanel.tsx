import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  PauseCircle,
  RefreshCw,
} from 'lucide-react';
import type {
  AgentTraceModelTurn,
  AgentTraceSessionDetail,
  AgentTraceSessionSummary,
} from '@shenbi/ai-contracts';
import { getAgentTraceSession, listAgentTraceSessions } from '../trace/api';
import { setAgentTraceClientState, useAgentTraceClientState } from '../trace/client-state';
import {
  assessBooleanRisk,
  assessFirstTokenLatency,
  assessOutputBytes,
  assessPromptChars,
  assessSessionTotalDuration,
  assessSlowestTurnDuration,
  assessTurnTokens,
  assessWarningSeverity,
  getTraceHealthBadgeStyle,
  getTraceHealthDotStyle,
  getTraceHealthSurfaceStyle,
  getTraceHealthTextStyle,
  type TraceHealthResult,
} from '../trace/health';

type TimeRangeFilter = 'all' | '24h' | '7d';

interface SummaryMetric {
  label: string;
  value: string;
  health: TraceHealthResult;
}

const WIDE_LAYOUT_MIN_WIDTH = 520;

function formatDuration(durationMs: number | undefined): string {
  if (!durationMs || durationMs <= 0) {
    return '-';
  }
  if (durationMs < 1_000) {
    return `${durationMs}ms`;
  }
  return `${(durationMs / 1_000).toFixed(1)}s`;
}

function formatTime(value: string | undefined): string {
  if (!value) {
    return '-';
  }
  return new Date(value).toLocaleString('zh-CN', {
    hour12: false,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function matchesTimeRange(session: AgentTraceSessionSummary, range: TimeRangeFilter): boolean {
  if (range === 'all') {
    return true;
  }
  const diff = Date.now() - Date.parse(session.updatedAt);
  if (range === '24h') {
    return diff <= 24 * 60 * 60 * 1_000;
  }
  return diff <= 7 * 24 * 60 * 60 * 1_000;
}

function summarizeTimeline(detail: AgentTraceSessionDetail) {
  return [
    ...detail.modelTurns.flatMap((turn) => [
      {
        id: `${turn.id}-start`,
        timestamp: turn.startedAt,
        title: `${turn.role} · ${turn.phase ?? 'turn'} 开始`,
        description: `${turn.model}${turn.taskId ? ` · ${turn.taskId}` : ''}`,
      },
      ...(turn.finishedAt
        ? [{
          id: `${turn.id}-finish`,
          timestamp: turn.finishedAt,
          title: `${turn.role} · ${turn.status === 'failed' ? '失败' : '完成'}`,
          description: [
            formatDuration(turn.durationMs),
            turn.tokensUsed?.total ? `${turn.tokensUsed.total} tokens` : null,
          ].filter(Boolean).join(' · '),
        }]
        : []),
    ]),
    ...detail.clientEvents.map((event) => ({
      id: event.id,
      timestamp: event.timestamp,
      title: event.kind,
      description: event.summary,
    })),
  ].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function aggregateContextSections(detail: AgentTraceSessionDetail) {
  const map = new Map<string, { kind: string; title: string; chars: number; turns: number }>();
  for (const turn of detail.modelTurns) {
    for (const section of turn.promptSections) {
      const key = `${section.kind}:${section.title}`;
      const current = map.get(key);
      if (!current) {
        map.set(key, {
          kind: section.kind,
          title: section.title,
          chars: section.charCount,
          turns: 1,
        });
        continue;
      }
      current.chars += section.charCount;
      current.turns += 1;
    }
  }
  return Array.from(map.values()).sort((left, right) => right.chars - left.chars);
}

function dedupeReasons(...reasons: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const reason of reasons) {
    if (!reason || seen.has(reason)) {
      continue;
    }
    seen.add(reason);
    result.push(reason);
  }
  return result;
}

function buildSummaryMetrics(detail: AgentTraceSessionDetail): SummaryMetric[] {
  return [
    {
      label: '总耗时',
      value: formatDuration(detail.scorecard.summary.totalDurationMs),
      health: assessSessionTotalDuration(detail.scorecard.summary.totalDurationMs),
    },
    {
      label: '最慢 turn',
      value: formatDuration(detail.scorecard.summary.slowestTurnMs),
      health: assessSlowestTurnDuration(detail.scorecard.summary.slowestTurnMs),
    },
    {
      label: 'turn 数',
      value: String(detail.scorecard.summary.turnCount),
      health: { level: 'neutral' },
    },
    {
      label: 'repair 次数',
      value: String(detail.scorecard.summary.repairCount),
      health: { level: 'neutral' },
    },
    {
      label: 'tool retry',
      value: String(detail.scorecard.summary.toolRetryCount),
      health: { level: 'neutral' },
    },
    {
      label: '最大 prompt',
      value: `${detail.scorecard.summary.maxPromptChars} chars`,
      health: assessPromptChars(detail.scorecard.summary.maxPromptChars),
    },
    {
      label: '最大输出',
      value: `${detail.scorecard.summary.maxOutputBytes} bytes`,
      health: assessOutputBytes(detail.scorecard.summary.maxOutputBytes),
    },
    {
      label: '上下文膨胀',
      value: detail.scorecard.summary.hasContextBloat ? '是' : '否',
      health: assessBooleanRisk(detail.scorecard.summary.hasContextBloat, '存在上下文膨胀'),
    },
    {
      label: '大文件风险',
      value: detail.scorecard.summary.hasLargeJsonRisk ? '是' : '否',
      health: assessBooleanRisk(detail.scorecard.summary.hasLargeJsonRisk, '存在大文件生成风险'),
    },
  ];
}

function buildBudgetHints(detail: AgentTraceSessionDetail): string[] {
  const metricReasons = detail.modelTurns.flatMap((turn) => [
    assessSlowestTurnDuration(turn.durationMs).reason,
    assessFirstTokenLatency(turn.firstTokenLatencyMs).reason,
    assessTurnTokens(turn.role, turn.tokensUsed?.total).reason,
    assessPromptChars(turn.derived.promptChars).reason,
    assessOutputBytes(turn.derived.outputJsonBytes).reason,
  ]);

  return dedupeReasons(
    assessSessionTotalDuration(detail.scorecard.summary.totalDurationMs).reason,
    assessSlowestTurnDuration(detail.scorecard.summary.slowestTurnMs).reason,
    assessPromptChars(detail.scorecard.summary.maxPromptChars).reason,
    assessOutputBytes(detail.scorecard.summary.maxOutputBytes).reason,
    ...metricReasons,
  ).slice(0, 8);
}

function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T | null>(null);
  const [width, setWidth] = React.useState(0);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) {
      return;
    }

    const updateWidth = () => {
      setWidth(node.getBoundingClientRect().width);
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        setWidth(entry?.contentRect.width ?? node.getBoundingClientRect().width);
      });
      observer.observe(node);
      return () => {
        observer.disconnect();
      };
    }

    window.addEventListener('resize', updateWidth);
    return () => {
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  return [ref, width];
}

function renderTurnMessages(turn: AgentTraceModelTurn) {
  return turn.messages.map((message, index) => (
    <div key={`${turn.id}-message-${index}`} className="rounded border border-border-ide bg-bg-panel p-2">
      <div className="mb-1 text-[10px] uppercase tracking-wider text-text-muted">{message.role}</div>
      <pre className="overflow-x-auto whitespace-pre-wrap text-[11px] text-text-primary">
        {message.content}
      </pre>
    </div>
  ));
}

function SummaryMetricCard({ metric }: { metric: SummaryMetric }) {
  return (
    <div
      className="rounded border border-border-ide bg-bg-canvas px-3 py-2"
      style={getTraceHealthSurfaceStyle(metric.health.level)}
    >
      <div className="text-[10px] uppercase tracking-wider text-text-muted">{metric.label}</div>
      <div className="mt-1 flex items-center gap-2">
        <span
          className="text-[12px] font-semibold text-text-primary"
          style={getTraceHealthTextStyle(metric.health.level)}
        >
          {metric.value}
        </span>
        {metric.health.level !== 'neutral' ? (
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={getTraceHealthDotStyle(metric.health.level)}
          />
        ) : null}
      </div>
      {metric.health.reason ? (
        <div className="mt-1 text-[10px]" style={getTraceHealthTextStyle(metric.health.level)}>
          {metric.health.reason}
        </div>
      ) : null}
    </div>
  );
}

function MetricPill({
  label,
  value,
  health,
}: {
  label: string;
  value: string;
  health: TraceHealthResult;
}) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[10px]"
      style={getTraceHealthBadgeStyle(health.level)}
    >
      <span className="text-text-muted">{label}</span>
      <span className="font-medium text-text-primary" style={getTraceHealthTextStyle(health.level)}>
        {value}
      </span>
    </span>
  );
}

function TraceSessionList({
  currentSessionId,
  filteredSessions,
  highRiskOnly,
  isLoading,
  onJumpToCurrent,
  onRefresh,
  onSelectSession,
  pausedOnly,
  roleFilter,
  selectedSessionId,
  setHighRiskOnly,
  setPausedOnly,
  setRoleFilter,
  setStatusFilter,
  setTimeRange,
  statusFilter,
  timeRange,
}: {
  currentSessionId: string | undefined;
  filteredSessions: AgentTraceSessionSummary[];
  highRiskOnly: boolean;
  isLoading: boolean;
  onJumpToCurrent: (() => void) | null;
  onRefresh: () => void;
  onSelectSession: (sessionId: string) => void;
  pausedOnly: boolean;
  roleFilter: 'all' | AgentTraceSessionSummary['roles'][number];
  selectedSessionId: string | null;
  setHighRiskOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setPausedOnly: React.Dispatch<React.SetStateAction<boolean>>;
  setRoleFilter: React.Dispatch<React.SetStateAction<'all' | AgentTraceSessionSummary['roles'][number]>>;
  setStatusFilter: React.Dispatch<React.SetStateAction<'all' | AgentTraceSessionSummary['status']>>;
  setTimeRange: React.Dispatch<React.SetStateAction<TimeRangeFilter>>;
  statusFilter: 'all' | AgentTraceSessionSummary['status'];
  timeRange: TimeRangeFilter;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border-ide px-3 py-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12px] font-semibold text-text-primary">
            <Activity size={14} className="text-[var(--debug-accent)]" />
            <span>历史日志</span>
          </div>
          <div className="flex items-center gap-2">
            {onJumpToCurrent ? (
              <button
                type="button"
                className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
                onClick={onJumpToCurrent}
              >
                当前运行
              </button>
            ) : null}
            <button
              type="button"
              className="rounded p-1 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={onRefresh}
              aria-label="刷新 Trace"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>

        <div className="space-y-2 text-[11px]">
          <select
            className="w-full rounded border border-border-ide bg-bg-canvas px-2 py-1 text-text-primary"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as typeof statusFilter)
            }
          >
            <option value="all">全部状态</option>
            <option value="running">running</option>
            <option value="paused">paused</option>
            <option value="completed">completed</option>
            <option value="failed">failed</option>
            <option value="cancelled">cancelled</option>
          </select>

          <select
            className="w-full rounded border border-border-ide bg-bg-canvas px-2 py-1 text-text-primary"
            value={roleFilter}
            onChange={(event) =>
              setRoleFilter(event.target.value as typeof roleFilter)
            }
          >
            <option value="all">全部角色</option>
            <option value="planner">planner</option>
            <option value="page-specialist">page</option>
            <option value="api-specialist">api</option>
            <option value="model-specialist">model</option>
            <option value="cleanup-specialist">cleanup</option>
          </select>

          <select
            className="w-full rounded border border-border-ide bg-bg-canvas px-2 py-1 text-text-primary"
            value={timeRange}
            onChange={(event) =>
              setTimeRange(event.target.value as TimeRangeFilter)
            }
          >
            <option value="all">全部时间</option>
            <option value="24h">最近 24h</option>
            <option value="7d">最近 7d</option>
          </select>

          <div className="space-y-2 rounded border border-border-ide bg-bg-canvas px-2 py-2 text-text-secondary">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={pausedOnly}
                onChange={(event) => setPausedOnly(event.target.checked)}
              />
              <span>仅看 paused</span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={highRiskOnly}
                onChange={(event) => setHighRiskOnly(event.target.checked)}
              />
              <span>仅看高风险</span>
            </label>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading && filteredSessions.length === 0 ? (
          <div className="px-3 py-4 text-[11px] text-text-secondary">正在加载 Trace...</div>
        ) : null}

        {filteredSessions.map((session) => {
          const durationHealth = assessSessionTotalDuration(session.totalDurationMs);
          const isCurrent = currentSessionId === session.id;
          const isSelected = selectedSessionId === session.id;
          return (
            <button
              key={session.id}
              type="button"
              className={`w-full border-b border-border-ide px-3 py-3 text-left transition-colors hover:bg-bg-canvas ${
                isSelected ? 'bg-bg-canvas' : ''
              }`}
              onClick={() => onSelectSession(session.id)}
            >
              <div className="mb-1 flex items-start justify-between gap-2">
                <div className="truncate text-[12px] font-medium text-text-primary">
                  {session.taskSummary}
                </div>
                {session.paused ? (
                  <PauseCircle size={12} className="shrink-0 text-[var(--debug-pause-accent)]" />
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
                <span>{session.status}</span>
                <span>·</span>
                <span>{session.model ?? '-'}</span>
                <span>·</span>
                <span>{session.turnCount} turns</span>
                {isCurrent ? (
                  <span
                    className="rounded border px-1.5 py-0.5"
                    style={{
                      color: 'var(--primary)',
                      borderColor: 'var(--primary-bg)',
                      backgroundColor: 'var(--primary-bg)',
                    }}
                  >
                    当前运行
                  </span>
                ) : null}
              </div>

              <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-text-muted">
                <span>{formatTime(session.updatedAt)}</span>
                <span className="inline-flex items-center gap-1" style={getTraceHealthTextStyle(durationHealth.level)}>
                  {durationHealth.level !== 'neutral' ? (
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={getTraceHealthDotStyle(durationHealth.level)}
                    />
                  ) : null}
                  <span>{formatDuration(session.totalDurationMs)}</span>
                </span>
              </div>

              {session.highRisk ? (
                <div
                  className="mt-2 inline-flex items-center gap-1 rounded border border-border-ide px-1.5 py-0.5 text-[10px] text-red-400"
                  style={getTraceHealthBadgeStyle('critical')}
                >
                  <AlertTriangle size={10} />
                  <span>高风险</span>
                </div>
              ) : null}
            </button>
          );
        })}

        {!isLoading && filteredSessions.length === 0 ? (
          <div className="px-3 py-4 text-[11px] text-text-secondary">当前没有符合条件的 Trace。</div>
        ) : null}
      </div>
    </div>
  );
}

function TraceDetail({
  currentSessionId,
  detail,
  error,
  isLoading,
  isWideLayout,
  onBack,
  onJumpToCurrent,
  onRefresh,
  selectionPinnedByUser,
}: {
  currentSessionId: string | undefined;
  detail: AgentTraceSessionDetail | null;
  error: string | null;
  isLoading: boolean;
  isWideLayout: boolean;
  onBack: () => void;
  onJumpToCurrent: (() => void) | null;
  onRefresh: () => void;
  selectionPinnedByUser: boolean;
}) {
  if (!detail) {
    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-border-ide px-3 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[12px] font-semibold text-text-primary">Trace 详情</div>
            <button
              type="button"
              className="rounded p-1 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={onRefresh}
              aria-label="刷新 Trace"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center px-4 text-center text-[12px] text-text-secondary">
          {isLoading ? '正在加载 Trace 详情...' : '从左侧列表选择一条 Trace 查看详情。'}
        </div>
      </div>
    );
  }

  const summaryMetrics = buildSummaryMetrics(detail);
  const timeline = summarizeTimeline(detail);
  const contextBreakdown = aggregateContextSections(detail);
  const budgetHints = buildBudgetHints(detail);
  const showCurrentShortcut =
    Boolean(onJumpToCurrent) &&
    detail.id !== currentSessionId;
  const showPinnedBanner =
    selectionPinnedByUser &&
    Boolean(currentSessionId) &&
    detail.id !== currentSessionId;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border-ide px-3 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {!isWideLayout ? (
              <button
                type="button"
                className="mb-2 inline-flex items-center gap-1 text-[11px] text-text-secondary transition-colors hover:text-text-primary"
                onClick={onBack}
              >
                <ArrowLeft size={13} />
                <span>返回列表</span>
              </button>
            ) : null}
            <div className="truncate text-[13px] font-semibold text-text-primary">
              {detail.taskSummary}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
              <span>{detail.status}</span>
              <span>·</span>
              <span>{detail.model ?? '-'}</span>
              <span>·</span>
              <span>{detail.turnCount} turns</span>
              {detail.paused ? (
                <span className="inline-flex items-center gap-1 text-[var(--debug-pause-accent)]">
                  <PauseCircle size={11} />
                  <span>paused</span>
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {showCurrentShortcut ? (
              <button
                type="button"
                className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
                onClick={onJumpToCurrent ?? undefined}
              >
                回到当前运行
              </button>
            ) : null}
            <button
              type="button"
              className="rounded p-1 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={onRefresh}
              aria-label="刷新 Trace"
            >
              <RefreshCw size={13} />
            </button>
          </div>
        </div>

        {showPinnedBanner ? (
          <div className="mt-3 rounded border border-border-ide px-2 py-2 text-[11px]" style={getTraceHealthSurfaceStyle('warn')}>
            <div className="font-medium" style={getTraceHealthTextStyle('warn')}>
              已锁定历史 Trace
            </div>
            <div className="mt-1 text-text-secondary">
              当前运行不会自动抢占详情页，点“回到当前运行”可恢复跟随。
            </div>
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {error ? (
          <div className="mb-3 rounded border border-border-ide px-3 py-2 text-[11px]" style={getTraceHealthSurfaceStyle('critical')}>
            <span style={getTraceHealthTextStyle('critical')}>{error}</span>
          </div>
        ) : null}

        <div className="space-y-4">
          <section className="space-y-2">
            <div className="text-[12px] font-semibold text-text-primary">Run Summary</div>
            <div className="space-y-2">
              {summaryMetrics.map((metric) => (
                <SummaryMetricCard key={metric.label} metric={metric} />
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <div className="text-[12px] font-semibold text-text-primary">Timeline</div>
            <div className="rounded border border-border-ide bg-bg-canvas">
              {timeline.map((item) => (
                <div key={item.id} className="border-b border-border-ide px-3 py-2 last:border-b-0">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-text-primary">
                    <span>{item.title}</span>
                    <span className="text-text-muted">{formatTime(item.timestamp)}</span>
                  </div>
                  {item.description ? (
                    <div className="mt-1 text-[11px] text-text-secondary">{item.description}</div>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-2">
            <div className="text-[12px] font-semibold text-text-primary">Model Turns</div>
            <div className="space-y-3">
              {detail.modelTurns.map((turn) => {
                const durationHealth = assessSlowestTurnDuration(turn.durationMs);
                const firstTokenHealth = assessFirstTokenLatency(turn.firstTokenLatencyMs);
                const tokenHealth = assessTurnTokens(turn.role, turn.tokensUsed?.total);
                const promptHealth = assessPromptChars(turn.derived.promptChars);
                const outputHealth = assessOutputBytes(turn.derived.outputJsonBytes);
                const hints = dedupeReasons(
                  durationHealth.reason,
                  firstTokenHealth.reason,
                  tokenHealth.reason,
                  promptHealth.reason,
                  outputHealth.reason,
                );

                return (
                  <details
                    key={turn.id}
                    className="rounded border border-border-ide bg-bg-canvas"
                    open={detail.modelTurns.length <= 2}
                  >
                    <summary className="cursor-pointer list-none px-3 py-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[12px] font-medium text-text-primary">
                            {turn.role} · {turn.phase ?? 'turn'}
                            {turn.taskId ? ` · ${turn.taskId}` : ''}
                          </div>
                          <div className="mt-1 text-[11px] text-text-secondary">
                            {turn.model} · {turn.status}
                          </div>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <MetricPill label="耗时" value={formatDuration(turn.durationMs)} health={durationHealth} />
                            {turn.firstTokenLatencyMs ? (
                              <MetricPill
                                label="首 token"
                                value={`${turn.firstTokenLatencyMs}ms`}
                                health={firstTokenHealth}
                              />
                            ) : null}
                            <MetricPill
                              label="tokens"
                              value={turn.tokensUsed?.total ? `${turn.tokensUsed.total}` : '-'}
                              health={tokenHealth}
                            />
                            <MetricPill
                              label="prompt"
                              value={`${turn.derived.promptChars} chars`}
                              health={promptHealth}
                            />
                            <MetricPill
                              label="输出"
                              value={`${turn.derived.outputJsonBytes} bytes`}
                              health={outputHealth}
                            />
                          </div>
                          {hints.length > 0 ? (
                            <div className="mt-2 space-y-1">
                              {hints.map((hint) => (
                                <div
                                  key={`${turn.id}-${hint}`}
                                  className="text-[10px]"
                                  style={getTraceHealthTextStyle('warn')}
                                >
                                  {hint}
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right text-[10px] text-text-muted">
                          <div>{formatTime(turn.finishedAt ?? turn.startedAt)}</div>
                        </div>
                      </div>
                    </summary>

                    <div className="space-y-3 border-t border-border-ide px-3 py-3 text-[11px]">
                      <div>
                        <div className="mb-1 text-[10px] uppercase tracking-wider text-text-muted">Prompt Sections</div>
                        <div className="space-y-2">
                          {turn.promptSections.map((section) => {
                            const sectionHealth = assessPromptChars(section.charCount);
                            return (
                              <div key={section.id} className="rounded border border-border-ide p-2">
                                <div className="text-[11px] font-medium text-text-primary">
                                  {section.title}
                                </div>
                                <div className="mt-1 text-[10px] text-text-muted">
                                  {section.kind} ·{' '}
                                  <span style={getTraceHealthTextStyle(sectionHealth.level)}>
                                    {section.charCount} chars
                                  </span>
                                </div>
                                <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-text-secondary">
                                  {section.content}
                                </pre>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="mb-1 text-[10px] uppercase tracking-wider text-text-muted">Messages</div>
                        <div className="space-y-2">{renderTurnMessages(turn)}</div>
                      </div>

                      <div className="space-y-2">
                        <div className="rounded border border-border-ide p-2">
                          <div className="text-[10px] uppercase tracking-wider text-text-muted">Provider Reasoning</div>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] text-text-secondary">
                            {turn.providerReasoning || (turn.providerReasoningUnavailable ? 'Provider reasoning unavailable' : '-')}
                          </pre>
                        </div>
                        <div className="rounded border border-border-ide p-2">
                          <div className="text-[10px] uppercase tracking-wider text-text-muted">Assistant Raw Return</div>
                          <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap text-[11px] text-text-secondary">
                            {turn.responseText ?? '-'}
                          </pre>
                        </div>
                      </div>
                    </div>
                  </details>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="text-[12px] font-semibold text-text-primary">Context Breakdown</div>
            <div className="rounded border border-border-ide bg-bg-canvas">
              {contextBreakdown.map((entry) => {
                const health = assessPromptChars(entry.chars);
                return (
                  <div key={`${entry.kind}:${entry.title}`} className="border-b border-border-ide px-3 py-2 last:border-b-0">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-text-primary">
                      <span>{entry.title}</span>
                      <span style={getTraceHealthTextStyle(health.level)}>
                        {entry.chars} chars · {entry.turns} turns
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] uppercase tracking-wider text-text-muted">
                      {entry.kind}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-2">
            <div className="text-[12px] font-semibold text-text-primary">Scorecard</div>
            <div className="space-y-3">
              <div className="rounded border border-border-ide bg-bg-canvas p-3">
                <div className="mb-2 text-[10px] uppercase tracking-wider text-text-muted">Warnings</div>
                <div className="space-y-2">
                  {detail.scorecard.warnings.length > 0 ? detail.scorecard.warnings.map((warning) => {
                    const warningLevel = assessWarningSeverity(warning.severity);
                    return (
                      <div
                        key={`${warning.code}-${warning.turnId ?? 'session'}`}
                        className="rounded border border-border-ide p-2"
                        style={getTraceHealthSurfaceStyle(warningLevel)}
                      >
                        <div className="text-[11px] font-medium text-text-primary" style={getTraceHealthTextStyle(warningLevel)}>
                          {warning.code}
                        </div>
                        <div className="mt-1 text-[11px] text-text-secondary">{warning.message}</div>
                        <div className="mt-1 text-[10px] text-text-muted">
                          {warning.severity}
                          {warning.turnId ? ` · ${warning.turnId}` : ''}
                          {warning.taskId ? ` · ${warning.taskId}` : ''}
                        </div>
                      </div>
                    );
                  }) : (
                    <div className="text-[11px] text-text-secondary">当前没有自动 warning。</div>
                  )}
                </div>
              </div>

              <div className="rounded border border-border-ide bg-bg-canvas p-3">
                <div className="mb-2 text-[10px] uppercase tracking-wider text-text-muted">Budget Hints</div>
                <div className="space-y-2 text-[11px] text-text-secondary">
                  {budgetHints.length > 0 ? budgetHints.map((hint) => (
                    <div
                      key={hint}
                      className="rounded border border-border-ide px-2 py-1.5"
                      style={getTraceHealthSurfaceStyle('warn')}
                    >
                      <span style={getTraceHealthTextStyle('warn')}>{hint}</span>
                    </div>
                  )) : (
                    <div>当前主要指标在预算内。</div>
                  )}
                </div>
              </div>

              <div className="rounded border border-border-ide bg-bg-canvas p-3">
                <div className="mb-2 text-[10px] uppercase tracking-wider text-text-muted">Highlights</div>
                <div className="space-y-2 text-[11px] text-text-secondary">
                  {detail.scorecard.highlights.length > 0 ? detail.scorecard.highlights.map((highlight) => (
                    <div key={highlight} className="rounded border border-border-ide px-2 py-1.5">
                      {highlight}
                    </div>
                  )) : (
                    <div>当前没有 highlight。</div>
                  )}
                </div>

                <div
                  className="mt-4 rounded border border-border-ide px-2 py-2 text-[11px]"
                  style={getTraceHealthSurfaceStyle(detail.scorecard.highRisk ? 'critical' : 'good')}
                >
                  <div className="text-[10px] uppercase tracking-wider text-text-muted">Risk</div>
                  <div className="mt-1 font-medium text-text-primary" style={getTraceHealthTextStyle(detail.scorecard.highRisk ? 'critical' : 'good')}>
                    {detail.scorecard.highRisk ? 'High Risk' : 'Normal'}
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function AgentTracePanel() {
  const traceClientState = useAgentTraceClientState();
  const [containerRef, panelWidth] = useElementWidth<HTMLDivElement>();
  const [sessions, setSessions] = React.useState<AgentTraceSessionSummary[]>([]);
  const [statusFilter, setStatusFilter] = React.useState<'all' | AgentTraceSessionSummary['status']>('all');
  const [roleFilter, setRoleFilter] = React.useState<'all' | AgentTraceSessionSummary['roles'][number]>('all');
  const [pausedOnly, setPausedOnly] = React.useState(false);
  const [highRiskOnly, setHighRiskOnly] = React.useState(false);
  const [timeRange, setTimeRange] = React.useState<TimeRangeFilter>('all');
  const [detail, setDetail] = React.useState<AgentTraceSessionDetail | null>(null);
  const [listLoading, setListLoading] = React.useState(false);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [activeView, setActiveView] = React.useState<'list' | 'detail'>(
    traceClientState.currentSessionId ? 'detail' : 'list',
  );
  const detailRequestRef = React.useRef(0);

  const isWideLayout = panelWidth >= WIDE_LAYOUT_MIN_WIDTH;
  const selectedSessionId = traceClientState.selectedSessionId ?? null;

  const refreshSessions = React.useCallback(async () => {
    setListLoading(true);
    try {
      const nextSessions = await listAgentTraceSessions();
      setSessions(
        [...nextSessions].sort(
          (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
        ),
      );
      setError(null);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : '加载 Trace 列表失败');
    } finally {
      setListLoading(false);
    }
  }, []);

  const refreshDetail = React.useCallback(async (sessionId: string) => {
    const requestId = ++detailRequestRef.current;
    setDetailLoading(true);
    try {
      const nextDetail = await getAgentTraceSession(sessionId);
      if (detailRequestRef.current !== requestId) {
        return;
      }
      setDetail(nextDetail);
      setError(null);
    } catch (fetchError) {
      if (detailRequestRef.current !== requestId) {
        return;
      }
      setError(fetchError instanceof Error ? fetchError.message : '加载 Trace 详情失败');
    } finally {
      if (detailRequestRef.current === requestId) {
        setDetailLoading(false);
      }
    }
  }, []);

  React.useEffect(() => {
    void refreshSessions();
    const timer = window.setInterval(() => {
      void refreshSessions();
    }, 3_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [refreshSessions]);

  React.useEffect(() => {
    const { currentSessionId, selectedSessionId: storedSelectedSessionId, selectionPinnedByUser } =
      traceClientState;
    if (!currentSessionId) {
      return;
    }
    if (!storedSelectedSessionId) {
      setAgentTraceClientState({
        selectedSessionId: currentSessionId,
        selectionPinnedByUser: false,
      });
      if (!isWideLayout) {
        setActiveView('detail');
      }
      return;
    }
    if (!selectionPinnedByUser && storedSelectedSessionId !== currentSessionId) {
      setAgentTraceClientState({
        selectedSessionId: currentSessionId,
        selectionPinnedByUser: false,
      });
      if (!isWideLayout) {
        setActiveView('detail');
      }
    }
  }, [
    isWideLayout,
    traceClientState.currentSessionId,
    traceClientState.selectedSessionId,
    traceClientState.selectionPinnedByUser,
  ]);

  React.useEffect(() => {
    if (!selectedSessionId) {
      setDetail(null);
      return;
    }
    void refreshDetail(selectedSessionId);
  }, [refreshDetail, selectedSessionId]);

  React.useEffect(() => {
    if (!selectedSessionId || !detail || detail.id !== selectedSessionId) {
      return;
    }
    if (detail.status !== 'running' && detail.status !== 'paused') {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshDetail(selectedSessionId);
    }, 1_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [detail, refreshDetail, selectedSessionId]);

  const filteredSessions = React.useMemo(
    () =>
      sessions.filter((session) => {
        if (statusFilter !== 'all' && session.status !== statusFilter) {
          return false;
        }
        if (roleFilter !== 'all' && !session.roles.includes(roleFilter)) {
          return false;
        }
        if (pausedOnly && !session.paused) {
          return false;
        }
        if (highRiskOnly && !session.highRisk) {
          return false;
        }
        return matchesTimeRange(session, timeRange);
      }),
    [highRiskOnly, pausedOnly, roleFilter, sessions, statusFilter, timeRange],
  );

  const openSession = React.useCallback(
    (sessionId: string, options?: { pinned?: boolean; openDetail?: boolean }) => {
      const pinned =
        options?.pinned ??
        Boolean(traceClientState.currentSessionId && sessionId !== traceClientState.currentSessionId);
      setAgentTraceClientState({
        selectedSessionId: sessionId,
        selectionPinnedByUser: pinned,
      });
      if (options?.openDetail !== false) {
        setActiveView('detail');
      }
    },
    [traceClientState.currentSessionId],
  );

  const jumpToCurrentRun = React.useMemo(() => {
    if (!traceClientState.currentSessionId) {
      return null;
    }
    return () => {
      openSession(traceClientState.currentSessionId!, {
        pinned: false,
        openDetail: true,
      });
    };
  }, [openSession, traceClientState.currentSessionId]);

  const handleRefresh = React.useCallback(() => {
    void refreshSessions();
    if (selectedSessionId) {
      void refreshDetail(selectedSessionId);
    }
  }, [refreshDetail, refreshSessions, selectedSessionId]);

  const listPane = (
    <TraceSessionList
      currentSessionId={traceClientState.currentSessionId}
      filteredSessions={filteredSessions}
      highRiskOnly={highRiskOnly}
      isLoading={listLoading}
      onJumpToCurrent={jumpToCurrentRun}
      onRefresh={handleRefresh}
      onSelectSession={(sessionId) => openSession(sessionId, { openDetail: true })}
      pausedOnly={pausedOnly}
      roleFilter={roleFilter}
      selectedSessionId={selectedSessionId}
      setHighRiskOnly={setHighRiskOnly}
      setPausedOnly={setPausedOnly}
      setRoleFilter={setRoleFilter}
      setStatusFilter={setStatusFilter}
      setTimeRange={setTimeRange}
      statusFilter={statusFilter}
      timeRange={timeRange}
    />
  );

  const detailPane = (
    <TraceDetail
      currentSessionId={traceClientState.currentSessionId}
      detail={detail}
      error={error}
      isLoading={detailLoading}
      isWideLayout={isWideLayout}
      onBack={() => setActiveView('list')}
      onJumpToCurrent={jumpToCurrentRun}
      onRefresh={handleRefresh}
      selectionPinnedByUser={traceClientState.selectionPinnedByUser}
    />
  );

  return (
    <div ref={containerRef} className="flex h-full min-h-0 w-full overflow-hidden bg-bg-panel">
      {isWideLayout ? (
        <>
          <div className="min-h-0 w-[240px] shrink-0 border-r border-border-ide">{listPane}</div>
          <div className="min-h-0 flex-1">{detailPane}</div>
        </>
      ) : activeView === 'list' ? (
        <div className="min-h-0 flex-1">{listPane}</div>
      ) : (
        <div className="min-h-0 flex-1">{detailPane}</div>
      )}
    </div>
  );
}
