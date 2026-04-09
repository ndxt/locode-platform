import { useSyncExternalStore } from 'react';
import type { GatewayDocumentMeta, GatewayNode } from '../types';

type GatewayInspectorState = {
  fileId?: string | undefined;
  selectedNode?: GatewayNode | null | undefined;
  onUpdateNodeConfig?:
    | ((nodeId: string, config: Record<string, unknown>) => void)
    | undefined;
  documentMeta?: GatewayDocumentMeta | undefined;
  onDocumentMetaChange?: ((meta: GatewayDocumentMeta) => void) | undefined;
};

let currentState: GatewayInspectorState = {};

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function setGatewayInspectorState(nextState: GatewayInspectorState) {
  currentState = nextState;
  emitChange();
}

export function clearGatewayInspectorState(fileId?: string) {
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

export function useGatewayInspectorState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
