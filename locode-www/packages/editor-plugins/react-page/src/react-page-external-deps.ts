import * as ts from 'typescript';

type ReactPageExternalDependencyKind = 'esm' | 'script-global' | 'host';

export interface ReactPageExternalDependency {
  specifier: string;
  kind: ReactPageExternalDependencyKind;
  version: string;
  url?: string | ((context: ReactPageExternalLoadContext) => string) | undefined;
  globalName?: string | undefined;
  allowStaticImport?: boolean | undefined;
  missingConfigMessage?: string | undefined;
}

export interface ReactPageExternalLoadContext {
  config?: Record<string, unknown> | undefined;
}

export interface ReactPageExternalLoadOptions extends ReactPageExternalLoadContext {
  importModule?: ((url: string) => Promise<unknown>) | undefined;
  hostModules?: ReactPageExternalModuleMap | undefined;
  scriptLoader?:
    | ((
        dependency: ReactPageExternalDependency,
        context: ReactPageExternalLoadContext,
      ) => Promise<unknown>)
    | undefined;
  useCache?: boolean | undefined;
}

export interface ReactPageExternalImportIssue {
  specifier: string;
  message: string;
}

export type ReactPageExternalModuleMap = Record<string, unknown>;

const DEFAULT_EXTERNAL_DEPENDENCIES: ReactPageExternalDependency[] = [
  {
    specifier: 'react',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: '@shenbi/locode-runtime-components',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: '@react-three/fiber',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: '@react-three/drei',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'autofit.js',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'dayjs',
    kind: 'esm',
    version: '1.11.13',
    url: 'https://esm.sh/dayjs@1.11.13',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts/core',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts/charts',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts/components',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts/features',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'echarts/renderers',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'three',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'd3-geo',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'gsap',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'keli-heatmap.js',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'styled-components',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'zustand',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'zustand/middleware',
    kind: 'host',
    version: 'host',
    allowStaticImport: true,
  },
  {
    specifier: 'baidu-map-gl',
    kind: 'script-global',
    version: '1.0',
    globalName: 'BMapGL',
    allowStaticImport: false,
    missingConfigMessage:
      '百度地图 AK 未配置。请设置 locode.config.baiduMapAk 或 localStorage["locode.baiduMapAk"]。',
    url: (context) => {
      const ak = readStringConfig(context.config, 'baiduMapAk');
      if (!ak) {
        throw new Error(
          '百度地图 AK 未配置。请设置 locode.config.baiduMapAk 或 localStorage["locode.baiduMapAk"]。',
        );
      }
      return `https://api.map.baidu.com/api?v=1.0&type=webgl&ak=${encodeURIComponent(ak)}`;
    },
  },
];

const dependencyRegistry = new Map(
  DEFAULT_EXTERNAL_DEPENDENCIES.map((dependency) => [dependency.specifier, dependency]),
);

const externalLoadCache = new Map<string, Promise<unknown>>();

function isRelativeReactPageImport(specifier: string): boolean {
  return specifier.startsWith('./') || specifier.startsWith('../');
}

export function getReactPageExternalDependency(
  specifier: string,
): ReactPageExternalDependency | undefined {
  return dependencyRegistry.get(specifier);
}

