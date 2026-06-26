import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as antd from 'antd';
import * as Icons from 'lucide-react';
import { MonacoContent } from '@shenbi/monaco-tools';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { compileReactPageSource } from './react-page-compiler';
import { setupReactPageMonaco } from './react-page-monaco';
import { createReactPageTemplate } from './react-page-template';

function resolveSource(content: CanvasRendererRenderContext['content'], fileName?: string): string {
  return typeof content === 'string'
    ? content
    : createReactPageTemplate(fileName || 'React Page PoC');
}

function formatDiagnosticLocation(diagnostic: {
  line?: number | undefined;
  column?: number | undefined;
}): string {
  if (!diagnostic.line) {
    return '';
  }
  return diagnostic.column ? `${diagnostic.line}:${diagnostic.column}` : String(diagnostic.line);
}

class ReactPageErrorBoundary extends React.Component<
  { children: React.ReactNode; resetKey: string },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(previousProps: { resetKey: string }) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="m-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {this.state.error.message}
        </div>
      );
    }
    return this.props.children;
  }
}

export function ReactPageEditor({
  file,
  content,
  surface,
  document,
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

  const compiled = useMemo(
    () => compileReactPageSource(source, { fileName: file.name ?? 'react-page.page.tsx' }),
    [file.name, source],
  );
  const handleChange = useCallback(
    (nextSource: string) => {
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      document?.markDirty(nextSource !== lastExternalSourceRef.current);
    },
    [document],
  );
  const locode = useMemo(
    () => ({
      ...(file.id ? { pageId: file.id } : {}),
    }),
    [file.id],
  );
  const PreviewComponent = compiled.ok ? compiled.component : undefined;
  const compileError = compiled.ok ? undefined : compiled.error;

  return (
    <div className="flex h-full min-h-0 bg-bg-editor text-text-primary">
      <section className="flex min-w-[420px] flex-1 flex-col border-r border-border-ide">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide bg-bg-panel px-3">
          <span className="text-xs font-medium text-text-primary">{file.name ?? 'React Page'}</span>
          <span
            className={`text-[11px] ${compiled.ok ? 'text-green-500' : 'text-red-500'}`}
            data-testid="react-page-compile-status"
          >
            {compiled.ok ? 'Compiled' : 'Error'}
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
          <span className="text-[11px] text-slate-500">react-page</span>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          {PreviewComponent ? (
            <ReactPageErrorBoundary resetKey={source}>
              <PreviewComponent React={React} antd={antd} icons={Icons} locode={locode} />
            </ReactPageErrorBoundary>
          ) : (
            <div className="m-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <div className="font-medium">{compileError}</div>
              {compiled.diagnostics.length > 0 ? (
                <ul className="mt-2 space-y-1">
                  {compiled.diagnostics.map((diagnostic, index) => {
                    const location = formatDiagnosticLocation(diagnostic);
                    return (
                      <li key={`${diagnostic.message}-${index}`}>
                        {location ? <span className="font-mono">{location} </span> : null}
                        {diagnostic.message}
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
