import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as antd from 'antd';
import * as Icons from 'lucide-react';
import { MonacoContent, type MonacoContentHandle } from '@shenbi/monaco-tools';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import { compileReactPageSource, type ReactPageCompileResult } from './react-page-compiler';
import {
  collectReactPageExternalImports,
  loadReactPageExternalDependency,
  loadReactPageExternalModules,
  readReactPageExternalConfig,
  validateReactPageExternalImports,
  type ReactPageExternalModuleMap,
} from './react-page-external-deps';
import { setupReactPageMonaco } from './react-page-monaco';
import { createReactPageTemplate } from './react-page-template';
import {
  registerReactPageSourceWriter,
  updateReactPageFileState,
  useReactPageFileState,
} from './react-page-state';
import { findReactPageJsxNode } from './react-page-jsx';

type ReactPageViewMode = 'code' | 'split' | 'preview';

type ReactPageExternalModulesState =
  | {
      status: 'ready';
      modules: ReactPageExternalModuleMap;
    }
  | {
      status: 'loading';
      modules: ReactPageExternalModuleMap;
    }
  | {
      status: 'error';
      error: string;
      modules: ReactPageExternalModuleMap;
    };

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
  const [viewMode, setViewMode] = useState<ReactPageViewMode>('split');
  const [externalModules, setExternalModules] = useState<ReactPageExternalModulesState>({
    status: 'ready',
    modules: {},
  });
  const [runtimeExternals, setRuntimeExternals] = useState<Record<string, unknown>>({});
  const previousFileKeyRef = useRef(fileKey);
  const lastExternalSourceRef = useRef(externalSource);
  const monacoRef = useRef<MonacoContentHandle | null>(null);
  const externalConfig = useMemo(() => readReactPageExternalConfig(), []);
  const reactPageState = useReactPageFileState(fileKey);
  const selectedJsxNode = useMemo(
    () => findReactPageJsxNode(reactPageState.outline, reactPageState.selectedNodeId),
    [reactPageState.outline, reactPageState.selectedNodeId],
  );
  const staticImports = useMemo(() => collectReactPageExternalImports(source), [source]);
  const staticImportKey = staticImports.join('\u0000');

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
    let cancelled = false;
    const importIssues = validateReactPageExternalImports(staticImports);
    if (importIssues.length > 0) {
      setExternalModules({
        status: 'error',
        error: importIssues.map((issue) => issue.message).join('\n'),
        modules: {},
      });
      return;
    }
    if (staticImports.length === 0) {
      setExternalModules({ status: 'ready', modules: {} });
      return;
    }

    setExternalModules((current) => ({
      status: 'loading',
      modules: current.modules,
    }));
    loadReactPageExternalModules(staticImports, { config: externalConfig })
      .then((modules) => {
        if (!cancelled) {
          setExternalModules({ status: 'ready', modules });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setExternalModules({
            status: 'error',
            error:
              error instanceof Error
                ? error.message
                : 'React Page external dependency loading failed.',
            modules: {},
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [externalConfig, staticImportKey, staticImports]);

  const compiled = useMemo(
    (): ReactPageCompileResult => {
      if (externalModules.status === 'loading') {
        return {
          ok: false,
          error: '正在加载 React Page 外部依赖...',
          diagnostics: [],
        };
      }
      if (externalModules.status === 'error') {
        return {
          ok: false,
          error: externalModules.error,
          diagnostics: [],
        };
      }
      return compileReactPageSource(source, {
        fileName: file.name ?? 'react-page.page.tsx',
        modules: externalModules.modules,
      });
    },
    [externalModules, file.name, source],
  );
  useEffect(() => {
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
  }, [compiled, file.name, fileKey, source]);

  useEffect(() => {
    return registerReactPageSourceWriter(fileKey, (nextSource, options) => {
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      if (options?.markDirty ?? true) {
        document?.markDirty(nextSource !== lastExternalSourceRef.current);
      }
    });
  }, [document, fileKey]);

  useEffect(() => {
    if (selectedJsxNode && viewMode !== 'preview') {
      monacoRef.current?.revealPosition(selectedJsxNode.line, selectedJsxNode.column);
    }
  }, [selectedJsxNode, viewMode]);

  const handleChange = useCallback(
    (nextSource: string) => {
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      document?.markDirty(nextSource !== lastExternalSourceRef.current);
    },
    [document],
  );
  const loadExternal = useCallback(
    async (specifier: string) => {
      const value = await loadReactPageExternalDependency(specifier, { config: externalConfig });
      setRuntimeExternals((current) =>
        current[specifier] === value ? current : { ...current, [specifier]: value },
      );
      return value;
    },
    [externalConfig],
  );
  const locode = useMemo(
    () => ({
      ...(file.id ? { pageId: file.id } : {}),
      config: externalConfig,
      externals: runtimeExternals,
      loadExternal,
    }),
    [externalConfig, file.id, loadExternal, runtimeExternals],
  );
  const PreviewComponent = compiled.ok ? compiled.component : undefined;
  const compileError = compiled.ok ? undefined : compiled.error;
  const showCode = viewMode !== 'preview';
  const showPreview = viewMode !== 'code';
  const compileStatusLabel =
    externalModules.status === 'loading' ? 'Loading' : compiled.ok ? 'Compiled' : 'Error';
  const compileStatusClass =
    externalModules.status === 'loading'
      ? 'text-blue-500'
      : compiled.ok
        ? 'text-green-500'
        : 'text-red-500';

  return (
    <div className="relative flex h-full min-h-0 bg-bg-editor text-text-primary">
      {showCode ? (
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
            ref={monacoRef}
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
      ) : null}
      {showPreview ? (
      <section className="flex min-w-[360px] flex-1 flex-col bg-white text-slate-900">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-slate-200 bg-slate-50 px-3">
          <span className="text-xs font-medium">Preview</span>
          <div className="flex items-center gap-1 rounded border border-slate-200 bg-white p-0.5 text-[11px]">
            {(['code', 'split', 'preview'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`rounded px-2 py-0.5 ${
                  viewMode === mode
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
                onClick={() => setViewMode(mode)}
              >
                {mode === 'code' ? '代码' : mode === 'split' ? '分屏' : '预览'}
              </button>
            ))}
          </div>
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
      ) : (
        <div className="absolute right-3 top-12 z-10 flex items-center gap-1 rounded border border-border-ide bg-bg-panel p-0.5 text-[11px] shadow-sm">
          {(['code', 'split', 'preview'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className={`rounded px-2 py-0.5 ${
                viewMode === mode ? 'bg-primary text-white' : 'text-text-secondary hover:bg-bg-hover'
              }`}
              onClick={() => setViewMode(mode)}
            >
              {mode === 'code' ? '代码' : mode === 'split' ? '分屏' : '预览'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
