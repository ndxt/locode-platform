import { captureDebugValue } from './debug-capture';
import type { ExpressionContext } from '@shenbi/schema';
import type { RuntimeAccessScope } from './access-error';

export type RuntimeActionScopeKind =
  | 'unknown'
  | 'event'
  | 'method'
  | 'watcher'
  | 'datasource'
  | 'lifecycle';

export interface RuntimeActionScope {
  kind: RuntimeActionScopeKind;
  id: string;
  label?: string;
}

export interface RuntimeActionContextSnapshot {
  __debugCapture?: { truncated: boolean; estimatedBytes: number };
  state: Record<string, any>;
  computed: Record<string, any>;
  ds: Record<string, any>;
}

export interface RuntimeActionMeta {
  /** For setState: the target state key */
  key?: string;
  /** For callMethod: method name */
  name?: string;
  /** For fetch: url string */
  url?: string;
  /** For fetch: datasource id */
  datasource?: string;
  /** For condition: the expression text */
  condition?: string;
  /** For script: truncated code preview */
  codePreview?: string;
  /** Compact summary for display, e.g. "loading ← true" */
  summary?: string;
}

export interface RuntimeActionFrame {
  estimatedBytes?: number;
  executionGeneration?: unknown;
  executionId: string;
  scope: RuntimeActionScope;
  actionType: string;
  actionPath: string;
  actionKey: string;
  depth: number;
  timestamp: number;
  contextSnapshot: RuntimeActionContextSnapshot;
  /** Structured metadata extracted from the action definition */
  actionMeta?: RuntimeActionMeta;
}

export type RuntimeActionDebugPhase = 'before' | 'after' | 'error' | 'pause' | 'resume';

export interface RuntimeActionDebugEvent extends RuntimeActionFrame {
  phase: RuntimeActionDebugPhase;
  duration?: number;
  error?: unknown;
  reason?: string;
}

export type RuntimeActionDebugEventHandler = (event: RuntimeActionDebugEvent) => void;

export interface RuntimeActionPauseControl {
  pause?: boolean;
  reason?: string;
}

export interface RuntimeActionDebugController {
  getGeneration?: (() => unknown) | undefined;
  isCancelled?: (generation?: unknown) => boolean;
  beforeAction?: (
    frame: RuntimeActionFrame,
  ) => RuntimeActionPauseControl | void | Promise<RuntimeActionPauseControl | void>;
  waitForResume?: (frame: RuntimeActionFrame) => void | Promise<void>;
}

export interface RuntimeActionExecutionOptions {
  /** Preserve request intent independently of method/debug scope changes. */
  accessScope?: RuntimeAccessScope | undefined;
  accessScopeExplicit?: boolean | undefined;
  generation?: unknown;
  executionId?: string;
  scope?: RuntimeActionScope;
  pathPrefix?: string;
  depth?: number;
}

export function createRuntimeActionExecutionId(): string {
  return `exec:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

export function createRuntimeActionContextSnapshot(
  ctx: ExpressionContext,
): RuntimeActionContextSnapshot {
  const captured = captureDebugValue({
    state: ctx.state ?? {},
    computed: ctx.computed ?? {},
    ds: ctx.ds ?? {},
  });
  return {
    state: captured.value.state ?? {},
    computed: captured.value.computed ?? {},
    ds: captured.value.ds ?? {},
    ...(captured.truncated
      ? { __debugCapture: { truncated: true, estimatedBytes: captured.estimatedBytes } }
      : {}),
  };
}
