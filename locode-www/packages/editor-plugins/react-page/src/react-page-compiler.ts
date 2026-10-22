import type { ComponentType } from 'react';
import * as ts from 'typescript';
import type { RuntimeWorkspaceAdapter } from '@shenbi/schema';

export interface ReactPageLocodeContext {
  navigate?: ((to: unknown, options?: { replace?: boolean }) => void | Promise<void>) | undefined;
  workspace?:
    | {
        instanceId: string;
        onRefresh: RuntimeWorkspaceAdapter['registerRefresh'];
        refreshTabs: RuntimeWorkspaceAdapter['refreshTabs'];
        setTitle: RuntimeWorkspaceAdapter['setTitle'];
        setDirty: (dirty: boolean) => void;
      }
    | undefined;
  params?: Record<string, unknown> | undefined;
  pageId?: string | undefined;
  appId?: string | undefined;
  apiPrefix?: string | undefined;
  config?: Record<string, unknown> | undefined;
  externals?: Record<string, unknown> | undefined;
  loadExternal?: ((specifier: string) => Promise<unknown>) | undefined;
  assetUrl?: ((fileId: string, mode?: 'preview' | 'download') => string) | undefined;
  request?: ReactPageRequestHandler | undefined;
  gateway?: ReactPageGatewayHandler | undefined;
  downloadGateway?: ReactPageGatewayDownloader | undefined;
}

export type ReactPageRequestMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ReactPageRequestOptions {
  /** Client-side feedback scope; only an explicitly declared page read can replace the page. */
  accessScope?: 'page' | 'operation' | undefined;
  method?: ReactPageRequestMethod | undefined;
  query?: Record<string, unknown> | undefined;
  body?: unknown;
  headers?: Record<string, string> | undefined;
}

export type ReactPageRequestHandler = <T = unknown>(
  path: string,
  options?: ReactPageRequestOptions,
) => Promise<T>;

export interface ReactPageGatewayRequest {
  accessScope?: 'page' | 'operation' | undefined;
  method?: ReactPageRequestMethod | undefined;
  query?: Record<string, unknown> | undefined;
  body?: unknown;
  headers?: Record<string, string> | undefined;
  filename?: string | undefined;
}

export type ReactPageGatewayHandler = <T = unknown>(
  apiId: string,
  request?: ReactPageGatewayRequest,
) => Promise<T>;

export interface ReactPageGatewayDownloadResult {
  url: string;
  status?: number | undefined;
  filename?: string | undefined;
}

export type ReactPageGatewayDownloader = (
  apiId: string,
  request?: ReactPageGatewayRequest,
) => Promise<ReactPageGatewayDownloadResult>;

export interface ReactPageRuntimeProps {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: ReactPageLocodeContext;
}

export interface ReactPageDiagnostic {
  message: string;
  line?: number | undefined;
  column?: number | undefined;
  fileName?: string | undefined;
}

export type ReactPageCompileResult =
  | {
      ok: true;
      component: ComponentType<ReactPageRuntimeProps>;
      js: string;
      diagnostics: ReactPageDiagnostic[];
    }
  | {
      ok: false;
      error: string;
      js?: string | undefined;
      diagnostics: ReactPageDiagnostic[];
    };

interface CommonJsModule {
  exports: Record<string, unknown> | unknown;
}

type ModuleRequire = (specifier: string) => unknown;

export type ReactPageExternalModuleMap = Record<string, unknown>;
export interface ReactPageHostGlobals {
  React?: unknown;
}

export interface ReactPageProjectSource {
  entryFileName?: string | undefined;
  source: string;
  modules?: Record<string, string> | undefined;
}

function normalizeTsxFileName(fileName: string | undefined): string {
  const trimmed = fileName?.trim();
  const resolved = trimmed && trimmed.length > 0 ? trimmed : 'react-page.page.tsx';
  if (/\.[cm]?[jt]sx$/i.test(resolved)) {
    return resolved;
  }
  if (/\.[cm]?[jt]s$/i.test(resolved)) {
    return resolved.replace(/\.[cm]?[jt]s$/i, '.tsx');
  }
  return `${resolved}.tsx`;
}

function normalizeProjectPath(path: string, baseDir = ''): string {
  const raw = path.replace(/\\/g, '/').trim();
  const segments = [...baseDir.split('/').filter(Boolean), ...raw.split('/').filter(Boolean)];
  const normalized: string[] = [];
  for (const segment of segments) {
    if (segment === '.') continue;
    if (segment === '..') {
      normalized.pop();
      continue;
    }
    normalized.push(segment);
  }
  return normalized.join('/');
}

function dirname(path: string): string {
  const normalized = normalizeProjectPath(path);
  const index = normalized.lastIndexOf('/');
  return index >= 0 ? normalized.slice(0, index) : '';
}

