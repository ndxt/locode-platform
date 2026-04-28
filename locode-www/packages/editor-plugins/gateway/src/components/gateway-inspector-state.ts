import { useSyncExternalStore } from 'react';
import type { GatewayConfigPanelProps } from './GatewayConfigPanel';
import type { GatewayDocumentMeta } from '../types';
import type { GatewayNode } from '../types';

type GatewayInspectorState = {
  fileId?: string | undefined;
  documentMeta?: GatewayDocumentMeta | undefined;
  onDocumentMetaChange?: ((meta: GatewayDocumentMeta) => void) | undefined;
  selectedNode?: GatewayNode | undefined;
  onUpdateNodeConfig?: GatewayConfigPanelProps['onUpdateConfig'] | undefined;
  variableOptions?: GatewayConfigPanelProps['variableOptions'] | undefined;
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

export { subscribe as subscribeGatewayInspectorState };

function getSnapshot() {
  return currentState;
}

export function useGatewayInspectorState() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
