import dayjs from 'dayjs';
import { createAssistantPageInstance } from './assistant-page';
import type { ActionChain, ExpressionContext, MethodDef, PageSchema } from '@shenbi/schema';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { PageRuntime } from '../types/contracts';
import {
  executeActions,
  resolveValue,
  disposeActionTimers,
  activateActionTimers,
  type ExecutorOptions,
} from './action-executor';
import { useComputed } from './computed';
import { useDataSources } from './datasource';
import { createMethodContext, isObject, toExpressionDataSources } from './shared';
import { usePageState } from './state';
import { useSyncToUrl } from './sync-url';
import { useWatchers } from './watcher';
import { exportTableExcel } from './table-excel';
import { buildMonthlyMatrix } from './monthly-matrix';
import { normalizeQueryFilters } from './query-utils';
import type { RuntimeDebugEvent } from './debug-events';
import type { RuntimeActionExecutionOptions, RuntimeActionScope } from './action-debug';

interface DataSourceRuntimeState {
  data: any;
  loading: boolean;
  error: any;
}

type RuntimeAdapters = Omit<
  Partial<ExecutorOptions>,
  'methods' | 'dataSources' | 'refs' | 'consoleLogs'
>;
type RuntimeContextExtras = Pick<ExpressionContext, 'app' | 'params' | 'computed' | 'refs'>;

export interface UsePageRuntimeOptions extends RuntimeAdapters {
  applicationId?: string | undefined;
  /** Only the root page supplies the workspace title and refresh entry point. */
  workspaceRoot?: boolean;
  workspaceActive?: boolean;
  /** Fresh assistant-owned navigation executes its authorized action in place of normal entry callbacks. */
  assistantEntry?: boolean;
  params?: Record<string, any>;
  onEmit?: (event: string, data?: any) => void | Promise<void>;
  /**
   * Mobile route cache visibility. Undefined means the host is not using route keep-alive.
   */
  active?: boolean;
  routeResult?: any;
  routeResultVersion?: number;
  onRouteResultConsumed?: (version: number) => void;
  /** Observe the actual rejected lifecycle; hosts must retain the error, never retry it. */
  onLifecycleError?: (error: unknown, lifecycle: RuntimeLifecycleName) => void;
}

type RuntimeLifecycleName = 'onLoad' | 'onMount' | 'onShow' | 'onRefresh' | 'onUnmount';

function readDialogPayloads(state: Record<string, any>): Record<string, any> {
  const payloads = state.__dialogPayloads;
  return isObject(payloads) ? payloads : {};
}

function readPageParams(page: PageSchema): Record<string, any> {
  return isObject(page.params) ? page.params : {};
}

function isLifecycleEnabled(page: PageSchema, id: RuntimeLifecycleName): boolean {
  return page.lifecycleMeta?.[id]?.enabled !== false;
}

function mergeRuntimeParams(page: PageSchema, options: UsePageRuntimeOptions): Record<string, any> {
  return {
    ...readPageParams(page),
    ...(options.params ?? {}),
  };
}

function normalizeMethodInvokeParams(
  method: MethodDef | undefined,
  args: any[],
): Record<string, any> {
  if (args.length === 0) {
    return {};
  }

  if (args.length === 1 && isObject(args[0])) {
    return args[0];
  }

  const paramNames = method?.params ?? [];
  if (paramNames.length > 0) {
    const output: Record<string, any> = {};
    paramNames.forEach((name, index) => {
      output[name] = args[index];
    });
    return output;
  }

  return args.length === 1 ? { event: args[0] } : { args };
}

