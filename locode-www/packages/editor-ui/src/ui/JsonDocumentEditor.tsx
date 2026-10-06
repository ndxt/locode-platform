import { createDisplayError } from '@shenbi/i18n/core';
import { i18n, useCurrentLocale, useDisplayMessageState } from '@shenbi/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History } from '@shenbi/editor-core';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';

interface JsonDocumentEditorProps {
  content?: object | string | undefined;
  document?: CanvasRendererDocumentContext | undefined;
  readOnlyReason?: string | undefined;
  /** A new request switches to the form without replacing content or history. */
  formActivation?: number | undefined;
  formLabel?: string | undefined;
  renderForm?:
    | ((value: object, onChange: (value: object) => void, readOnly: boolean) => React.ReactNode)
    | undefined;
}

function parseDocument(source: string): object {
  const value: unknown = JSON.parse(source);
  if (!value || typeof value !== 'object')
    throw createDisplayError(() =>
      i18n.t('shellChrome.document.jsonObjectRequired', { ns: 'editorUi' }),
    );
  return value;
}

export interface JsonDocumentSessionOptions {
  content?: object | string | undefined;
  document?: CanvasRendererDocumentContext | undefined;
  readOnlyReason?: string | undefined;
}

/** One canonical working copy and the host-owned history, independent of its presentation. */
export function useJsonDocumentSession({
  content,
  document,
  readOnlyReason,
}: JsonDocumentSessionOptions) {
  const serialized = typeof content === 'string' ? content : JSON.stringify(content ?? {}, null, 2);
  const [source, setSource] = useState(serialized);
  const [error, setError] = useDisplayMessageState();
  const history = useRef(new History(serialized, { maxSize: 100 }));
  const historyInitialized = useRef(false);
  if (!historyInitialized.current) {
    const saved = document?.getHistorySnapshot?.();
    if (saved) {
      let matches = saved.current === serialized;
      try {
        matches ||=
          JSON.stringify(JSON.parse(saved.current)) === JSON.stringify(JSON.parse(serialized));
      } catch {
        /* Invalid text must match exactly. */
      }
      if (matches) history.current.importSnapshot(saved);
    }
    historyInitialized.current = true;
  }
  const sourceRef = useRef(source);
  const lastEmitted = useRef(JSON.stringify(content));
  const lastReceived = useRef(JSON.stringify(content));
  useEffect(() => {
    if (JSON.stringify(content) === lastReceived.current) return;
    lastReceived.current = JSON.stringify(content);
    if (JSON.stringify(content) === lastEmitted.current) return;
    lastEmitted.current = JSON.stringify(content);
    sourceRef.current = serialized;
    history.current.unlock();
    history.current.clear(serialized);
    setSource(serialized);
    setError('');
  }, [content, serialized]);
  useEffect(() => {
    document?.setHistorySnapshot?.(history.current.exportSnapshot());
  }, [document, source, content]);
  const publish = useCallback(
    (text: string) => {
      sourceRef.current = text;
      setSource(text);
      document?.markDirty(true);
      let value: object | string = text;
      try {
        value = parseDocument(text);
        setError('');
      } catch (cause) {
        setError(() =>
          cause instanceof Error
            ? cause.message
            : i18n.t('shellChrome.document.invalidJson', { ns: 'editorUi' }),
        );
      }
      // Keep incomplete JSON in the host working copy too; saving still requires valid JSON.
      lastEmitted.current = JSON.stringify(value);
      document?.replaceDocument?.(value);
    },
    [document],
  );
  const editStart = useRef<string | undefined>(undefined);
  const commitEdit = useCallback(() => {
    if (editStart.current === history.current.getCurrent()) history.current.unlock();
    else history.current.commit();
    editStart.current = undefined;
    document?.setHistorySnapshot?.(history.current.exportSnapshot());
    document?.reportUndoRedoState?.({
      canUndo: !readOnlyReason && (history.current.canUndo() || history.current.isBatchDirty()),
      canRedo: !readOnlyReason && history.current.canRedo(),
    });
  }, [document, readOnlyReason]);
  const beginEdit = useCallback(() => {
    if (!readOnlyReason && !history.current.isLocked()) {
      editStart.current = history.current.getCurrent();
      history.current.lock();
    }
  }, [readOnlyReason]);
  const lifecycle = useRef({ document, commitEdit });
  lifecycle.current = { document, commitEdit };
  useEffect(() => () => lifecycle.current.commitEdit(), []);
  const change = useCallback(
    (text: string) => {
      if (readOnlyReason || text === sourceRef.current) return;
      history.current.push(text);
      publish(text);
    },
    [readOnlyReason, publish],
  );
  useEffect(
    () =>
      document?.registerWorkingDocumentHandlers?.({
        get: () => {
          try {
            return parseDocument(sourceRef.current);
          } catch {
            return sourceRef.current;
          }
        },
        replace: (content) => {
          if (readOnlyReason) throw createDisplayError(() => readOnlyReason);
          const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
          parseDocument(text);
          commitEdit();
          change(text);
        },
      }),
    [document, readOnlyReason, commitEdit, change],
  );
  useEffect(() => {
    const undo = document?.onUndoRequest?.(() => {
      if (readOnlyReason) return;
      commitEdit();
      const text = history.current.undo();
      if (text !== undefined) publish(text);
    });
    const redo = document?.onRedoRequest?.(() => {
      if (readOnlyReason) return;
      commitEdit();
      const text = history.current.redo();
      if (text !== undefined) publish(text);
    });
    document?.reportUndoRedoState?.({
      canUndo: !readOnlyReason && (history.current.canUndo() || history.current.isBatchDirty()),
      canRedo: !readOnlyReason && history.current.canRedo(),
    });
    return () => {
      undo?.();
      redo?.();
    };
  }, [document, readOnlyReason, source, content, publish, commitEdit]);
  useEffect(
    () =>
      document?.onSaveRequest(() => {
        if (readOnlyReason) return;
        commitEdit();
        try {
          const value = parseDocument(sourceRef.current);
          lastEmitted.current = JSON.stringify(value);
          document.replaceDocument?.(value);
          // The save is being taken by the host (pre-persist flush); the
          // renderer-side dirty mirror must not stay ahead of the host truth
          // or the next state notify would re-flag the file as dirty.
          document.markClean?.();
          setError('');
        } catch (cause) {
          const message =
            cause instanceof Error
              ? cause.message
              : i18n.t('shellChrome.document.invalidJson', { ns: 'editorUi' });
          setError(() => (cause instanceof Error ? cause.message : message));
          throw createDisplayError(() => message);
        }
      }),
    [document, readOnlyReason, commitEdit],
  );
  const parsed = useMemo(() => {
    try {
      return parseDocument(source);
    } catch {
      return undefined;
    }
  }, [source]);
  return {
    source,
    parsed,
    error,
    change,
    beginEdit,
    commitEdit,
    readOnly: Boolean(readOnlyReason),
  };
}

