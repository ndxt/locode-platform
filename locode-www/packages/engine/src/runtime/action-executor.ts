import { isRuntimeNavigationCancelled } from './navigation-cancelled';
import { captureDebugValue } from './debug-capture';
import {
  isRuntimeAccessHandledError,
  type RuntimeAccessScope,
  type RuntimeFetcher,
  type RuntimeRequestInit,
} from './access-error';
/* eslint-disable @typescript-eslint/no-explicit-any */

import type {
  Action,
  ActionChain,
  CallModuleMethodAction,
  ExpressionContext,
  GatewayHttpMethod,
  PageDebugConsoleLogsDef,
} from '@shenbi/schema';
import type { DataSourceDef, MethodDef, PropValue } from '@shenbi/schema';
import type {
  GatewayExecuteResult,
  NestedModuleInvoker,
  RuntimeRouterAdapter,
  StateAction,
} from '../types/contracts';
import { compileExpression, compileJSFunction, isExpression } from '../compiler/expression';
import { appendQuery, isObject } from './shared';
import { createGatewayRuntime } from '../gateway/gateway-runtime';
import type { GatewayDocument, GatewayLogEntry, GatewayRequest } from '../gateway/types';
import {
  createRuntimeActionContextSnapshot,
  createRuntimeActionExecutionId,
  type RuntimeActionDebugController,
  type RuntimeActionDebugEvent,
  type RuntimeActionDebugEventHandler,
  type RuntimeActionExecutionOptions,
  type RuntimeActionFrame,
  type RuntimeActionMeta,
  type RuntimeActionScope,
} from './action-debug';
import {
  createRuntimeDebugRequestId,
  type RuntimeDebugEvent,
  type RuntimeDebugEventHandler,
} from './debug-events';

interface EventBusAdapter {
  emit: (event: string, payload?: any) => void;
}

interface MessageAdapter {
  info?: (content: any) => void;
  success?: (content: any) => void;
  warning?: (content: any) => void;
  error?: (content: any) => void;
  loading?: (content: any) => void;
}

interface NotificationAdapter {
  info?: (config: { message: any; description?: any }) => void;
  success?: (config: { message: any; description?: any }) => void;
  warning?: (config: { message: any; description?: any }) => void;
  error?: (config: { message: any; description?: any }) => void;
}

type ConfirmType = 'confirm' | 'info' | 'success' | 'warning' | 'error';

interface ConfirmAdapter {
  (config: {
    type: ConfirmType;
    centered?: boolean;
    title: any;
    content?: any;
    onOk?: () => Promise<void>;
    onCancel?: () => Promise<void>;
  }): void;
}

export interface ExecutorOptions {
  workspace?: import('@shenbi/schema').RuntimeWorkspaceAdapter | undefined;
  methods: Record<string, MethodDef>;
  dataSources: Record<string, DataSourceDef>;
  refs: Record<string, any>;
  router?: RuntimeRouterAdapter;
  eventBus?: EventBusAdapter;
  message?: MessageAdapter;
  notification?: NotificationAdapter;
  confirm?: ConfirmAdapter;
  fetcher?: RuntimeFetcher;
  /** Inherited by nested action execution, independently from debugger scope. */
  accessScope?: RuntimeAccessScope | undefined;
  accessScopeExplicit?: boolean | undefined;
  /** Load a Gateway document by file ID (for callGateway actions) */
  gatewayLoader?: ((fileId: string) => Promise<Record<string, unknown>>) | undefined;
  /** Execute a Gateway file remotely (for shell-backed callGateway debug/run actions) */
  gatewayExecutor?:
    | ((fileId: string, request: GatewayRequest) => Promise<GatewayExecuteResult>)
    | undefined;
  /** Download a Gateway file response as an authenticated object URL */
  gatewayDownloader?:
    | ((
        fileId: string,
        request: GatewayRequest & { filename?: string | undefined },
      ) => Promise<{ url: string; filename?: string | undefined; status?: number | undefined }>)
    | undefined;
  getPopupContainer?: () => HTMLElement;
  /** 子页面发出的自定义事件（用于 Model 组件通信） */
  onEmit?: (event: string, data?: any) => void | Promise<void>;
  /** 嵌套 Model 实例 → invokeMethod，用于 callModuleMethod */
  nestedModuleRegistry?: Map<string, NestedModuleInvoker>;
  onDebugEvent?: RuntimeDebugEventHandler;
  onActionDebugEvent?: RuntimeActionDebugEventHandler;
  actionDebugController?: RuntimeActionDebugController;
  consoleLogs?: PageDebugConsoleLogsDef | undefined;
}

const expressionCache = new Map<string, ReturnType<typeof compileExpression>>();
interface ActionTimerScope {
  debounce: Map<object, { timer: ReturnType<typeof setTimeout>; resolve: () => void }>;
  throttleTime: Map<object, number>;
  throttleTimer: Map<object, ReturnType<typeof setTimeout>>;
  pending: Set<() => void>;
  disposed: boolean;
}
const actionTimerScopes = new WeakMap<object, ActionTimerScope>();
function actionTimerScope(owner: object): ActionTimerScope {
  let scope = actionTimerScopes.get(owner);
  if (!scope) {
    scope = {
      debounce: new Map(),
      throttleTime: new Map(),
      throttleTimer: new Map(),
      pending: new Set(),
      disposed: false,
    };
    actionTimerScopes.set(owner, scope);
  }
  return scope;
}
export function disposeActionTimers(owner: object): void {
  const scope = actionTimerScopes.get(owner);
  if (!scope) return;
  scope.disposed = true;
  scope.debounce.forEach((item) => {
    clearTimeout(item.timer);
    item.resolve();
  });
  scope.throttleTimer.forEach(clearTimeout);
  scope.pending.forEach((resolve) => resolve());
  scope.debounce.clear();
  scope.throttleTimer.clear();
  scope.throttleTime.clear();
  scope.pending.clear();
}
export function activateActionTimers(owner: object): void {
  actionTimerScope(owner).disposed = false;
}
const DEFAULT_ACTION_SCOPE: RuntimeActionScope = {
  kind: 'unknown',
  id: 'root',
};

type JSFunctionLike = { type?: string; __type?: string; params?: string[]; body?: string };
type JSExpressionLike = { type?: string; __type?: string; value?: string };

function isJSExpressionObject(value: unknown): value is JSExpressionLike {
  return (
    isObject(value) &&
    (value.type === 'JSExpression' || value.__type === 'JSExpression') &&
    typeof value.value === 'string'
  );
}

function isJSFunctionObject(value: unknown): value is JSFunctionLike {
  return (
    isObject(value) &&
    (value.type === 'JSFunction' || value.__type === 'JSFunction') &&
    typeof value.body === 'string'
  );
}

