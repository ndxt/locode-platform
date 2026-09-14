import { captureDebugValue, DEBUG_DATA_LIMITS } from '@shenbi/engine';
import {
  getDebugFileGeneration,
  invalidateDebugFile,
  isDebugGenerationCurrent,
  trimDebugEntries,
  enforceDebugBudget,
  registerDebugBudgetSource,
} from './debug-data-budget';
import { create } from 'zustand';
import type {
  RuntimeActionDebugController,
  RuntimeActionDebugEvent,
  RuntimeActionFrame,
  RuntimeActionPauseControl,
  StateAction,
} from '@shenbi/engine';
import type { ActionChain } from '@shenbi/schema';

interface RuntimeBinder {
  dispatch: (action: StateAction) => void;
  readSnapshot: () => {
    state: Record<string, any>;
    computed: Record<string, any>;
    dataSources: Record<string, any>;
  };
  executeActions?: (
    actions: ActionChain,
    eventData?: any,
    extraContext?: Record<string, any>,
  ) => Promise<void>;
  getMethodNames?: () => string[];
}

export interface PageDebugRuntimeSnapshot {
  estimatedBytes?: number;
  truncated?: boolean;
  state: Record<string, any>;
  computed: Record<string, any>;
  dataSources: Record<string, any>;
  updatedAt: number;
}

export interface PageDebugTraceEntry extends RuntimeActionDebugEvent {
  estimatedBytes?: number;
  truncated?: boolean;
  id: string;
  seq: number;
}

export interface PageDebugFileState {
  breakpoints: Record<string, true>;
  trace: PageDebugTraceEntry[];
  currentPauseFrame: RuntimeActionFrame | null;
  currentActionKey: string | null;
  runMode: 'idle' | 'running' | 'paused';
  stepOverDepth: number | null;
  stepOverExecutionId: string | null;
  pendingResume: (() => void) | null;
  runtime: RuntimeBinder | null;
  runtimeSnapshot: PageDebugRuntimeSnapshot;
  latestFocusToken: number;
  seq: number;
  mockParamsJson?: string;
}

interface PageDebugStoreState {
  files: Record<string, PageDebugFileState>;
  nextFocusToken: number;
  toggleBreakpoint: (fileId: string, actionKey: string) => void;
  hasBreakpoint: (fileId: string, actionKey: string) => boolean;
  clearTrace: (fileId: string) => void;
  releaseFile: (fileId: string) => void;
  readLiveStateJson: (fileId: string) => string;
  recordActionEvent: (fileId: string, event: RuntimeActionDebugEvent) => void;
  beforeActionControl: (
    fileId: string,
    frame: RuntimeActionFrame,
  ) => RuntimeActionPauseControl | Promise<RuntimeActionPauseControl | void> | void;
  waitForResume: (fileId: string, frame: RuntimeActionFrame) => Promise<void>;
  continueExecution: (fileId: string) => void;
  stepOverExecution: (fileId: string) => void;
  bindRuntime: (fileId: string, runtime: RuntimeBinder) => void;
  unbindRuntime: (fileId: string) => void;
  updateRuntimeSnapshot: (
    fileId: string,
    snapshot: Pick<PageDebugRuntimeSnapshot, 'state' | 'computed' | 'dataSources'>,
  ) => void;
  refreshRuntimeSnapshot: (fileId: string) => void;
  applyStateJson: (fileId: string, text: string) => { ok: true } | { ok: false; error: string };
  setMockParamsJson: (fileId: string, json: string) => void;
  executeMethod: (
    fileId: string,
    methodName: string,
    params?: Record<string, any>,
  ) => Promise<void>;
  createActionDebugController: (fileId: string) => RuntimeActionDebugController;
}

const MAX_TRACE_ENTRIES = DEBUG_DATA_LIMITS.traceCount;

function createEmptySnapshot(): PageDebugRuntimeSnapshot {
  return {
    state: {},
    computed: {},
    dataSources: {},
    updatedAt: 0,
  };
}

function createEmptyFileState(): PageDebugFileState {
  return {
    breakpoints: {},
    trace: [],
    currentPauseFrame: null,
    currentActionKey: null,
    runMode: 'idle',
    stepOverDepth: null,
    stepOverExecutionId: null,
    pendingResume: null,
    runtime: null,
    runtimeSnapshot: createEmptySnapshot(),
    latestFocusToken: 0,
    seq: 0,
  };
}

function ensureFileState(state: PageDebugStoreState, fileId: string): PageDebugFileState {
  return state.files[fileId] ?? createEmptyFileState();
}

function withFileState(
  state: PageDebugStoreState,
  fileId: string,
  updater: (
    current: PageDebugFileState,
    nextFocusToken: number,
  ) => {
    nextFile: PageDebugFileState;
    nextFocusToken?: number;
  },
): Pick<PageDebugStoreState, 'files' | 'nextFocusToken'> {
  const current = ensureFileState(state, fileId);
  const result = updater(current, state.nextFocusToken);
  return {
    files: {
      ...state.files,
      [fileId]: result.nextFile,
    },
    nextFocusToken: result.nextFocusToken ?? state.nextFocusToken,
  };
}

