import type React from 'react';

export type OntologyLayer = 'objects' | 'actions' | 'policies';
export type OntologyViewport = { x: number; y: number; zoom: number };
export type OntologyPositions = Record<string, { x: number; y: number }>;
export interface OntologyViewState {
  view: 'graph' | 'json';
  layer: OntologyLayer;
  selected: string[];
  selectedByLayer: Partial<Record<OntologyLayer, string[]>>;
  search: string;
  drawer: { object: number; property?: number } | undefined;
  drawerHeight: number;
  viewports: Partial<Record<OntologyLayer, OntologyViewport>>;
  positions: OntologyPositions;
  reveal: { target: string; sequence: number } | undefined;
}
const initial = (): OntologyViewState => ({
  view: 'graph',
  layer: 'objects',
  selected: [],
  selectedByLayer: {},
  search: '',
  drawer: undefined,
  drawerHeight: 360,
  viewports: {},
  positions: {},
  reveal: undefined,
});

/** Workspace-owned UI only. The host document session remains the sole working copy. */
export class OntologySessionStore {
  private static nextIdentity = 0;
  readonly identity = ++OntologySessionStore.nextIdentity;
  private entries = new Map<string, { state: OntologyViewState; token: symbol }>();
  private inspectors = new Map<string, React.ReactNode>();
  private listeners = new Set<() => void>();
  private inspectorListeners = new Set<() => void>();
  private active = true;
  constructor(private readonly getOpenFileIds?: () => ReadonlySet<string>) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  subscribeInspector = (listener: () => void) => {
    this.inspectorListeners.add(listener);
    return () => {
      this.inspectorListeners.delete(listener);
    };
  };
  getInspector = (key: string) => this.inspectors.get(key) ?? null;
  setInspector(key: string, content: React.ReactNode) {
    if (content == null) this.inspectors.delete(key);
    else this.inspectors.set(key, content);
    this.inspectorListeners.forEach((listener) => listener());
  }
  acquire(key: string) {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { state: initial(), token: Symbol(key) };
      this.entries.set(key, entry);
    }
    const lease = entry;
    return {
      get: () => lease.state,
      update: (
        patch:
          | Partial<OntologyViewState>
          | ((state: OntologyViewState) => Partial<OntologyViewState>),
      ) => {
        if (
          !this.active ||
          this.entries.get(key) !== lease ||
          (this.getOpenFileIds && !this.getOpenFileIds().has(key))
        )
          return;
        lease.state = {
          ...lease.state,
          ...(typeof patch === 'function' ? patch(lease.state) : patch),
        };
        this.listeners.forEach((listener) => listener());
      },
    };
  }
  retainOpenFiles() {
    const open = this.getOpenFileIds?.();
    if (!open) return;
    for (const key of this.entries.keys())
      if (!open.has(key)) {
        this.entries.delete(key);
        this.inspectors.delete(key);
      }
    this.inspectorListeners.forEach((listener) => listener());
  }
  connect(subscribe: (listener: () => void) => () => void) {
    this.active = true;
    this.retainOpenFiles();
    const unsubscribe = subscribe(() => this.retainOpenFiles());
    return () => {
      unsubscribe();
      this.active = false;
      this.entries.clear();
      this.inspectors.clear();
    };
  }
}
export type OntologySession = ReturnType<OntologySessionStore['acquire']>;