function isRelativeModuleSpecifier(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

function moduleResolutionCandidates(path: string): string[] {
  if (/\.[cm]?[jt]sx?$/i.test(path)) {
    return [path];
  }
  return [
    path,
    `${path}.tsx`,
    `${path}.ts`,
    `${path}.jsx`,
    `${path}.js`,
    `${path}/index.tsx`,
    `${path}/index.ts`,
    `${path}/index.jsx`,
    `${path}/index.js`,
  ];
}

function formatDiagnostic(diagnostic: ts.Diagnostic): ReactPageDiagnostic {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  if (!diagnostic.file || diagnostic.start === undefined) {
    return { message };
  }
  const position = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  return {
    message,
    line: position.line + 1,
    column: position.character + 1,
    fileName: diagnostic.file.fileName,
  };
}

function readDefaultExport(moduleExports: unknown): unknown {
  if (typeof moduleExports === 'function') {
    return moduleExports;
  }
  if (!moduleExports || typeof moduleExports !== 'object') {
    return undefined;
  }
  return (moduleExports as { default?: unknown }).default;
}

function transpileReactPageModule(
  source: string,
  fileName: string,
): { js: string; diagnostics: ReactPageDiagnostic[]; hasError: boolean } {
  const compiled = ts.transpileModule(source, {
    fileName: normalizeTsxFileName(fileName),
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
      isolatedModules: true,
      skipLibCheck: true,
      noEmitOnError: false,
    },
  });
  const diagnostics = (compiled.diagnostics ?? []).map(formatDiagnostic);
  const hasError = (compiled.diagnostics ?? []).some(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  );
  return { js: compiled.outputText, diagnostics, hasError };
}

function executeCompiledEntry(
  entryFileName: string,
  compiledModules: Map<string, string>,
  modules: ReactPageExternalModuleMap = {},
  globals: ReactPageHostGlobals = {},
): unknown {
  const moduleCache = new Map<string, CommonJsModule>();
  const runModule = (moduleFileName: string): unknown => {
    const normalizedModuleFileName = normalizeProjectPath(moduleFileName);
    const cached = moduleCache.get(normalizedModuleFileName);
    if (cached) {
      return cached.exports;
    }
    const js = compiledModules.get(normalizedModuleFileName);
    if (js === undefined) {
      throw new Error(`Cannot resolve React Page module: ${normalizedModuleFileName}.`);
    }
    const module: CommonJsModule = { exports: {} };
    moduleCache.set(normalizedModuleFileName, module);
    const exports = module.exports as Record<string, unknown>;
    const requireModule: ModuleRequire = (specifier) => {
      if (isRelativeModuleSpecifier(specifier)) {
        const requestedPath = normalizeProjectPath(specifier, dirname(normalizedModuleFileName));
        for (const candidate of moduleResolutionCandidates(requestedPath)) {
          if (compiledModules.has(candidate)) {
            return runModule(candidate);
          }
        }
        throw new Error(`Cannot resolve React Page module: ${specifier}.`);
      }
      if (Object.prototype.hasOwnProperty.call(modules, specifier)) {
        return modules[specifier];
      }
      throw new Error(`React Page external dependency is not loaded: ${specifier}.`);
    };
    const runner = new Function(
      'module',
      'exports',
      'require',
      'React',
      `${js}\n//# sourceURL=locode-react-page/${normalizedModuleFileName}`,
    ) as (
      module: CommonJsModule,
      exports: Record<string, unknown>,
      require: ModuleRequire,
      React: unknown,
    ) => void;

    runner(module, exports, requireModule, globals.React);
    return module.exports;
  };

  return readDefaultExport(runModule(entryFileName));
}

export function compileReactPageProject(
  project: ReactPageProjectSource,
  options?: {
    fileName?: string | undefined;
    modules?: ReactPageExternalModuleMap | undefined;
    globals?: ReactPageHostGlobals | undefined;
  },
): ReactPageCompileResult {
  const entryFileName = normalizeProjectPath(
    project.entryFileName ?? options?.fileName ?? 'react-page.page.tsx',
  );
  const sources = new Map<string, string>([[entryFileName, project.source]]);
  for (const [moduleFileName, moduleSource] of Object.entries(project.modules ?? {})) {
    sources.set(normalizeProjectPath(moduleFileName), moduleSource);
  }
  const compiledModules = new Map<string, string>();
  const diagnostics: ReactPageDiagnostic[] = [];
  let hasError = false;
  for (const [fileName, source] of sources) {
    const compiled = transpileReactPageModule(source, fileName);
    compiledModules.set(fileName, compiled.js);
    diagnostics.push(...compiled.diagnostics);
    hasError ||= compiled.hasError;
  }

  if (hasError) {
    return {
      ok: false,
      error: diagnostics[0]?.message ?? 'TSX compile failed',
      js: compiledModules.get(entryFileName),
      diagnostics,
    };
  }

  try {
    const defaultExport = executeCompiledEntry(
      entryFileName,
      compiledModules,
      options?.modules,
      options?.globals,
    );
    if (typeof defaultExport !== 'function') {
      return {
        ok: false,
        error: 'React Page source must export a default React component.',
        js: compiledModules.get(entryFileName),
        diagnostics,
      };
    }
    return {
      ok: true,
      component: defaultExport as ComponentType<ReactPageRuntimeProps>,
      js: compiledModules.get(entryFileName) ?? '',
      diagnostics,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'React Page module execution failed.',
      js: compiledModules.get(entryFileName),
      diagnostics,
    };
  }
}

export function compileReactPageSource(
  source: string,
  options?: {
    fileName?: string | undefined;
    modules?: ReactPageExternalModuleMap | undefined;
    globals?: ReactPageHostGlobals | undefined;
  },
): ReactPageCompileResult {
  return compileReactPageProject(
    {
      entryFileName: options?.fileName ?? 'react-page.page.tsx',
      source,
      modules: {},
    },
    options,
  );
}
