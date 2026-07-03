import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import * as Icons from 'lucide-react';
import {
  compileReactPageProject,
  type ReactPageCompileResult,
  type ReactPageLocodeContext,
} from './react-page-compiler';
import {
  collectReactPageExternalImports,
  loadReactPageExternalDependency,
  loadReactPageExternalModules,
  readReactPageExternalConfig,
  validateReactPageExternalImports,
  type ReactPageExternalModuleMap,
} from './react-page-external-deps';
import { REACT_PAGE_HOST_MODULES } from './react-page-host-modules';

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

type ReactPageCompiledState = {
  key: string;
  result: ReactPageCompileResult;
};

export interface ReactPageRuntimeState {
  compiled: ReactPageCompileResult;
  externalStatus: ReactPageExternalModulesState['status'];
  locode: ReactPageLocodeContext;
}

export interface UseReactPageRuntimeOptions {
  fileName?: string | undefined;
  entryFileName?: string | undefined;
  modules?: Record<string, string> | undefined;
  pageId?: string | undefined;
  appId?: string | undefined;
  apiPrefix?: string | undefined;
}

export interface ReactPageRuntimeViewProps extends UseReactPageRuntimeOptions {
  source: string;
  className?: string | undefined;
  runtimeState?: ReactPageRuntimeState | undefined;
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

function createCompileBlockedResult(
  error: string,
  diagnostics: ReactPageCompileResult['diagnostics'] = [],
): ReactPageCompileResult {
  return {
    ok: false,
    error,
    diagnostics,
  };
}

function normalizeApiPrefix(apiPrefix: string): string {
  return apiPrefix.replace(/\/+$/, '');
}

function resolveDefaultApiPrefix(): string {
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env;
  const configured = env?.VITE_LOCODE_API_PREFIX;
  if (typeof configured === 'string' && configured.trim()) {
    return normalizeApiPrefix(configured.trim());
  }
  return env?.PROD ? '/locode2/api' : '/apis/locode';
}

function buildReactPageAssetUrl(
  apiPrefix: string,
  fileId: string,
  mode: 'preview' | 'download' = 'preview',
): string {
  const normalizedFileId = String(fileId ?? '').trim();
  if (!normalizedFileId) {
    return '';
  }
  const action = mode === 'download' ? 'file' : 'preview';
  return `${normalizeApiPrefix(apiPrefix)}/file/download/${action}/${encodeURIComponent(
    normalizedFileId,
  )}`;
}

function serializeReactPageModules(modules: Record<string, string> | undefined): string {
  if (!modules) {
    return '';
  }
  return Object.keys(modules)
    .sort()
    .map((key) => `${key}\u0001${modules[key]}`)
    .join('\u0002');
}

function collectReactPageProjectExternalImports(
  source: string,
  modules: Record<string, string> | undefined,
): string[] {
  const imports = new Set<string>(collectReactPageExternalImports(source));
  for (const moduleSource of Object.values(modules ?? {})) {
    for (const specifier of collectReactPageExternalImports(moduleSource)) {
      imports.add(specifier);
    }
  }
  return [...imports].sort();
}

export function getReactPageRuntimeStatusLabel(state: ReactPageRuntimeState): string {
  if (state.externalStatus === 'loading') {
    return 'Loading';
  }
  return state.compiled.ok ? 'Compiled' : 'Error';
}

export function getReactPageRuntimeStatusClassName(state: ReactPageRuntimeState): string {
  if (state.externalStatus === 'loading') {
    return 'text-blue-500';
  }
  return state.compiled.ok ? 'text-green-500' : 'text-red-500';
}

export function useReactPageRuntime(
  source: string,
  options: UseReactPageRuntimeOptions = {},
): ReactPageRuntimeState {
  const { fileName, entryFileName, modules, pageId, appId } = options;
  const apiPrefix = useMemo(
    () => normalizeApiPrefix(options.apiPrefix ?? resolveDefaultApiPrefix()),
    [options.apiPrefix],
  );
  const externalConfig = useMemo(() => readReactPageExternalConfig(), []);
  const moduleKey = useMemo(() => serializeReactPageModules(modules), [modules]);
  const staticImports = useMemo(
    () => collectReactPageProjectExternalImports(source, modules),
    [moduleKey, modules, source],
  );
  const staticImportKey = staticImports.join('\u0000');
  const [externalModules, setExternalModules] = useState<ReactPageExternalModulesState>({
    status: 'ready',
    modules: {},
  });
  const [runtimeExternals, setRuntimeExternals] = useState<Record<string, unknown>>({});
  const [compiledState, setCompiledState] = useState<ReactPageCompiledState>(() => ({
    key: '',
    result: createCompileBlockedResult('正在编译 React Page...'),
  }));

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
    loadReactPageExternalModules(staticImports, {
      config: externalConfig,
      hostModules: REACT_PAGE_HOST_MODULES,
    })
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

  const loadExternal = useCallback(
    async (specifier: string) => {
      const value = await loadReactPageExternalDependency(specifier, {
        config: externalConfig,
        hostModules: REACT_PAGE_HOST_MODULES,
      });
      setRuntimeExternals((current) =>
        current[specifier] === value ? current : { ...current, [specifier]: value },
      );
      return value;
    },
    [externalConfig],
  );

  const locode = useMemo(
    (): ReactPageLocodeContext => ({
      ...(pageId ? { pageId } : {}),
      ...(appId ? { appId } : {}),
      apiPrefix,
      config: externalConfig,
      externals: runtimeExternals,
      loadExternal,
      assetUrl: (fileId, mode) => buildReactPageAssetUrl(apiPrefix, fileId, mode),
    }),
    [apiPrefix, appId, externalConfig, loadExternal, pageId, runtimeExternals],
  );

  const externalModulesReady =
    externalModules.status === 'ready' &&
    staticImports.every((specifier) =>
      Object.prototype.hasOwnProperty.call(externalModules.modules, specifier),
    );
  const compileKey = useMemo(
    () =>
      [
        entryFileName ?? fileName ?? 'react-page.page.tsx',
        source,
        moduleKey,
        staticImportKey,
      ].join('\u0000'),
    [entryFileName, fileName, moduleKey, source, staticImportKey],
  );

  useEffect(() => {
    if (!externalModulesReady) {
      return;
    }
    let cancelled = false;
    const result = compileReactPageProject(
      {
        entryFileName: entryFileName ?? fileName ?? 'react-page.page.tsx',
        source,
        modules,
      },
      {
        fileName: fileName ?? 'react-page.page.tsx',
        modules: externalModules.modules,
        globals: { React },
      },
    );
    if (!cancelled) {
      setCompiledState({ key: compileKey, result });
    }
    return () => {
      cancelled = true;
    };
  }, [
    compileKey,
    entryFileName,
    externalModules.modules,
    externalModulesReady,
    fileName,
    modules,
    source,
  ]);

  const compiled = useMemo((): ReactPageCompileResult => {
    if (externalModules.status === 'error') {
      return createCompileBlockedResult(externalModules.error);
    }
    if (externalModules.status === 'loading' || !externalModulesReady) {
      return createCompileBlockedResult('正在加载 React Page 外部依赖...');
    }
    return compiledState.key === compileKey
      ? compiledState.result
      : createCompileBlockedResult('正在编译 React Page...');
  }, [compileKey, compiledState, externalModules, externalModulesReady]);

  return {
    compiled,
    externalStatus: externalModules.status,
    locode,
  };
}

export class ReactPageErrorBoundary extends React.Component<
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

function ReactPageRuntimeContent({
  source,
  resetKey,
  className,
  state,
}: {
  source: string;
  resetKey?: string | undefined;
  className?: string | undefined;
  state: ReactPageRuntimeState;
}) {
  if (state.compiled.ok) {
    const PreviewComponent = state.compiled.component;
    return (
      <div className={className}>
        <ReactPageErrorBoundary resetKey={resetKey ?? source}>
          <PreviewComponent React={React} antd={antd} icons={Icons} locode={state.locode} />
        </ReactPageErrorBoundary>
      </div>
    );
  }

  return (
    <div className={className}>
      <div className="m-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">
        <div className="font-medium">{state.compiled.error}</div>
        {state.compiled.diagnostics.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {state.compiled.diagnostics.map((diagnostic, index) => {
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
    </div>
  );
}

function ReactPageRuntimeViewWithHook({
  source,
  modules,
  entryFileName,
  fileName,
  pageId,
  appId,
  apiPrefix,
  className,
}: ReactPageRuntimeViewProps) {
  const state = useReactPageRuntime(source, {
    fileName,
    entryFileName,
    modules,
    pageId,
    appId,
    apiPrefix,
  });
  const resetKey = useMemo(
    () => [source, serializeReactPageModules(modules)].join('\u0000'),
    [modules, source],
  );
  return (
    <ReactPageRuntimeContent
      source={source}
      resetKey={resetKey}
      className={className}
      state={state}
    />
  );
}

export function ReactPageRuntimeView(props: ReactPageRuntimeViewProps) {
  if (props.runtimeState) {
    return (
      <ReactPageRuntimeContent
        source={props.source}
        resetKey={[props.source, serializeReactPageModules(props.modules)].join('\u0000')}
        className={props.className}
        state={props.runtimeState}
      />
    );
  }
  return <ReactPageRuntimeViewWithHook {...props} />;
}
