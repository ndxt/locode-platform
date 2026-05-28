import type { ActionChain, PageSchema } from '@shenbi/schema';
import { useEffect, useRef } from 'react';
import { clearTimerRecord, getStatePathValue, safeJsonSnapshot } from './shared';
import {
  createRuntimeActionContextSnapshot,
  type RuntimeActionDebugEventHandler,
  type RuntimeActionExecutionOptions,
  type RuntimeActionScope,
} from './action-debug';
import type { ExpressionContext } from '@shenbi/schema';

const WATCHER_LOOP_THRESHOLD = 20;
const WATCHER_LOOP_WINDOW_MS = 1000;
type WatcherItem = NonNullable<PageSchema['watchers']>[number];
type RuntimeRecord = Record<string, unknown>;

function readWatchPathValue(state: RuntimeRecord, params: RuntimeRecord, path: string): unknown {
  const trimmedPath = path.trim();
  if (trimmedPath.startsWith('params.')) {
    return getStatePathValue(params, trimmedPath.slice('params.'.length));
  }
  if (trimmedPath.startsWith('state.')) {
    return getStatePathValue(state, trimmedPath.slice('state.'.length));
  }
  return getStatePathValue(state, trimmedPath);
}

function readWatchValue(
  state: RuntimeRecord,
  params: RuntimeRecord,
  watch: string | string[],
): unknown {
  if (Array.isArray(watch)) {
    return watch.map((path) => readWatchPathValue(state, params, path));
  }
  return readWatchPathValue(state, params, watch);
}

