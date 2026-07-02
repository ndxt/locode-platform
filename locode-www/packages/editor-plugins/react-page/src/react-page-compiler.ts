import type { ComponentType } from 'react';
import * as ts from 'typescript';

export interface ReactPageLocodeContext {
  pageId?: string | undefined;
  appId?: string | undefined;
  apiPrefix?: string | undefined;
  config?: Record<string, unknown> | undefined;
  externals?: Record<string, unknown> | undefined;
  loadExternal?: ((specifier: string) => Promise<unknown>) | undefined;
  assetUrl?: ((fileId: string, mode?: 'preview' | 'download') => string) | undefined;
}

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

function executeCompiledModule(
  js: string,
  modules: ReactPageExternalModuleMap = {},
  globals: ReactPageHostGlobals = {},
): unknown {
  const module: CommonJsModule = { exports: {} };
  const exports = module.exports as Record<string, unknown>;
  const requireModule: ModuleRequire = (specifier) => {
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
    `${js}\n//# sourceURL=locode-react-page-poc.js`,
  ) as (
    module: CommonJsModule,
    exports: Record<string, unknown>,
    require: ModuleRequire,
    React: unknown,
  ) => void;

  runner(module, exports, requireModule, globals.React);
  return readDefaultExport(module.exports);
}

export function compileReactPageSource(
  source: string,
  options?: {
    fileName?: string | undefined;
    modules?: ReactPageExternalModuleMap | undefined;
    globals?: ReactPageHostGlobals | undefined;
  },
): ReactPageCompileResult {
  const compiled = ts.transpileModule(source, {
    fileName: normalizeTsxFileName(options?.fileName),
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

  if (hasError) {
    return {
      ok: false,
      error: diagnostics[0]?.message ?? 'TSX compile failed',
      js: compiled.outputText,
      diagnostics,
    };
  }

  try {
    const defaultExport = executeCompiledModule(
      compiled.outputText,
      options?.modules,
      options?.globals,
    );
    if (typeof defaultExport !== 'function') {
      return {
        ok: false,
        error: 'React Page source must export a default React component.',
        js: compiled.outputText,
        diagnostics,
      };
    }
    return {
      ok: true,
      component: defaultExport as ComponentType<ReactPageRuntimeProps>,
      js: compiled.outputText,
      diagnostics,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'React Page module execution failed.',
      js: compiled.outputText,
      diagnostics,
    };
  }
}
