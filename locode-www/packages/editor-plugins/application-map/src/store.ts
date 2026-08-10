import { useSyncExternalStore } from 'react';
import type {
  ApplicationMapGraph,
  ApplicationMapInteractionKind,
  ApplicationMapNode,
  ApplicationMapNodeKind,
  ApplicationMapState,
} from '@shenbi/application-map';

export interface ApplicationMapEditorController {
  addNode: (
    kind: ApplicationMapNodeKind,
    position?: { x: number; y: number },
    parentId?: string,
    interactionKind?: ApplicationMapInteractionKind,
  ) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  updateNode: (nodeId: string, updater: (node: ApplicationMapNode) => ApplicationMapNode) => void;
  acceptObservedNode: (nodeId: string) => void;
  selectNode: (nodeId?: string) => void;
  focusNode: (nodeId: string) => void;
  scan: () => Promise<void>;
  save: () => Promise<ApplicationMapState | undefined>;
  confirmBaseline: () => Promise<void>;
  restoreBaseline: () => void;
  autoLayout: (direction?: 'horizontal' | 'vertical') => void;
  setShowApiNodes: (show: boolean) => void;
  undo: () => void;
  redo: () => void;
  exportDraft: () => void;
  askAi: (scope: 'application' | 'selection') => Promise<void>;
}

export interface ApplicationMapEditorSnapshot {
  applicationId?: string | undefined;
  state?: ApplicationMapState | undefined;
  graph?: ApplicationMapGraph | undefined;
  selectedNodeId?: string | undefined;
  loading: boolean;
  scanning: boolean;
  saving: boolean;
  dirty: boolean;
  conflict: boolean;
  remoteUpdateAvailable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  statusText: string;
  controller?: ApplicationMapEditorController | undefined;
}

const EMPTY_SNAPSHOT: ApplicationMapEditorSnapshot = {
  loading: false,
  scanning: false,
  saving: false,
  dirty: false,
  conflict: false,
  remoteUpdateAvailable: false,
  canUndo: false,
  canRedo: false,
  statusText: '尚未打开应用地图',
};

let snapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();

export function getApplicationMapEditorSnapshot(): ApplicationMapEditorSnapshot {
  return snapshot;
}

export function setApplicationMapEditorSnapshot(next: ApplicationMapEditorSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function clearApplicationMapEditorSnapshot(applicationId?: string): void {
  if (!applicationId || snapshot.applicationId === applicationId) {
    setApplicationMapEditorSnapshot(EMPTY_SNAPSHOT);
  }
}

export function subscribeApplicationMapEditor(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useApplicationMapEditorSnapshot(): ApplicationMapEditorSnapshot {
  return useSyncExternalStore(
    subscribeApplicationMapEditor,
    getApplicationMapEditorSnapshot,
    getApplicationMapEditorSnapshot,
  );
}
