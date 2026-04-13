import React, { useSyncExternalStore } from 'react';
import type {
  AgentTraceModelTurn,
  AgentTraceSessionDetail,
  AgentTraceSessionSummary,
} from '@shenbi/ai-contracts';
import { getAgentTraceSession, listAgentTraceSessions } from './api';
import {
  getAgentTraceClientState,
  setAgentTraceClientState,
  subscribeAgentTraceClientState,
  type AgentTraceClientState,
} from './client-state';

export type AgentTraceTimeRangeFilter = 'all' | '24h' | '7d';
export type AgentTraceStatusFilter = 'all' | AgentTraceSessionSummary['status'];

interface AgentTraceWorkspaceState {
  trace: AgentTraceClientState;
  sessions: AgentTraceSessionSummary[];
  detail: AgentTraceSessionDetail | null;
  query: string;
  statusFilter: AgentTraceStatusFilter;
  timeRange: AgentTraceTimeRangeFilter;
  highRiskOnly: boolean;
  listLoading: boolean;
  detailLoading: boolean;
  error: string | null;
}

export interface AgentTraceWorkspaceSnapshot extends AgentTraceWorkspaceState {
  filteredSessions: AgentTraceSessionSummary[];
  selectedSessionId: string | null;
  selectedTurnId: string | null;
  detail: AgentTraceSessionDetail | null;
  turns: AgentTraceModelTurn[];
  selectedTurn: AgentTraceModelTurn | null;
  jumpToCurrent: (() => void) | null;
  refreshSessions: () => Promise<void>;
  refreshDetail: () => Promise<void>;
  selectSession: (sessionId: string) => void;
  selectTurn: (turnId: string) => void;
  setQuery: (value: string) => void;
  setStatusFilter: (value: AgentTraceStatusFilter) => void;
  setTimeRange: (value: AgentTraceTimeRangeFilter) => void;
  setHighRiskOnly: (value: boolean) => void;
}

function createInitialState(): AgentTraceWorkspaceState {
  return {
    trace: getAgentTraceClientState(),
    sessions: [],
    detail: null,
    query: '',
    statusFilter: 'all',
    timeRange: 'all',
    highRiskOnly: false,
    listLoading: false,
    detailLoading: false,
    error: null,
  };
}

const listeners = new Set<() => void>();

let state = createInitialState();
let sessionListTimer: number | null = null;
let detailTimer: number | null = null;
let traceStateUnsubscribe: (() => void) | null = null;
let consumerCount = 0;
let listRequestVersion = 0;
let detailRequestVersion = 0;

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

