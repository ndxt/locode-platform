// ---------------------------------------------------------------------------
// useCanvasDocumentContext — bridges canvas-renderer document lifecycle
// to the host editor shell (dirty tracking, save, undo/redo dispatch).
//
// Creates a RendererDocumentProvider that structurally satisfies
// CanvasRendererDocumentContext. The provider is passed directly as the
// renderer's `documentContext` prop — no extra wrapping needed.
// ---------------------------------------------------------------------------

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RendererDocumentProvider, type FileType, type HistorySnapshot } from '@shenbi/editor-core';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import type { DocumentProvider, FileContent } from '@shenbi/editor-core';

/**
 * Host-side hook that creates a `RendererDocumentProvider` for canvas
 * renderers that manage their own document state (e.g. Gateway editor).
 *
 * The provider structurally satisfies `CanvasRendererDocumentContext`,
 * so it can be passed directly as `documentContext` to any renderer.
 *
 * Also returns `dispatch` helpers for host-initiated save/undo/redo.
 */
export function useCanvasDocumentContext(options: {
  getHistorySnapshot?: (() => HistorySnapshot<string> | undefined) | undefined;
  setHistorySnapshot?: ((snapshot: HistorySnapshot<string>) => void) | undefined;
  fileId?: string | undefined;
  fileType?: string | undefined;
  onDirtyChange: (dirty: boolean) => void;
  onSchemaChange?: ((schema: FileContent) => void) | undefined;
  onUndoRedoStateChange: (state: { canUndo: boolean; canRedo: boolean }) => void;
}): {
  context: CanvasRendererDocumentContext;
  dispatch: {
    fileId: string;
    save: () => Promise<void>;
    undo: () => void;
    redo: () => void;
    getWorkingDocument: () => FileContent;
    replaceWorkingDocument: (content: FileContent) => void;
  };
  provider: DocumentProvider;
  documentVersion: number;
} {
  const provider = useMemo(
    () =>
      new RendererDocumentProvider({
        fileId: options.fileId ?? '',
        fileType: (options.fileType ?? 'api') as FileType,
      }),
    [options.fileId, options.fileType],
  );
  const [documentVersion, setDocumentVersion] = useState(0);

  const onDirtyChangeRef = useRef(options.onDirtyChange);
  onDirtyChangeRef.current = options.onDirtyChange;
  const onSchemaChangeRef = useRef(options.onSchemaChange);
  onSchemaChangeRef.current = options.onSchemaChange;
  const onUndoRedoStateChangeRef = useRef(options.onUndoRedoStateChange);
  onUndoRedoStateChangeRef.current = options.onUndoRedoStateChange;

  // Forward only undo/redo changes through the state subscription. Dirty
  // changes are dispatched from the markDirty wrapper below: provider.notify()
  // also fires for unrelated reasons (reportUndoRedoState), and re-reading
  // state.isDirty there would re-broadcast a stale mirror value — the "saved
  // file flips back to unsaved the moment the renderer reports anything"
  // loop.
  useEffect(() => {
    return provider.subscribe((state) => {
      onUndoRedoStateChangeRef.current({ canUndo: state.canUndo, canRedo: state.canRedo });
    });
  }, [provider]);

  // Dispatch onDirtyChange per markDirty intent (deduplicated), not per
  // provider-internal state. Same-value calls stay silent.
  // Intent deduplication belongs to a document provider, not this hook's
  // lifetime: switching files (or a late save from the previous file) must not
  // suppress the next file's first edit.
  const dirtyIntent = useMemo(() => ({ value: false }), [provider]);
  useLayoutEffect(() => {
    const markDirty = provider.markDirty.bind(provider);
    const markClean = provider.markClean.bind(provider);
    provider.markDirty = (dirty: boolean) => {
      markDirty(dirty);
      if (dirtyIntent.value !== dirty) {
        dirtyIntent.value = dirty;
        onDirtyChangeRef.current(dirty);
      }
    };
    provider.markClean = () => {
      markClean();
      dirtyIntent.value = false;
    };
    return () => {
      provider.markDirty = markDirty;
      provider.markClean = markClean;
    };
  }, [dirtyIntent, provider]);

  useEffect(
    () => () => {
      provider.dispose();
    },
    [provider],
  );

  // Intercept replaceDocument to also forward schema to host
  const origReplaceDocument = useMemo(() => provider.replaceDocument.bind(provider), [provider]);
  useLayoutEffect(() => {
    provider.replaceDocument = (content) => {
      const previousDocument = provider.getDocument();
      origReplaceDocument(content);
      if (provider.getDocument() !== previousDocument) {
        setDocumentVersion((version) => version + 1);
      }
      onSchemaChangeRef.current?.(content);
    };
    provider.syncSchema = provider.replaceDocument;
    return () => {
      provider.replaceDocument = origReplaceDocument;
      provider.syncSchema = origReplaceDocument;
    };
  }, [origReplaceDocument, provider]);

  // The provider structurally satisfies CanvasRendererDocumentContext
  const context = useMemo(
    () =>
      Object.assign(provider, {
        getHistorySnapshot: options.getHistorySnapshot,
        setHistorySnapshot: options.setHistorySnapshot,
      }) as CanvasRendererDocumentContext,
    [provider, options.getHistorySnapshot, options.setHistorySnapshot],
  );

  const dispatch = useMemo(
    () => ({
      fileId: provider.fileId,
      save: async () => {
        try {
          await provider.save();
        } finally {
          // A save dispatch runs when the host takes the renderer's content
          // (pre-persist flush) or after it acknowledged the save. Either way
          // the renderer-side dirty mirror must not stay ahead of the host
          // truth; clearing it silently (no broadcast) keeps the next genuine
          // markDirty(true) deliverable instead of swallowed by the
          // same-value guard.
          provider.markClean();
        }
      },
      undo: () => provider.undo(),
      redo: () => provider.redo(),
      getWorkingDocument: () => provider.getWorkingDocument(),
      replaceWorkingDocument: (content: FileContent) => provider.replaceWorkingDocument(content),
    }),
    [provider],
  );

  return { context, dispatch, provider, documentVersion };
}
