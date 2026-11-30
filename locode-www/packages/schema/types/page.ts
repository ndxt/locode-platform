import type { PageAssistantAction } from './assistant-page';
import type { ActionChain } from './action';
import type { ContextValueSchema } from './context';
import type { DataSourceDef } from './datasource';
import type { JSExpression } from './expression';
import type { SchemaNode } from './node';
import type { PageWorkspaceDefinition } from './workspace';

export interface StateFieldDef {
  type?: string;
  default?: unknown;
  schema?: ContextValueSchema;
}

export interface ComputedFieldDef {
  deps: string[];
  expr: JSExpression;
}

export interface MethodDef {
  params?: string[];
  paramSchema?: Record<string, ContextValueSchema>;
  returnSchema?: ContextValueSchema;
  body: ActionChain;
}

export interface WatcherDef {
  id?: string;
  sourcePath?: string;
  methodName?: string;
  enabled?: boolean;
  watch?: string | string[];
  handler?: ActionChain;
  immediate?: boolean;
  debounce?: number;
  throttle?: number;
  deep?: boolean;
}

export interface LifecycleDef {
  onLoad?: ActionChain;
  onMount?: ActionChain;
  onShow?: ActionChain;
  onRefresh?: ActionChain;
  onUnmount?: ActionChain;
}

export interface LifecycleMetaItem {
  enabled?: boolean;
}

export interface LifecycleMetaDef {
  onLoad?: LifecycleMetaItem;
  onMount?: LifecycleMetaItem;
  onShow?: LifecycleMetaItem;
  onRefresh?: LifecycleMetaItem;
  onUnmount?: LifecycleMetaItem;
}

export interface SyncToUrlDef {
  stateKey: string;
  queryKey?: string;
  transform?: 'string' | 'number' | 'boolean' | 'json';
}

export interface PageViewportDef {
  mode?: 'fixed' | 'content';
  widthMode?: 'fixed' | 'fill';
  width?: number;
  height?: number;
}

export type PageSurface = 'page' | 'mobile';

export interface PageDebugConsoleLogsDef {
  actions?: Record<string, true> | undefined;
  methods?: Record<string, true> | undefined;
}

export interface PageDebugDef {
  consoleLogs?: PageDebugConsoleLogsDef | undefined;
}

export interface PageSchema {
  assistantActions?: Record<string, PageAssistantAction>;
  workspace?: PageWorkspaceDefinition;
  id?: string;
  name?: string;
  /** Authored module ownership metadata; native workspace staging reads this root field. */
  moduleId?: string;
  /** Business purpose; descriptive data, never executable instructions. */
  description?: string;
  aliases?: string[];
  surface?: PageSurface;
  viewport?: PageViewportDef;
  state?: Record<string, StateFieldDef>;
  params?: Record<string, unknown>;
  paramsSchema?: Record<
    string,
    ContextValueSchema & {
      /** A page-state array whose static default contains the published value/label choices. */
      enumFromState?: string;
    }
  >;
  computed?: Record<string, ComputedFieldDef>;
  methods?: Record<string, MethodDef>;
  watchers?: WatcherDef[];
  dataSources?: Record<string, DataSourceDef>;
  body: SchemaNode | SchemaNode[];
  dialogs?: SchemaNode[];
  syncToUrl?: SyncToUrlDef[];
  templates?: Record<string, SchemaNode>;
  lifecycle?: LifecycleDef;
  lifecycleMeta?: LifecycleMetaDef;
  debug?: PageDebugDef | undefined;
}

export function resolvePageSchemaSurface(
  schema: Pick<PageSchema, 'surface' | 'viewport'> | undefined,
  preferred?: PageSurface | undefined,
): PageSurface {
  if (schema?.surface === 'mobile' || schema?.surface === 'page') {
    return schema.surface;
  }
  if (preferred === 'mobile' || preferred === 'page') {
    return preferred;
  }

  const viewport = schema?.viewport;
  if (
    viewport?.mode === 'content' &&
    viewport.widthMode === 'fixed' &&
    typeof viewport.width === 'number' &&
    Number.isFinite(viewport.width) &&
    viewport.width > 0 &&
    viewport.width <= 430
  ) {
    return 'mobile';
  }

  return 'page';
}
