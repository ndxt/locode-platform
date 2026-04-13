import React, { useSyncExternalStore } from 'react';
import type {
  AgentTraceClientEvent,
  AgentTraceModelTurn,
  AgentTraceSessionDetail,
} from '@shenbi/ai-contracts';
import { getAgentTraceSession } from './api';
import { getLatestAgentTraceTurn, sortAgentTraceTurns } from './workspace-state';

type TimelineEventKind =
  | 'plan_parsed'
  | 'tool_call'
  | 'tool_result'
  | 'repair_triggered'
  | 'pause'
  | 'resume'
  | 'final_status';

interface AgentTraceSessionAnalysisState {
  fileId: string;
  sessionId: string;
  detail: AgentTraceSessionDetail | null;
  loading: boolean;
  error: string | null;
  selectedEntryKey?: string | undefined;
  followLatestTurn: boolean;
}

export interface AgentTraceTimelineTurnEntry {
  kind: 'turn';
  key: string;
  timestamp: string;
  sortOrder: number;
  turn: AgentTraceModelTurn;
}

export interface AgentTraceTimelineEventEntry {
  kind: 'event';
  key: string;
  timestamp: string;
  sortOrder: number;
  event: AgentTraceClientEvent & {
    kind: TimelineEventKind;
  };
}

export type AgentTraceTimelineEntry =
  | AgentTraceTimelineTurnEntry
  | AgentTraceTimelineEventEntry;

export interface AgentTraceSessionAnalysisSnapshot extends AgentTraceSessionAnalysisState {
  turns: AgentTraceModelTurn[];
  timelineEntries: AgentTraceTimelineEntry[];
  selectedEntry: AgentTraceTimelineEntry | null;
  selectedTurn: AgentTraceModelTurn | null;
  selectedEvent: AgentTraceTimelineEventEntry['event'] | null;
  refresh: () => Promise<void>;
  selectTurn: (turnId: string) => void;
  selectEvent: (eventId: string) => void;
  jumpToLatestTurn: (() => void) | null;
}

const TIMELINE_EVENT_KINDS = new Set<TimelineEventKind>([
  'plan_parsed',
  'tool_call',
  'tool_result',
  'repair_triggered',
  'pause',
  'resume',
  'final_status',
]);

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
    selectedEntryKey: undefined,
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

function isTimelineClientEvent(
  event: AgentTraceClientEvent,
): event is AgentTraceTimelineEventEntry['event'] {
  return TIMELINE_EVENT_KINDS.has(event.kind as TimelineEventKind);
}

export function getAgentTraceTimelineTurnKey(turnId: string): string {
  return `turn:${turnId}`;
}

export function getAgentTraceTimelineEventKey(eventId: string): string {
  return `event:${eventId}`;
}

export function buildAgentTraceTimelineEntries(
  detail: Pick<AgentTraceSessionDetail, 'modelTurns' | 'clientEvents'> | null,
): AgentTraceTimelineEntry[] {
  if (!detail) {
    return [];
  }

  const turnEntries: AgentTraceTimelineTurnEntry[] = sortAgentTraceTurns(detail).map((turn, index) => ({
    kind: 'turn',
    key: getAgentTraceTimelineTurnKey(turn.id),
    timestamp: turn.startedAt,
    sortOrder: index,
    turn,
  }));

  const eventEntries: AgentTraceTimelineEventEntry[] = detail.clientEvents
    .filter(isTimelineClientEvent)
    .map((event, index) => ({
      kind: 'event',
      key: getAgentTraceTimelineEventKey(event.id),
      timestamp: event.timestamp,
      sortOrder: turnEntries.length + index,
      event,
    }));

  return [...turnEntries, ...eventEntries].sort((left, right) => {
    const timestampDelta = Date.parse(left.timestamp) - Date.parse(right.timestamp);
    if (timestampDelta !== 0) {
      return timestampDelta;
    }
    return left.sortOrder - right.sortOrder;
  });
}

function getLatestTimelineTurnEntry(
  detail: Pick<AgentTraceSessionDetail, 'modelTurns' | 'clientEvents'> | null,
): AgentTraceTimelineTurnEntry | null {
  const timelineEntries = buildAgentTraceTimelineEntries(detail);
  for (let index = timelineEntries.length - 1; index >= 0; index -= 1) {
    const entry = timelineEntries[index];
    if (entry?.kind === 'turn') {
      return entry;
    }
  }
  return null;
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
      const timelineEntries = buildAgentTraceTimelineEntries(detail);
      const latestTurnEntry = getLatestTimelineTurnEntry(detail);
      const selectedEntryExists =
        Boolean(latestState.selectedEntryKey) &&
        timelineEntries.some((entry) => entry.key === latestState.selectedEntryKey);
      const followLatestTurn = latestState.followLatestTurn || !selectedEntryExists;
      return {
        ...latestState,
        detail,
        loading: false,
        error: null,
        followLatestTurn,
        selectedEntryKey: followLatestTurn ? latestTurnEntry?.key : latestState.selectedEntryKey,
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
      selectedEntryKey: getAgentTraceTimelineTurnKey(turnId),
      followLatestTurn: latestTurnId === turnId,
    };
  });
}

function selectEvent(fileId: string, sessionId: string, eventId: string): void {
  patchAnalysisState(fileId, (current) => {
    if (current.sessionId !== sessionId) {
      return current;
    }
    return {
      ...current,
      selectedEntryKey: getAgentTraceTimelineEventKey(eventId),
      followLatestTurn: false,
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
      selectedEntryKey: latestTurnId ? getAgentTraceTimelineTurnKey(latestTurnId) : undefined,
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
    const timelineEntries = buildAgentTraceTimelineEntries(snapshot.detail);
    const latestTurnEntry = getLatestTimelineTurnEntry(snapshot.detail);
    const selectedEntry =
      timelineEntries.find((entry) => entry.key === snapshot.selectedEntryKey)
      ?? latestTurnEntry;
    const selectedTurn = selectedEntry?.kind === 'turn' ? selectedEntry.turn : null;
    const selectedEvent = selectedEntry?.kind === 'event' ? selectedEntry.event : null;
    const canJumpToLatestTurn = Boolean(
      latestTurnEntry?.key && selectedEntry?.key && latestTurnEntry.key !== selectedEntry.key,
    );

    return {
      ...snapshot,
      turns,
      timelineEntries,
      selectedEntry: selectedEntry ?? null,
      selectedTurn,
      selectedEvent,
      refresh: () => refreshSessionDetailInternal(fileId, sessionId),
      selectTurn: (turnId: string) => selectTurn(fileId, sessionId, turnId),
      selectEvent: (eventId: string) => selectEvent(fileId, sessionId, eventId),
      jumpToLatestTurn: canJumpToLatestTurn ? () => jumpToLatestTurn(fileId, sessionId) : null,
    };
  }, [fileId, sessionId, snapshot]);
}
