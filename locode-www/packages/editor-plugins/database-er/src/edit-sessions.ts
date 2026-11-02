import { erText } from './i18n';
import type { DatabaseERDocument } from './types';
import { useCallback, useState, useSyncExternalStore } from 'react';
import {
  assertWorkspaceWritable,
  EDITOR_UNSAVED_TAB_REASON,
  registerWorkspaceProtection,
} from '@shenbi/editor-core';
import { useDatabaseErStore } from './store';
import { tableIdentityKey } from './table-identity';

/** Owned by a workspace host. Switching tabs retains buffers; closing releases them. */
export class DatabaseEditSessions {
  private files = new Map<string, Map<string, DatabaseEditSession>>();
  private listeners = new Set<() => void>();
  private revision = 0;
  private protections = new Map<string, ReturnType<typeof registerWorkspaceProtection>>();
  private active = true;
  private designs = new Map<string, { scope?: string | undefined; resources: string[] }>();
  constructor(
    private openFiles: () => Set<string>,
    private markDirty: (id: string) => void,
    private isDirty: (id: string) => boolean = () => false,
  ) {}
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getRevision = () => this.revision;
  private notify = () => {
    this.revision += 1;
    for (const listener of this.listeners) listener();
  };
  getDraftEdits(fileId: string): ReadonlyMap<string, readonly unknown[]> {
    const edits = new Map<string, readonly unknown[]>();
    for (const [identity, session] of this.files.get(fileId) ?? []) {
      if (!session.structurePending) continue;
      const rows = session.get<unknown>('structureRows');
      if (Array.isArray(rows)) edits.set(identity, rows);
    }
    return edits;
  }
  trackDesign(fileId: string, document: DatabaseERDocument) {
    this.designs.set(fileId, {
      scope: document.protectionScope,
      resources: (document.resources ?? []).map((r) => r.resourceId),
    });
    this.ensureProtection(document.protectionScope);
  }
  acquire(
    fileId: string,
    resourceId: string,
    tableName: string,
    scope?: string,
  ): DatabaseEditSession {
    const key = tableIdentityKey(resourceId, tableName);
    let tables = this.files.get(fileId);
    if (!tables) {
      tables = new Map();
      this.files.set(fileId, tables);
    }
    let session = tables.get(key);
    if (!session) {
      session = new DatabaseEditSession(
        () =>
          this.active &&
          this.openFiles().has(fileId) &&
          this.files.get(fileId)?.get(key) === session,
        () => {
          if (session!.pending) this.markDirty(fileId);
          this.protections.get(scope ?? '')?.refresh();
        },
        () => {
          if (scope) assertWorkspaceWritable(scope, fileId);
        },
        scope,
      );
      tables.set(key, session);
      session.subscribe(this.notify);
    }
    this.ensureProtection(scope);
    return session;
  }
  private ensureProtection(scope?: string) {
    if (scope && !this.protections.has(scope))
      this.protections.set(
        scope,
        registerWorkspaceProtection(scope, () => {
          const blocked: Record<string, string> = {};
          for (const [id, buffers] of this.files)
            for (const [identity, buffer] of buffers) {
              if (buffer.scope !== scope || !buffer.pending) continue;
              blocked[id] = blocked[`dbtable:${identity}`] = erText(
                'ui.skippedTheTableEditorHasUnsavedChangesOrIsSaving',
              );
            }
          for (const [id, design] of this.designs)
            if (design.scope === scope && this.isDirty(id)) {
              blocked[id] = EDITOR_UNSAVED_TAB_REASON;
              for (const resource of design.resources)
                blocked[`dbresource:${resource}`] = blocked[id]!;
            }
          return blocked;
        }),
      );
  }
  connect(subscribe: (listener: () => void) => () => void): () => void {
    this.active = true;
    const collect = () => {
      const open = this.openFiles();
      let removed = false;
      for (const id of this.designs.keys())
        if (!open.has(id)) {
          this.designs.delete(id);
          useDatabaseErStore.getState().removeDocument(id);
        }
      for (const [id, tables] of this.files) {
        if (!open.has(id)) {
          for (const session of tables.values()) session.dispose();
          this.files.delete(id);
          removed = true;
          useDatabaseErStore.getState().removeDocument(id);
        } else if ([...tables.values()].some((session) => session.pending)) this.markDirty(id);
      }
      for (const protection of this.protections.values()) protection.refresh();
      if (removed) this.notify();
    };
    const unsubscribe = subscribe(collect);
    collect();
    return () => {
      this.active = false;
      unsubscribe();
      for (const tables of this.files.values())
        for (const session of tables.values()) session.dispose();
      for (const id of this.files.keys()) useDatabaseErStore.getState().removeDocument(id);
      this.files.clear();
      for (const id of this.designs.keys()) useDatabaseErStore.getState().removeDocument(id);
      this.designs.clear();
      for (const p of this.protections.values()) p.dispose();
      this.protections.clear();
      this.notify();
    };
  }
}

export class DatabaseEditSession {
  private values = new Map<string, unknown>();
  private listeners = new Set<() => void>();
  private states = new Map<string, { dirty: boolean; saving: boolean }>();
  constructor(
    private live: () => boolean,
    private changed: () => void,
    readonly assertWritable: () => void,
    readonly scope?: string,
  ) {}
  get pending() {
    return [...this.states.values()].some((s) => s.dirty || s.saving);
  }
  get structurePending() {
    const state = this.states.get('structure');
    return state?.dirty === true || state?.saving === true;
  }
  get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }
  set<T>(key: string, value: T): void {
    if (!this.live()) return;
    this.values.set(key, value);
    for (const listener of this.listeners) listener();
  }
  report(key: string, state: { dirty: boolean; saving: boolean }) {
    if (!this.live()) return;
    const previous = this.states.get(key);
    this.states.set(key, state);
    this.changed();
    if (previous?.dirty !== state.dirty || previous?.saving !== state.saving)
      for (const listener of this.listeners) listener();
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  dispose() {
    this.values.clear();
    this.states.clear();
    this.listeners.clear();
  }
}

export function useDatabaseEditState<T>(
  session: DatabaseEditSession | undefined,
  key: string,
  initial: T | (() => T),
) {
  const [fallback, setFallback] = useState(initial);
  const subscribe = useCallback(
    (listener: () => void) => session?.subscribe(listener) ?? (() => {}),
    [session],
  );
  const read = useCallback(() => session?.get<T>(key) ?? fallback, [session, key, fallback]);
  const value = useSyncExternalStore(subscribe, read, read);
  const set = useCallback(
    (next: T | ((value: T) => T)) => {
      const current = session?.get<T>(key) ?? fallback;
      const result = typeof next === 'function' ? (next as (value: T) => T)(current) : next;
      if (session) session.set(key, result);
      else setFallback(result);
    },
    [session, key, fallback],
  );
  return [value, set] as const;
}
