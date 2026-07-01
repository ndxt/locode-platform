import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { MonacoContent } from '@shenbi/monaco-tools';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { setupReactPageMonaco } from './react-page-monaco';
import { createReactPageTemplate } from './react-page-template';
import {
  registerReactPageSourceWriter,
  updateReactPageFileState,
} from './react-page-state';
import {
  getReactPageRuntimeStatusClassName,
  getReactPageRuntimeStatusLabel,
  ReactPageRuntimeView,
  useReactPageRuntime,
} from './runtime';

function resolveSource(content: CanvasRendererRenderContext['content'], fileName?: string): string {
  return typeof content === 'string'
    ? content
    : createReactPageTemplate(fileName || 'React Page PoC');
}

export function ReactPageEditor({
  file,
  content,
  surface,
  document,
  canvasHost,
}: CanvasRendererRenderContext) {
  const fileKey = file.id ?? file.path ?? file.name ?? 'react-page';
  const monacoModelUri = useMemo(
    () => `file:///locode/react-pages/${encodeURIComponent(fileKey)}.page.tsx`,
    [fileKey],
  );
  const externalSource = useMemo(() => resolveSource(content, file.name), [content, file.name]);
  const [source, setSource] = useState(externalSource);
  const previousFileKeyRef = useRef(fileKey);
  const lastExternalSourceRef = useRef(externalSource);
  const runtimeState = useReactPageRuntime(source, {
    fileName: file.name ?? 'react-page.page.tsx',
    ...(file.id ? { pageId: file.id } : {}),
  });
  const compileStatusLabel = getReactPageRuntimeStatusLabel(runtimeState);
  const compileStatusClass = getReactPageRuntimeStatusClassName(runtimeState);

  useLayoutEffect(() => {
    setupReactPageMonaco();
  }, []);

  useEffect(() => {
    if (previousFileKeyRef.current !== fileKey) {
      previousFileKeyRef.current = fileKey;
      lastExternalSourceRef.current = externalSource;
      setSource(externalSource);
      return;
    }
    if (lastExternalSourceRef.current !== externalSource) {
      lastExternalSourceRef.current = externalSource;
      setSource(externalSource);
    }
  }, [externalSource, fileKey]);

  useEffect(() => {
    document?.reportUndoRedoState({ canUndo: false, canRedo: false });
    const unsubscribeSave = document?.onSaveRequest(() => {
      document.markDirty(false);
    });
    return () => {
      unsubscribeSave?.();
    };
  }, [document]);

  useEffect(() => {
    const compiled = runtimeState.compiled;
    updateReactPageFileState({
      fileId: fileKey,
      fileName: file.name,
      source,
      compile: {
        ok: compiled.ok,
        ...(!compiled.ok ? { error: compiled.error } : {}),
        diagnostics: compiled.diagnostics,
      },
    });
  }, [file.name, fileKey, runtimeState.compiled, source]);

  useEffect(() => {
    return registerReactPageSourceWriter(fileKey, (nextSource, options) => {
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      if (options?.markDirty ?? true) {
        document?.markDirty(nextSource !== lastExternalSourceRef.current);
      }
    });
  }, [document, fileKey]);

  const handleChange = useCallback(
    (nextSource: string) => {
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      document?.markDirty(nextSource !== lastExternalSourceRef.current);
    },
    [document],
  );

  const handleOpenRuntimePage = useCallback(() => {
    canvasHost.interaction.onOpenRuntimePage?.();
  }, [canvasHost.interaction]);

  return (
    <div className="relative flex h-full min-h-0 bg-bg-editor text-text-primary">
      <section className="flex min-w-[420px] flex-1 flex-col border-r border-border-ide">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide bg-bg-panel px-3">
          <span className="text-xs font-medium text-text-primary">{file.name ?? 'React Page'}</span>
          <span
            className={`text-[11px] ${compileStatusClass}`}
            data-testid="react-page-compile-status"
          >
            {compileStatusLabel}
          </span>
        </div>
        <div className="min-h-0 flex-1">
          <MonacoContent
            key={monacoModelUri}
            value={source}
            language="typescript"
            modelUri={monacoModelUri}
            height="100%"
            fontSize={13}
            wordWrap="off"
            readOnly={surface.readOnly}
            onChange={handleChange}
          />
        </div>
      </section>

      <section className="flex min-w-[360px] flex-1 flex-col bg-white text-slate-900">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3">
          <span className="text-xs font-medium">Preview</span>
          {canvasHost.interaction.onOpenRuntimePage ? (
            <button
              type="button"
              aria-label="打开运行时页面"
              title="打开运行时页面"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-600"
              onClick={handleOpenRuntimePage}
            >
              <ExternalLink size={14} aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <ReactPageRuntimeView source={source} runtimeState={runtimeState} />
        </div>
      </section>
    </div>
  );
}
