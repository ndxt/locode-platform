import React, { useSyncExternalStore } from 'react';
import type { AgentTraceModelTurn, AgentTraceSessionDetail } from '@shenbi/ai-contracts';
import { getAgentTraceSession } from './api';
import { getLatestAgentTraceTurn, sortAgentTraceTurns } from './workspace-state';

interface AgentTraceSessionAnalysisState {
  fileId: string;
  sessionId: string;
  detail: AgentTraceSessionDetail | null;
  loading: boolean;
  error: string | null;
  selectedTurnId?: string | undefined;
  followLatestTurn: boolean;
}

export interface AgentTraceSessionAnalysisSnapshot extends AgentTraceSessionAnalysisState {
  turns: AgentTraceModelTurn[];
  selectedTurn: AgentTraceModelTurn | null;
  refresh: () => Promise<void>;
  selectTurn: (turnId: string) => void;
  jumpToLatestTurn: (() => void) | null;
}

const listenersByFileId = new Map<string, Set<() => void>>();
const stateByFileId = new Map<string, AgentTraceSessionAnalysisState>();
const consumerCounts = new Map<string, number>();
const pollTimers = new Map<string, number>();
const requestVersions = new Map<string, number>();

function createInitialState(fileId: string, sessionId: string): AgentTraceSessionAnalysisState {
  return {
    fileId,
    sessionId,
    detail: null,
    loading: false,
    error: null,
    selectedTurnId: undefined,
    followLatestTurn: true,
  };
}

function emit(fileId: string): void {
  const listeners = listenersByFileId.get(fileId);
  if (!listeners) {
    return;
  }
  for (const listener of listeners) {
    listener();
  }
}

function getAnalysisState(fileId: string, sessionId: string): AgentTraceSessionAnalysisState {
  const existing = stateByFileId.get(fileId);
  if (existing && existing.sessionId === sessionId) {
    return existing;
  }
  const nextState = createInitialState(fileId, sessionId);
  stateByFileId.set(fileId, nextState);
  return nextState;
}

function patchAnalysisState(
  fileId: string,
  update:
    | Partial<AgentTraceSessionAnalysisState>
    | ((current: AgentTraceSessionAnalysisState) => AgentTraceSessionAnalysisState),
): void {
  const current = stateByFileId.get(fileId);
  if (!current) {
    return;
  }
  const next = typeof update === 'function' ? update(current) : { ...current, ...update };
  stateByFileId.set(fileId, next);
  emit(fileId);
}

async function refreshSessionDetailInternal(fileId: string, sessionId: string): Promise<void> {
  const currentState = getAnalysisState(fileId, sessionId);
  const requestVersion = (requestVersions.get(fileId) ?? 0) + 1;
  requestVersions.set(fileId, requestVersion);
  patchAnalysisState(fileId, {
    ...currentState,
    loading: true,
    error: null,
  });

  try {
    const detail = await getAgentTraceSession(sessionId);
    if (requestVersions.get(fileId) !== requestVersion) {
      return;
    }
    patchAnalysisState(fileId, (latestState) => {
      if (latestState.sessionId !== sessionId) {
        return latestState;
      }
      const turns = sortAgentTraceTurns(detail);
      const latestTurnId = turns.at(-1)?.id;
      const selectedTurnExists =
        Boolean(latestState.selectedTurnId) &&
        turns.some((turn) => turn.id === latestState.selectedTurnId);
      const followLatestTurn = latestState.followLatestTurn || !selectedTurnExists;
      return {
        ...latestState,
        detail,
        loading: false,
        error: null,
        followLatestTurn,
        selectedTurnId: followLatestTurn ? latestTurnId : latestState.selectedTurnId,
      };
    });
  } catch (error) {
    if (requestVersions.get(fileId) !== requestVersion) {
      return;
    }
    patchAnalysisState(fileId, (latestState) => {
      if (latestState.sessionId !== sessionId) {
        return latestState;
      }
      return {
        ...latestState,
        loading: false,
        error: error instanceof Error ? error.message : '加载 session 详情失败',
      };
    });
  }
}

