// ---------------------------------------------------------------------------
// useGatewayHistory — undo/redo + dirty tracking for gateway documents
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, sameFileContent, type HistorySnapshot } from '@shenbi/editor-core';
import type { GatewayDocumentSchema } from '../types';

export interface GatewayHistoryCacheEntry {
  snapshot: HistorySnapshot<GatewayDocumentSchema>;
  savedSnapshot: GatewayDocumentSchema;
}

let nextWorkspaceId = 0;

/** Owned by one workspace; closed-file leases cannot repopulate the cache. */
export class GatewayHistoryStore {
  readonly identity = ++nextWorkspaceId;
  private entries = new Map<string, GatewayHistoryCacheEntry>();
  private leases = new Map<string, symbol>();
  private active = true;

  constructor(private readonly getOpenFileIds: () => ReadonlySet<string>) {}

  retainOpenFiles(): void {
    const open = this.getOpenFileIds();
    for (const key of this.leases.keys()) {
      if (!open.has(key)) {
        this.entries.delete(key);
        this.leases.delete(key);
      }
    }
  }

  connect(subscribe: (callback: () => void) => () => void): () => void {
    this.active = true;
    this.retainOpenFiles();
    const unsubscribe = subscribe(() => this.retainOpenFiles());
    return () => {
      unsubscribe();
      this.active = false;
      this.entries.clear();
    };
  }

  acquire(key: string) {
    const token = this.leases.get(key) ?? Symbol(key);
    this.leases.set(key, token);
    return {
      get: () => this.entries.get(key),
      set: (entry: GatewayHistoryCacheEntry) => {
        if (this.active && this.leases.get(key) === token && this.getOpenFileIds().has(key)) {
          this.entries.set(key, entry);
        }
      },
    };
  }
}

export interface GatewayHistoryState {
  /** Current document state */
  document: GatewayDocumentSchema;
  /** Whether the document has unsaved modifications */
  isDirty: boolean;
  /** Whether undo is available */
  canUndo: boolean;
  /** Whether redo is available */
  canRedo: boolean;
  /** Push a new document state (creates an undo point) */
  pushState: (doc: GatewayDocumentSchema) => void;
  /** Undo to previous state; returns the restored document or undefined */
  undo: () => GatewayDocumentSchema | undefined;
  /** Redo to next state; returns the restored document or undefined */
  redo: () => GatewayDocumentSchema | undefined;
  /** Confirm the actual saved baseline while retaining newer edits. */
  markSaved: (document: GatewayDocumentSchema) => void;
  /** Replace the document without creating an undo point (e.g. initial load) */
  reset: (doc: GatewayDocumentSchema) => void;
  /** Start a batched history update for continuous interactions like dragging */
  lock: () => void;
  /** Commit the current batched interaction as a single undo step */
  commit: () => boolean;
  /** Whether a batched interaction is currently in progress */
  isLocked: boolean;
}

