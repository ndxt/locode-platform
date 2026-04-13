import React, { useSyncExternalStore } from 'react';
import type { AgentTraceModelTurn, AgentTraceSessionSummary } from '@shenbi/ai-contracts';
import { listAgentTraceSessions } from './api';
import {
  getAgentTraceClientState,
  subscribeAgentTraceClientState,
  type AgentTraceClientState,
} from './client-state';

export type AgentTraceTimeRangeFilter = 'all' | '24h' | '7d';
export type AgentTraceStatusFilter = 'all' | AgentTraceSessionSummary['status'];

interface AgentTraceWorkspaceState {
  trace: AgentTraceClientState;
  sessions: AgentTraceSessionSummary[];
  query: string;
  statusFilter: AgentTraceStatusFilter;
  timeRange: AgentTraceTimeRangeFilter;
  highRiskOnly: boolean;
  listLoading: boolean;
  error: string | null;
}

export interface AgentTraceWorkspaceSnapshot extends AgentTraceWorkspaceState {
  currentSessionId: string | null;
  filteredSessions: AgentTraceSessionSummary[];
  refreshSessions: () => Promise<void>;
  setQuery: (value: string) => void;
  setStatusFilter: (value: AgentTraceStatusFilter) => void;
  setTimeRange: (value: AgentTraceTimeRangeFilter) => void;
  setHighRiskOnly: (value: boolean) => void;
}

function createInitialState(): AgentTraceWorkspaceState {
  return {
    trace: getAgentTraceClientState(),
    sessions: [],
    query: '',
    statusFilter: 'all',
    timeRange: 'all',
    highRiskOnly: false,
    listLoading: false,
    error: null,
  };
}

const listeners = new Set<() => void>();

let state = createInitialState();
let traceStateUnsubscribe: (() => void) | null = null;
let consumerCount = 0;
let listRequestVersion = 0;
let listPollTimer: number | null = null;

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function patchState(patch: Partial<AgentTraceWorkspaceState>): void {
  state = {
    ...state,
    ...patch,
  };
  emit();
}

function isSessionInRange(
  session: AgentTraceSessionSummary,
  timeRange: AgentTraceTimeRangeFilter,
): boolean {
  if (timeRange === 'all') {
    return true;
  }
  const durationHours = timeRange === '24h' ? 24 : 24 * 7;
  return Date.now() - Date.parse(session.updatedAt) <= durationHours * 60 * 60 * 1000;
}

function getSessionPriority(
  session: AgentTraceSessionSummary,
  currentSessionId: string | undefined,
): number {
  if (session.id === currentSessionId) {
    return 0;
  }
  if (session.status === 'failed') {
    return 1;
  }
  if (session.highRisk) {
    return 2;
  }
  return 3;
}

function sortSessions(
  sessions: readonly AgentTraceSessionSummary[],
  currentSessionId: string | undefined = state.trace.currentSessionId,
): AgentTraceSessionSummary[] {
  return [...sessions].sort(
    (left, right) => {
      const priorityDelta =
        getSessionPriority(left, currentSessionId) - getSessionPriority(right, currentSessionId);
      if (priorityDelta !== 0) {
        return priorityDelta;
      }
      return Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
    },
  );
}

function getShortSessionId(sessionId: string): string {
  return sessionId.length > 20 ? `${sessionId.slice(0, 8)}...${sessionId.slice(-4)}` : sessionId;
}

export function resolveAgentTraceSessionLabel(
  session: Pick<AgentTraceSessionSummary, 'id' | 'taskSummary' | 'createdAt'> | string,
): string {
  if (typeof session === 'string') {
    return getShortSessionId(session);
  }
  const summary = session.taskSummary?.trim();
  return summary && summary.length > 0 ? summary : getShortSessionId(session.id);
}

export function sortAgentTraceTurns(
  detail: Pick<{ modelTurns: AgentTraceModelTurn[] }, 'modelTurns'> | null,
): AgentTraceModelTurn[] {
  if (!detail) {
    return [];
  }
  return [...detail.modelTurns].sort(
    (left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt),
  );
}

export function getLatestAgentTraceTurn(
  detail: Pick<{ modelTurns: AgentTraceModelTurn[] }, 'modelTurns'> | null,
): AgentTraceModelTurn | null {
  return sortAgentTraceTurns(detail).at(-1) ?? null;
}

export function formatAgentTraceRole(role: AgentTraceModelTurn['role']): string {
  switch (role) {
    case 'planner':
      return '规划专家';
    case 'page-specialist':
      return '页面专家';
    case 'api-specialist':
      return '接口专家';
    case 'model-specialist':
      return '模型专家';
    case 'cleanup-specialist':
      return '清理专家';
    default:
      return role;
  }
}

export function formatAgentTracePhase(phase?: string): string {
  switch (phase) {
    case 'planning':
      return '规划阶段';
    case 'tool_observation':
      return '工具观察';
    case 'task_execution':
      return '执行阶段';
    case 'repair':
      return '自动修正';
    default:
      return '执行过程';
  }
}

export function formatAgentTraceStatus(status: AgentTraceSessionSummary['status']): string {
  switch (status) {
    case 'running':
      return '运行中';
    case 'paused':
      return '已暂停';
    case 'completed':
      return '已完成';
    case 'failed':
      return '失败';
    case 'cancelled':
      return '已取消';
    default:
      return status;
  }
}

