import { captureDebugValue, DEBUG_DATA_LIMITS } from '@shenbi/engine';
import {
  isDebugGenerationCurrent,
  trimDebugEntries,
  enforceDebugBudget,
  registerDebugBudgetSource,
} from './debug-data-budget';
import { create } from 'zustand';
import {
  createRuntimeDebugRequestId,
  type GatewayExecutionResult,
  type RuntimeDebugEvent,
  type RuntimeDebugRequestInfo,
  type RuntimeDebugSource,
} from '@shenbi/engine';

export interface RuntimeLogFileContext {
  fileId: string;
  fileType: string;
  fileName?: string;
}

export interface RuntimeRequestLogEntry {
  estimatedBytes?: number;
  truncated?: boolean;
  requestId: string;
  source: RuntimeDebugSource;
  phase: 'running' | 'success' | 'error';
  startedAt: number;
  endedAt?: number;
  duration?: number;
  status?: number;
  request: RuntimeDebugRequestInfo;
  response?: unknown;
  error?: unknown;
  traceLogs?: GatewayExecutionResult['logs'];
}

export interface RuntimeLogFileState {
  entries: RuntimeRequestLogEntry[];
  runningCount: number;
  latestErrorToken: number;
}

interface RuntimeLogStoreState {
  activeFile: RuntimeLogFileContext | null;
  files: Record<string, RuntimeLogFileState>;
  nextErrorToken: number;
  setActiveFile: (file: RuntimeLogFileContext | null) => void;
  recordDebugEvent: (fileId: string, event: RuntimeDebugEvent) => void;
  recordGatewayExecutionResult: (
    fileId: string,
    result: GatewayExecutionResult,
    request?: RuntimeDebugRequestInfo,
    generation?: unknown,
  ) => void;
  clearFileLogs: (fileId: string) => void;
  clearAllLogs: () => void;
}

function createEmptyFileState(): RuntimeLogFileState {
  return {
    entries: [],
    runningCount: 0,
    latestErrorToken: 0,
  };
}

function applyDebugEventToFileState(
  current: RuntimeLogFileState,
  event: RuntimeDebugEvent,
  nextErrorToken: number,
): { next: RuntimeLogFileState; nextErrorToken: number } {
  const captured = captureDebugValue({
    request: event.request,
    response: event.response,
    error: event.error,
    traceLogs: event.traceLogs,
  });
  const details = captured.value;
  const entries = current.entries.slice();
  const index = entries.findIndex((entry) => entry.requestId === event.requestId);

  if (event.phase === 'start') {
    const startEntry: RuntimeRequestLogEntry = {
      requestId: event.requestId,
      source: event.source,
      phase: 'running',
      startedAt: event.timestamp,
      request: details.request ?? {},
      estimatedBytes: captured.estimatedBytes,
      truncated: captured.truncated,
    };
    if (index >= 0) {
      entries[index] = startEntry;
    } else {
      entries.push(startEntry);
    }
    return {
      next: {
        ...current,
        entries: trimDebugEntries(entries, DEBUG_DATA_LIMITS.logCount, DEBUG_DATA_LIMITS.logBytes),
        runningCount: current.runningCount + 1,
      },
      nextErrorToken,
    };
  }

  const phase: RuntimeRequestLogEntry['phase'] = event.phase === 'error' ? 'error' : 'success';
  const resolvedStartAt =
    index >= 0
      ? entries[index]!.startedAt
      : event.duration !== undefined
        ? event.timestamp - event.duration
        : event.timestamp;
  const completedEntry: RuntimeRequestLogEntry = {
    requestId: event.requestId,
    source: event.source,
    phase,
    startedAt: resolvedStartAt,
    endedAt: event.timestamp,
    ...(event.duration !== undefined ? { duration: event.duration } : {}),
    ...(event.status !== undefined ? { status: event.status } : {}),
    request: details.request ?? {},
    estimatedBytes: captured.estimatedBytes,
    truncated: captured.truncated,
    ...(event.response !== undefined ? { response: details.response } : {}),
    ...(event.error !== undefined ? { error: details.error } : {}),
    ...(event.traceLogs ? { traceLogs: details.traceLogs } : {}),
  };
  if (index >= 0) {
    entries[index] = completedEntry;
  } else {
    entries.push(completedEntry);
  }

  let runningCount = current.runningCount;
  if (index >= 0) {
    const previous = current.entries[index];
    if (previous?.phase === 'running') {
      runningCount = Math.max(0, runningCount - 1);
    }
  } else {
    runningCount = Math.max(0, runningCount - 1);
  }

  let updatedErrorToken = nextErrorToken;
  const latestErrorToken = phase === 'error' ? updatedErrorToken : current.latestErrorToken;
  if (phase === 'error') {
    updatedErrorToken += 1;
  }

  return {
    next: {
      ...current,
      entries: trimDebugEntries(entries, DEBUG_DATA_LIMITS.logCount, DEBUG_DATA_LIMITS.logBytes),
      runningCount,
      latestErrorToken,
    },
    nextErrorToken: updatedErrorToken,
  };
}

