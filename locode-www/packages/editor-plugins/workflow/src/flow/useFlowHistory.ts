import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, type HistorySnapshot } from '@shenbi/editor-core';
import type { FlowDocumentSchema } from '../types';

interface FlowHistoryCacheEntry {
  snapshot: HistorySnapshot<FlowDocumentSchema>;
  savedSnapshot: FlowDocumentSchema;
}

const flowHistoryCache = new Map<string, FlowHistoryCacheEntry>();

export interface FlowHistoryState {
  document: FlowDocumentSchema;
  isDirty: boolean;
  canUndo: boolean;
  canRedo: boolean;
  pushState: (document: FlowDocumentSchema) => void;
  replaceRemoteSnapshot: (document: FlowDocumentSchema) => void;
  undo: () => FlowDocumentSchema | undefined;
  redo: () => FlowDocumentSchema | undefined;
  markSaved: () => void;
  reset: (document: FlowDocumentSchema) => void;
}

export function useFlowHistory(
  initialDocument: FlowDocumentSchema,
  options?: {
    cacheKey?: string | undefined;
  },
): FlowHistoryState {
  const cacheKey = options?.cacheKey;
  const cachedEntry = cacheKey ? flowHistoryCache.get(cacheKey) : undefined;
  const historyRef = useRef<History<FlowDocumentSchema> | null>(null);
  if (!historyRef.current) {
    historyRef.current = new History(initialDocument, { maxSize: 100 });
    if (cachedEntry) {
      historyRef.current.importSnapshot(cachedEntry.snapshot);
    }
  }

  const [document, setDocument] = useState(historyRef.current.getCurrent());
  const [isDirty, setIsDirty] = useState(
    cachedEntry ? cachedEntry.snapshot.current !== cachedEntry.savedSnapshot : false,
  );
  const [canUndo, setCanUndo] = useState(historyRef.current.canUndo());
  const [canRedo, setCanRedo] = useState(historyRef.current.canRedo());
  const savedSnapshotRef = useRef(cachedEntry?.savedSnapshot ?? initialDocument);

  const persistCache = useCallback(() => {
    if (!cacheKey || !historyRef.current) {
      return;
    }
    flowHistoryCache.set(cacheKey, {
      snapshot: historyRef.current.exportSnapshot(),
      savedSnapshot: savedSnapshotRef.current,
    });
  }, [cacheKey]);

  const syncFlags = useCallback(() => {
    const history = historyRef.current!;
    setCanUndo(history.canUndo());
    setCanRedo(history.canRedo());
  }, []);

  const pushState = useCallback(
    (nextDocument: FlowDocumentSchema) => {
      const history = historyRef.current!;
      history.push(nextDocument);
      setDocument(nextDocument);
      setIsDirty(true);
      syncFlags();
      persistCache();
    },
    [persistCache, syncFlags],
  );

  const replaceRemoteSnapshot = useCallback(
    (nextDocument: FlowDocumentSchema) => {
      const history = historyRef.current!;
      history.replaceCurrent(nextDocument);
      savedSnapshotRef.current = nextDocument;
      setDocument(nextDocument);
      setIsDirty(false);
      syncFlags();
      persistCache();
    },
    [persistCache, syncFlags],
  );

  const undo = useCallback(() => {
    const history = historyRef.current!;
    const previousDocument = history.undo();
    if (!previousDocument) {
      return undefined;
    }
    setDocument(previousDocument);
    setIsDirty(previousDocument !== savedSnapshotRef.current);
    syncFlags();
    persistCache();
    return previousDocument;
  }, [persistCache, syncFlags]);

  const redo = useCallback(() => {
    const history = historyRef.current!;
    const nextDocument = history.redo();
    if (!nextDocument) {
      return undefined;
    }
    setDocument(nextDocument);
    setIsDirty(nextDocument !== savedSnapshotRef.current);
    syncFlags();
    persistCache();
    return nextDocument;
  }, [persistCache, syncFlags]);

  const markSaved = useCallback(() => {
    const history = historyRef.current!;
    savedSnapshotRef.current = history.getCurrent();
    setIsDirty(false);
    persistCache();
  }, [persistCache]);

  const reset = useCallback(
    (nextDocument: FlowDocumentSchema) => {
      const history = historyRef.current!;
      history.clear(nextDocument);
      savedSnapshotRef.current = nextDocument;
      setDocument(nextDocument);
      setIsDirty(false);
      setCanUndo(false);
      setCanRedo(false);
      persistCache();
    },
    [persistCache],
  );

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
      replaceRemoteSnapshot,
      undo,
      redo,
      markSaved,
      reset,
    }),
    [
      canRedo,
      canUndo,
      document,
      isDirty,
      markSaved,
      pushState,
      redo,
      replaceRemoteSnapshot,
      reset,
      undo,
    ],
  );
}