export function collectReactPageExternalImports(source: string): string[] {
  const sourceFile = ts.createSourceFile(
    'react-page.page.tsx',
    source,
    ts.ScriptTarget.ES2020,
    true,
    ts.ScriptKind.TSX,
  );
  const specifiers = new Set<string>();

  for (const statement of sourceFile.statements) {
    if (
      (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const specifier = statement.moduleSpecifier.text;
      if (!isRelativeReactPageImport(specifier)) {
        specifiers.add(specifier);
      }
    }
  }

  return [...specifiers].sort();
}

export function validateReactPageExternalImports(
  specifiers: string[],
): ReactPageExternalImportIssue[] {
  return specifiers
    .map((specifier) => {
      const dependency = getReactPageExternalDependency(specifier);
      if (!dependency) {
        return {
          specifier,
          message: `React Page external dependency is not allowed: ${specifier}.`,
        };
      }
      if (dependency.kind === 'script-global' || dependency.allowStaticImport === false) {
        return {
          specifier,
          message: `React Page external dependency ${specifier} must be loaded with locode.loadExternal("${specifier}") instead of a static import.`,
        };
      }
      return undefined;
    })
    .filter((issue): issue is ReactPageExternalImportIssue => Boolean(issue));
}

export async function loadReactPageExternalModules(
  specifiers: string[],
  options: ReactPageExternalLoadOptions = {},
): Promise<ReactPageExternalModuleMap> {
  const issues = validateReactPageExternalImports(specifiers);
  if (issues.length > 0) {
    throw new Error(issues.map((issue) => issue.message).join('\n'));
  }

  const modules: ReactPageExternalModuleMap = {};
  for (const specifier of specifiers) {
    modules[specifier] = await loadReactPageExternalDependency(specifier, options);
  }
  return modules;
}

export async function loadReactPageExternalDependency(
  specifier: string,
  options: ReactPageExternalLoadOptions = {},
): Promise<unknown> {
  const dependency = getReactPageExternalDependency(specifier);
  if (!dependency) {
    throw new Error(`React Page external dependency is not allowed: ${specifier}.`);
  }

  if (dependency.kind === 'host') {
    const hostValue = options.hostModules?.[specifier];
    if (hostValue === undefined) {
      throw new Error(`React Page host dependency is not registered: ${specifier}.`);
    }
    return hostValue;
  }

  const url = resolveDependencyUrl(dependency, options);
  const cacheKey = `${dependency.specifier}:${url}`;
  if (options.useCache !== false && externalLoadCache.has(cacheKey)) {
    return externalLoadCache.get(cacheKey)!;
  }

  const loadPromise =
    dependency.kind === 'esm'
      ? loadEsmDependency(url, options)
      : loadScriptGlobalDependency(dependency, options);
  if (options.useCache !== false) {
    externalLoadCache.set(cacheKey, loadPromise);
  }
  return loadPromise;
}

export function readReactPageExternalConfig(): Record<string, unknown> {
  if (typeof window === 'undefined') {
    return {};
  }
  const globalConfig =
    readWindowRecord('locodeReactPageConfig') ??
    readWindowRecord('__LOCODE_REACT_PAGE_CONFIG__') ??
    readWindowRecord('__locodeReactPageConfig');
  const storageAk = safeLocalStorageGet('locode.baiduMapAk');
  return {
    ...(globalConfig ?? {}),
    ...(storageAk ? { baiduMapAk: storageAk } : {}),
  };
}

function resolveDependencyUrl(
  dependency: ReactPageExternalDependency,
  context: ReactPageExternalLoadContext,
): string {
  if (!dependency.url) {
    throw new Error(`React Page dependency ${dependency.specifier} does not define a URL.`);
  }
  return typeof dependency.url === 'function' ? dependency.url(context) : dependency.url;
}

async function loadEsmDependency(
  url: string,
  options: ReactPageExternalLoadOptions,
): Promise<unknown> {
  const importer =
    options.importModule ??
    ((specifier: string) =>
      import(/* @vite-ignore */ specifier) as Promise<Record<string, unknown>>);
  const moduleValue = await importer(url);
  return normalizeEsmForCommonJsInterop(moduleValue);
}

async function loadScriptGlobalDependency(
  dependency: ReactPageExternalDependency,
  options: ReactPageExternalLoadOptions,
): Promise<unknown> {
  if (options.scriptLoader) {
    return options.scriptLoader(dependency, options);
  }
  const url = resolveDependencyUrl(dependency, options);
  return loadScriptAndReadGlobal(url, dependency.globalName ?? dependency.specifier);
}

function normalizeEsmForCommonJsInterop(moduleValue: unknown): unknown {
  if (moduleValue && typeof moduleValue === 'object') {
    return {
      __esModule: true,
      ...(moduleValue as Record<string, unknown>),
    };
  }
  return {
    __esModule: true,
    default: moduleValue,
  };
}

function loadScriptAndReadGlobal(url: string, globalName: string): Promise<unknown> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error(`React Page script dependency requires a browser environment: ${globalName}.`);
  }

  const existingGlobal = readWindowValue(globalName);
  if (existingGlobal !== undefined) {
    return Promise.resolve(existingGlobal);
  }

  const existingScript = document.querySelector<HTMLScriptElement>(
    `script[data-react-page-external="${cssEscape(url)}"]`,
  );
  if (existingScript) {
    return new Promise((resolve, reject) => {
      existingScript.addEventListener(
        'load',
        () => resolveOrRejectGlobal(globalName, resolve, reject),
        {
          once: true,
        },
      );
      existingScript.addEventListener('error', () => reject(new Error(`Failed to load ${url}`)), {
        once: true,
      });
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.src = url;
    script.dataset.reactPageExternal = url;
    script.onload = () => resolveOrRejectGlobal(globalName, resolve, reject);
    script.onerror = () => reject(new Error(`Failed to load ${url}`));
    document.head.appendChild(script);
  });
}

function resolveOrRejectGlobal(
  globalName: string,
  resolve: (value: unknown) => void,
  reject: (reason?: unknown) => void,
): void {
  const value = readWindowValue(globalName);
  if (value === undefined) {
    reject(new Error(`Script loaded but global ${globalName} was not found.`));
    return;
  }
  resolve(value);
}

function readStringConfig(config: Record<string, unknown> | undefined, key: string): string {
  const value = config?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function readWindowRecord(key: string): Record<string, unknown> | undefined {
  const value = readWindowValue(key);
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readWindowValue(key: string): unknown {
  return (window as unknown as Record<string, unknown>)[key];
}

function safeLocalStorageGet(key: string): string {
  try {
    return window.localStorage.getItem(key)?.trim() ?? '';
  } catch {
    return '';
  }
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/"/g, '\\"');
}