export const usePageDebugStore = create<PageDebugStoreState>((set, get) => ({
  files: {},
  nextFocusToken: 1,
  toggleBreakpoint: (fileId, actionKey) =>
    set((state) =>
      withFileState(state, fileId, (current) => {
        const nextBreakpoints = { ...current.breakpoints };
        if (nextBreakpoints[actionKey]) {
          delete nextBreakpoints[actionKey];
        } else {
          nextBreakpoints[actionKey] = true;
        }
        return {
          nextFile: {
            ...current,
            breakpoints: nextBreakpoints,
          },
        };
      }),
    ),
  hasBreakpoint: (fileId, actionKey) => Boolean(get().files[fileId]?.breakpoints[actionKey]),
  releaseFile: (fileId) => {
    get().unbindRuntime(fileId);
    set((state) => {
      const current = state.files[fileId];
      if (!current) return state;
      return {
        files: {
          ...state.files,
          [fileId]: {
            ...createEmptyFileState(),
            breakpoints: current.breakpoints,
            ...(current.mockParamsJson !== undefined
              ? { mockParamsJson: current.mockParamsJson }
              : {}),
          },
        },
      };
    });
  },
  readLiveStateJson: (fileId) => {
    const runtime = get().files[fileId]?.runtime;
    if (!runtime) throw new Error('Runtime not available');
    return JSON.stringify(runtime.readSnapshot().state, null, 2);
  },
  clearTrace: (fileId) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: { ...current, trace: [], seq: 0 },
      })),
    ),
  recordActionEvent: (fileId, event) => {
    if (!isDebugGenerationCurrent(fileId, event.executionGeneration)) return;
    set((state) =>
      withFileState(state, fileId, (current, nextFocusToken) => {
        const nextSeq = current.seq + 1;
        const captured = captureDebugValue(event);
        const entry: PageDebugTraceEntry = {
          ...captured.value,
          contextSnapshot: captured.value.contextSnapshot ?? { state: {}, computed: {}, ds: {} },
          estimatedBytes: captured.estimatedBytes,
          truncated: captured.truncated || Boolean(event.contextSnapshot.__debugCapture?.truncated),
          id: `${event.executionId}:${event.actionPath}:${event.phase}:${nextSeq}`,
          seq: nextSeq,
        };
        const nextTrace = trimDebugEntries(
          [...current.trace, entry],
          MAX_TRACE_ENTRIES,
          DEBUG_DATA_LIMITS.traceBytes,
        );
        let focusToken = current.latestFocusToken;
        let updatedFocusToken = nextFocusToken;
        if (event.phase === 'error') {
          focusToken = nextFocusToken;
          updatedFocusToken += 1;
        }
        return {
          nextFile: {
            ...current,
            trace: nextTrace,
            seq: nextSeq,
            currentActionKey: event.actionKey,
            runMode: current.currentPauseFrame ? 'paused' : 'running',
            latestFocusToken: focusToken,
          },
          nextFocusToken: updatedFocusToken,
        };
      }),
    );
  },
  beforeActionControl: (fileId, frame) => {
    const state = get();
    const file = ensureFileState(state, fileId);
    let reason: string | undefined;
    if (
      file.stepOverExecutionId === frame.executionId &&
      frame.depth <= (file.stepOverDepth ?? frame.depth)
    ) {
      reason = 'step-over';
    } else if (file.breakpoints[frame.actionKey]) {
      reason = 'breakpoint';
    }

    if (!reason) {
      set((currentState) =>
        withFileState(currentState, fileId, (current) => ({
          nextFile: {
            ...current,
            currentActionKey: frame.actionKey,
            runMode: current.currentPauseFrame ? 'paused' : 'running',
          },
        })),
      );
      return;
    }

    set((currentState) =>
      withFileState(currentState, fileId, (current, nextFocusToken) => ({
        nextFile: {
          ...current,
          currentPauseFrame: {
            ...frame,
            contextSnapshot: captureDebugValue(frame.contextSnapshot).value,
            estimatedBytes: DEBUG_DATA_LIMITS.detailBytes,
          },
          currentActionKey: frame.actionKey,
          runMode: 'paused',
          stepOverDepth: reason === 'step-over' ? null : current.stepOverDepth,
          stepOverExecutionId: reason === 'step-over' ? null : current.stepOverExecutionId,
          latestFocusToken: nextFocusToken,
        },
        nextFocusToken: nextFocusToken + 1,
      })),
    );
    return {
      pause: true,
      reason,
    };
  },
  waitForResume: (fileId) =>
    new Promise<void>((resolve) => {
      set((state) =>
        withFileState(state, fileId, (current) => ({
          nextFile: {
            ...current,
            pendingResume: resolve,
          },
        })),
      );
    }),
  continueExecution: (fileId) => {
    const pending = get().files[fileId]?.pendingResume;
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          currentPauseFrame: null,
          runMode: 'running',
          pendingResume: null,
          stepOverDepth: null,
          stepOverExecutionId: null,
        },
      })),
    );
    pending?.();
  },
  stepOverExecution: (fileId) => {
    const file = get().files[fileId];
    if (!file?.currentPauseFrame) {
      return;
    }
    const pending = file.pendingResume;
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          stepOverDepth: file.currentPauseFrame?.depth ?? null,
          stepOverExecutionId: file.currentPauseFrame?.executionId ?? null,
          currentPauseFrame: null,
          pendingResume: null,
          runMode: 'running',
        },
      })),
    );
    pending?.();
  },
  bindRuntime: (fileId, runtime) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          runtime,
        },
      })),
    ),
  unbindRuntime: (fileId) => {
    invalidateDebugFile(fileId);
    const pending = get().files[fileId]?.pendingResume;
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          runtime: null,
          runtimeSnapshot: createEmptySnapshot(),
          currentPauseFrame: null,
          pendingResume: null,
          runMode: 'idle',
          stepOverDepth: null,
          stepOverExecutionId: null,
        },
      })),
    );
    pending?.();
  },
  updateRuntimeSnapshot: (fileId, snapshot) => {
    if (!isDebugGenerationCurrent(fileId)) return;
    const captured = captureDebugValue(snapshot);
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          runtimeSnapshot: {
            state: captured.value.state ?? {},
            computed: captured.value.computed ?? {},
            dataSources: captured.value.dataSources ?? {},
            updatedAt: Date.now(),
            estimatedBytes: captured.estimatedBytes,
            truncated: captured.truncated,
          },
        },
      })),
    );
  },
  refreshRuntimeSnapshot: (fileId) => {
    const runtime = get().files[fileId]?.runtime;
    if (!runtime) {
      return;
    }
    const snapshot = runtime.readSnapshot();
    get().updateRuntimeSnapshot(fileId, snapshot);
  },
  applyStateJson: (fileId, text) => {
    const runtime = get().files[fileId]?.runtime;
    if (!runtime) {
      return { ok: false, error: 'Runtime not available' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (_error) {
      return { ok: false, error: 'Invalid JSON' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'State JSON must be an object' };
    }
    runtime.dispatch({
      type: 'RESET',
      initial: parsed as Record<string, any>,
    });
    const nextSnapshot = runtime.readSnapshot();
    get().updateRuntimeSnapshot(fileId, nextSnapshot);
    return { ok: true };
  },
  setMockParamsJson: (fileId, json) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          mockParamsJson: json,
        },
      })),
    ),
  executeMethod: async (fileId, methodName, params) => {
    const runtime = get().files[fileId]?.runtime;
    if (!runtime?.executeActions) {
      throw new Error('Runtime executeActions is not available');
    }
    const trimmedMethodName = methodName.trim();
    if (!trimmedMethodName) {
      throw new Error('Method name is required');
    }
    const methodAction: ActionChain = [
      {
        type: 'callMethod',
        name: trimmedMethodName,
        ...(params !== undefined ? { params } : {}),
      },
    ];
    await runtime.executeActions(methodAction);
  },
  createActionDebugController: (fileId) => {
    const valid = (generation?: unknown) => isDebugGenerationCurrent(fileId, generation);
    return {
      getGeneration: () => getDebugFileGeneration(fileId),
      isCancelled: (generation) => !valid(generation),
      beforeAction: (frame) =>
        valid(frame.executionGeneration) ? get().beforeActionControl(fileId, frame) : undefined,
      waitForResume: (frame) =>
        valid(frame.executionGeneration) ? get().waitForResume(fileId, frame) : undefined,
    };
  },
}));

