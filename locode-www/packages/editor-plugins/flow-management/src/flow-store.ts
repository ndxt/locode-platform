import { useSyncExternalStore } from 'react';
import type { FlowDocumentSchema } from './types';

export type FlowSelection =
  | { kind: 'node'; id: string }
  | { kind: 'edge'; id: string }
  | { kind: 'document' };

interface FlowStoreSnapshot {
  documents: Map<string, FlowDocumentSchema>;
  selections: Map<string, FlowSelection>;
}

const store: FlowStoreSnapshot = {
  documents: new Map(),
  selections: new Map(),
};

const listeners = new Set<() => void>();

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
    () => (fileId ? (store.selections.get(fileId) ?? { kind: 'document' }) : { kind: 'document' }),
    () => ({ kind: 'document' }),
  );
}
