import { useSyncExternalStore } from 'react';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowEditorMode,
  FlowInstanceNodeRecord,
} from './types';

export type FlowSelection =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'document' };

interface FlowStoreSnapshot {
  documents: Map<string, FlowDocumentSchema>;
  selections: Map<string, FlowSelection>;
  focusRequests: Map<string, FlowFocusRequest>;
  progressRequests: Map<string, FlowProgressRequest>;
  inspectorState: FlowInspectorState;
}

const store: FlowStoreSnapshot = {
  documents: new Map(),
  selections: new Map(),
  focusRequests: new Map(),
  progressRequests: new Map(),
  inspectorState: {},
};

const listeners = new Set<() => void>();
let focusRequestSeq = 0;
const EMPTY_SELECTION: FlowSelection = { kind: 'document' };
const EMPTY_INSPECTOR_STATE: FlowInspectorState = {};

export interface FlowFocusRequest {
  nodeId: string;
  token: number;
}

export interface FlowProgressRequest {
  nodeId: string;
  token: number;
}

export interface FlowInspectorState {
  fileId?: string | undefined;
  document?: FlowDocumentSchema | undefined;
  selectedNode?: FlowCanvasNode | undefined;
  selectedEdge?: FlowCanvasEdge | undefined;
  unitExpressionOptions?: Array<{ value: string; label: string }> | undefined;
  readOnly?: boolean | undefined;
  mode?: FlowEditorMode | undefined;
  flowInstId?: string | undefined;
  progressNode?: FlowCanvasNode | undefined;
  progressRecords?: FlowInstanceNodeRecord[] | undefined;
  progressLoading?: boolean | undefined;
  progressError?: string | undefined;
  onAttrsChange?: ((patch: Record<string, unknown>) => void) | undefined;
  onNodePropertiesChange?: ((nodeId: string, patch: Record<string, unknown>) => void) | undefined;
  onEdgePropertiesChange?: ((edgeId: string, patch: Record<string, unknown>) => void) | undefined;
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function subscribeFlowStore(listener: () => void): () => void {
  return subscribe(listener);
}

export function publishFlowDocument(
  fileId: string | undefined,
  document: FlowDocumentSchema,
): void {
  if (!fileId) {
    return;
  }
  store.documents.set(fileId, document);
  emitChange();
}

export function publishFlowSelection(fileId: string | undefined, selection: FlowSelection): void {
  if (!fileId) {
    return;
  }
  store.selections.set(fileId, selection);
  emitChange();
}

export function requestFlowNodeFocus(fileId: string | undefined, nodeId: string): void {
  if (!fileId || !nodeId) {
    return;
  }
  store.selections.set(fileId, { kind: 'node', id: nodeId });
  store.focusRequests.set(fileId, {
    nodeId,
    token: (focusRequestSeq += 1),
  });
  emitChange();
}

export function requestFlowNodeProgress(fileId: string | undefined, nodeId: string): void {
  if (!fileId || !nodeId) {
    return;
  }
  store.selections.set(fileId, { kind: 'node', id: nodeId });
  store.focusRequests.set(fileId, {
    nodeId,
    token: (focusRequestSeq += 1),
  });
  store.progressRequests.set(fileId, {
    nodeId,
    token: focusRequestSeq,
  });
  emitChange();
}

export function setFlowInspectorState(nextState: FlowInspectorState): void {
  store.inspectorState = nextState;
  emitChange();
}

export function clearFlowInspectorState(fileId?: string | undefined): void {
  if (fileId && store.inspectorState.fileId && store.inspectorState.fileId !== fileId) {
    return;
  }
  store.inspectorState = {};
  emitChange();
}

export function getFlowInspectorState(): FlowInspectorState {
  return store.inspectorState;
}

export function getPublishedFlowDocument(
  fileId: string | undefined,
): FlowDocumentSchema | undefined {
  return fileId ? store.documents.get(fileId) : undefined;
}

export function usePublishedFlowDocument(
  fileId: string | undefined,
): FlowDocumentSchema | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (fileId ? store.documents.get(fileId) : undefined),
    () => undefined,
  );
}

export function usePublishedFlowSelection(fileId: string | undefined): FlowSelection {
  return useSyncExternalStore(
    subscribe,
    () => (fileId ? (store.selections.get(fileId) ?? EMPTY_SELECTION) : EMPTY_SELECTION),
    () => EMPTY_SELECTION,
  );
}

export function useFlowFocusRequest(fileId: string | undefined): FlowFocusRequest | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (fileId ? store.focusRequests.get(fileId) : undefined),
    () => undefined,
  );
}

export function useFlowProgressRequest(
  fileId: string | undefined,
): FlowProgressRequest | undefined {
  return useSyncExternalStore(
    subscribe,
    () => (fileId ? store.progressRequests.get(fileId) : undefined),
    () => undefined,
  );
}

export function useFlowInspectorState(): FlowInspectorState {
  return useSyncExternalStore(
    subscribe,
    () => store.inspectorState,
    () => EMPTY_INSPECTOR_STATE,
  );
}