export function getAgentTraceStatusBadgeStyle(
  status: AgentTraceSessionSummary['status'],
): React.CSSProperties | undefined {
  switch (status) {
    case 'running':
      return {
        color: 'var(--debug-accent)',
        borderColor: 'color-mix(in srgb, var(--debug-accent) 35%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--debug-accent) 10%, transparent)',
      };
    case 'paused':
      return {
        color: 'var(--debug-pause-accent)',
        borderColor: 'color-mix(in srgb, var(--debug-pause-accent) 35%, transparent)',
        backgroundColor: 'color-mix(in srgb, var(--debug-pause-accent) 10%, transparent)',
      };
    case 'completed':
      return {
        color: 'var(--trace-health-good)',
        borderColor: 'var(--trace-health-good-border)',
        backgroundColor: 'var(--trace-health-good-bg)',
      };
    case 'failed':
      return {
        color: 'var(--trace-health-critical)',
        borderColor: 'var(--trace-health-critical-border)',
        backgroundColor: 'var(--trace-health-critical-bg)',
      };
    case 'cancelled':
      return {
        color: 'var(--trace-health-warn)',
        borderColor: 'var(--trace-health-warn-border)',
        backgroundColor: 'var(--trace-health-warn-bg)',
      };
    default:
      return undefined;
  }
}

export function getAgentTraceTurnLabel(turn: AgentTraceModelTurn): string {
  return `${turn.role} · ${turn.phase ?? 'turn'}${turn.taskId ? ` · ${turn.taskId}` : ''}`;
}

export function getAgentTraceTurnHeadline(turn: AgentTraceModelTurn): string {
  const phaseLabel = formatAgentTracePhase(turn.phase);
  if (turn.phase === 'planning' || turn.role === 'planner') {
    return phaseLabel;
  }
  return `${formatAgentTraceRole(turn.role)} · ${phaseLabel}`;
}

export function formatAgentTraceDuration(value?: number): string {
  if (!value || value <= 0) {
    return '-';
  }
  if (value < 1000) {
    return `${value}ms`;
  }
  return `${(value / 1000).toFixed(1)}s`;
}

export function formatAgentTraceTime(value?: string): string {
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

async function refreshSessionsInternal(): Promise<void> {
  const requestVersion = ++listRequestVersion;
  patchState({ listLoading: true });
  try {
    const sessions = await listAgentTraceSessions();
    if (requestVersion !== listRequestVersion) {
      return;
    }
    patchState({
      sessions: sortSessions(sessions),
      listLoading: false,
      error: null,
    });
  } catch (error) {
    if (requestVersion !== listRequestVersion) {
      return;
    }
    patchState({
      listLoading: false,
      error: error instanceof Error ? error.message : '加载 session 列表失败',
    });
  }
}

function handleTraceStateChange(
  nextTraceState: AgentTraceClientState = getAgentTraceClientState(),
) {
  patchState({
    trace: nextTraceState,
    sessions: sortSessions(state.sessions, nextTraceState.currentSessionId),
  });
}

function startAgentTraceWorkspace(): void {
  consumerCount += 1;
  if (consumerCount > 1) {
    return;
  }

  traceStateUnsubscribe = subscribeAgentTraceClientState(() => handleTraceStateChange());
  handleTraceStateChange(getAgentTraceClientState());
  listPollTimer = window.setInterval(() => {
    if (state.trace.runState !== 'running' && state.trace.runState !== 'paused') {
      return;
    }
    void refreshSessionsInternal();
  }, 3000);
  void refreshSessionsInternal();
}

function stopAgentTraceWorkspace(): void {
  consumerCount = Math.max(consumerCount - 1, 0);
  if (consumerCount > 0) {
    return;
  }

  traceStateUnsubscribe?.();
  traceStateUnsubscribe = null;
  if (listPollTimer !== null) {
    window.clearInterval(listPollTimer);
    listPollTimer = null;
  }
}

function subscribeWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setQuery(value: string): void {
  patchState({ query: value });
}

function setStatusFilter(value: AgentTraceStatusFilter): void {
  patchState({ statusFilter: value });
}

function setTimeRange(value: AgentTraceTimeRangeFilter): void {
  patchState({ timeRange: value });
}

function setHighRiskOnly(value: boolean): void {
  patchState({ highRiskOnly: value });
}

export function resetAgentTraceWorkspaceState(): AgentTraceWorkspaceState {
  consumerCount = 0;
  traceStateUnsubscribe?.();
  traceStateUnsubscribe = null;
  if (listPollTimer !== null) {
    window.clearInterval(listPollTimer);
    listPollTimer = null;
  }
  listRequestVersion = 0;
  state = createInitialState();
  emit();
  return state;
}

export async function refreshAgentTraceSessions(): Promise<void> {
  await refreshSessionsInternal();
}

export function useAgentTraceWorkspace(): AgentTraceWorkspaceSnapshot {
  React.useEffect(() => {
    startAgentTraceWorkspace();
    return () => {
      stopAgentTraceWorkspace();
    };
  }, []);

  const snapshot = useSyncExternalStore(subscribeWorkspace, () => state);
  return React.useMemo(() => {
    const normalizedQuery = snapshot.query.trim().toLowerCase();
    const filteredSessions = snapshot.sessions.filter((session) => {
      if (snapshot.statusFilter !== 'all' && session.status !== snapshot.statusFilter) {
        return false;
      }
      if (snapshot.highRiskOnly && !session.highRisk) {
        return false;
      }
      if (!isSessionInRange(session, snapshot.timeRange)) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return [session.taskSummary, session.model, session.id]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalizedQuery));
    });
    const sortedFilteredSessions = sortSessions(filteredSessions, snapshot.trace.currentSessionId);

    return {
      ...snapshot,
      currentSessionId: snapshot.trace.currentSessionId ?? null,
      filteredSessions: sortedFilteredSessions,
      refreshSessions: refreshAgentTraceSessions,
      setQuery,
      setStatusFilter,
      setTimeRange,
      setHighRiskOnly,
    };
  }, [snapshot]);
}