export function useGatewayHistory(
  initialDocument: GatewayDocumentSchema,
  options?: {
    cacheKey?: string | undefined;
    store?: GatewayHistoryStore | undefined;
    isDirty?: boolean | undefined;
  },
): GatewayHistoryState {
  const cacheKey = options?.cacheKey;
  const cache = useMemo(
    () => (cacheKey ? options?.store?.acquire(cacheKey) : undefined),
    [cacheKey, options?.store],
  );
  const storedEntry = cache?.get();
  // A save can finish while this tab is unmounted. The host's confirmed body
  // supersedes the cached baseline without discarding matching undo history.
  const cachedEntry =
    options?.isDirty === false &&
    storedEntry &&
    !sameFileContent(storedEntry.snapshot.current, initialDocument)
      ? undefined
      : storedEntry;
  const initialSavedSnapshot =
    options?.isDirty === false ? initialDocument : (cachedEntry?.savedSnapshot ?? initialDocument);
  const historyRef = useRef<History<GatewayDocumentSchema> | null>(null);
  if (!historyRef.current) {
    historyRef.current = new History(initialDocument, { maxSize: 100 });
    if (cachedEntry) {
      historyRef.current.importSnapshot(cachedEntry.snapshot);
    }
  }

  const history = historyRef.current;
  const [document, setDocument] = useState(history.getCurrent());
  const [isDirty, setIsDirty] = useState(
    !sameFileContent(history.getCurrent(), initialSavedSnapshot),
  );
  const [canUndo, setCanUndo] = useState(history.canUndo());
  const [canRedo, setCanRedo] = useState(history.canRedo());
  const [isLocked, setIsLocked] = useState(false);

  // Track the saved snapshot for dirty comparison
  const savedSnapshotRef = useRef(initialSavedSnapshot);

  const persistCache = useCallback(() => {
    if (!cache) {
      return;
    }
    cache.set({
      snapshot: historyRef.current!.exportSnapshot(),
      savedSnapshot: savedSnapshotRef.current,
    });
  }, [cache]);

  const syncHistoryFlags = useCallback(() => {
    const h = historyRef.current!;
    setCanUndo(h.canUndo());
    setCanRedo(h.canRedo());
  }, []);

  const pushState = useCallback(
    (doc: GatewayDocumentSchema) => {
      const h = historyRef.current!;
      h.push(doc);
      setDocument(doc);
      setIsDirty(!sameFileContent(doc, savedSnapshotRef.current));
      syncHistoryFlags();
      persistCache();
    },
    [persistCache, syncHistoryFlags],
  );

  const undo = useCallback(() => {
    const h = historyRef.current!;
    const prev = h.undo();
    if (prev === undefined) return undefined;
    setDocument(prev);
    setIsDirty(!sameFileContent(prev, savedSnapshotRef.current));
    syncHistoryFlags();
    persistCache();
    return prev;
  }, [persistCache, syncHistoryFlags]);

  const redo = useCallback(() => {
    const h = historyRef.current!;
    const next = h.redo();
    if (next === undefined) return undefined;
    setDocument(next);
    setIsDirty(!sameFileContent(next, savedSnapshotRef.current));
    syncHistoryFlags();
    persistCache();
    return next;
  }, [persistCache, syncHistoryFlags]);

  const markSaved = useCallback(
    (savedDocument: GatewayDocumentSchema) => {
      const h = historyRef.current!;
      savedSnapshotRef.current = savedDocument;
      setIsDirty(!sameFileContent(h.getCurrent(), savedSnapshotRef.current));
      persistCache();
    },
    [persistCache],
  );

  const reset = useCallback(
    (doc: GatewayDocumentSchema) => {
      const h = historyRef.current!;
      h.clear(doc);
      savedSnapshotRef.current = doc;
      setDocument(doc);
      setIsDirty(false);
      setCanUndo(false);
      setCanRedo(false);
      setIsLocked(false);
      persistCache();
    },
    [persistCache],
  );

  const lock = useCallback(() => {
    const h = historyRef.current!;
    h.lock();
    setIsLocked(h.isLocked());
  }, []);

  const commit = useCallback(() => {
    const h = historyRef.current!;
    const committed = h.commit();
    setDocument(h.getCurrent());
    setIsLocked(h.isLocked());
    setIsDirty(!sameFileContent(h.getCurrent(), savedSnapshotRef.current));
    syncHistoryFlags();
    persistCache();
    return committed;
  }, [persistCache, syncHistoryFlags]);

  useEffect(() => {
    persistCache();
  }, [persistCache]);

  return useMemo(
    () => ({
      document,
      isDirty,
      canUndo,
      canRedo,
      pushState,
      undo,
      redo,
      markSaved,
      reset,
      lock,
      commit,
      isLocked,
    }),
    [
      document,
      isDirty,
      canUndo,
      canRedo,
      pushState,
      undo,
      redo,
      markSaved,
      reset,
      lock,
      commit,
      isLocked,
    ],
  );
}
