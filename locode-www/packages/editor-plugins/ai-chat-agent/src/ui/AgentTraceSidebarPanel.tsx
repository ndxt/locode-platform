import React from 'react';
import type { AgentTraceSessionSummary } from '@shenbi/ai-contracts';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  Activity,
  AlertTriangle,
  Loader2,
  PauseCircle,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { clearAgentTraceSessions, deleteAgentTraceSession } from '../trace/api';
import {
  formatAgentTraceDuration,
  formatAgentTraceStatus,
  formatAgentTraceTime,
  getAgentTraceStatusBadgeStyle,
  resolveAgentTraceSessionLabel,
  useAgentTraceWorkspace,
} from '../trace/workspace-state';

export interface AgentTraceSidebarPanelProps {
  pluginContext?: PluginContext | undefined;
  openSessionCommandId?: string | undefined;
}

type QuickFilterId = 'all' | 'running' | 'failed' | 'high-risk';

const QUICK_FILTERS: Array<{ id: QuickFilterId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'running', label: '运行中' },
  { id: 'failed', label: '失败' },
  { id: 'high-risk', label: '高风险' },
];

function resolveQuickFilter(
  statusFilter: ReturnType<typeof useAgentTraceWorkspace>['statusFilter'],
  highRiskOnly: boolean,
): QuickFilterId {
  if (highRiskOnly) {
    return 'high-risk';
  }
  if (statusFilter === 'running') {
    return 'running';
  }
  if (statusFilter === 'failed') {
    return 'failed';
  }
  return 'all';
}

function getQuickFilterButtonClass(active: boolean): string {
  return [
    'rounded border px-2.5 py-1 text-[11px] transition-colors',
    active
      ? 'border-[var(--primary)] bg-[var(--primary-bg)] text-text-primary'
      : 'border-border-ide bg-bg-canvas text-text-secondary hover:bg-bg-panel hover:text-text-primary',
  ].join(' ');
}

function getActionButtonClass(destructive = false): string {
  return [
    'inline-flex items-center justify-center rounded border px-2 py-1 text-[11px] transition-colors disabled:cursor-not-allowed disabled:opacity-50',
    destructive
      ? 'border-red-500/30 bg-red-500/8 text-red-400 hover:bg-red-500/14'
      : 'border-border-ide bg-bg-canvas text-text-secondary hover:bg-bg-panel hover:text-text-primary',
  ].join(' ');
}

function getDiagnosisTone(
  level: 'good' | 'warn' | 'critical',
): React.CSSProperties | undefined {
  switch (level) {
    case 'good':
      return {
        color: 'var(--trace-health-good)',
      };
    case 'warn':
      return {
        color: 'var(--trace-health-warn)',
      };
    case 'critical':
      return {
        color: 'var(--trace-health-critical)',
      };
    default:
      return undefined;
  }
}

function canDeleteTraceSession(session: AgentTraceSessionSummary): boolean {
  return session.status !== 'running' && session.status !== 'paused';
}

async function confirmTraceAction(
  pluginContext: PluginContext | undefined,
  message: string,
): Promise<boolean> {
  if (pluginContext?.dialogs?.confirm) {
    return Boolean(await pluginContext.dialogs.confirm(message));
  }
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(message);
  }
  return true;
}

function notifyTraceAction(
  pluginContext: PluginContext | undefined,
  level: 'info' | 'success' | 'warning' | 'error',
  message: string,
): void {
  pluginContext?.notifications?.[level]?.(message);
}

