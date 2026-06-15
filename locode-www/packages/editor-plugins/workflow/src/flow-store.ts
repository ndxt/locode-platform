import { useSyncExternalStore } from 'react';
import { areFlowSelectionsEqual } from './flow-selection';
import type { FlowDocumentSchema } from './types';
import type {
  FlowFocusRequest,
  FlowInspectorState,
  FlowProgressRequest,
  FlowSelection,
  FlowStoreSnapshot,
} from './types';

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

function getNodeLikeId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('id' in value)) {
    return undefined;
  }
  const id = (value as { id?: unknown }).id;
  return typeof id === 'string' ? id : undefined;
}

function areNodeLikeArraysEqual(first: unknown, second: unknown): boolean {
  if (first === second) {
    return true;
  }
  if (!Array.isArray(first) || !Array.isArray(second) || first.length !== second.length) {
    return false;
  }
  return first.every((item, index) => getNodeLikeId(item) === getNodeLikeId(second[index]));
}

function areFlowInspectorStatesEqual(
  first: FlowInspectorState,
  second: FlowInspectorState,
): boolean {
  if (first === second) {
    return true;
  }
  const firstRecord = first as Record<string, unknown>;
  const secondRecord = second as Record<string, unknown>;
  const keys = new Set([...Object.keys(firstRecord), ...Object.keys(secondRecord)]);
  for (const key of keys) {
    if (key === 'selectedNodes') {
      if (!areNodeLikeArraysEqual(firstRecord[key], secondRecord[key])) {
        return false;
      }
      continue;
    }
    if (firstRecord[key] !== secondRecord[key]) {
      return false;
    }
  }
  return true;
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
  const currentSelection = store.selections.get(fileId);
  if (currentSelection && areFlowSelectionsEqual(currentSelection, selection)) {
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
  if (areFlowInspectorStatesEqual(store.inspectorState, nextState)) {
    return;
  }
  store.inspectorState = nextState;
  emitChange();
}

export function clearFlowInspectorState(fileId?: string | undefined): void {
  if (fileId && store.inspectorState.fileId && store.inspectorState.fileId !== fileId) {
    return;
  }
  if (areFlowInspectorStatesEqual(store.inspectorState, EMPTY_INSPECTOR_STATE)) {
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