function startSessionAnalysis(fileId: string, sessionId: string): void {
  getAnalysisState(fileId, sessionId);
  const consumerCount = (consumerCounts.get(fileId) ?? 0) + 1;
  consumerCounts.set(fileId, consumerCount);
  if (consumerCount > 1) {
    return;
  }

  void refreshSessionDetailInternal(fileId, sessionId);
  const timerId = window.setInterval(() => {
    const current = stateByFileId.get(fileId);
    if (
      current?.detail &&
      current.detail.status !== 'running' &&
      current.detail.status !== 'paused'
    ) {
      return;
    }
    void refreshSessionDetailInternal(fileId, sessionId);
  }, 1000);
  pollTimers.set(fileId, timerId);
}

function stopSessionAnalysis(fileId: string): void {
  const nextCount = Math.max((consumerCounts.get(fileId) ?? 1) - 1, 0);
  if (nextCount > 0) {
    consumerCounts.set(fileId, nextCount);
    return;
  }

  consumerCounts.delete(fileId);
  const timerId = pollTimers.get(fileId);
  if (timerId !== undefined) {
    window.clearInterval(timerId);
    pollTimers.delete(fileId);
  }
}

function subscribeSessionAnalysis(
  fileId: string,
  sessionId: string,
  listener: () => void,
): () => void {
  getAnalysisState(fileId, sessionId);
  const listeners = listenersByFileId.get(fileId) ?? new Set<() => void>();
  listeners.add(listener);
  listenersByFileId.set(fileId, listeners);
  return () => {
    const currentListeners = listenersByFileId.get(fileId);
    if (!currentListeners) {
      return;
    }
    currentListeners.delete(listener);
    if (currentListeners.size === 0) {
      listenersByFileId.delete(fileId);
    }
  };
}

function selectTurn(fileId: string, sessionId: string, turnId: string): void {
  patchAnalysisState(fileId, (current) => {
    if (current.sessionId !== sessionId) {
      return current;
    }
    const latestTurnId = getLatestAgentTraceTurn(current.detail)?.id;
    return {
      ...current,
      selectedTurnId: turnId,
      followLatestTurn: latestTurnId === turnId,
    };
  });
}

function jumpToLatestTurn(fileId: string, sessionId: string): void {
  patchAnalysisState(fileId, (current) => {
    if (current.sessionId !== sessionId) {
      return current;
    }
    const latestTurnId = getLatestAgentTraceTurn(current.detail)?.id;
    return {
      ...current,
      selectedTurnId: latestTurnId,
      followLatestTurn: true,
    };
  });
}

export function resetAgentTraceSessionAnalysisState(): void {
  for (const timerId of pollTimers.values()) {
    window.clearInterval(timerId);
  }
  listenersByFileId.clear();
  stateByFileId.clear();
  consumerCounts.clear();
  pollTimers.clear();
  requestVersions.clear();
}

export function useAgentTraceSessionAnalysis(
  fileId: string,
  sessionId: string,
): AgentTraceSessionAnalysisSnapshot {
  React.useEffect(() => {
    startSessionAnalysis(fileId, sessionId);
    return () => {
      stopSessionAnalysis(fileId);
    };
  }, [fileId, sessionId]);

  const snapshot = useSyncExternalStore(
    (listener) => subscribeSessionAnalysis(fileId, sessionId, listener),
    () => getAnalysisState(fileId, sessionId),
  );

  return React.useMemo(() => {
    const turns = sortAgentTraceTurns(snapshot.detail);
    const selectedTurn =
      turns.find((turn) => turn.id === snapshot.selectedTurnId) ??
      getLatestAgentTraceTurn(snapshot.detail);
    const latestTurnId = turns.at(-1)?.id;
    const canJumpToLatestTurn = Boolean(
      latestTurnId && selectedTurn?.id && latestTurnId !== selectedTurn.id,
    );

    return {
      ...snapshot,
      turns,
      selectedTurn,
      refresh: () => refreshSessionDetailInternal(fileId, sessionId),
      selectTurn: (turnId: string) => selectTurn(fileId, sessionId, turnId),
      jumpToLatestTurn: canJumpToLatestTurn ? () => jumpToLatestTurn(fileId, sessionId) : null,
    };
  }, [fileId, sessionId, snapshot]);
}
