import type React from 'react';
import { OntologyValidationController } from './validation-report';
import type { OntologyDiagnosticFocus } from './DiagnosticFocus';

export type OntologyLayer = 'all' | 'objects' | 'actions' | 'policies';
export type OntologyViewport = { x: number; y: number; zoom: number };
export type OntologyPositions = Record<string, { x: number; y: number }>;
export interface OntologyViewState {
  view: 'graph' | 'json';
  layer: OntologyLayer;
  selected: string[];
  selectedByLayer: Partial<Record<OntologyLayer, string[]>>;
  search: string;
  drawer: { object: number; property?: number } | undefined;
  viewports: Partial<Record<OntologyLayer, OntologyViewport>>;
  positions: OntologyPositions;
  reveal: { target: string; sequence: number } | undefined;
  diagnostic: OntologyDiagnosticFocus | undefined;
}
const initial = (): OntologyViewState => ({
  view: 'graph',
  layer: 'all',
  selected: [],
  selectedByLayer: {},
  search: '',
  drawer: undefined,
  viewports: {},
  positions: {},
  reveal: undefined,
  diagnostic: undefined,
});

/** Workspace-owned UI only. The host document session remains the sole working copy. */
export class OntologySessionStore {
  private validations = new Map<string, OntologyValidationController>();
  private validationListeners = new Set<() => void>();
  validation(fileId: string) {
    let controller = this.validations.get(fileId);
    if (!controller) {
      controller = new OntologyValidationController();
      let report = controller.getSnapshot().report;
      const validation = controller;
      controller.subscribe(() => {
        const snapshot = validation.getSnapshot();
        if (snapshot.status !== 'complete' || snapshot.report !== report) {
          let changed = false;
          for (const entry of this.entries.values()) {
            if (entry.state.diagnostic?.validationFileId !== fileId) continue;
            entry.state = { ...entry.state, diagnostic: undefined };
            changed = true;
          }
          if (changed) this.listeners.forEach((listener) => listener());
        }
        report = snapshot.report;
        this.validationListeners.forEach((listener) => listener());
      });
      this.validations.set(fileId, controller);
    }
    return controller;
  }
  subscribeValidation = (listener: () => void) => {
    this.validationListeners.add(listener);
    return () => {
      this.validationListeners.delete(listener);
    };
  };
  private static nextIdentity = 0;
  readonly identity = ++OntologySessionStore.nextIdentity;
  private entries = new Map<string, { state: OntologyViewState; token: symbol }>();
  private inspectors = new Map<string, React.ReactNode>();
  private listeners = new Set<() => void>();
  private inspectorListeners = new Set<() => void>();
  private panels = new Map<
    string,
    {
      fields?: React.ReactNode;
      review?: React.ReactNode;
      count?: number | undefined;
    }
  >();
  private badgeListeners = new Set<() => void>();
  subscribeBadges = (listener: () => void) => {
    this.badgeListeners.add(listener);
    return () => {
      this.badgeListeners.delete(listener);
    };
  };
  private edits = new Map<string, () => void>();
  private active = true;
  getPanel = (key: string, tab: 'fields' | 'review') => this.panels.get(key)?.[tab] ?? null;
  getReviewCount = (key: string) => this.panels.get(key)?.count;
  setPanel(key: string, tab: 'fields' | 'review', content: React.ReactNode, count?: number) {
    const previous = this.panels.get(key);
    this.panels.set(key, {
      ...this.panels.get(key),
      [tab]: content,
      ...(tab === 'review' ? { count } : {}),
    });
    if (tab === 'review' && previous?.count !== count)
      this.badgeListeners.forEach((listener) => listener());
    this.inspectorListeners.forEach((listener) => listener());
  }
  registerEdit(key: string, commit: () => void) {
    this.edits.set(key, commit);
    return () => {
      if (this.edits.get(key) === commit) this.edits.delete(key);
    };
  }
  commitEdit = (key: string) => this.edits.get(key)?.();
  clearPanels(key: string) {
    this.panels.delete(key);
    this.edits.delete(key);
    this.inspectorListeners.forEach((listener) => listener());
  }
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
    for (const key of this.validations.keys())
      if (!open.has(key)) {
        this.validations.get(key)?.dispose();
        this.validations.delete(key);
      }
    for (const key of this.entries.keys())
      if (!open.has(key)) {
        this.entries.delete(key);
        this.inspectors.delete(key);
        this.panels.delete(key);
        this.edits.delete(key);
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
      this.validations.forEach((controller) => controller.dispose());
      this.validations.clear();
      this.inspectors.clear();
      this.panels.clear();
      this.edits.clear();
    };
  }
}
export type OntologySession = ReturnType<OntologySessionStore['acquire']>;