function getSelectedSessionId(traceState: AgentTraceClientState = state.trace): string | null {
  return traceState.selectedSessionId ?? traceState.currentSessionId ?? null;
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

function sortSessions(sessions: readonly AgentTraceSessionSummary[]): AgentTraceSessionSummary[] {
  return [...sessions].sort(
    (left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt),
  );
}

export function sortAgentTraceTurns(detail: AgentTraceSessionDetail | null): AgentTraceModelTurn[] {
  if (!detail) {
    return [];
  }
  return [...detail.modelTurns].sort(
    (left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt),
  );
}

export function getLatestAgentTraceTurn(
  detail: AgentTraceSessionDetail | null,
): AgentTraceModelTurn | null {
  return sortAgentTraceTurns(detail).at(-1) ?? null;
}

export function getAgentTraceTurnLabel(turn: AgentTraceModelTurn): string {
  return `${turn.role} · ${turn.phase ?? 'turn'}${turn.taskId ? ` · ${turn.taskId}` : ''}`;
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

function normalizeTraceSelection(traceState: AgentTraceClientState): boolean {
  if (traceState.currentSessionId && !traceState.selectedSessionId) {
    setAgentTraceClientState({
      selectedSessionId: traceState.currentSessionId,
      followCurrentSession: true,
      followCurrentTurn: true,
      selectionPinnedByUser: false,
    });
    return true;
  }

  if (
    traceState.currentSessionId &&
    traceState.followCurrentSession &&
    traceState.selectedSessionId !== traceState.currentSessionId
  ) {
    setAgentTraceClientState({
      selectedSessionId: traceState.currentSessionId,
      selectedTurnId: undefined,
      followCurrentSession: true,
      followCurrentTurn: true,
      selectionPinnedByUser: false,
    });
    return true;
  }

  return false;
}

function syncSelectedTurnWithDetail(
  traceState: AgentTraceClientState = state.trace,
  detail: AgentTraceSessionDetail | null = state.detail,
): boolean {
  const selectedSessionId = getSelectedSessionId(traceState);
  if (!detail || detail.id !== selectedSessionId) {
    return false;
  }

  const latestTurnId = getLatestAgentTraceTurn(detail)?.id;
  const hasSelectedTurn =
    Boolean(traceState.selectedTurnId) &&
    detail.modelTurns.some((turn) => turn.id === traceState.selectedTurnId);

  if (!hasSelectedTurn && latestTurnId && traceState.selectedTurnId !== latestTurnId) {
    setAgentTraceClientState({ selectedTurnId: latestTurnId });
    return true;
  }

  if (
    detail.id === traceState.currentSessionId &&
    traceState.followCurrentTurn &&
    latestTurnId &&
    traceState.selectedTurnId !== latestTurnId
  ) {
    setAgentTraceClientState({ selectedTurnId: latestTurnId });
    return true;
  }

  return false;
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
    handleTraceStateChange(getAgentTraceClientState());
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

async function refreshDetailInternal(
  sessionId: string | null = getSelectedSessionId(),
): Promise<void> {
  if (!sessionId) {
    detailRequestVersion += 1;
    patchState({
      detail: null,
      detailLoading: false,
    });
    return;
  }

  const requestVersion = ++detailRequestVersion;
  patchState({ detailLoading: true });
  try {
    const detail = await getAgentTraceSession(sessionId);
    if (requestVersion !== detailRequestVersion) {
      return;
    }
    patchState({
      detail,
      detailLoading: false,
      error: null,
    });
    syncSelectedTurnWithDetail(getAgentTraceClientState(), detail);
  } catch (error) {
    if (requestVersion !== detailRequestVersion) {
      return;
    }
    patchState({
      detailLoading: false,
      error: error instanceof Error ? error.message : '加载 session 详情失败',
    });
  }
}

function handleTraceStateChange(
  nextTraceState: AgentTraceClientState = getAgentTraceClientState(),
): void {
  const previousSelectedSessionId = getSelectedSessionId(state.trace);
  patchState({ trace: nextTraceState });

  if (normalizeTraceSelection(nextTraceState)) {
    return;
  }

  const nextSelectedSessionId = getSelectedSessionId(nextTraceState);
  if (!nextSelectedSessionId) {
    if (state.detail || state.detailLoading) {
      patchState({
        detail: null,
        detailLoading: false,
      });
    }
    return;
  }

  if (
    nextSelectedSessionId !== previousSelectedSessionId ||
    state.detail?.id !== nextSelectedSessionId
  ) {
    void refreshDetailInternal(nextSelectedSessionId);
    return;
  }

  syncSelectedTurnWithDetail(nextTraceState, state.detail);
}

function startAgentTraceWorkspace(): void {
  consumerCount += 1;
  if (consumerCount > 1) {
    return;
  }

  traceStateUnsubscribe = subscribeAgentTraceClientState(() => handleTraceStateChange());
  handleTraceStateChange(getAgentTraceClientState());
  void refreshSessionsInternal();
  sessionListTimer = window.setInterval(() => {
    void refreshSessionsInternal();
  }, 3000);
  detailTimer = window.setInterval(() => {
    const selectedSessionId = getSelectedSessionId();
    if (!selectedSessionId) {
      return;
    }
    const detail = state.detail;
    if (!detail || detail.id !== selectedSessionId) {
      void refreshDetailInternal(selectedSessionId);
      return;
    }
    if (detail.status === 'running' || detail.status === 'paused') {
      void refreshDetailInternal(selectedSessionId);
    }
  }, 1000);
}

function stopAgentTraceWorkspace(): void {
  consumerCount = Math.max(consumerCount - 1, 0);
  if (consumerCount > 0) {
    return;
  }

  if (sessionListTimer !== null) {
    window.clearInterval(sessionListTimer);
    sessionListTimer = null;
  }
  if (detailTimer !== null) {
    window.clearInterval(detailTimer);
    detailTimer = null;
  }
  traceStateUnsubscribe?.();
  traceStateUnsubscribe = null;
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

function selectSession(sessionId: string): void {
  const followCurrent = sessionId === state.trace.currentSessionId;
  setAgentTraceClientState({
    selectedSessionId: sessionId,
    selectedTurnId: undefined,
    followCurrentSession: followCurrent,
    followCurrentTurn: followCurrent,
    selectionPinnedByUser: !followCurrent,
  });
}

function selectTurn(turnId: string): void {
  const detail = state.detail?.id === getSelectedSessionId() ? state.detail : null;
  const followCurrent =
    detail?.id === state.trace.currentSessionId && getLatestAgentTraceTurn(detail)?.id === turnId;
  setAgentTraceClientState({
    selectedTurnId: turnId,
    followCurrentSession: followCurrent,
    followCurrentTurn: followCurrent,
    selectionPinnedByUser: !followCurrent,
  });
}

function jumpToCurrent(): void {
  if (!state.trace.currentSessionId) {
    return;
  }
  const currentDetail = state.detail?.id === state.trace.currentSessionId ? state.detail : null;
  setAgentTraceClientState({
    selectedSessionId: state.trace.currentSessionId,
    selectedTurnId: getLatestAgentTraceTurn(currentDetail)?.id,
    followCurrentSession: true,
    followCurrentTurn: true,
    selectionPinnedByUser: false,
  });
}

export function resetAgentTraceWorkspaceState(): AgentTraceWorkspaceState {
  consumerCount = 0;
  if (sessionListTimer !== null) {
    window.clearInterval(sessionListTimer);
    sessionListTimer = null;
  }
  if (detailTimer !== null) {
    window.clearInterval(detailTimer);
    detailTimer = null;
  }
  traceStateUnsubscribe?.();
  traceStateUnsubscribe = null;
  listRequestVersion = 0;
  detailRequestVersion = 0;
  state = createInitialState();
  emit();
  return state;
}

export async function refreshAgentTraceSessions(): Promise<void> {
  await refreshSessionsInternal();
}

export async function refreshSelectedAgentTraceSession(): Promise<void> {
  await refreshDetailInternal();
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
    const selectedSessionId = getSelectedSessionId(snapshot.trace);
    const detail = snapshot.detail?.id === selectedSessionId ? snapshot.detail : null;
    const turns = sortAgentTraceTurns(detail);
    const selectedTurn =
      detail?.modelTurns.find((turn) => turn.id === snapshot.trace.selectedTurnId) ??
      getLatestAgentTraceTurn(detail);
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

    return {
      ...snapshot,
      filteredSessions,
      selectedSessionId,
      selectedTurnId: snapshot.trace.selectedTurnId ?? null,
      detail,
      turns,
      selectedTurn,
      jumpToCurrent: snapshot.trace.currentSessionId ? jumpToCurrent : null,
      refreshSessions: refreshAgentTraceSessions,
      refreshDetail: refreshSelectedAgentTraceSession,
      selectSession,
      selectTurn,
      setQuery,
      setStatusFilter,
      setTimeRange,
      setHighRiskOnly,
    };
  }, [snapshot]);
}