function toArray<T>(value: T[] | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function getFetcher(options: ExecutorOptions): RuntimeFetcher {
  if (options.fetcher) {
    return options.fetcher;
  }
  if (typeof fetch === 'function') {
    return fetch;
  }
  throw new Error('Fetch API 不可用');
}

function triggerBrowserDownload(url: string, filename?: string | undefined): void {
  if (!url) {
    return;
  }
  if (typeof document !== 'undefined') {
    const link = document.createElement('a');
    link.href = url;
    if (filename) {
      link.download = filename;
    }
    link.style.display = 'none';
    document.body?.appendChild(link);
    link.click();
    link.remove();
  } else if (typeof window !== 'undefined') {
    window.open(url, '_blank');
  }

  if (
    url.startsWith('blob:') &&
    typeof URL !== 'undefined' &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    globalThis.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

function emitRuntimeDebugEvent(options: ExecutorOptions, event: RuntimeDebugEvent) {
  options.onDebugEvent?.(event);
}

function emitRuntimeActionDebugEvent(options: ExecutorOptions, event: RuntimeActionDebugEvent) {
  if (!options.actionDebugController?.isCancelled?.()) options.onActionDebugEvent?.(event);
}

function hasActionDebug(options: ExecutorOptions): boolean {
  return Boolean(options.onActionDebugEvent || options.actionDebugController);
}

function buildActionPath(pathPrefix: string | undefined, index: number): string {
  if (!pathPrefix) {
    return String(index);
  }
  return `${pathPrefix}.${index}`;
}

function buildActionKey(scope: RuntimeActionScope, actionPath: string): string {
  return `${scope.id}@${actionPath}`;
}

function truncateStr(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength)}…`;
}

function stringifyPropValue(value: unknown): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (isObject(value)) {
    const obj = value as Record<string, unknown>;
    if (obj.type === 'JSExpression' || obj.__type === 'JSExpression') {
      return String(obj.value ?? '');
    }
  }
  try {
    return truncateStr(JSON.stringify(value), 40);
  } catch {
    return '...';
  }
}

function formatValueSummary(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return `"${truncateStr(value, 60)}"`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (typeof value === 'bigint' || typeof value === 'symbol') return String(value);
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (value instanceof Error) return `Error(${value.message})`;
  if (isObject(value)) return `Object(${Object.keys(value).length})`;
  return truncateStr(String(value), 60);
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (isObject(error) && typeof error.message === 'string') return error.message;
  return String(error ?? '');
}

function summarizeResponseValue(value: unknown, status?: number): string {
  const parts: string[] = [];
  if (status !== undefined) {
    parts.push(`status: ${status}`);
  }

  if (isObject(value)) {
    const record = value as Record<string, unknown>;
    const preferredKeys = [
      'code',
      'status',
      'message',
      'objList',
      'data',
      'pageDesc',
      'totalRows',
      'rowCount',
      'rows',
      'list',
      'items',
    ];
    const usedKeys = new Set<string>();
    for (const key of preferredKeys) {
      if (key in record && !usedKeys.has(key)) {
        parts.push(`${key}: ${formatValueSummary(record[key])}`);
        usedKeys.add(key);
      }
      if (parts.length >= 5) {
        break;
      }
    }
    if (parts.length < 2) {
      for (const key of Object.keys(record)) {
        if (usedKeys.has(key)) {
          continue;
        }
        parts.push(`${key}: ${formatValueSummary(record[key])}`);
        if (parts.length >= 5) {
          break;
        }
      }
    }
  } else if (value !== undefined) {
    parts.push(formatValueSummary(value));
  }

  return parts.join(', ');
}

function safeCloneForConsole(value: unknown): unknown {
  return captureDebugValue(value).value;
}

function createActionConsoleContext(ctx: ExpressionContext): Record<string, unknown> {
  const reservedKeys = new Set(['state', 'params', 'computed', 'ds', 'refs', 'utils']);
  const variables: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(ctx as Record<string, unknown>)) {
    if (reservedKeys.has(key) || typeof value === 'function' || value === undefined) {
      continue;
    }
    variables[key] = safeCloneForConsole(value);
  }

  return {
    params: safeCloneForConsole(ctx.params ?? {}),
    state: safeCloneForConsole(ctx.state ?? {}),
    computed: safeCloneForConsole(ctx.computed ?? {}),
    ds: safeCloneForConsole(ctx.ds ?? {}),
    refs: Object.keys(ctx.refs ?? {}),
    variables,
  };
}

interface ActionConsoleOutcome {
  summary: string;
  result?: unknown;
  error?: string | undefined;
  details?: Record<string, unknown> | undefined;
}

interface ActionConsoleSummary {
  phase: 'before' | 'after' | 'error';
  actionKey: string;
  type: string;
  summary: string;
  result?: unknown;
  duration?: number | undefined;
  error?: string | undefined;
}

function getActionTargetLabel(action: Action, frame: RuntimeActionFrame): string {
  switch (action.type) {
    case 'setState':
      return stringifyPropValue(action.key);
    case 'callGateway':
      return stringifyPropValue(action.gatewayFileId);
    case 'downloadGateway':
      return stringifyPropValue(action.gatewayFileId);
    case 'fetch':
      return action.datasource
        ? action.datasource
        : `${action.method ?? 'GET'} ${truncateStr(stringifyPropValue(action.url), 60)}`;
    case 'validate':
      return action.formRef;
    case 'callMethod':
      return action.name;
    case 'navigate':
      return action.back ? 'back' : stringifyPropValue(action.to);
    case 'message':
      return action.level ?? 'info';
    case 'confirm':
      return action.confirmType ?? 'confirm';
    default:
      return frame.actionMeta?.key ?? frame.actionMeta?.name ?? frame.actionMeta?.summary ?? '';
  }
}

function createPlannedActionSummary(action: Action, frame: RuntimeActionFrame): string {
  switch (action.type) {
    case 'setState':
      return `SET ${stringifyPropValue(action.key)} ← ${truncateStr(stringifyPropValue(action.value), 80)}`;
    case 'callGateway':
      return `CALL Gateway ${stringifyPropValue(action.gatewayFileId)}`;
    case 'downloadGateway':
      return `DOWNLOAD Gateway ${stringifyPropValue(action.gatewayFileId)}`;
    case 'fetch':
      return action.datasource
        ? `FETCH ${action.datasource}`
        : `FETCH ${action.method ?? 'GET'} ${truncateStr(stringifyPropValue(action.url), 80)}`;
    case 'validate':
      return `VALIDATE ${action.formRef}`;
    case 'callMethod':
      return `CALL method ${action.name}`;
    case 'navigate':
      return action.back
        ? 'NAVIGATE back'
        : `NAVIGATE ${truncateStr(stringifyPropValue(action.to), 80)}`;
    case 'message':
      return `MESSAGE ${action.level ?? 'info'} ${truncateStr(stringifyPropValue(action.content), 80)}`;
    case 'confirm':
      return `CONFIRM ${truncateStr(stringifyPropValue(action.title), 80)}`;
    default:
      return frame.actionMeta?.summary ?? `ACTION ${frame.actionType} @ ${frame.actionKey}`;
  }
}

function createActionConsoleSummary(
  phase: 'before' | 'after' | 'error',
  frame: RuntimeActionFrame,
  action: Action,
  timestamp: number,
  startedAt: number,
  outcome?: ActionConsoleOutcome | undefined,
  error?: unknown,
): ActionConsoleSummary {
  const summary: ActionConsoleSummary = {
    phase,
    actionKey: frame.actionKey,
    type: frame.actionType,
    summary:
      phase === 'error'
        ? `ERROR ${frame.actionType}${getActionTargetLabel(action, frame) ? ` ${getActionTargetLabel(action, frame)}` : ''} -> ${getErrorMessage(error)}`
        : (outcome?.summary ??
          (phase === 'before'
            ? createPlannedActionSummary(action, frame)
            : `DONE ${createPlannedActionSummary(action, frame)}`)),
  };

  if (outcome && 'result' in outcome) {
    summary.result = safeCloneForConsole(outcome.result);
  }
  if (phase !== 'before') {
    summary.duration = timestamp - startedAt;
  }
  if (error !== undefined) {
    summary.error = getErrorMessage(error);
  }
  return summary;
}

function createSetStateOutcome(action: Action, key: string, value: unknown): ActionConsoleOutcome {
  return {
    summary: `SET ${key} = ${formatValueSummary(value)}`,
    result: value,
    details: {
      key,
      expression: action.type === 'setState' ? stringifyPropValue(action.value) : undefined,
      valueSummary: formatValueSummary(value),
    },
  };
}

function createResponseOutcome(
  prefix: string,
  target: string,
  response: unknown,
  status?: number,
): ActionConsoleOutcome {
  const responseSummary = summarizeResponseValue(response, status);
  return {
    summary: responseSummary ? `${prefix} ${target} -> ${responseSummary}` : `${prefix} ${target}`,
    result: responseSummary || formatValueSummary(response),
    details: {
      target,
      ...(status !== undefined ? { status } : {}),
      responseSummary,
      response: safeCloneForConsole(response),
    },
  };
}

function createErrorOutcome(prefix: string, target: string, error: unknown): ActionConsoleOutcome {
  return {
    summary: `${prefix} ${target} -> ERROR ${getErrorMessage(error)}`,
    error: getErrorMessage(error),
    details: {
      target,
      error: safeCloneForConsole(error),
    },
  };
}

function emitActionConsoleLog(
  phase: 'before' | 'after' | 'error',
  frame: RuntimeActionFrame,
  action: Action,
  ctx: ExpressionContext,
  startedAt: number,
  error?: unknown,
  outcome?: ActionConsoleOutcome | undefined,
) {
  if (typeof console === 'undefined') {
    return;
  }

  const timestamp = Date.now();
  const summary = createActionConsoleSummary(
    phase,
    frame,
    action,
    timestamp,
    startedAt,
    outcome,
    error,
  );
  const payload = {
    phase,
    timestamp,
    ...(phase === 'before' ? {} : { duration: timestamp - startedAt }),
    summary,
    ...(outcome ? { outcome: safeCloneForConsole(outcome) } : {}),
    path: {
      scopeId: frame.scope.id,
      actionPath: frame.actionPath,
      actionKey: frame.actionKey,
    },
    scope: frame.scope,
    actionType: frame.actionType,
    actionMeta: frame.actionMeta,
    action: safeCloneForConsole(action),
    context: createActionConsoleContext(ctx),
    beforeSnapshot: frame.contextSnapshot,
    currentSnapshot: createRuntimeActionContextSnapshot(ctx),
    ...(error !== undefined ? { error: safeCloneForConsole(error) } : {}),
  };
  const label = `[locode:action] ${phase} ${frame.actionType}: ${summary.summary} (${frame.actionKey})`;
  const canGroup = typeof console.groupCollapsed === 'function';
  const writeSummary =
    typeof console.info === 'function'
      ? console.info.bind(console)
      : typeof console.log === 'function'
        ? console.log.bind(console)
        : undefined;
  const writeDetail =
    typeof console.debug === 'function'
      ? console.debug.bind(console)
      : typeof console.log === 'function'
        ? console.log.bind(console)
        : undefined;

  if (canGroup) {
    console.groupCollapsed(label);
  }
  writeSummary?.(summary);
  writeDetail?.('完整上下文', payload);
  if (canGroup && typeof console.groupEnd === 'function') {
    console.groupEnd();
  }
}

function normalizeGatewayHttpMethod(value: unknown): GatewayHttpMethod | undefined {
  const method = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE'
    ? method
    : undefined;
}

function extractActionMeta(action: Action): RuntimeActionMeta {
  switch (action.type) {
    case 'setState': {
      const keyStr = stringifyPropValue(action.key);
      const valueStr = truncateStr(stringifyPropValue(action.value), 30);
      return { key: keyStr, summary: `${keyStr} ← ${valueStr}` };
    }
    case 'callMethod':
      return { name: action.name, summary: `→ ${action.name}()` };
    case 'callModuleMethod': {
      const cmm = action as CallModuleMethodAction;
      const mid = typeof cmm.moduleNodeId === 'string' ? cmm.moduleNodeId.trim() : '';
      return {
        name: cmm.name,
        summary: mid ? `→ ${cmm.name}() @ ${mid}` : `→ ${cmm.name}()`,
      };
    }
    case 'fetch': {
      if (action.datasource) {
        return { datasource: action.datasource, summary: `fetch:${action.datasource}` };
      }
      const urlStr = truncateStr(stringifyPropValue(action.url), 40);
      return { url: urlStr, summary: `${action.method ?? 'GET'} ${urlStr}` };
    }
    case 'condition': {
      const cond = truncateStr(stringifyPropValue(action.if), 40);
      return { condition: cond, summary: `if (${cond})` };
    }
    case 'script':
      return { codePreview: truncateStr(action.code, 60), summary: truncateStr(action.code, 40) };
    case 'tryCatch':
      return {
        summary: `try { ${action.body.length} action${action.body.length > 1 ? 's' : ''} }`,
      };
    case 'throw':
      return { summary: `throw ${stringifyPropValue(action.message)}` };
    case 'loop': {
      const dataStr = truncateStr(stringifyPropValue(action.data), 30);
      return { summary: `loop(${dataStr})` };
    }
    case 'navigate':
      return {
        summary: action.back ? 'navigate.back()' : `navigate(${stringifyPropValue(action.to)})`,
      };
    case 'message':
      return { summary: `message.${action.level ?? 'info'}()` };
    case 'callGateway': {
      const method = normalizeGatewayHttpMethod(action.method) ?? 'GET';
      return { summary: `${method} callGateway(${stringifyPropValue(action.gatewayFileId)})` };
    }
    case 'downloadGateway': {
      const method = normalizeGatewayHttpMethod(action.method) ?? 'GET';
      return { summary: `${method} downloadGateway(${stringifyPropValue(action.gatewayFileId)})` };
    }
    default:
      return { summary: action.type };
  }
}

function createActionFrame(
  ctx: ExpressionContext,
  executionId: string,
  scope: RuntimeActionScope,
  action: Action,
  actionPath: string,
  depth: number,
): RuntimeActionFrame {
  return {
    executionId,
    scope,
    actionType: action.type,
    actionPath,
    actionKey: buildActionKey(scope, actionPath),
    depth,
    timestamp: Date.now(),
    contextSnapshot: createRuntimeActionContextSnapshot(ctx),
    actionMeta: extractActionMeta(action),
  };
}

function createNestedExecutionOptions(
  parent: RuntimeActionExecutionOptions,
  patch: Partial<RuntimeActionExecutionOptions>,
): RuntimeActionExecutionOptions {
  return {
    ...(parent.accessScope !== undefined ? { accessScope: parent.accessScope } : {}),
    ...(parent.accessScopeExplicit !== undefined
      ? { accessScopeExplicit: parent.accessScopeExplicit }
      : {}),
    ...(parent.executionId !== undefined ? { executionId: parent.executionId } : {}),
    ...(parent.scope !== undefined ? { scope: parent.scope } : {}),
    ...(parent.pathPrefix !== undefined ? { pathPrefix: parent.pathPrefix } : {}),
    ...(parent.depth !== undefined ? { depth: parent.depth } : {}),
    ...patch,
  };
}

function getCompiledExpression(raw: string) {
  const cached = expressionCache.get(raw);
  if (cached) {
    return cached;
  }
  const compiled = compileExpression(raw);
  expressionCache.set(raw, compiled);
  return compiled;
}

export function resolveValue(value: PropValue | unknown, ctx: ExpressionContext): any {
  if (value == null) {
    return value;
  }

  if (typeof value === 'string') {
    if (isExpression(value)) {
      return getCompiledExpression(value).fn(ctx);
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveValue(item, ctx));
  }

  if (isJSExpressionObject(value)) {
    return getCompiledExpression(value.value ?? '').fn(ctx);
  }

  if (isJSFunctionObject(value)) {
    const compiled = compileJSFunction(value.params ?? [], value.body ?? '');
    return (...args: any[]) => compiled(ctx, ...args);
  }

  if (isObject(value)) {
    const output: Record<string, any> = {};
    for (const [key, child] of Object.entries(value)) {
      output[key] = resolveValue(child, ctx);
    }
    return output;
  }

  return value;
}

async function loadAntdModule(): Promise<any | null> {
  try {
    const importer = new Function('specifier', 'return import(specifier);') as (
      specifier: string,
    ) => Promise<any>;
    return await importer('antd');
  } catch {
    return null;
  }
}

async function showDefaultErrorMessage(options: ExecutorOptions, error: unknown): Promise<void> {
  const content = error instanceof Error && error.message ? error.message : String(error);
  const message = content.trim() || '操作失败';
  if (typeof options.message?.error === 'function') {
    options.message.error(message);
    return;
  }

  const mod = await loadAntdModule();
  mod?.message?.error?.(message);
}

async function executeIfPresent(
  actions: ActionChain | undefined,
  ctx: ExpressionContext,
  dispatch: (action: StateAction) => void,
  options: ExecutorOptions,
  executionOptions: RuntimeActionExecutionOptions,
) {
  if (!actions || actions.length === 0) {
    return;
  }
  await executeActions(actions, ctx, dispatch, options, executionOptions);
}

function createMethodContext(ctx: ExpressionContext, resolvedParams: unknown): ExpressionContext {
  if (!isObject(resolvedParams)) {
    return ctx;
  }

  return {
    ...ctx,
    ...resolvedParams,
    params: {
      ...(ctx.params ?? {}),
      ...resolvedParams,
    },
  };
}

function setOverlayState(
  type: 'modal' | 'drawer',
  id: string,
  open: boolean,
  payload: unknown,
  ctx: ExpressionContext,
  dispatch: (action: StateAction) => void,
) {
  const visibleKey = type === 'modal' ? `__dialog_${id}` : `__drawer_${id}`;
  dispatch({ type: 'SET', key: visibleKey, value: open });
  dispatch({
    type: 'SET',
    key: `__dialogPayloads.${id}`,
    value: open && payload !== undefined ? resolveValue(payload, ctx) : null,
  });
}

function resolveFormRef(
  actionFormRef: string,
  options: ExecutorOptions,
  ctx: ExpressionContext,
): any {
  return options.refs[actionFormRef] ?? ctx.refs?.[actionFormRef];
}

function resolveFetchConfig(
  action: Extract<ActionChain[number], { type: 'fetch' }>,
  ctx: ExpressionContext,
  options: ExecutorOptions,
): {
  dataSourceDef: DataSourceDef | undefined;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers: HeadersInit;
  data: unknown;
} {
  const dataSourceDef = action.datasource ? options.dataSources[action.datasource] : undefined;
  if (action.datasource && !dataSourceDef) {
    throw new Error(`DataSource "${action.datasource}" not found`);
  }

  const method = (action.method ?? dataSourceDef?.api.method ?? 'GET').toUpperCase() as
    | 'GET'
    | 'POST'
    | 'PUT'
    | 'PATCH'
    | 'DELETE';
  const headers = {
    ...resolveValue(dataSourceDef?.api.headers ?? {}, ctx),
    ...resolveValue(action.headers ?? {}, ctx),
  } as HeadersInit;
  const params = {
    ...resolveValue(dataSourceDef?.api.params ?? {}, ctx),
    ...resolveValue(action.params ?? {}, ctx),
  };
  const data =
    action.data !== undefined
      ? resolveValue(action.data, ctx)
      : resolveValue(dataSourceDef?.api.data, ctx);
  const rawUrl =
    action.url !== undefined
      ? resolveValue(action.url, ctx)
      : resolveValue(dataSourceDef?.api.url, ctx);

  if (rawUrl == null) {
    throw new Error('Fetch action requires `datasource` or `url`');
  }

  const resolvedUrl = String(rawUrl);
  const url = method === 'GET' ? appendQuery(resolvedUrl, params) : resolvedUrl;
  return { dataSourceDef, method, url, headers, data };
}

export async function executeActions(
  actions: ActionChain,
  ctx: ExpressionContext,
  dispatch: (action: StateAction) => void,
  options: ExecutorOptions,
  executionOptions: RuntimeActionExecutionOptions = {},
): Promise<void> {
  const timerScope = actionTimerScope(options.refs ?? options);
  if (timerScope.disposed || options.workspace?.isCurrent?.() === false) return;
  const debounceStateMap = timerScope.debounce;
  const throttleTimeMap = timerScope.throttleTime;
  const throttleTimerMap = timerScope.throttleTimer;
  const controller = options.actionDebugController;
  if (controller?.getGeneration) {
    const generation = controller.getGeneration();
    options = {
      ...options,
      actionDebugController: {
        ...controller,
        getGeneration: undefined,
        isCancelled: () => controller.isCancelled?.(generation) ?? false,
      },
    };
    executionOptions = { ...executionOptions, generation };
  }
  const dispatchCurrent = dispatch;
  dispatch = (action) => {
    if (
      !timerScope.disposed &&
      options.workspace?.isCurrent?.() !== false &&
      !options.actionDebugController?.isCancelled?.()
    )
      dispatchCurrent(action);
  };
  const executionId = executionOptions.executionId ?? createRuntimeActionExecutionId();
  const accessScope = executionOptions.accessScope ?? options.accessScope ?? 'operation';
  const accessScopeExplicit =
    executionOptions.accessScopeExplicit ?? options.accessScopeExplicit ?? false;
  options = { ...options, accessScope, accessScopeExplicit };
  const scope = executionOptions.scope ?? DEFAULT_ACTION_SCOPE;
  const pathPrefix = executionOptions.pathPrefix;
  const depth = executionOptions.depth ?? 0;
  const nestedBaseOptions: RuntimeActionExecutionOptions = {
    accessScope,
    accessScopeExplicit,
    executionId,
    scope,
    depth,
    generation: executionOptions.generation,
    ...(pathPrefix !== undefined ? { pathPrefix } : {}),
  };

  for (let index = 0; index < actions.length; index += 1) {
    if (timerScope.disposed || options.workspace?.isCurrent?.() === false) return;
    if (options.actionDebugController?.isCancelled?.()) return;
    const action = actions[index]!;
    const actionPath = buildActionPath(pathPrefix, index);
    const actionDebugEnabled = hasActionDebug(options);
    const actionConsoleLogEnabled = Boolean(
      options.consoleLogs?.actions?.[buildActionKey(scope, actionPath)] ||
      options.consoleLogs?.methods?.[scope.id],
    );

    let beforeFrame: RuntimeActionFrame | null = null;
    let actionStartedAt = 0;
    let actionConsoleLogActive = false;
    let actionConsoleOutcome: ActionConsoleOutcome | undefined;

    if (actionDebugEnabled || actionConsoleLogEnabled) {
      beforeFrame = createActionFrame(ctx, executionId, scope, action, actionPath, depth);
      beforeFrame.executionGeneration = executionOptions.generation;
      actionStartedAt = beforeFrame.timestamp;
      actionConsoleLogActive = actionConsoleLogEnabled;
      if (actionConsoleLogActive) {
        emitActionConsoleLog('before', beforeFrame, action, ctx, actionStartedAt);
      }
    }

    if (actionDebugEnabled && beforeFrame) {
      emitRuntimeActionDebugEvent(options, {
        ...beforeFrame,
        phase: 'before',
      });

      const pauseControl = await options.actionDebugController?.beforeAction?.(beforeFrame);
      if (pauseControl?.pause) {
        emitRuntimeActionDebugEvent(options, {
          ...beforeFrame,
          phase: 'pause',
          ...(pauseControl.reason !== undefined ? { reason: pauseControl.reason } : {}),
        });
        await options.actionDebugController?.waitForResume?.(beforeFrame);
        if (options.actionDebugController?.isCancelled?.()) return;
        emitRuntimeActionDebugEvent(options, {
          ...beforeFrame,
          phase: 'resume',
          ...(pauseControl.reason !== undefined ? { reason: pauseControl.reason } : {}),
        });
      }
    }

    try {
      switch (action.type) {
        case 'setState': {
          const key = resolveValue(action.key, ctx);
          const value = resolveValue(action.value, ctx);
          actionConsoleOutcome = actionConsoleLogActive
            ? createSetStateOutcome(action, String(key), value)
            : undefined;
          dispatch({ type: 'SET', key: String(key), value });
          break;
        }
        case 'callMethod': {
          const method = options.methods[action.name];
          if (!method) {
            throw new Error(`Method "${action.name}" not found`);
          }

          const resolvedParams = resolveValue(action.params ?? {}, ctx);
          const methodCtx = createMethodContext(ctx, resolvedParams);

          await executeActions(method.body, methodCtx, dispatch, options, {
            executionId,
            scope: {
              kind: 'method',
              id: `method:${action.name}`,
              label: action.name,
            },
            depth: depth + 1,
          });
          actionConsoleOutcome = actionConsoleLogActive
            ? {
                summary: `CALL method ${action.name} -> done`,
                details: {
                  name: action.name,
                  params: safeCloneForConsole(resolvedParams),
                },
              }
            : undefined;
          break;
        }
        case 'callModuleMethod': {
          const cmm = action as CallModuleMethodAction;
          const moduleNodeId = cmm.moduleNodeId?.trim();
          if (!moduleNodeId) {
            throw new Error('callModuleMethod 需要有效的 moduleNodeId');
          }
          const invoker = options.nestedModuleRegistry?.get(moduleNodeId);
          if (!invoker) {
            throw new Error(
              `嵌套模块未挂载或节点 id 不存在: "${moduleNodeId}"（请与 Model 的 data-shenbi-node-id 一致）`,
            );
          }
          const resolvedParams = resolveValue(cmm.params ?? {}, ctx);
          await invoker.invokeMethod(cmm.name, resolvedParams as Record<string, unknown>);
          actionConsoleOutcome = actionConsoleLogActive
            ? {
                summary: `CALL module ${moduleNodeId}.${cmm.name} -> done`,
                details: {
                  moduleNodeId,
                  name: cmm.name,
                  params: safeCloneForConsole(resolvedParams),
                },
              }
            : undefined;
          break;
        }
        case 'fetch': {
          const { dataSourceDef, method, url, headers, data } = resolveFetchConfig(
            action,
            ctx,
            options,
          );
          const fetcher = getFetcher(options);
          const requestId = createRuntimeDebugRequestId('fetch');
          const startedAt = Date.now();

          let responseData: any;
          let fetchError: any;
          let responseStatus: number | undefined;

          emitRuntimeDebugEvent(options, {
            source: 'fetch',
            phase: 'start',
            requestId,
            timestamp: startedAt,
            request: {
              method,
              url,
              headers,
              ...(dataSourceDef ? { dataSource: action.datasource } : {}),
              ...(method !== 'GET' ? { data } : {}),
            },
          });

          try {
            const requestInit: RuntimeRequestInit = {
              runtimeAccessScope: accessScope,
              method,
              headers: headers as HeadersInit,
            };
            if (method !== 'GET' && data != null) {
              requestInit.body = JSON.stringify(data);
            }

            const response = await fetcher(url, requestInit);
            responseStatus = response.status;

            const contentType = response.headers.get('content-type') ?? '';
            responseData = contentType.includes('application/json')
              ? await response.json()
              : await response.text();

            if (!response.ok) {
              throw new Error(`Request failed with status ${response.status}`);
            }

            const successCtx: ExpressionContext = { ...ctx, response: responseData };
            await executeIfPresent(
              action.onSuccess,
              successCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.onSuccess`,
                depth: depth + 1,
              }),
            );
            await executeIfPresent(
              dataSourceDef?.onSuccess,
              successCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.datasourceOnSuccess`,
                depth: depth + 1,
              }),
            );
            actionConsoleOutcome = actionConsoleLogActive
              ? createResponseOutcome(
                  'FETCH',
                  dataSourceDef ? String(action.datasource) : `${method} ${url}`,
                  responseData,
                  responseStatus,
                )
              : undefined;
            emitRuntimeDebugEvent(options, {
              source: 'fetch',
              phase: 'success',
              requestId,
              timestamp: Date.now(),
              duration: Date.now() - startedAt,
              ...(responseStatus !== undefined ? { status: responseStatus } : {}),
              request: {
                method,
                url,
                headers,
                ...(dataSourceDef ? { dataSource: action.datasource } : {}),
                ...(method !== 'GET' ? { data } : {}),
              },
              response: responseData,
            });
          } catch (error) {
            fetchError = error;
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            const errorCtx: ExpressionContext = { ...ctx, error };
            await executeIfPresent(
              action.onError,
              errorCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.onError`,
                depth: depth + 1,
              }),
            );
            await executeIfPresent(
              dataSourceDef?.onError,
              errorCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.datasourceOnError`,
                depth: depth + 1,
              }),
            );
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  ...createErrorOutcome(
                    'FETCH',
                    dataSourceDef ? String(action.datasource) : `${method} ${url}`,
                    error,
                  ),
                  details: {
                    target: dataSourceDef ? String(action.datasource) : `${method} ${url}`,
                    ...(responseStatus !== undefined ? { status: responseStatus } : {}),
                    ...(responseData !== undefined
                      ? { response: safeCloneForConsole(responseData) }
                      : {}),
                    error: safeCloneForConsole(error),
                  },
                }
              : undefined;
            emitRuntimeDebugEvent(options, {
              source: 'fetch',
              phase: 'error',
              requestId,
              timestamp: Date.now(),
              duration: Date.now() - startedAt,
              ...(responseStatus !== undefined ? { status: responseStatus } : {}),
              request: {
                method,
                url,
                headers,
                ...(dataSourceDef ? { dataSource: action.datasource } : {}),
                ...(method !== 'GET' ? { data } : {}),
              },
              ...(responseData !== undefined ? { response: responseData } : {}),
              error,
            });
          } finally {
            const finalCtx: ExpressionContext = {
              ...ctx,
              response: responseData,
              error: fetchError,
            };
            await executeIfPresent(
              action.onFinally,
              finalCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.onFinally`,
                depth: depth + 1,
              }),
            );
            await executeIfPresent(
              dataSourceDef?.onFinally,
              finalCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.datasourceOnFinally`,
                depth: depth + 1,
              }),
            );
          }
          break;
        }
        case 'navigate': {
          if (action.back) {
            const result =
              action.result === undefined ? undefined : resolveValue(action.result, ctx);
            await options.router?.back?.(result);
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  summary:
                    result === undefined
                      ? 'NAVIGATE back -> done'
                      : `NAVIGATE back -> ${formatValueSummary(result)}`,
                  result: result === undefined ? 'back' : result,
                }
              : undefined;
            break;
          }
          const to = resolveValue(action.to, ctx);
          if (action.replace) {
            await options.router?.replace?.(to);
          } else {
            await options.router?.push?.(to);
          }
          actionConsoleOutcome = actionConsoleLogActive
            ? {
                summary: `NAVIGATE ${formatValueSummary(to)} -> ${action.replace ? 'replace' : 'push'}`,
                result: to,
                details: {
                  replace: Boolean(action.replace),
                },
              }
            : undefined;
          break;
        }
        case 'refreshTabs': {
          await options.workspace?.refreshTabs(resolveValue(action.target ?? 'opener', ctx));
          break;
        }
        case 'message': {
          const level = action.level ?? 'info';
          const content = resolveValue(action.content, ctx);
          const fn = options.message?.[level];
          if (fn) {
            fn(content);
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  summary: `MESSAGE ${level} ${formatValueSummary(content)}`,
                  result: content,
                }
              : undefined;
            break;
          }

          const mod = await loadAntdModule();
          mod?.message?.[level]?.(content);
          actionConsoleOutcome = actionConsoleLogActive
            ? {
                summary: `MESSAGE ${level} ${formatValueSummary(content)}`,
                result: content,
              }
            : undefined;
          break;
        }
        case 'notification': {
          const level = action.level ?? 'info';
          const message = resolveValue(action.message, ctx);
          const description = resolveValue(action.description, ctx);
          const fn = options.notification?.[level];
          if (fn) {
            fn({ message, description });
            break;
          }

          const mod = await loadAntdModule();
          mod?.notification?.[level]?.({ message, description });
          break;
        }
        case 'confirm': {
          const confirmType: ConfirmType = action.confirmType ?? 'confirm';
          const title = resolveValue(action.title, ctx);
          const content = resolveValue(action.content, ctx);
          const onOk = action.onOk
            ? async () => {
                await executeActions(action.onOk ?? [], ctx, dispatch, options, {
                  executionId,
                  scope,
                  pathPrefix: `${actionPath}.onOk`,
                  depth: depth + 1,
                });
              }
            : undefined;
          const onCancel = action.onCancel
            ? async () => {
                await executeActions(action.onCancel ?? [], ctx, dispatch, options, {
                  executionId,
                  scope,
                  pathPrefix: `${actionPath}.onCancel`,
                  depth: depth + 1,
                });
              }
            : undefined;

          if (options.confirm) {
            const confirmConfig: Parameters<ConfirmAdapter>[0] = {
              type: confirmType,
              title,
              content,
            };
            if (action.centered !== undefined) {
              confirmConfig.centered = action.centered;
            }
            if (onOk) {
              confirmConfig.onOk = onOk;
            }
            if (onCancel) {
              confirmConfig.onCancel = onCancel;
            }
            options.confirm(confirmConfig);
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  summary: `CONFIRM ${confirmType} ${formatValueSummary(title)}`,
                  result: title,
                  details: {
                    content: safeCloneForConsole(content),
                  },
                }
              : undefined;
            break;
          }

          const mod = await loadAntdModule();
          const antdConfirmConfig: Record<string, any> = { title, content };
          if (action.centered !== undefined) {
            antdConfirmConfig.centered = action.centered;
          }
          if (onOk) {
            antdConfirmConfig.onOk = onOk;
          }
          if (onCancel) {
            antdConfirmConfig.onCancel = onCancel;
          }
          const modalFn = mod?.Modal?.[confirmType] ?? mod?.Modal?.confirm;
          if (options.getPopupContainer) {
            antdConfirmConfig.getContainer = options.getPopupContainer;
          }
          if (typeof modalFn === 'function') {
            modalFn(antdConfirmConfig);
          } else if (typeof options.message?.warning === 'function') {
            options.message.warning(`确认框不可用：${String(title ?? '未命名确认')}`);
          } else if (typeof options.message?.error === 'function') {
            options.message.error(`确认框不可用：${String(title ?? '未命名确认')}`);
          } else {
            console.warn(
              '[shenbi] confirm action ignored because no confirm adapter or AntD Modal.confirm is available',
              { title, content, confirmType },
            );
          }
          actionConsoleOutcome = actionConsoleLogActive
            ? {
                summary: `CONFIRM ${confirmType} ${formatValueSummary(title)}`,
                result: title,
                details: {
                  content: safeCloneForConsole(content),
                },
              }
            : undefined;
          break;
        }
        case 'modal': {
          setOverlayState('modal', action.id, action.open, action.payload, ctx, dispatch);
          break;
        }
        case 'drawer': {
          setOverlayState('drawer', action.id, action.open, action.payload, ctx, dispatch);
          break;
        }
        case 'validate': {
          const form = resolveFormRef(action.formRef, options, ctx);
          if (!form?.validateFields) {
            throw new Error(`Form ref "${action.formRef}" not found`);
          }

          try {
            const validateResult = await form.validateFields();
            const successCtx: ExpressionContext = {
              ...ctx,
              validateResult,
              values: validateResult,
            };
            await executeIfPresent(
              action.onSuccess,
              successCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.onSuccess`,
                depth: depth + 1,
              }),
            );
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  summary: `VALIDATE ${action.formRef} -> ok ${formatValueSummary(validateResult)}`,
                  result: validateResult,
                }
              : undefined;
          } catch (error) {
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            const errorCtx: ExpressionContext = { ...ctx, error, errorInfo: error };
            await executeIfPresent(
              action.onError,
              errorCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.onError`,
                depth: depth + 1,
              }),
            );
            actionConsoleOutcome = actionConsoleLogActive
              ? createErrorOutcome('VALIDATE', action.formRef, error)
              : undefined;
          }
          break;
        }
        case 'resetForm': {
          const form = resolveFormRef(action.formRef, options, ctx);
          form?.resetFields?.(action.fields);
          break;
        }
        case 'condition': {
          const condition = resolveValue(action.if, ctx);
          if (condition) {
            await executeIfPresent(
              action.then,
              ctx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.then`,
                depth: depth + 1,
              }),
            );
          } else {
            await executeIfPresent(
              action.else,
              ctx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.else`,
                depth: depth + 1,
              }),
            );
          }
          break;
        }
        case 'loop': {
          const data = resolveValue(action.data, ctx);
          const list = Array.isArray(data) ? data : [];
          const itemKey = action.itemKey ?? 'item';
          const indexKey = action.indexKey ?? 'index';

          for (let index = 0; index < list.length; index += 1) {
            const item = list[index];
            const loopCtx: ExpressionContext = {
              ...ctx,
              [itemKey]: item,
              [indexKey]: index,
              loop: { item, index },
            };
            await executeActions(action.body, loopCtx, dispatch, options, {
              executionId,
              scope,
              pathPrefix: `${actionPath}.body`,
              depth: depth + 1,
            });
          }
          break;
        }
        case 'script': {
          const scriptRunner = new Function('ctx', action.code) as (
            scriptCtx: ExpressionContext,
          ) => any;
          try {
            await scriptRunner(ctx);
          } catch (error) {
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            // 自定义脚本异常不阻塞主流程
          }
          break;
        }
        case 'copy': {
          const text = String(resolveValue(action.text, ctx) ?? '');
          if (typeof navigator !== 'undefined') {
            await navigator.clipboard?.writeText?.(text);
          }
          break;
        }
        case 'debounce': {
          await new Promise<void>((resolve, reject) => {
            const previous = debounceStateMap.get(action);
            if (previous) {
              clearTimeout(previous.timer);
              previous.resolve();
            }
            const timer = setTimeout(() => {
              debounceStateMap.delete(action);
              void executeActions(action.body, ctx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.body`,
                depth: depth + 1,
              }).then(resolve, reject);
            }, action.wait);
            debounceStateMap.set(action, { timer, resolve });
          });
          break;
        }
        case 'throttle': {
          const now = Date.now();
          const lastRun = throttleTimeMap.get(action) ?? 0;
          const remaining = action.wait - (now - lastRun);
          if (remaining <= 0) {
            throttleTimeMap.set(action, now);
            await executeActions(action.body, ctx, dispatch, options, {
              executionId,
              scope,
              pathPrefix: `${actionPath}.body`,
              depth: depth + 1,
            });
            break;
          }
          await new Promise<void>((resolve, reject) => {
            if (throttleTimerMap.has(action)) {
              resolve();
              return;
            }
            timerScope.pending.add(resolve);
            const timer = setTimeout(() => {
              throttleTimeMap.set(action, Date.now());
              throttleTimerMap.delete(action);
              void executeActions(action.body, ctx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.body`,
                depth: depth + 1,
              })
                .then(resolve, reject)
                .finally(() => {
                  timerScope.pending.delete(resolve);
                });
            }, remaining);
            throttleTimerMap.set(action, timer);
          });
          break;
        }
        case 'batch': {
          await executeActions(action.actions, ctx, dispatch, options, {
            executionId,
            scope,
            pathPrefix: `${actionPath}.actions`,
            depth: depth + 1,
          });
          break;
        }
        case 'emit': {
          const payload = resolveValue(action.payload, ctx);
          // 首先尝试子页面向容器（Model 组件）发出的 onEmit 信号
          if (options.onEmit) {
            void options.onEmit(action.event, payload);
            break;
          }
          // 如果没有 onEmit 配置周期回调，则回退到全局事件总线
          options.eventBus?.emit(action.event, payload);
          break;
        }
        case 'callProp': {
          const propsFromParams = ctx.params?.props ?? {};
          const propFn = propsFromParams[action.name];
          if (typeof propFn === 'function') {
            const args = toArray(action.args).map((arg) => resolveValue(arg, ctx));
            await propFn(...args);
          }
          break;
        }
        case 'setQuery': {
          const query = resolveValue(action.query, ctx);
          await options.router?.setQuery?.(query);
          break;
        }
        case 'download': {
          const url = String(resolveValue(action.url, ctx) ?? '');
          const filename = resolveValue(action.filename, ctx);

          if (filename) {
            triggerBrowserDownload(url, String(filename));
          } else if (typeof window !== 'undefined') {
            window.open(url, '_blank');
          }
          break;
        }
        case 'downloadGateway': {
          const fileId = String(resolveValue(action.gatewayFileId, ctx) ?? '');
          const startedAt = Date.now();
          if (!options.gatewayDownloader) {
            const error = new Error('downloadGateway: gatewayDownloader is not configured');
            const errorCtx: ExpressionContext = { ...ctx, error };
            if (action.onError && action.onError.length > 0) {
              await executeActions(action.onError, errorCtx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onError`,
                depth: depth + 1,
              });
            } else {
              await showDefaultErrorMessage(options, error);
            }
            actionConsoleOutcome = actionConsoleLogActive
              ? createErrorOutcome('DOWNLOAD Gateway', fileId, error)
              : undefined;
            if (action.onFinally) {
              await executeActions(action.onFinally, ctx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onFinally`,
                depth: depth + 1,
              });
            }
            break;
          }

          const actionMethod = normalizeGatewayHttpMethod(action.method);
          const filenameValue = resolveValue(action.filename, ctx);
          const request: GatewayRequest & { filename?: string | undefined } = {
            accessScope: 'operation',
            accessScopeExplicit: true,
            method: actionMethod ?? 'GET',
            path: '',
            query: (resolveValue(action.params ?? {}, ctx) ?? {}) as Record<string, string>,
            body: resolveValue(action.data, ctx),
            params: {},
            headers: {},
            ...(filenameValue ? { filename: String(filenameValue) } : {}),
          };
          try {
            const result = await options.gatewayDownloader(fileId, request);
            triggerBrowserDownload(result.url, result.filename ?? request.filename);
            const successCtx: ExpressionContext = { ...ctx, response: result };
            if (action.onSuccess) {
              await executeActions(action.onSuccess, successCtx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onSuccess`,
                depth: depth + 1,
              });
            }
            actionConsoleOutcome = actionConsoleLogActive
              ? createResponseOutcome(
                  'DOWNLOAD Gateway',
                  fileId,
                  { filename: result.filename ?? request.filename, url: result.url },
                  result.status,
                )
              : undefined;
          } catch (error: any) {
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            const errorCtx: ExpressionContext = { ...ctx, error };
            if (action.onError && action.onError.length > 0) {
              await executeActions(action.onError, errorCtx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onError`,
                depth: depth + 1,
              });
            } else {
              await showDefaultErrorMessage(options, error);
            }
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  ...createErrorOutcome('DOWNLOAD Gateway', fileId, error),
                  details: {
                    gatewayFileId: fileId,
                    method: request.method,
                    query: request.query as Record<string, unknown>,
                    data: request.body,
                    error: safeCloneForConsole(error),
                  },
                }
              : undefined;
          } finally {
            if (action.onFinally) {
              await executeActions(action.onFinally, ctx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onFinally`,
                depth: depth + 1,
              });
            }
          }
          actionConsoleOutcome = actionConsoleLogActive
            ? (actionConsoleOutcome ?? {
                summary: `DOWNLOAD Gateway ${fileId} -> ${Date.now() - startedAt}ms`,
              })
            : undefined;
          break;
        }
        case 'callGateway': {
          const fileId = String(resolveValue(action.gatewayFileId, ctx) ?? '');
          const requestId = createRuntimeDebugRequestId('callGateway');
          const startedAt = Date.now();
          if (!options.gatewayExecutor && !options.gatewayLoader) {
            console.warn('callGateway: gatewayExecutor/gatewayLoader is not configured, skipping.');
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  summary: `CALL Gateway ${fileId} -> skipped`,
                  details: {
                    gatewayFileId: fileId,
                    reason: 'gatewayExecutor/gatewayLoader is not configured',
                  },
                }
              : undefined;
            break;
          }
          let request: GatewayRequest | undefined;
          emitRuntimeDebugEvent(options, {
            source: 'callGateway',
            phase: 'start',
            requestId,
            timestamp: startedAt,
            request: {
              gatewayFileId: fileId,
            },
          });
          try {
            let runtime: ReturnType<typeof createGatewayRuntime> | undefined;
            if (options.gatewayLoader) {
              try {
                const doc = await options.gatewayLoader(fileId);
                runtime = createGatewayRuntime(doc as unknown as GatewayDocument);
              } catch (error) {
                if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
                  throw error;
                if (!options.gatewayExecutor) {
                  throw error;
                }
              }
            }
            const actionMethod = normalizeGatewayHttpMethod(action.method);
            const gwRequest: GatewayRequest = {
              accessScope,
              accessScopeExplicit,
              method: actionMethod ?? runtime?.httpMethod ?? 'GET',
              path: runtime?.path ?? '',
              query: (resolveValue(action.params ?? {}, ctx) ?? {}) as Record<string, string>,
              body: resolveValue(action.data, ctx),
              params: {},
              headers: {},
            };
            if (options.gatewayExecutor) {
              const result = await options.gatewayExecutor(fileId, gwRequest);
              request = gwRequest;
              if (result.error) {
                throw result.error;
              }
              const successCtx: ExpressionContext = { ...ctx, response: result.data };
              if (action.onSuccess) {
                await executeActions(action.onSuccess, successCtx, dispatch, options, {
                  executionId,
                  scope,
                  pathPrefix: `${actionPath}.onSuccess`,
                  depth: depth + 1,
                });
              }
              actionConsoleOutcome = actionConsoleLogActive
                ? createResponseOutcome('CALL Gateway', fileId, result.data, result.status)
                : undefined;
              emitRuntimeDebugEvent(options, {
                source: 'callGateway',
                phase: 'success',
                requestId,
                timestamp: Date.now(),
                duration: Date.now() - startedAt,
                status: result.status,
                request: {
                  gatewayFileId: fileId,
                  method: request.method,
                  path: request.path,
                  query: request.query as Record<string, unknown>,
                  headers: request.headers,
                  data: request.body,
                },
                response: result.data,
                traceLogs: result.logs as GatewayLogEntry[],
              });
              break;
            }
            if (!runtime) {
              throw new Error(`Gateway ${fileId} 未找到可执行文档`);
            }
            request = gwRequest;
            const result = runtime.execute(gwRequest);
            if (result.error) {
              throw new Error(result.error);
            }
            const successCtx: ExpressionContext = { ...ctx, response: result.data };
            if (action.onSuccess) {
              await executeActions(action.onSuccess, successCtx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onSuccess`,
                depth: depth + 1,
              });
            }
            actionConsoleOutcome = actionConsoleLogActive
              ? createResponseOutcome('CALL Gateway', fileId, result.data, result.status)
              : undefined;
            emitRuntimeDebugEvent(options, {
              source: 'callGateway',
              phase: 'success',
              requestId,
              timestamp: Date.now(),
              duration: Date.now() - startedAt,
              status: result.status,
              request: {
                gatewayFileId: fileId,
                ...(request
                  ? {
                      method: request.method,
                      path: request.path,
                      query: request.query as Record<string, unknown>,
                      headers: request.headers,
                      data: request.body,
                    }
                  : {}),
              },
              response: result.data,
              traceLogs: result.logs,
            });
          } catch (error: any) {
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            const errorCtx: ExpressionContext = { ...ctx, error };
            if (action.onError && action.onError.length > 0) {
              await executeActions(action.onError, errorCtx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onError`,
                depth: depth + 1,
              });
            } else {
              await showDefaultErrorMessage(options, error);
            }
            emitRuntimeDebugEvent(options, {
              source: 'callGateway',
              phase: 'error',
              requestId,
              timestamp: Date.now(),
              duration: Date.now() - startedAt,
              request: {
                gatewayFileId: fileId,
                ...(request
                  ? {
                      method: request.method,
                      path: request.path,
                      query: request.query as Record<string, unknown>,
                      headers: request.headers,
                      data: request.body,
                    }
                  : {}),
              },
              error,
            });
            actionConsoleOutcome = actionConsoleLogActive
              ? {
                  ...createErrorOutcome('CALL Gateway', fileId, error),
                  details: {
                    gatewayFileId: fileId,
                    ...(request
                      ? {
                          method: request.method,
                          path: request.path,
                          query: request.query as Record<string, unknown>,
                          headers: request.headers,
                          data: request.body,
                        }
                      : {}),
                    error: safeCloneForConsole(error),
                  },
                }
              : undefined;
          } finally {
            if (action.onFinally) {
              await executeActions(action.onFinally, ctx, dispatch, options, {
                executionId,
                scope,
                pathPrefix: `${actionPath}.onFinally`,
                depth: depth + 1,
              });
            }
          }
          break;
        }
        // ─── P0 New Actions ─────────────────────────────────────────────
        case 'delay': {
          const wait = Number(resolveValue(action.wait, ctx)) || 0;
          await new Promise<void>((resolve) => setTimeout(resolve, wait));
          break;
        }
        case 'tryCatch': {
          try {
            await executeIfPresent(
              action.body,
              ctx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.body`,
                depth: depth + 1,
              }),
            );
          } catch (error: any) {
            if (isRuntimeAccessHandledError(error) || isRuntimeNavigationCancelled(error))
              throw error;
            const catchCtx: ExpressionContext = { ...ctx, error };
            await executeIfPresent(
              action.catch,
              catchCtx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.catch`,
                depth: depth + 1,
              }),
            );
          } finally {
            await executeIfPresent(
              action.finally,
              ctx,
              dispatch,
              options,
              createNestedExecutionOptions(nestedBaseOptions, {
                pathPrefix: `${actionPath}.finally`,
                depth: depth + 1,
              }),
            );
          }
          break;
        }
        case 'throw': {
          const message = String(resolveValue(action.message, ctx) ?? '').trim();
          throw new Error(message || '操作失败');
        }
        case 'setFormField': {
          const formRef = resolveFormRef(action.formRef, options, ctx);
          const field = String(resolveValue(action.field, ctx) ?? '');
          const value = resolveValue(action.value, ctx);
          if (formRef && typeof formRef.setFieldValue === 'function') {
            formRef.setFieldValue(field, value);
          } else if (formRef && typeof formRef.setFieldsValue === 'function') {
            formRef.setFieldsValue({ [field]: value });
          }
          break;
        }
        case 'openUrl': {
          const url = String(resolveValue(action.url, ctx) ?? '');
          const newTab = action.newTab !== false;
          if (typeof window !== 'undefined' && url) {
            window.open(url, newTab ? '_blank' : '_self');
          }
          break;
        }
        default:
          break;
      }
    } catch (error) {
      if (isRuntimeNavigationCancelled(error)) throw error;
      if (beforeFrame) {
        if (actionConsoleLogActive) {
          emitActionConsoleLog(
            'error',
            beforeFrame,
            action,
            ctx,
            actionStartedAt,
            error,
            actionConsoleOutcome,
          );
        }
        if (actionDebugEnabled) {
          emitRuntimeActionDebugEvent(options, {
            ...beforeFrame,
            phase: 'error',
            timestamp: Date.now(),
            duration: Date.now() - actionStartedAt,
            error,
            contextSnapshot: createRuntimeActionContextSnapshot(ctx),
          });
        }
      }
      throw error;
    }

    if (beforeFrame) {
      if (actionConsoleLogActive) {
        emitActionConsoleLog(
          'after',
          beforeFrame,
          action,
          ctx,
          actionStartedAt,
          undefined,
          actionConsoleOutcome,
        );
      }
      if (actionDebugEnabled) {
        emitRuntimeActionDebugEvent(options, {
          ...beforeFrame,
          phase: 'after',
          timestamp: Date.now(),
          duration: Date.now() - actionStartedAt,
          contextSnapshot: createRuntimeActionContextSnapshot(ctx),
        });
      }
    }
  }
}
