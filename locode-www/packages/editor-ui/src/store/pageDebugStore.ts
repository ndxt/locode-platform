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
  state: Record<string, any>;
  computed: Record<string, any>;
  dataSources: Record<string, any>;
  updatedAt: number;
}

export interface PageDebugTraceEntry extends RuntimeActionDebugEvent {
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
  executeMethod: (fileId: string, methodName: string, params?: Record<string, any>) => Promise<void>;
  createActionDebugController: (fileId: string) => RuntimeActionDebugController;
}

const MAX_TRACE_ENTRIES = 500;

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

function safeCloneObject(input: unknown): Record<string, any> {
  if (input == null) {
    return {};
  }
  if (typeof input !== 'object') {
    return { value: input };
  }
  try {
    return JSON.parse(JSON.stringify(input)) as Record<string, any>;
  } catch (_error) {
    return { __unserializable: true };
  }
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
  clearTrace: (fileId) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          trace: [],
          seq: 0,
          currentActionKey: null,
          currentPauseFrame: null,
          runMode: 'idle',
          stepOverDepth: null,
          stepOverExecutionId: null,
          pendingResume: null,
          runtimeSnapshot: createEmptySnapshot(),
        },
      })),
    ),
  recordActionEvent: (fileId, event) =>
    set((state) =>
      withFileState(state, fileId, (current, nextFocusToken) => {
        const nextSeq = current.seq + 1;
        const entry: PageDebugTraceEntry = {
          ...event,
          id: `${event.executionId}:${event.actionPath}:${event.phase}:${nextSeq}`,
          seq: nextSeq,
        };
        const nextTrace =
          current.trace.length >= MAX_TRACE_ENTRIES
            ? [...current.trace.slice(current.trace.length - MAX_TRACE_ENTRIES + 1), entry]
            : [...current.trace, entry];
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
    ),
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
          currentPauseFrame: frame,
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
  unbindRuntime: (fileId) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          runtime: null,
        },
      })),
    ),
  updateRuntimeSnapshot: (fileId, snapshot) =>
    set((state) =>
      withFileState(state, fileId, (current) => ({
        nextFile: {
          ...current,
          runtimeSnapshot: {
            state: safeCloneObject(snapshot.state),
            computed: safeCloneObject(snapshot.computed),
            dataSources: safeCloneObject(snapshot.dataSources),
            updatedAt: Date.now(),
          },
        },
      })),
    ),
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
    const methodAction: ActionChain = [{
      type: 'callMethod',
      name: trimmedMethodName,
      ...(params !== undefined ? { params } : {}),
    }];
    await runtime.executeActions(methodAction);
  },
  createActionDebugController: (fileId) => ({
    beforeAction: (frame) => get().beforeActionControl(fileId, frame),
    waitForResume: (frame) => get().waitForResume(fileId, frame),
  }),
}));
