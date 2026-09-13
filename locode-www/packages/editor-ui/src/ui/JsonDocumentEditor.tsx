import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  if (!value || typeof value !== 'object') throw new Error('文档正文必须是 JSON 对象或数组');
  return value;
}

export function JsonDocumentEditor({
  content,
  document,
  readOnlyReason,
  renderForm,
  formActivation,
  formLabel = '模型表单',
}: JsonDocumentEditorProps) {
  const serialized = typeof content === 'string' ? content : JSON.stringify(content ?? {}, null, 2);
  const [source, setSource] = useState(serialized);
  const [error, setError] = useState('');
  const [view, setView] = useState<'form' | 'json'>(renderForm ? 'form' : 'json');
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
  useEffect(() => {
    if (formActivation !== undefined) setView('form');
  }, [formActivation]);
  useEffect(() => {
    if (JSON.stringify(content) === lastEmitted.current) return;
    lastEmitted.current = JSON.stringify(content);
    sourceRef.current = serialized;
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
        setError(cause instanceof Error ? cause.message : 'JSON 格式不正确');
      }
      // Keep incomplete JSON in the host working copy too; saving still requires valid JSON.
      lastEmitted.current = JSON.stringify(value);
      document?.replaceDocument?.(value);
    },
    [document],
  );
  const change = (text: string) => {
    if (readOnlyReason || text === sourceRef.current) return;
    history.current.push(text);
    publish(text);
  };
  useEffect(() => {
    const undo = document?.onUndoRequest?.(() => {
      if (readOnlyReason) return;
      const text = history.current.undo();
      if (text !== undefined) publish(text);
    });
    const redo = document?.onRedoRequest?.(() => {
      if (readOnlyReason) return;
      const text = history.current.redo();
      if (text !== undefined) publish(text);
    });
    document?.reportUndoRedoState?.({
      canUndo: !readOnlyReason && history.current.canUndo(),
      canRedo: !readOnlyReason && history.current.canRedo(),
    });
    return () => {
      undo?.();
      redo?.();
    };
  }, [document, readOnlyReason, source, content, publish]);
  useEffect(
    () =>
      document?.onSaveRequest(() => {
        if (readOnlyReason) return;
        try {
          const value = parseDocument(sourceRef.current);
          lastEmitted.current = JSON.stringify(value);
          document.replaceDocument?.(value);
          setError('');
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : 'JSON 格式不正确';
          setError(message);
          throw new Error(message);
        }
      }),
    [document, readOnlyReason],
  );
  let parsed: object | undefined;
  try {
    parsed = parseDocument(source);
  } catch {
    /* Keep invalid source visible for repair. */
  }
  return (
    <div className="flex flex-1 flex-col min-h-0 p-3 gap-2">
      {readOnlyReason && <div role="status">{readOnlyReason}</div>}
      {error && <div role="alert">JSON 格式错误：{error}</div>}
      {renderForm && (
        <div className="flex gap-2" role="group" aria-label="模型编辑视图">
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
          aria-label="文档 JSON"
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