function normalizeWatchPathInput(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function hasChanged(nextValue: unknown, prevValue: unknown): boolean {
  if (Array.isArray(nextValue) && Array.isArray(prevValue)) {
    if (nextValue.length !== prevValue.length) {
      return true;
    }
    for (let i = 0; i < nextValue.length; i += 1) {
      if (!Object.is(nextValue[i], prevValue[i])) {
        return true;
      }
    }
    return false;
  }
  return !Object.is(nextValue, prevValue);
}

function normalizeWatchPath(watcher: WatcherItem): string | string[] | null {
  if (!watcher) {
    return null;
  }
  if (Array.isArray(watcher.watch)) {
    const normalized = watcher.watch.map((path) => normalizeWatchPathInput(path)).filter(Boolean);
    return normalized.length > 0 ? normalized : null;
  }
  if (typeof watcher.watch === 'string') {
    const normalized = normalizeWatchPathInput(watcher.watch);
    return normalized || null;
  }
  if (watcher.sourcePath && watcher.sourcePath.trim()) {
    return normalizeWatchPathInput(watcher.sourcePath);
  }
  return null;
}

function normalizeHandlerActions(watcher: WatcherItem): ActionChain {
  if (!watcher) {
    return [];
  }
  if (watcher.methodName && watcher.methodName.trim()) {
    return [{ type: 'callMethod', name: watcher.methodName.trim() }];
  }
  return Array.isArray(watcher.handler) ? watcher.handler : [];
}

function isWatcherEnabled(watcher: WatcherItem): boolean {
  return watcher?.enabled !== false;
}

function normalizeWatcherList(watchers: PageSchema['watchers']): WatcherItem[] {
  return Array.isArray(watchers) ? watchers : [];
}

export function useWatchers(
  watchers: PageSchema['watchers'],
  state: RuntimeRecord,
  executeActions: (
    actions: ActionChain,
    extra?: RuntimeRecord,
    scope?: RuntimeActionScope,
    options?: RuntimeActionExecutionOptions,
  ) => Promise<void>,
  options?: {
    onActionDebugEvent?: RuntimeActionDebugEventHandler;
    getContext?: () => ExpressionContext;
  },
): void {
  const initializedRef = useRef<boolean>(false);
  const prevValuesRef = useRef<Record<number, unknown>>({});
  const hasPrevValueRef = useRef<Record<number, boolean>>({});
  const prevDeepSnapshotRef = useRef<Record<number, string>>({});
  const debounceTimerRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({});
  const throttleLastRunRef = useRef<Record<number, number>>({});
  const loopCounterRef = useRef<Record<number, { count: number; startedAt: number }>>({});

  useEffect(() => {
    const watcherList = normalizeWatcherList(watchers);
    const activeIndexes = new Set<number>();

    watcherList.forEach((watcher, index) => {
      try {
        if (!isWatcherEnabled(watcher)) {
          return;
        }
        activeIndexes.add(index);
        const watchPath = normalizeWatchPath(watcher);
        if (!watchPath) {
          return;
        }
        const actions = normalizeHandlerActions(watcher);
        if (actions.length === 0) {
          return;
        }

        const runtimeParams = options?.getContext?.()?.params ?? {};
        const newValue = readWatchValue(state, runtimeParams, watchPath);
        const oldValue = prevValuesRef.current[index];
        const hasPrevValue = hasPrevValueRef.current[index] === true;
        const deepSnapshot = watcher.deep ? safeJsonSnapshot(newValue) : '';
        const oldDeepSnapshot = prevDeepSnapshotRef.current[index];

        let shouldRun = false;
        if (!initializedRef.current && watcher.immediate) {
          shouldRun = true;
        } else if (watcher.deep) {
          shouldRun = initializedRef.current && deepSnapshot !== oldDeepSnapshot;
        } else if (hasPrevValue) {
          shouldRun = hasChanged(newValue, oldValue);
        }

        const watcherId = watcher.id?.trim() || String(index);
        const watcherScope: RuntimeActionScope = {
          kind: 'watcher',
          id: `watcher:${watcherId}`,
          label: typeof watchPath === 'string' ? watchPath : watchPath.join(', '),
        };
        const run = async () => {
          const loopState = loopCounterRef.current[index];
          const now = Date.now();
          const nextLoop =
            !loopState || now - loopState.startedAt > WATCHER_LOOP_WINDOW_MS
              ? { count: 1, startedAt: now }
              : { count: loopState.count + 1, startedAt: loopState.startedAt };
          loopCounterRef.current[index] = nextLoop;

          const frameContext = options?.getContext?.();
          const emitDebug = options?.onActionDebugEvent;
          const watcherActionPath = 'trigger';
          const watcherActionKey = `${watcherScope.id}@${watcherActionPath}`;

          if (nextLoop.count > WATCHER_LOOP_THRESHOLD) {
            const loopError = new Error(
              `Watcher "${watcherId}" exceeded ${WATCHER_LOOP_THRESHOLD} triggers in ${WATCHER_LOOP_WINDOW_MS}ms; execution blocked to prevent infinite loop.`,
            );
            if (emitDebug && frameContext) {
              const snapshot = createRuntimeActionContextSnapshot(frameContext);
              emitDebug({
                executionId: `watcher:${watcherId}:loop:${now}`,
                scope: watcherScope,
                actionType: 'watcher:blocked(loop)',
                actionPath: watcherActionPath,
                actionKey: watcherActionKey,
                depth: 0,
                timestamp: now,
                contextSnapshot: snapshot,
                phase: 'error',
                error: loopError.message,
              });
            }
            return;
          }

          const executionId = `watcher:${watcherId}:${now}`;
          const actionStartedAt = Date.now();
          if (emitDebug && frameContext) {
            const snapshot = createRuntimeActionContextSnapshot(frameContext);
            emitDebug({
              executionId,
              scope: watcherScope,
              actionType: 'watcher:triggered',
              actionPath: watcherActionPath,
              actionKey: watcherActionKey,
              depth: 0,
              timestamp: actionStartedAt,
              contextSnapshot: snapshot,
              phase: 'before',
            });
          }

          try {
            await executeActions(
              actions,
              {
                watchPath,
                watchId: watcherId,
                watch: {
                  newValue,
                  oldValue,
                },
              },
              watcherScope,
              { executionId },
            );
            if (emitDebug && frameContext) {
              const snapshot = createRuntimeActionContextSnapshot(
                options?.getContext?.() ?? frameContext,
              );
              emitDebug({
                executionId,
                scope: watcherScope,
                actionType: 'watcher:triggered',
                actionPath: watcherActionPath,
                actionKey: watcherActionKey,
                depth: 0,
                timestamp: Date.now(),
                duration: Date.now() - actionStartedAt,
                contextSnapshot: snapshot,
                phase: 'after',
              });
            }
          } catch (error) {
            if (emitDebug && options?.getContext) {
              const snapshot = createRuntimeActionContextSnapshot(options.getContext());
              emitDebug({
                executionId,
                scope: watcherScope,
                actionType: 'watcher:triggered',
                actionPath: watcherActionPath,
                actionKey: watcherActionKey,
                depth: 0,
                timestamp: Date.now(),
                duration: Date.now() - actionStartedAt,
                contextSnapshot: snapshot,
                phase: 'error',
                error,
              });
            }
          }
        };

        if (shouldRun) {
          if (watcher.debounce && watcher.debounce > 0) {
            const existing = debounceTimerRef.current[index];
            if (existing) {
              clearTimeout(existing);
            }
            debounceTimerRef.current[index] = setTimeout(() => {
              void run();
            }, watcher.debounce);
          } else if (watcher.throttle && watcher.throttle > 0) {
            const now = Date.now();
            const last = throttleLastRunRef.current[index] ?? 0;
            if (now - last >= watcher.throttle) {
              throttleLastRunRef.current[index] = now;
              void run();
            }
          } else {
            void run();
          }
        }

        prevValuesRef.current[index] = newValue;
        hasPrevValueRef.current[index] = true;
        if (watcher.deep) {
          prevDeepSnapshotRef.current[index] = deepSnapshot;
        }
      } catch (error) {
        if (options?.onActionDebugEvent && options.getContext) {
          const frameContext = options.getContext();
          options.onActionDebugEvent({
            executionId: `watcher:invalid:${index}:${Date.now()}`,
            scope: { kind: 'watcher', id: `watcher:${index}`, label: 'invalid watcher' },
            actionType: 'watcher:invalid',
            actionPath: 'normalize',
            actionKey: `watcher:${index}@normalize`,
            depth: 0,
            timestamp: Date.now(),
            contextSnapshot: createRuntimeActionContextSnapshot(frameContext),
            phase: 'error',
            error,
          });
        }
      }
    });

    for (const key of Object.keys(prevValuesRef.current)) {
      const index = Number(key);
      if (!activeIndexes.has(index)) {
        delete prevValuesRef.current[index];
        delete hasPrevValueRef.current[index];
        delete prevDeepSnapshotRef.current[index];
        const timer = debounceTimerRef.current[index];
        if (timer) {
          clearTimeout(timer);
          delete debounceTimerRef.current[index];
        }
        delete throttleLastRunRef.current[index];
        delete loopCounterRef.current[index];
      }
    }

    initializedRef.current = true;
  }, [watchers, state, executeActions, options]);

  useEffect(() => {
    return () => {
      clearTimerRecord(debounceTimerRef.current);
    };
  }, []);
}
