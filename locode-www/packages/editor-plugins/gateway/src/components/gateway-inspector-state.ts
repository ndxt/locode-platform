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

function stringifyStatePart(value: unknown) {
  if (value === undefined) {
    return '';
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function getSelectedNodeSignature(node: GatewayNode | undefined) {
  if (!node) {
    return '';
  }
  return stringifyStatePart({
    id: node.id,
    kind: node.data.kind,
    label: node.data.label,
    config: node.data.config,
  });
}

function getInspectorStateSignature(state: GatewayInspectorState) {
  return stringifyStatePart({
    fileId: state.fileId,
    documentMeta: state.documentMeta,
    selectedNode: getSelectedNodeSignature(state.selectedNode),
    variableOptions: state.variableOptions,
    hasDocumentMetaChange: Boolean(state.onDocumentMetaChange),
    hasUpdateNodeConfig: Boolean(state.onUpdateNodeConfig),
  });
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

export function setGatewayInspectorState(nextState: GatewayInspectorState) {
  const previousSignature = getInspectorStateSignature(currentState);
  const nextSignature = getInspectorStateSignature(nextState);
  currentState = nextState;
  if (previousSignature === nextSignature) {
    return;
  }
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
