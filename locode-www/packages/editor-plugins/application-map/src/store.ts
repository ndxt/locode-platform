import { useCallback, useRef, useSyncExternalStore } from 'react';
import type {
  ApplicationMapFeaturePoint,
  ApplicationMapGraph,
  ApplicationMapMenuItem,
  ApplicationMapPlanSession,
  ApplicationMapNode,
  ApplicationMapNodeKind,
  ApplicationMapStateV1,
  ApplicationMapState,
  ApplicationMapSurfaceKind,
} from '@shenbi/application-map';
import type { ApplicationMapRuntime } from './runtime';
import type { ApplicationMapBaselineDiffSnapshot } from './baseline-diff';

export interface ApplicationMapEditorController {
  addNode: (
    kind: ApplicationMapNodeKind,
    position?: { x: number; y: number },
    parentId?: string,
    surfaceKind?: ApplicationMapSurfaceKind,
    pageType?: string,
  ) => void;
  addFeature: (surfaceId: string) => void;
  deleteFeature: (surfaceId: string, featureId: string) => void;
  updateFeature: (
    surfaceId: string,
    featureId: string,
    updater: (feature: ApplicationMapFeaturePoint) => ApplicationMapFeaturePoint,
  ) => void;
  moveFeature: (surfaceId: string, featureId: string, targetIndex: number) => void;
  addMenuItem: (menuId: string, parentItemId?: string) => void;
  deleteMenuItem: (menuId: string, menuItemId: string) => void;
  updateMenuItem: (
    menuId: string,
    menuItemId: string,
    updater: (item: ApplicationMapMenuItem) => ApplicationMapMenuItem,
  ) => void;
  moveMenuItem: (
    menuId: string,
    menuItemId: string,
    targetIndex: number,
    parentItemId?: string,
  ) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => void;
  updateNode: (nodeId: string, updater: (node: ApplicationMapNode) => ApplicationMapNode) => void;
  acceptObservedNode: (nodeId: string) => void;
  selectNode: (nodeId?: string) => void;
  selectFeature: (surfaceId: string, featureId: string) => void;
  selectMenuItem: (menuId: string, menuItemId: string) => void;
  focusNode: (nodeId: string) => void;
  scan: () => Promise<void>;
  save: () => Promise<ApplicationMapState | undefined>;
  confirmBaseline: () => Promise<void>;
  restoreBaseline: () => void;
  autoLayout: (direction?: 'horizontal' | 'vertical') => void;
  setImplementationExpanded: (expanded: boolean) => void;
  undo: () => void;
  redo: () => void;
  exportDraft: () => void;
  askAi: (scope: 'application' | 'selection') => Promise<void>;
  realize: (scope: 'page' | 'api' | 'all') => Promise<void>;
  applyPlanSession: (session: ApplicationMapPlanSession) => void;
  controlPlan: (action: 'pause' | 'resume' | 'discard') => Promise<void>;
  rebuildLegacy: () => Promise<void>;
}

export interface ApplicationMapEditorSnapshot {
  applicationId?: string | undefined;
  state?: ApplicationMapState | undefined;
  legacyState?: ApplicationMapStateV1 | undefined;
  /** Indexed live model used by production panels without materializing a wire graph. */
  runtime?: ApplicationMapRuntime | undefined;
  /**
   * Runtime snapshot whose outline-visible fields changed most recently. Position-only and edge
   * patches deliberately retain the previous reference so the virtual outline stays idle.
   */
  outlineRuntime?: ApplicationMapRuntime | undefined;
  /** Lazy compatibility view. New hot-path consumers should select `runtime`. */
  graph?: ApplicationMapGraph | undefined;
  /** Incrementally maintained baseline summary; omitted while its initial worker diff is pending. */
  baselineDiff?: ApplicationMapBaselineDiffSnapshot | undefined;
  selectedNodeId?: string | undefined;
  selectedFeatureId?: string | undefined;
  selectedMenuItemId?: string | undefined;
  implementationExpanded: boolean;
  planSession?: ApplicationMapPlanSession | undefined;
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
  implementationExpanded: false,
};

let snapshot = EMPTY_SNAPSHOT;
const listeners = new Set<() => void>();
const availabilityListeners = new Set<() => void>();
const planSessionListeners = new Set<(applicationId: string) => void>();
const latestPlanSessions = new Map<string, ApplicationMapPlanSession>();

export function getApplicationMapEditorSnapshot(): ApplicationMapEditorSnapshot {
  return snapshot;
}

export function setApplicationMapEditorSnapshot(next: ApplicationMapEditorSnapshot): void {
  const wasAvailable = Boolean(snapshot.controller);
  snapshot = next;
  for (const listener of listeners) listener();
  if (wasAvailable !== Boolean(next.controller)) {
    for (const listener of availabilityListeners) listener();
  }
}

export function clearApplicationMapEditorSnapshot(applicationId?: string): void {
  if (!applicationId || snapshot.applicationId === applicationId) {
    setApplicationMapEditorSnapshot(EMPTY_SNAPSHOT);
  }
}

/**
 * Retains the latest device-local AI proposal independently of the mounted map workspace.
 * Agent tool updates can arrive while the workbench is opening, so a fire-and-forget command is
 * not sufficient for refresh recovery.
 */
export function publishApplicationMapPlanSession(session: ApplicationMapPlanSession): void {
  latestPlanSessions.set(session.applicationId, session);
  for (const listener of planSessionListeners) listener(session.applicationId);
}

export function getPublishedApplicationMapPlanSession(
  applicationId: string,
): ApplicationMapPlanSession | undefined {
  return latestPlanSessions.get(applicationId);
}

export function clearPublishedApplicationMapPlanSession(applicationId: string): void {
  if (!latestPlanSessions.delete(applicationId)) return;
  for (const listener of planSessionListeners) listener(applicationId);
}

export function subscribePublishedApplicationMapPlanSession(
  listener: (applicationId: string) => void,
): () => void {
  planSessionListeners.add(listener);
  return () => planSessionListeners.delete(listener);
}

export function subscribeApplicationMapEditor(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function subscribeApplicationMapEditorAvailability(listener: () => void): () => void {
  availabilityListeners.add(listener);
  return () => availabilityListeners.delete(listener);
}

export function useApplicationMapEditorSelector<T>(
  selector: (value: ApplicationMapEditorSnapshot) => T,
  isEqual: (left: T, right: T) => boolean = Object.is,
): T {
  const selectorRef = useRef(selector);
  const isEqualRef = useRef(isEqual);
  const selectionRef = useRef<T | undefined>(undefined);
  const initializedRef = useRef(false);
  selectorRef.current = selector;
  isEqualRef.current = isEqual;

  const getSelection = useCallback(() => {
    const next = selectorRef.current(snapshot);
    if (initializedRef.current && isEqualRef.current(selectionRef.current as T, next)) {
      return selectionRef.current as T;
    }
    initializedRef.current = true;
    selectionRef.current = next;
    return next;
  }, []);

  return useSyncExternalStore(subscribeApplicationMapEditor, getSelection, getSelection);
}

export function useApplicationMapEditorSnapshot(): ApplicationMapEditorSnapshot {
  return useSyncExternalStore(
    subscribeApplicationMapEditor,
    getApplicationMapEditorSnapshot,
    getApplicationMapEditorSnapshot,
  );
}