registerDebugBudgetSource(() =>
  Object.entries(usePageDebugStore.getState().files).flatMap(([fileId, file]) => [
    {
      bytes: file.currentPauseFrame?.estimatedBytes ?? 0,
      timestamp: file.currentPauseFrame?.timestamp ?? 0,
      remove: () =>
        usePageDebugStore.setState((state) => {
          const current = state.files[fileId]!;
          return {
            files: {
              ...state.files,
              [fileId]: {
                ...current,
                currentPauseFrame: current.currentPauseFrame
                  ? {
                      ...current.currentPauseFrame,
                      estimatedBytes: 0,
                      contextSnapshot: { state: {}, computed: {}, ds: {} },
                    }
                  : null,
              },
            },
          };
        }),
    },
    ...file.trace.map((entry) => ({
      bytes: entry.estimatedBytes ?? 0,
      timestamp: entry.timestamp,
      remove: () =>
        usePageDebugStore.setState((state) => ({
          files: {
            ...state.files,
            [fileId]: {
              ...state.files[fileId]!,
              trace: state.files[fileId]!.trace.filter((item) => item.id !== entry.id),
            },
          },
        })),
    })),
    {
      bytes: file.runtimeSnapshot.estimatedBytes ?? 0,
      timestamp: file.runtimeSnapshot.updatedAt,
      remove: () =>
        usePageDebugStore.setState((state) => ({
          files: {
            ...state.files,
            [fileId]: { ...state.files[fileId]!, runtimeSnapshot: createEmptySnapshot() },
          },
        })),
    },
  ]),
);
usePageDebugStore.subscribe(enforceDebugBudget);
