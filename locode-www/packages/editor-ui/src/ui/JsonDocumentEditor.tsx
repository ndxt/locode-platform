import React, { useEffect, useRef, useState } from 'react';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';

interface JsonDocumentEditorProps {
  content?: object | string | undefined;
  document?: CanvasRendererDocumentContext | undefined;
  readOnlyReason?: string | undefined;
}

function parseDocument(source: string): object {
  const value: unknown = JSON.parse(source);
  if (!value || typeof value !== 'object') throw new Error('文档正文必须是 JSON 对象或数组');
  return value;
}

export function JsonDocumentEditor({ content, document, readOnlyReason }: JsonDocumentEditorProps) {
  const serialized = typeof content === 'string' ? content : JSON.stringify(content ?? {}, null, 2);
  const [source, setSource] = useState(serialized);
  const [error, setError] = useState('');
  const sourceRef = useRef(source);
  const lastEmitted = useRef(JSON.stringify(content));
  useEffect(() => {
    if (JSON.stringify(content) === lastEmitted.current) return;
    lastEmitted.current = JSON.stringify(content);
    sourceRef.current = serialized;
    setSource(serialized);
    setError('');
  }, [content, serialized]);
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
  return (
    <div className="flex flex-1 flex-col min-h-0 p-3 gap-2">
      {readOnlyReason && <div role="status">{readOnlyReason}</div>}
      {error && <div role="alert">JSON 格式错误：{error}</div>}
      <textarea
        aria-label="文档 JSON"
        className="flex-1 min-h-0 font-mono p-3 bg-transparent border rounded"
        spellCheck={false}
        readOnly={Boolean(readOnlyReason)}
        value={source}
        onChange={(event) => {
          const text = event.currentTarget.value;
          sourceRef.current = text;
          setSource(text);
          document?.markDirty(true);
          try {
            const value = parseDocument(text);
            lastEmitted.current = JSON.stringify(value);
            document?.replaceDocument?.(value);
            setError('');
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'JSON 格式不正确');
          }
        }}
      />
    </div>
  );
}
