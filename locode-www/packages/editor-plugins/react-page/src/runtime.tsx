import { i18n, useCurrentLocale } from '@shenbi/i18n';
import { buildGatewayRunPath } from '@shenbi/schema';
import './i18n';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import * as Icons from 'lucide-react';
import {
  compileReactPageProject,
  type ReactPageCompileResult,
  type ReactPageGatewayDownloader,
  type ReactPageGatewayHandler,
  type ReactPageGatewayRequest,
  type ReactPageLocodeContext,
  type ReactPageRequestHandler,
  type ReactPageRequestOptions,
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
  componentLibrary?: typeof antd | undefined;
  compiled: ReactPageCompileResult;
  externalStatus: ReactPageExternalModulesState['status'];
  locode: ReactPageLocodeContext;
}

export interface UseReactPageRuntimeOptions {
  /** Optional instance-scoped UI adapters supplied by an applications workspace. */
  componentLibrary?: typeof antd | undefined;
  navigate?: ReactPageLocodeContext['navigate'];
  workspace?: ReactPageLocodeContext['workspace'];
  params?: Record<string, unknown> | undefined;
  fileName?: string | undefined;
  entryFileName?: string | undefined;
  modules?: Record<string, string> | undefined;
  pageId?: string | undefined;
  appId?: string | undefined;
  draftPreview?: boolean | undefined;
  apiPrefix?: string | undefined;
  fetcher?: typeof fetch | undefined;
  request?: ReactPageRequestHandler | undefined;
  gateway?: ReactPageGatewayHandler | undefined;
  downloadGateway?: ReactPageGatewayDownloader | undefined;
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
  error: string | (() => string),
  diagnostics: ReactPageCompileResult['diagnostics'] = [],
): ReactPageCompileResult {
  return {
    ok: false,
    get error() {
      return typeof error === 'function' ? error() : error;
    },
    diagnostics,
  };
}

function normalizeApiPrefix(apiPrefix: string): string {
  return apiPrefix.replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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

const LOCODE_AUTH_REQUIRED_EVENT = 'locode-auth-required';
const LOCODE_CACHE_KEY = 'locode2_store';

function readLocodeCache(): Record<string, unknown> {
  if (typeof localStorage === 'undefined') {
    return {};
  }
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCODE_CACHE_KEY) || '{}') as unknown;
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocodeCache(cache: Record<string, unknown>): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  localStorage.setItem(LOCODE_CACHE_KEY, JSON.stringify(cache));
}

function getLocodeAccessToken(): string | undefined {
  const token = readLocodeCache().accessToken;
  return typeof token === 'string' && token ? token : undefined;
}

function setLocodeAccessToken(token: string): void {
  writeLocodeCache({ ...readLocodeCache(), accessToken: token });
}

function clearLocodeAccessToken(): void {
  const cache = readLocodeCache();
  delete cache.accessToken;
  delete cache.user;
  delete cache.loginInfo;
  delete cache.currentApplication;
  delete cache.bootstrapAuth;
  writeLocodeCache(cache);
}

function appendReactPageQuery(url: URL, query?: Record<string, unknown>): void {
  if (!query) {
    return;
  }
  for (const [key, rawValue] of Object.entries(query)) {
    if (rawValue === undefined || rawValue === null || rawValue === '') {
      continue;
    }
    if (Array.isArray(rawValue)) {
      for (const value of rawValue) {
        url.searchParams.append(key, String(value));
      }
      continue;
    }
    url.searchParams.set(key, String(rawValue));
  }
}

function resolveReactPageRequestPath(path: string, apiPrefix: string): string {
  if (/^https?:\/\//.test(path)) {
    return path;
  }
  if (path.startsWith('/apis/') || path.startsWith('/locode/') || path.startsWith('/locode2/')) {
    return path;
  }
  return `${normalizeApiPrefix(apiPrefix)}${path.startsWith('/') ? path : `/${path}`}`;
}

function extractReactPageApiErrorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) {
    return fallback;
  }
  const data = isRecord(payload.data) ? payload.data : undefined;
  if (data && typeof data.originMessage === 'string' && data.originMessage.trim()) {
    return data.originMessage.trim();
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  return fallback;
}

function normalizeReactPageResponseCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) {
    return code;
  }
  if (typeof code === 'string' && code.trim()) {
    const parsed = Number(code);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function unwrapReactPageApiPayload(payload: unknown): unknown {
  if (isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    const code = normalizeReactPageResponseCode(payload.code);
    if (code !== 0) {
      const error = new Error(
        extractReactPageApiErrorMessage(payload, '后台接口调用失败'),
      ) as Error & { status?: number };
      error.status = code ?? 500;
      throw error;
    }
    return payload.data;
  }
  return payload;
}

async function readReactPageResponsePayload(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function createReactPageRequestHandler(
  apiPrefix: string,
  fetcher: typeof fetch = fetch,
): ReactPageRequestHandler {
  return async <T,>(path: string, options: ReactPageRequestOptions = {}): Promise<T> => {
    const method = (options.method ?? 'GET').toUpperCase();
    const url = new URL(resolveReactPageRequestPath(path, apiPrefix), window.location.origin);
    appendReactPageQuery(url, options.query);

    const headers = new Headers({
      Accept: 'application/json',
      ...(options.headers ?? {}),
    });
    const token = getLocodeAccessToken();
    if (token && !headers.has('x-auth-token')) {
      headers.set('x-auth-token', token);
    }
    const shouldSendBody = options.body !== undefined && method !== 'GET' && method !== 'DELETE';
    if (shouldSendBody && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const requestInit: RequestInit & { runtimeAccessScope: 'page' | 'operation' } = {
      method,
      credentials: 'include',
      headers,
      runtimeAccessScope: options.accessScope ?? 'operation',
      ...(shouldSendBody ? { body: JSON.stringify(options.body) } : {}),
    };
    const response = await fetcher(url.toString(), requestInit);
    const nextToken = response.headers.get('x-auth-token');
    if (nextToken) {
      setLocodeAccessToken(nextToken);
    }
    const payload = await readReactPageResponsePayload(response);
    if (!response.ok) {
      const error = new Error(
        extractReactPageApiErrorMessage(payload, `请求失败：${response.status}`),
      ) as Error & { status?: number };
      error.status = response.status;
      if (response.status === 401) {
        clearLocodeAccessToken();
        window.dispatchEvent(new CustomEvent(LOCODE_AUTH_REQUIRED_EVENT));
      }
      throw error;
    }
    return unwrapReactPageApiPayload(payload) as T;
  };
}

function createReactPageGatewayHandler(
  request: ReactPageRequestHandler,
  draftPreview?: boolean,
): ReactPageGatewayHandler {
  return async <T,>(apiId: string, gatewayRequest: ReactPageGatewayRequest = {}): Promise<T> =>
    request<T>(buildGatewayRunPath(apiId, draftPreview), {
      method: gatewayRequest.method ?? 'GET',
      query: gatewayRequest.query,
      body: gatewayRequest.body,
      headers: gatewayRequest.headers,
      accessScope: gatewayRequest.accessScope,
    });
}

function createReactPageGatewayDownloader(
  apiPrefix: string,
  fetcher: typeof fetch = fetch,
): ReactPageGatewayDownloader {
  return async (apiId, gatewayRequest = {}) => {
    const method = (gatewayRequest.method ?? 'GET').toUpperCase();
    const url = new URL(
      resolveReactPageRequestPath(`/dde/run/${apiId}`, apiPrefix),
      window.location.origin,
    );
    appendReactPageQuery(url, gatewayRequest.query);
    const headers = new Headers(gatewayRequest.headers ?? {});
    const token = getLocodeAccessToken();
    if (token && !headers.has('x-auth-token')) {
      headers.set('x-auth-token', token);
    }
    const shouldSendBody =
      gatewayRequest.body !== undefined && method !== 'GET' && method !== 'DELETE';
    if (shouldSendBody && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const requestInit: RequestInit & { runtimeAccessScope: 'operation' } = {
      method,
      credentials: 'include',
      headers,
      runtimeAccessScope: 'operation',
      ...(shouldSendBody ? { body: JSON.stringify(gatewayRequest.body) } : {}),
    };
    const response = await fetcher(url.toString(), requestInit);
    if (!response.ok) {
      const payload = await readReactPageResponsePayload(response);
      throw new Error(extractReactPageApiErrorMessage(payload, `请求失败：${response.status}`));
    }
    const blob = await response.blob();
    return {
      url: URL.createObjectURL(blob),
      status: response.status,
      ...(gatewayRequest.filename ? { filename: gatewayRequest.filename } : {}),
    };
  };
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
    return i18n.t('loading', { ns: 'pluginReactPage' });
  }
  return state.compiled.ok
    ? i18n.t('compiled', { ns: 'pluginReactPage' })
    : i18n.t('error', { ns: 'pluginReactPage' });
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
  const {
    params,
    fileName,
    entryFileName,
    modules,
    pageId,
    appId,
    draftPreview,
    fetcher,
    request: requestOverride,
    gateway: gatewayOverride,
    downloadGateway: downloadGatewayOverride,
  } = options;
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
    result: createCompileBlockedResult(() => i18n.t('compiling', { ns: 'pluginReactPage' })),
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
  const request = useMemo(
    () => requestOverride ?? createReactPageRequestHandler(apiPrefix, fetcher),
    [apiPrefix, fetcher, requestOverride],
  );
  const gateway = useMemo(
    () => gatewayOverride ?? createReactPageGatewayHandler(request, draftPreview),
    [gatewayOverride, request, draftPreview],
  );
  const downloadGateway = useMemo(
    () => downloadGatewayOverride ?? createReactPageGatewayDownloader(apiPrefix, fetcher),
    [apiPrefix, downloadGatewayOverride, fetcher],
  );

  const locode = useMemo(
    (): ReactPageLocodeContext => ({
      ...(options.navigate ? { navigate: options.navigate } : {}),
      ...(options.workspace ? { workspace: options.workspace } : {}),
      params: params ?? {},
      ...(pageId ? { pageId } : {}),
      ...(appId ? { appId } : {}),
      apiPrefix,
      config: externalConfig,
      externals: runtimeExternals,
      loadExternal,
      assetUrl: (fileId, mode) => buildReactPageAssetUrl(apiPrefix, fileId, mode),
      request,
      gateway,
      downloadGateway,
    }),
    [
      apiPrefix,
      options.navigate,
      options.workspace,
      appId,
      downloadGateway,
      externalConfig,
      gateway,
      loadExternal,
      pageId,
      request,
      runtimeExternals,
      params,
    ],
  );

  const externalModulesReady =
    externalModules.status === 'ready' &&
    staticImports.every((specifier) =>
      Object.prototype.hasOwnProperty.call(externalModules.modules, specifier),
    );
  const compileKey = useMemo(
    () =>
      [entryFileName ?? fileName ?? 'react-page.page.tsx', source, moduleKey, staticImportKey].join(
        '\u0000',
      ),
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
      return createCompileBlockedResult(() =>
        i18n.t('loadingDependencies', { ns: 'pluginReactPage' }),
      );
    }
    return compiledState.key === compileKey
      ? compiledState.result
      : createCompileBlockedResult(() => i18n.t('compiling', { ns: 'pluginReactPage' }));
  }, [compileKey, compiledState, externalModules, externalModulesReady]);

  return {
    compiled,
    externalStatus: externalModules.status,
    locode,
    ...(options.componentLibrary ? { componentLibrary: options.componentLibrary } : {}),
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
  useCurrentLocale();
  if (state.compiled.ok) {
    const PreviewComponent = state.compiled.component;
    return (
      <div className={className} data-react-page-ready="true">
        <ReactPageErrorBoundary resetKey={resetKey ?? source}>
          <PreviewComponent
            React={React}
            antd={state.componentLibrary ?? antd}
            icons={Icons}
            locode={state.locode}
          />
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
  navigate,
  workspace,
  componentLibrary,
  params,
  source,
  modules,
  entryFileName,
  fileName,
  pageId,
  appId,
  draftPreview,
  apiPrefix,
  fetcher,
  request,
  gateway,
  downloadGateway,
  className,
}: ReactPageRuntimeViewProps) {
  const state = useReactPageRuntime(source, {
    navigate,
    workspace,
    componentLibrary,
    params,
    fileName,
    entryFileName,
    modules,
    pageId,
    appId,
    draftPreview,
    apiPrefix,
    fetcher,
    request,
    gateway,
    downloadGateway,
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