export function JsonDocumentEditor({
  content,
  document,
  readOnlyReason,
  renderForm,
  formActivation,
  formLabel = '模型表单',
}: JsonDocumentEditorProps) {
  useCurrentLocale();
  const { source, parsed, error, change } = useJsonDocumentSession({
    content,
    document,
    readOnlyReason,
  });
  const [view, setView] = useState<'form' | 'json'>(renderForm ? 'form' : 'json');
  useEffect(() => {
    if (formActivation !== undefined) setView('form');
  }, [formActivation]);
  return (
    <div className="flex flex-1 flex-col min-h-0 p-3 gap-2">
      {readOnlyReason && <div role="status">{readOnlyReason}</div>}
      {error && (
        <div role="alert">
          {i18n.t('shellChrome.json.invalid', { ns: 'editorUi' })}
          {error}
        </div>
      )}
      {renderForm && (
        <div
          className="flex gap-2"
          role="group"
          aria-label={i18n.t('shellChrome.json.modelView', { ns: 'editorUi' })}
        >
          <button aria-pressed={view === 'form'} disabled={!parsed} onClick={() => setView('form')}>
            {formLabel}
          </button>
          <button aria-pressed={view === 'json'} onClick={() => setView('json')}>
            JSON
          </button>
        </div>
      )}
      {view === 'form' && parsed && renderForm ? (
        renderForm(
          parsed,
          (value) => change(JSON.stringify(value, null, 2)),
          Boolean(readOnlyReason),
        )
      ) : (
        <textarea
          aria-label={i18n.t('shellChrome.json.document', { ns: 'editorUi' })}
          className="flex-1 min-h-0 font-mono p-3 bg-transparent border rounded"
          spellCheck={false}
          readOnly={Boolean(readOnlyReason)}
          value={source}
          onChange={(event) => {
            change(event.currentTarget.value);
          }}
        />
      )}
    </div>
  );
}
