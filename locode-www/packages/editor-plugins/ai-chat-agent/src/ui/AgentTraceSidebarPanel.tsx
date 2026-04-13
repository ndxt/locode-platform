import React from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { Activity, AlertTriangle, PauseCircle, RefreshCw } from 'lucide-react';
import {
  formatAgentTraceDuration,
  formatAgentTraceTime,
  resolveAgentTraceSessionLabel,
  useAgentTraceWorkspace,
} from '../trace/workspace-state';

export interface AgentTraceSidebarPanelProps {
  pluginContext?: PluginContext | undefined;
  openSessionCommandId?: string | undefined;
}

export function AgentTraceSidebarPanel({
  pluginContext,
  openSessionCommandId = 'agentTrace.openSessionAnalysis',
}: AgentTraceSidebarPanelProps) {
  const traceWorkspace = useAgentTraceWorkspace();

  const openSessionAnalysis = React.useCallback(
    (sessionId: string, label?: string) => {
      void pluginContext?.commands?.execute(openSessionCommandId, {
        sessionId,
        ...(label ? { label } : {}),
      });
    },
    [openSessionCommandId, pluginContext],
  );

  const currentSessionSummary = traceWorkspace.currentSessionId
    ? traceWorkspace.sessions.find((session) => session.id === traceWorkspace.currentSessionId)
    : undefined;

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-bg-sidebar">
      <div className="border-b border-border-ide px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-[13px] font-semibold text-text-primary">
              <Activity size={15} className="text-[var(--debug-accent)]" />
              <span>Agent Trace</span>
            </div>
            <div className="mt-1 text-[11px] text-text-secondary">Session 导航</div>
          </div>
          <button
            type="button"
            className="rounded border border-border-ide p-1.5 text-text-secondary transition-colors hover:bg-bg-canvas hover:text-text-primary"
            onClick={() => {
              void traceWorkspace.refreshSessions();
            }}
          >
            <RefreshCw size={14} />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded border border-border-ide px-2 py-1 text-[10px] text-text-secondary">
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
          <input
            className="w-full rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-text-primary outline-none"
            placeholder="筛选任务 / 模型"
            value={traceWorkspace.query}
            onChange={(event) => traceWorkspace.setQuery(event.target.value)}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              className="rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-text-primary"
              value={traceWorkspace.statusFilter}
              onChange={(event) =>
                traceWorkspace.setStatusFilter(
                  event.target.value as typeof traceWorkspace.statusFilter,
                )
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
              className="rounded border border-border-ide bg-bg-canvas px-2 py-1.5 text-text-primary"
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
          <label className="flex items-center gap-2 rounded border border-border-ide bg-bg-canvas px-2 py-2 text-text-secondary">
            <input
              type="checkbox"
              checked={traceWorkspace.highRiskOnly}
              onChange={(event) => traceWorkspace.setHighRiskOnly(event.target.checked)}
            />
            <span>仅看高风险</span>
          </label>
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
        {traceWorkspace.filteredSessions.map((session) => (
          <button
            key={session.id}
            type="button"
            className="w-full border-b border-border-ide px-4 py-3 text-left transition-colors hover:bg-bg-canvas"
            onClick={() => openSessionAnalysis(session.id, resolveAgentTraceSessionLabel(session))}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium text-text-primary">
                  {resolveAgentTraceSessionLabel(session)}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-text-secondary">
                  <span>{session.status}</span>
                  <span>·</span>
                  <span>{session.model ?? '-'}</span>
                  <span>·</span>
                  <span>{session.turnCount} turns</span>
                </div>
              </div>
              {session.paused ? (
                <PauseCircle size={12} className="shrink-0 text-[var(--debug-pause-accent)]" />
              ) : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-text-muted">
              <span>{formatAgentTraceTime(session.updatedAt)}</span>
              <span>{formatAgentTraceDuration(session.totalDurationMs)}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {traceWorkspace.currentSessionId === session.id ? (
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
          </button>
        ))}
        {!traceWorkspace.listLoading && traceWorkspace.filteredSessions.length === 0 ? (
          <div className="px-4 py-5 text-[11px] text-text-secondary">没有符合条件的 session。</div>
        ) : null}
      </div>
    </div>
  );
}