export function AgentTraceSidebarPanel({
  pluginContext,
  openSessionCommandId = 'agentTrace.openSessionAnalysis',
}: AgentTraceSidebarPanelProps) {
  const traceWorkspace = useAgentTraceWorkspace();
  const [pendingAction, setPendingAction] = React.useState<string | null>(null);
  const activeQuickFilter = resolveQuickFilter(
    traceWorkspace.statusFilter,
    traceWorkspace.highRiskOnly,
  );

  const openSessionAnalysis = React.useCallback(
    (sessionId: string, label?: string) => {
      void pluginContext?.commands?.execute(openSessionCommandId, {
        sessionId,
        ...(label ? { label } : {}),
      });
    },
    [openSessionCommandId, pluginContext],
  );

  const applyQuickFilter = React.useCallback(
    (filterId: QuickFilterId) => {
      if (filterId === 'all') {
        traceWorkspace.setStatusFilter('all');
        traceWorkspace.setHighRiskOnly(false);
        return;
      }
      if (filterId === 'high-risk') {
        traceWorkspace.setStatusFilter('all');
        traceWorkspace.setHighRiskOnly(true);
        return;
      }
      traceWorkspace.setHighRiskOnly(false);
      traceWorkspace.setStatusFilter(filterId);
    },
    [traceWorkspace],
  );

  const currentSessionSummary = traceWorkspace.currentSessionId
    ? traceWorkspace.sessions.find((session) => session.id === traceWorkspace.currentSessionId)
    : undefined;
  const deletableSessionCount = traceWorkspace.sessions.filter(canDeleteTraceSession).length;
  const actionLocked = pendingAction !== null;

  const handleRefresh = React.useCallback(async () => {
    setPendingAction('refresh');
    try {
      await traceWorkspace.refreshSessions();
    } finally {
      setPendingAction(null);
    }
  }, [traceWorkspace]);

  const handleDeleteSession = React.useCallback(
    async (session: AgentTraceSessionSummary) => {
      if (!canDeleteTraceSession(session)) {
        return;
      }
      const label = resolveAgentTraceSessionLabel(session);
      const confirmed = await confirmTraceAction(
        pluginContext,
        `删除 trace 历史“${label}”后将无法恢复，是否继续？`,
      );
      if (!confirmed) {
        return;
      }

      setPendingAction(`delete:${session.id}`);
      try {
        await deleteAgentTraceSession(session.id);
        await traceWorkspace.refreshSessions();
        notifyTraceAction(pluginContext, 'success', `已删除 trace 历史：${label}`);
      } catch (error) {
        await traceWorkspace.refreshSessions().catch(() => undefined);
        const message = error instanceof Error ? error.message : '删除 trace 历史失败';
        notifyTraceAction(pluginContext, 'error', message);
      } finally {
        setPendingAction(null);
      }
    },
    [pluginContext, traceWorkspace],
  );

  const handleClearHistory = React.useCallback(async () => {
    if (deletableSessionCount === 0) {
      notifyTraceAction(pluginContext, 'info', '当前没有可清空的历史记录。');
      return;
    }
    const confirmed = await confirmTraceAction(
      pluginContext,
      '清空所有历史 trace 记录？运行中和已暂停的会话会保留。',
    );
    if (!confirmed) {
      return;
    }

    setPendingAction('clear');
    try {
      const result = await clearAgentTraceSessions();
      await traceWorkspace.refreshSessions();
      if (result.deletedCount > 0) {
        notifyTraceAction(pluginContext, 'success', `已清空 ${result.deletedCount} 条历史 trace。`);
      } else {
        notifyTraceAction(pluginContext, 'info', '当前没有可清空的历史记录。');
      }
    } catch (error) {
      await traceWorkspace.refreshSessions().catch(() => undefined);
      const message = error instanceof Error ? error.message : '清空 trace 历史失败';
      notifyTraceAction(pluginContext, 'error', message);
    } finally {
      setPendingAction(null);
    }
  }, [deletableSessionCount, pluginContext, traceWorkspace]);

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-bg-sidebar">
      <div className="border-b border-border-ide px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-text-primary">
              <Activity size={15} className="text-[var(--debug-accent)]" />
              <span>Agent Trace</span>
            </div>
            <div className="mt-1 text-[11px] text-text-secondary">诊断导航</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={getActionButtonClass(true)}
              onClick={() => {
                void handleClearHistory();
              }}
              disabled={actionLocked || deletableSessionCount === 0}
            >
              {pendingAction === 'clear' ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <>
                  <Trash2 size={12} />
                  <span className="ml-1">清空历史</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="rounded border border-border-ide p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                void handleRefresh();
              }}
              aria-label="刷新会话列表"
              disabled={actionLocked}
            >
              {pendingAction === 'refresh' ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <RefreshCw size={14} />
              )}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <span
            className="rounded border px-2 py-1 text-[10px]"
            style={getAgentTraceStatusBadgeStyle(
              traceWorkspace.trace.runState === 'running'
                ? 'running'
                : traceWorkspace.trace.runState === 'paused'
                  ? 'paused'
                  : 'completed',
            )}
          >
            {traceWorkspace.trace.runState === 'running'
              ? '运行中'
              : traceWorkspace.trace.runState === 'paused'
                ? '已暂停'
                : '空闲'}
          </span>
          {traceWorkspace.currentSessionId ? (
            <button
              type="button"
              className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
              onClick={() =>
                openSessionAnalysis(
                  traceWorkspace.currentSessionId!,
                  currentSessionSummary
                    ? resolveAgentTraceSessionLabel(currentSessionSummary)
                    : undefined,
                )
              }
            >
              回到当前运行
            </button>
          ) : null}
        </div>

        <div className="mt-3 space-y-2 text-[11px]">
          <div className="flex flex-wrap gap-2">
            {QUICK_FILTERS.map((filter) => (
              <button
                key={filter.id}
                type="button"
                className={getQuickFilterButtonClass(activeQuickFilter === filter.id)}
                onClick={() => applyQuickFilter(filter.id)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <input
            className="w-full rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-text-primary outline-none"
            placeholder="搜索任务 / 模型 / 会话 ID"
            value={traceWorkspace.query}
            onChange={(event) => traceWorkspace.setQuery(event.target.value)}
          />

          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[10px] uppercase tracking-wider text-text-muted">
              时间范围
            </span>
            <select
              className="min-w-0 flex-1 rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-text-primary"
              value={traceWorkspace.timeRange}
              onChange={(event) =>
                traceWorkspace.setTimeRange(event.target.value as typeof traceWorkspace.timeRange)
              }
            >
              <option value="all">全部时间</option>
              <option value="24h">最近 24h</option>
              <option value="7d">最近 7d</option>
            </select>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {traceWorkspace.error && traceWorkspace.filteredSessions.length === 0 ? (
          <div className="border-b border-border-ide px-4 py-3 text-[11px] text-red-400">
            {traceWorkspace.error}
          </div>
        ) : null}
        {traceWorkspace.listLoading && traceWorkspace.filteredSessions.length === 0 ? (
          <div className="px-4 py-4 text-[11px] text-text-secondary">正在加载 session...</div>
        ) : null}

        {traceWorkspace.filteredSessions.map((session) => {
          const isCurrent = traceWorkspace.currentSessionId === session.id;
          const sessionLabel = resolveAgentTraceSessionLabel(session);
          const canDelete = canDeleteTraceSession(session);
          const deleteActionId = `delete:${session.id}`;

          return (
            <div
              key={session.id}
              className={[
                'border-b border-border-ide px-4 py-3 transition-colors hover:bg-bg-canvas',
                isCurrent ? 'bg-bg-canvas' : '',
              ].join(' ')}
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => openSessionAnalysis(session.id, sessionLabel)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] text-text-secondary">{sessionLabel}</div>
                      <div
                        className="mt-1 truncate text-[12px] font-semibold"
                        style={getDiagnosisTone(session.diagnosis.level)}
                      >
                        {session.diagnosis.headline}
                      </div>
                    </div>
                    {session.paused ? (
                      <PauseCircle
                        size={12}
                        className="mt-0.5 shrink-0 text-[var(--debug-pause-accent)]"
                      />
                    ) : null}
                  </div>

                  <div className="mt-1 line-clamp-2 text-[11px] leading-4 text-text-secondary">
                    {session.diagnosis.reason}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    <span
                      className="rounded border px-1.5 py-0.5 text-[10px]"
                      style={getAgentTraceStatusBadgeStyle(session.status)}
                    >
                      {formatAgentTraceStatus(session.status)}
                    </span>
                    {isCurrent ? (
                      <span
                        className="rounded border px-1.5 py-0.5 text-[10px]"
                        style={{
                          color: 'var(--primary)',
                          borderColor: 'var(--primary-bg)',
                          backgroundColor: 'var(--primary-bg)',
                        }}
                      >
                        当前运行
                      </span>
                    ) : null}
                    {session.highRisk ? (
                      <span className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-400">
                        <AlertTriangle size={10} />
                        <span>高风险</span>
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-text-muted">
                    <span>{session.model ?? '-'}</span>
                    <span>·</span>
                    <span>{session.turnCount} turns</span>
                    <span>·</span>
                    <span>{formatAgentTraceDuration(session.totalDurationMs)}</span>
                    <span>·</span>
                    <span>{formatAgentTraceTime(session.updatedAt)}</span>
                  </div>
                </button>

                {canDelete ? (
                  <button
                    type="button"
                    className={getActionButtonClass(true)}
                    onClick={() => {
                      void handleDeleteSession(session);
                    }}
                    aria-label={`删除 ${sessionLabel}`}
                    disabled={actionLocked}
                  >
                    {pendingAction === deleteActionId ? (
                      <Loader2 size={12} className="animate-spin" />
                    ) : (
                      <Trash2 size={12} />
                    )}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}

        {!traceWorkspace.listLoading && traceWorkspace.filteredSessions.length === 0 ? (
          <div className="px-4 py-5 text-[11px] text-text-secondary">没有符合条件的 session。</div>
        ) : null}
      </div>
    </div>
  );
}
