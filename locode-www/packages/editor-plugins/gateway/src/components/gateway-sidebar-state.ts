import { useSyncExternalStore } from 'react';
import type { ContextValueSchema } from '@shenbi/schema';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type {
  GatewayDocumentContextSchema,
  GatewayDocumentMeta,
  GatewayEdge,
  GatewayNode,
} from '../types';

export interface GatewaySidebarState {
  fileId?: string | undefined;
  documentName?: string | undefined;
  nodes?: GatewayNode[] | undefined;
  edges?: GatewayEdge[] | undefined;
  documentParams?: Record<string, unknown> | undefined;
  documentContextSchema?: GatewayDocumentContextSchema | undefined;
  documentMeta?: GatewayDocumentMeta | undefined;
  nodeSchemas?: Record<string, ContextValueSchema> | undefined;
  pluginContext?: PluginContext | undefined;
  selectedNodeId?: string | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  onDocumentParamsChange?: ((params: Record<string, unknown>) => void) | undefined;
  onDocumentContextSchemaChange?:
    | ((contextSchema: GatewayDocumentContextSchema | undefined) => void)
    | undefined;
}

let currentState: GatewaySidebarState = {};

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function setGatewaySidebarState(nextState: GatewaySidebarState) {
  currentState = nextState;
  emitChange();
}

export function clearGatewaySidebarState(fileId?: string) {
  if (fileId && currentState.fileId && currentState.fileId !== fileId) {
    return;
  }
  currentState = {};
  emitChange();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return currentState;
}

export function useGatewaySidebarState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
