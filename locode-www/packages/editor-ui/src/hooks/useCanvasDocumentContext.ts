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
    save: () => Promise<void>;
    undo: () => void;
    redo: () => void;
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

  // Subscribe to provider state changes and forward to host callbacks
  useEffect(() => {
    return provider.subscribe((state) => {
      onDirtyChangeRef.current(state.isDirty);
      onUndoRedoStateChangeRef.current({ canUndo: state.canUndo, canRedo: state.canRedo });
    });
  }, [provider]);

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
      save: () => provider.save(),
      undo: () => provider.undo(),
      redo: () => provider.redo(),
    }),
    [provider],
  );

  return { context, dispatch, provider, documentVersion };
}
