import * as ts from 'typescript';
import { firstString, isRecord, parseOptionalJsonObject } from './utils.js';

export const REACT_PAGE_FILE_TYPE = 'react-page';
export const REACT_PAGE_CONFIG_VERSION = 1;

export type ReactPageCodeUseCase = 'explicit-user-confirmed' | 'json-impractical';

export const REACT_PAGE_CODE_USE_CASES = new Set<ReactPageCodeUseCase>([
  'explicit-user-confirmed',
  'json-impractical',
]);

export function validateReactPageSource(source: string, requireDefault = true): string[] {
  const sourceFile = ts.createSourceFile(
    'react-page.page.tsx',
    source,
    ts.ScriptTarget.ES2020,
    true,
    ts.ScriptKind.TSX,
  );
  const issues = new Set<string>();

  const compiled = ts.transpileModule(source, {
    fileName: 'react-page.page.tsx',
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
  for (const diagnostic of compiled.diagnostics ?? []) {
    if (diagnostic.category === ts.DiagnosticCategory.Error) {
      issues.add(formatDiagnostic(diagnostic));
    }
  }

  if (requireDefault && !hasDefaultExport(sourceFile)) {
    issues.add('React Page source must export a default React component.');
  }
  return [...issues];
}

export function buildReactPageDraftPageDefinition(
  source: string,
  modules?: Record<string, string>,
  previous: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...previous,
    body: {
      id: 'root',
      component: 'Container',
      props: {
        style: { minHeight: '100%' },
      },
      children: [],
    },
    config: {
      ...(isRecord(previous.config) ? previous.config : {}),
      type: REACT_PAGE_FILE_TYPE,
      version: isRecord(previous.config)
        ? (previous.config.version ?? REACT_PAGE_CONFIG_VERSION)
        : REACT_PAGE_CONFIG_VERSION,
      source,
      ...(modules ? { modules } : {}),
    },
  };
}

export function extractReactPageSourceFromDraft(
  draft: Record<string, unknown>,
): string | undefined {
  const rawPageDefinition =
    parseOptionalJsonObject(draft.pageDefinition) ??
    parseOptionalJsonObject(draft.appPageDefinition) ??
    parseOptionalJsonObject(draft.page);
  return extractReactPageSourceFromPageDefinition(rawPageDefinition);
}

export function extractReactPageSourceFromPageDefinition(value: unknown): string | undefined {
  const raw = parseOptionalJsonObject(value);
  if (!raw) return undefined;
  const pageDefinition = isRecord(raw.page) ? raw.page : raw;
  const config = parseOptionalJsonObject(pageDefinition.config);
  if (!config) return undefined;
  const type = firstString(config, ['type', 'fileType', 'pageType']);
  if (type !== REACT_PAGE_FILE_TYPE) return undefined;
  return typeof config.source === 'string' ? config.source : undefined;
}

export function isReactPageDraft(draft: Record<string, unknown>): boolean {
  return extractReactPageSourceFromDraft(draft) !== undefined;
}

function formatDiagnostic(diagnostic: ts.Diagnostic): string {
  const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  if (!diagnostic.file || diagnostic.start === undefined) return message;
  const position = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
  return `${position.line + 1}:${position.character + 1} ${message}`;
}

function hasDefaultExport(sourceFile: ts.SourceFile): boolean {
  for (const statement of sourceFile.statements) {
    if (ts.isExportAssignment(statement)) return true;
    if (hasDefaultModifier(statement)) return true;
    if (ts.isExportDeclaration(statement) && statement.exportClause) {
      if (ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          const exportedName = element.name.text;
          const originalName = element.propertyName?.text;
          if (exportedName === 'default' || originalName === 'default') {
            return true;
          }
        }
      }
    }
  }
  return false;
}

function hasDefaultModifier(node: ts.Node): boolean {
  return Boolean(
    ts.canHaveModifiers(node) &&
    ts.getModifiers(node)?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword),
  );
}

export function extractReactPageModulesFromDraft(draft: Record<string, unknown>): Record<string, string> {
  const raw = parseOptionalJsonObject(draft.pageDefinition) ?? parseOptionalJsonObject(draft.appPageDefinition) ?? parseOptionalJsonObject(draft.page);
  const page = isRecord(raw?.page) ? raw.page : raw;
  const config = parseOptionalJsonObject(page?.config);
  return isRecord(config?.modules) ? config.modules as Record<string, string> : {};
}

// These are virtual POSIX paths; this validator also runs in the browser.
function resolveLocalModulePath(fileName: string, specifier: string): string {
  const directory = fileName.slice(0, fileName.lastIndexOf('/') + 1);
  const segments: string[] = [];
  for (const segment of (directory + specifier).split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..' && segments.length > 0 && segments.at(-1) !== '..') {
      segments.pop();
    } else {
      // Preserve escapes above the bundle root so they cannot match a local file.
      segments.push(segment);
    }
  }
  const resolved = segments.join('/') || '.';
  return specifier.endsWith('/') ? resolved + '/' : resolved;
}

export function validateReactPageProject(source: string, modules: Record<string, string> = {}): string[] {
  const issues = validateReactPageSource(source);
  const files = new Map<string, string>([['react-page.page.tsx', source]]);
  for (const [path, code] of Object.entries(modules)) {
    const key = path.replace(/^\.\//, '');
    if (!key || key.startsWith('/') || key.includes('\\') || key.split('/').some(p => p === '..' || p === '.') || !/\.(tsx?|jsx?)$/.test(key) || key === 'react-page.page.tsx' || files.has(key) || typeof code !== 'string') {
      issues.push('Invalid or duplicate React Page module path: ' + path); continue;
    }
    files.set(key, code);
    issues.push(...validateReactPageSource(code, false).map(message => path + ': ' + message));
  }
  for (const [path, code] of files) {
    const ast = ts.createSourceFile(path, code, ts.ScriptTarget.ES2020, true, ts.ScriptKind.TSX);
    for (const node of ast.statements) {
      if ((!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node)) || !node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      const specifier = node.moduleSpecifier.text;
      if (!specifier.startsWith('.')) continue;
      const resolved = resolveLocalModulePath(path, specifier);
      if (![resolved, ...['.ts','.tsx','.js','.jsx','/index.ts','/index.tsx'].map(s => resolved+s)].some(p => files.has(p))) issues.push(path + ': Missing local React Page module ' + specifier);
    }
  }
  return issues;
}
