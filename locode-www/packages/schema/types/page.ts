import type { ActionChain } from './action';
import type { ContextValueSchema } from './context';
import type { DataSourceDef } from './datasource';
import type { JSExpression } from './expression';
import type { SchemaNode } from './node';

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
  onUnmount?: ActionChain;
}

export interface LifecycleMetaItem {
  enabled?: boolean;
}

export interface LifecycleMetaDef {
  onLoad?: LifecycleMetaItem;
  onMount?: LifecycleMetaItem;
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

export interface PageSchema {
  id?: string;
  name?: string;
  viewport?: PageViewportDef;
  state?: Record<string, StateFieldDef>;
  params?: Record<string, unknown>;
  paramsSchema?: Record<string, ContextValueSchema>;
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
}