export function usePageRuntime(page: PageSchema, options: UsePageRuntimeOptions = {}): PageRuntime {
  const { state, dispatch } = usePageState(page);
  const app = useMemo(
    () =>
      options.applicationId ? Object.freeze({ applicationId: options.applicationId }) : undefined,
    [options.applicationId],
  );
  const appRef = useRef(app);
  appRef.current = app;
  const computed = useComputed(page.computed, state, app);

  const pageRef = useRef(page);
  const mountedPageRef = useRef(page);
  const paramsRef = useRef<Record<string, any>>(mergeRuntimeParams(page, options));
  const adaptersRef = useRef<RuntimeAdapters>(options);
  const lifecycleErrorRef = useRef(options.onLifecycleError);
  lifecycleErrorRef.current = options.onLifecycleError;
  const stateRef = useRef<Record<string, any>>(state);
  const computedRef = useRef<Record<string, any>>(computed);
  const refsRef = useRef<Record<string, any>>({});
  const assistant = useMemo(
    () => createAssistantPageInstance(page, (id) => refsRef.current[id], dispatch),
    [page, dispatch],
  );
  const controlledEntry = useRef(Boolean(options.assistantEntry));
  useEffect(() => {
    assistant?.activate();
    return () => assistant?.dispose();
  }, [assistant]);
  const dsStateRef = useRef<Record<string, DataSourceRuntimeState>>({});
  useEffect(() => {
    activateActionTimers(refsRef.current);
    return () => disposeActionTimers(refsRef.current);
  }, []);
  const invokeMethodRef = useRef<
    (name: string, args: any[], executionOptions?: RuntimeActionExecutionOptions) => Promise<void>
  >(async (name) => {
    throw new Error(`Method "${name}" not found`);
  });

  pageRef.current = page;
  paramsRef.current = mergeRuntimeParams(page, options);
  adaptersRef.current = options;
  stateRef.current = state;
  computedRef.current = computed;

  const getMethodExpressionContext = useCallback(
    (
      executionOptions?: RuntimeActionExecutionOptions,
    ): Record<string, (...args: any[]) => Promise<void>> => {
      const methods = pageRef.current.methods ?? {};
      return Object.keys(methods).reduce<Record<string, (...args: any[]) => Promise<void>>>(
        (output, name) => {
          output[name] = (...args: any[]) => invokeMethodRef.current(name, args, executionOptions);
          return output;
        },
        {},
      );
    },
    [],
  );

  const getContext = useCallback(
    (
      extra?: Partial<ExpressionContext>,
      executionOptions?: RuntimeActionExecutionOptions,
    ): ExpressionContext => ({
      ...getMethodExpressionContext(executionOptions),
      state: stateRef.current,
      params: paramsRef.current,
      computed: computedRef.current,
      ds: toExpressionDataSources(dsStateRef.current),
      refs: refsRef.current,
      utils: { dayjs, exportTableExcel, buildMonthlyMatrix, normalizeQueryFilters },
      ...extra,
      ...(appRef.current ? { app: appRef.current } : {}),
    }),
    [getMethodExpressionContext],
  );

  const getDataSourceRuntimeContext = useCallback(
    (): RuntimeContextExtras => ({
      ...(appRef.current ? { app: appRef.current } : {}),
      params: paramsRef.current,
      computed: computedRef.current,
      refs: refsRef.current,
    }),
    [],
  );

  const runActionChain = useCallback(
    (
      actions: ActionChain,
      extra?: Record<string, any>,
      eventData?: any,
      actionScope: RuntimeActionScope = { kind: 'event', id: 'event:runtime' },
      executionOptions?: RuntimeActionExecutionOptions,
    ) => {
      const contextExtra = eventData === undefined ? extra : { ...(extra ?? {}), event: eventData };

      const done = assistant?.beginManualOperation();
      return executeActions(
        actions,
        getContext(contextExtra, {
          accessScope: executionOptions?.accessScope ?? 'operation',
          accessScopeExplicit:
            executionOptions?.accessScopeExplicit ??
            adaptersRef.current.accessScopeExplicit ??
            false,
        }),
        dispatch,
        {
          methods: pageRef.current.methods ?? {},
          dataSources: pageRef.current.dataSources ?? {},
          refs: refsRef.current,
          ...(options.onEmit ? { onEmit: options.onEmit } : {}),
          ...adaptersRef.current,
          consoleLogs: pageRef.current.debug?.consoleLogs,
        },
        {
          scope: actionScope,
          accessScope: executionOptions?.accessScope ?? 'operation',
          accessScopeExplicit:
            executionOptions?.accessScopeExplicit ??
            adaptersRef.current.accessScopeExplicit ??
            false,
          ...(executionOptions?.executionId !== undefined
            ? { executionId: executionOptions.executionId }
            : {}),
          ...(executionOptions?.pathPrefix !== undefined
            ? { pathPrefix: executionOptions.pathPrefix }
            : {}),
          ...(executionOptions?.depth !== undefined ? { depth: executionOptions.depth } : {}),
        },
      ).finally(done);
    },
    [assistant, dispatch, getContext],
  );

  const invokeMethod = useCallback(
    async (name: string, args: any[], executionOptions?: RuntimeActionExecutionOptions) => {
      const method = pageRef.current.methods?.[name];
      if (!method) {
        throw new Error(`Method "${name}" not found`);
      }

      const resolvedParams = normalizeMethodInvokeParams(method, args);
      const methodCtx = createMethodContext(
        getContext(undefined, executionOptions),
        resolvedParams,
      );

      const done = assistant?.beginManualOperation();
      await executeActions(
        method.body,
        methodCtx,
        dispatch,
        {
          methods: pageRef.current.methods ?? {},
          dataSources: pageRef.current.dataSources ?? {},
          refs: refsRef.current,
          ...(options.onEmit ? { onEmit: options.onEmit } : {}),
          ...adaptersRef.current,
          consoleLogs: pageRef.current.debug?.consoleLogs,
        },
        {
          accessScope: executionOptions?.accessScope ?? 'operation',
          accessScopeExplicit:
            executionOptions?.accessScopeExplicit ??
            adaptersRef.current.accessScopeExplicit ??
            false,
          scope: {
            kind: 'method',
            id: `method:${name}`,
            label: name,
          },
        },
      ).finally(done);
    },
    [assistant, dispatch, getContext],
  );

  invokeMethodRef.current = invokeMethod;

  const executeWithExtra = useCallback(
    (
      actions: ActionChain,
      extra?: Record<string, any>,
      scope?: RuntimeActionScope,
      executionOptions?: RuntimeActionExecutionOptions,
    ) =>
      runActionChain(
        actions,
        extra,
        undefined,
        scope ?? { kind: 'event', id: 'event:runtime' },
        executionOptions,
      ),
    [runActionChain],
  );

  const handleRuntimeDebugEvent = useCallback((event: RuntimeDebugEvent) => {
    adaptersRef.current.onDebugEvent?.(event);
  }, []);

  const executeDataSourceActions = useCallback(
    (actions: ActionChain, extra?: Record<string, unknown>) =>
      runActionChain(
        actions,
        extra,
        undefined,
        { kind: 'datasource', id: `datasource:${String(extra?.dataSource ?? 'runtime')}` },
        {
          accessScope: adaptersRef.current.accessScope ?? 'page',
          accessScopeExplicit: adaptersRef.current.accessScopeExplicit ?? false,
        },
      ),
    [runActionChain],
  );

  const dsState = useDataSources(
    page.dataSources,
    state,
    executeDataSourceActions,
    getDataSourceRuntimeContext,
    {
      accessScope: options.accessScope ?? 'page',
      ...(adaptersRef.current.fetcher ? { fetcher: adaptersRef.current.fetcher } : {}),
      onDebugEvent: handleRuntimeDebugEvent,
    },
  );
  dsStateRef.current = dsState as Record<string, DataSourceRuntimeState>;

  useWatchers(page.watchers, state, executeWithExtra, {
    ...(adaptersRef.current.onActionDebugEvent
      ? { onActionDebugEvent: adaptersRef.current.onActionDebugEvent }
      : {}),
    getContext,
  });
  useSyncToUrl(page.syncToUrl, state, dispatch, options.router);

  const workspaceOwner = useRef({});
  const workspace = options.workspace;
  useEffect(() => {
    if (!workspace) return;
    workspace.setDirty(
      workspaceOwner.current,
      Boolean(resolveValue(page.workspace?.dirty, getContext())),
    );
    if (options.workspaceRoot && page.workspace?.title !== undefined) {
      const title = resolveValue(page.workspace.title, getContext());
      workspace.setTitle(title == null ? undefined : String(title));
    }
  }, [
    workspace,
    page.workspace,
    state,
    computed,
    getContext,
    options.workspaceRoot,
    options.params,
  ]);
  useEffect(
    () => () => {
      workspace?.setDirty(workspaceOwner.current, false);
    },
    [workspace],
  );
  useEffect(() => {
    if (
      !workspace ||
      !options.workspaceRoot ||
      !page.lifecycle?.onRefresh ||
      page.lifecycleMeta?.onRefresh?.enabled === false
    )
      return;
    return workspace.registerRefresh(() =>
      runActionChain(
        pageRef.current.lifecycle?.onRefresh ?? [],
        { source: 'workspace-refresh' },
        undefined,
        { kind: 'lifecycle', id: 'onRefresh' },
      ),
    );
  }, [
    workspace,
    options.workspaceRoot,
    page.lifecycle?.onRefresh,
    page.lifecycleMeta?.onRefresh?.enabled,
    runActionChain,
  ]);

  const hasRunLifecycleRef = useRef(false);
  const previousActiveRef = useRef<boolean | undefined>(options.active);
  const consumedRouteResultVersionRef = useRef<number | undefined>(undefined);

  const executeLifecycle = useCallback(
    (
      lifecyclePage: PageSchema,
      actions: ActionChain,
      id: RuntimeLifecycleName,
      extra?: Partial<ExpressionContext>,
    ) => {
      const done = assistant?.beginManualOperation();
      return executeActions(
        actions,
        getContext(extra, {
          accessScope:
            id === 'onUnmount' ? 'operation' : (adaptersRef.current.accessScope ?? 'page'),
          accessScopeExplicit: adaptersRef.current.accessScopeExplicit ?? false,
        }),
        dispatch,
        {
          methods: lifecyclePage.methods ?? {},
          dataSources: lifecyclePage.dataSources ?? {},
          // Unmount cleanup is an explicit final execution scope, separate from cancelled work.
          refs: id === 'onUnmount' ? { ...refsRef.current } : refsRef.current,
          ...adaptersRef.current,
          consoleLogs: lifecyclePage.debug?.consoleLogs,
        },
        {
          accessScope:
            id === 'onUnmount' ? 'operation' : (adaptersRef.current.accessScope ?? 'page'),
          accessScopeExplicit: adaptersRef.current.accessScopeExplicit ?? false,
          scope: {
            kind: 'lifecycle',
            id: `lifecycle:${id}`,
            label: id,
          },
        },
      )
        .catch((error: unknown) => {
          // Lifecycle callbacks are launched without an awaiting caller. Keep failures observable.
          console.error(`[shenbi] ${id} lifecycle failed`, error);
          try {
            lifecycleErrorRef.current?.(error, id);
          } catch (observerError) {
            console.error('[shenbi] lifecycle error observer failed', observerError);
          }
        })
        .finally(done);
    },
    [assistant, dispatch, getContext],
  );

  useEffect(() => {
    // React 18 StrictMode re-mounts in dev — guard against double execution.
    if (hasRunLifecycleRef.current) return undefined;
    hasRunLifecycleRef.current = true;

    const mountedPage = mountedPageRef.current;

    // 业务约束：生命周期 onLoad/onMount 只在首次挂载触发一次。
    if (
      !controlledEntry.current &&
      isLifecycleEnabled(mountedPage, 'onLoad') &&
      mountedPage.lifecycle?.onLoad
    ) {
      void executeLifecycle(mountedPage, mountedPage.lifecycle.onLoad, 'onLoad');
    }
    if (
      !controlledEntry.current &&
      isLifecycleEnabled(mountedPage, 'onMount') &&
      mountedPage.lifecycle?.onMount
    ) {
      void executeLifecycle(mountedPage, mountedPage.lifecycle.onMount, 'onMount');
    }
    return () => {
      if (
        !controlledEntry.current &&
        isLifecycleEnabled(mountedPage, 'onUnmount') &&
        mountedPage.lifecycle?.onUnmount
      ) {
        void executeLifecycle(mountedPage, mountedPage.lifecycle.onUnmount, 'onUnmount');
      }
    };
  }, [executeLifecycle]);

  useEffect(() => {
    const active = options.active;
    const previousActive = previousActiveRef.current;
    previousActiveRef.current = active;

    const routeResultVersion = options.routeResultVersion;
    const hasNewRouteResult =
      routeResultVersion !== undefined &&
      routeResultVersion !== consumedRouteResultVersionRef.current;
    const becameActive = active === true && previousActive === false;

    if (active !== true || (!becameActive && !hasNewRouteResult)) {
      return;
    }

    const currentPage = pageRef.current;
    const routeResult = options.routeResult;
    const event = {
      type: 'show',
      source: 'mobile-route-cache',
      result: routeResult,
    };

    if (
      !controlledEntry.current &&
      isLifecycleEnabled(currentPage, 'onShow') &&
      currentPage.lifecycle?.onShow
    ) {
      void executeLifecycle(currentPage, currentPage.lifecycle.onShow, 'onShow', {
        event,
        routeResult,
      });
    }

    if (routeResultVersion !== undefined) {
      consumedRouteResultVersionRef.current = routeResultVersion;
      options.onRouteResultConsumed?.(routeResultVersion);
    }
  }, [
    executeLifecycle,
    options.active,
    options.routeResult,
    options.routeResultVersion,
    options.onRouteResultConsumed,
  ]);

  const dialogPayloads = useMemo(() => readDialogPayloads(state), [state]);

  return useMemo(
    () => ({
      ...(assistant
        ? { assistantPage: assistant.instance, onAssistantFormEdit: assistant.formEdited }
        : {}),
      applicationId: options.applicationId,
      ...(options.fetcher ? { fetcher: options.fetcher } : {}),
      ...(options.workspace ? { workspace: options.workspace } : {}),
      ...(options.workspaceActive !== undefined
        ? { workspaceActive: options.workspaceActive }
        : {}),
      state,
      dispatch,
      executeActions: (actions: ActionChain, eventData?: any, extraContext?: Record<string, any>) =>
        runActionChain(actions, extraContext, eventData),
      getContext,
      computed,
      dataSources: dsState,
      dialogPayloads,
      registerRef(id: string, ref: any) {
        if (ref == null) {
          delete refsRef.current[id];
          return;
        }
        refsRef.current[id] = ref;
      },
    }),
    [
      computed,
      dialogPayloads,
      assistant,
      dispatch,
      dsState,
      getContext,
      options.fetcher,
      options.applicationId,
      options.workspace,
      options.workspaceActive,
      runActionChain,
      state,
    ],
  );
}