export const useRuntimeLogStore = create<RuntimeLogStoreState>((set) => ({
  activeFile: null,
  files: {},
  nextErrorToken: 1,
  setActiveFile: (file) => set({ activeFile: file }),
  recordDebugEvent: (fileId, event) =>
    set((state) => {
      if (!isDebugGenerationCurrent(fileId)) return state;
      const current = state.files[fileId] ?? createEmptyFileState();
      const result = applyDebugEventToFileState(current, event, state.nextErrorToken);
      return {
        files: {
          ...state.files,
          [fileId]: result.next,
        },
        nextErrorToken: result.nextErrorToken,
      };
    }),
  recordGatewayExecutionResult: (fileId, result, request, generation) =>
    set((state) => {
      if (!isDebugGenerationCurrent(fileId, generation)) return state;
      const requestId = createRuntimeDebugRequestId('callGateway');
      const endedAt = Date.now();
      const startedAt = endedAt - Math.max(0, result.duration);
      const current = state.files[fileId] ?? createEmptyFileState();

      let nextFile = applyDebugEventToFileState(
        current,
        {
          source: 'callGateway',
          phase: 'start',
          requestId,
          timestamp: startedAt,
          request: request ?? {},
        },
        state.nextErrorToken,
      );

      const phase = result.error ? 'error' : 'success';
      nextFile = applyDebugEventToFileState(
        nextFile.next,
        {
          source: 'callGateway',
          phase,
          requestId,
          timestamp: endedAt,
          duration: result.duration,
          status: result.status,
          request: request ?? {},
          response: result.data,
          ...(result.error ? { error: result.error } : {}),
          traceLogs: result.logs,
        },
        nextFile.nextErrorToken,
      );

      return {
        files: {
          ...state.files,
          [fileId]: nextFile.next,
        },
        nextErrorToken: nextFile.nextErrorToken,
      };
    }),
  clearFileLogs: (fileId) =>
    set((state) => {
      if (!state.files[fileId]) {
        return state;
      }
      const nextFiles = { ...state.files };
      delete nextFiles[fileId];
      return { files: nextFiles };
    }),
  clearAllLogs: () => set({ files: {} }),
}));

registerDebugBudgetSource(() =>
  Object.entries(useRuntimeLogStore.getState().files).flatMap(([fileId, file]) =>
    file.entries.map((entry) => ({
      bytes: entry.estimatedBytes ?? 0,
      timestamp: entry.startedAt,
      remove: () =>
        useRuntimeLogStore.setState((state) => ({
          files: {
            ...state.files,
            [fileId]: {
              ...state.files[fileId]!,
              entries: state.files[fileId]!.entries.filter(
                (item) => item.requestId !== entry.requestId,
              ),
            },
          },
        })),
    })),
  ),
);
useRuntimeLogStore.subscribe(enforceDebugBudget);
