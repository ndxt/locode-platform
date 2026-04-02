import type { ExpressionContext } from '@shenbi/schema';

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
  beforeAction?: (
    frame: RuntimeActionFrame,
  ) => RuntimeActionPauseControl | void | Promise<RuntimeActionPauseControl | void>;
  waitForResume?: (frame: RuntimeActionFrame) => void | Promise<void>;
}

export interface RuntimeActionExecutionOptions {
  executionId?: string;
  scope?: RuntimeActionScope;
  pathPrefix?: string;
  depth?: number;
}

export function createRuntimeActionExecutionId(): string {
  return `exec:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
}

function safeCloneRecord(input: unknown): Record<string, any> {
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

export function createRuntimeActionContextSnapshot(ctx: ExpressionContext): RuntimeActionContextSnapshot {
  return {
    state: safeCloneRecord(ctx.state),
    computed: safeCloneRecord(ctx.computed),
    ds: safeCloneRecord(ctx.ds),
  };
}
