import { monacoToolsText } from './i18n';
import { format as formatPrettier } from 'prettier/standalone';
import * as babelPlugin from 'prettier/plugins/babel';
import * as estreePlugin from 'prettier/plugins/estree';
import xmlPlugin from '@prettier/plugin-xml';
import { format as formatSql } from 'sql-formatter';
import type { Options } from 'prettier';

const SQL_LANGUAGES = new Set(['sql', 'mysql', 'postgresql', 'sqlite', 'plsql', 'transactsql']);
const JAVASCRIPT_LANGUAGES = new Set(['javascript', 'js', 'jsx']);
const TYPESCRIPT_LANGUAGES = new Set(['typescript', 'ts', 'tsx']);
const JSON_LANGUAGES = new Set(['json', 'jsonc', 'json5']);
const XML_LANGUAGES = new Set(['xml', 'soap']);
type SqlFormatOptions = NonNullable<Parameters<typeof formatSql>[1]>;

interface ParamDrivenSegment {
  placeholder: string;
  raw: string;
  kind: 'fragment' | 'anchor';
}

export class UnsupportedCodeFormatError extends Error {
  constructor(language: string) {
    super(monacoToolsText('unsupportedFormatting', { value0: language || 'plaintext' }));
    this.name = 'UnsupportedCodeFormatError';
  }
}

function normalizeCodeLanguage(language: string | undefined): string {
  return language?.trim().toLowerCase() || 'plaintext';
}

function createSqlFormatOptions(language: string): SqlFormatOptions {
  return {
    language: language === 'sqlite' ? 'sqlite' : 'sql',
    keywordCase: 'upper',
    tabWidth: 2,
    paramTypes: {
      named: [':', '@', '$'],
      positional: true,
    },
  };
}

function skipQuotedText(value: string, start: number, quote: "'" | '"' | '`'): number {
  let index = start + 1;
  while (index < value.length) {
    if (value[index] !== quote) {
      index += 1;
      continue;
    }
    if (value[index + 1] === quote) {
      index += 2;
      continue;
    }
    return index + 1;
  }
  return value.length;
}

function skipLineComment(value: string, start: number): number {
  const nextLineIndex = value.indexOf('\n', start + 2);
  return nextLineIndex === -1 ? value.length : nextLineIndex + 1;
}

function skipBlockComment(value: string, start: number): number {
  const endIndex = value.indexOf('*/', start + 2);
  return endIndex === -1 ? value.length : endIndex + 2;
}

function readProtectedParamDrivenFragment(
  value: string,
  start: number,
): { end: number; pipeIndex: number } | undefined {
  let index = start + 1;
  let parenDepth = 0;
  let pipeIndex = -1;

  while (index < value.length) {
    const char = value[index];
    const nextChar = value[index + 1];
    if (char === "'") {
      index = skipQuotedText(value, index, "'");
      continue;
    }
    if (char === '"') {
      index = skipQuotedText(value, index, '"');
      continue;
    }
    if (char === '`') {
      index = skipQuotedText(value, index, '`');
      continue;
    }
    if (char === '-' && nextChar === '-') {
      index = skipLineComment(value, index);
      continue;
    }
    if (char === '/' && nextChar === '*') {
      index = skipBlockComment(value, index);
      continue;
    }
    if (char === '(') {
      parenDepth += 1;
      index += 1;
      continue;
    }
    if (char === ')') {
      parenDepth = Math.max(0, parenDepth - 1);
      index += 1;
      continue;
    }
    if (char === '|' && parenDepth === 0 && pipeIndex === -1) {
      pipeIndex = index;
      index += 1;
      continue;
    }
    if (char === ']' && parenDepth === 0) {
      return pipeIndex === -1 ? undefined : { end: index + 1, pipeIndex };
    }
    index += 1;
  }

  return undefined;
}

function isParamDrivenAnchorContent(content: string): boolean {
  const trimmedContent = content.trim();
  if (!trimmedContent) {
    return false;
  }
  if (trimmedContent.toLowerCase() === 'condition') {
    return true;
  }

  const withoutRequired = trimmedContent.replace(/^required\s+/i, '');
  return withoutRequired
    .split(',')
    .map((item) => item.trim())
    .every((item) => /^[A-Za-z_][\w.$]*(?:(?:\s+|:)[A-Za-z_][\w.$]*)?$/.test(item));
}

function readProtectedParamDrivenAnchor(value: string, start: number): { end: number } | undefined {
  const endIndex = value.indexOf('}', start + 1);
  if (endIndex === -1) {
    return undefined;
  }
  const content = value.slice(start + 1, endIndex);
  return isParamDrivenAnchorContent(content) ? { end: endIndex + 1 } : undefined;
}

function protectParamDrivenSql(value: string): {
  sql: string;
  segments: ParamDrivenSegment[];
} {
  const segments: ParamDrivenSegment[] = [];
  let index = 0;
  let sql = '';

  while (index < value.length) {
    const char = value[index];
    const nextChar = value[index + 1];
    if (char === "'") {
      const end = skipQuotedText(value, index, "'");
      sql += value.slice(index, end);
      index = end;
      continue;
    }
    if (char === '"') {
      const end = skipQuotedText(value, index, '"');
      sql += value.slice(index, end);
      index = end;
      continue;
    }
    if (char === '`') {
      const end = skipQuotedText(value, index, '`');
      sql += value.slice(index, end);
      index = end;
      continue;
    }
    if (char === '-' && nextChar === '-') {
      const end = skipLineComment(value, index);
      sql += value.slice(index, end);
      index = end;
      continue;
    }
    if (char === '/' && nextChar === '*') {
      const end = skipBlockComment(value, index);
      sql += value.slice(index, end);
      index = end;
      continue;
    }

    const fragment = char === '[' ? readProtectedParamDrivenFragment(value, index) : undefined;
    const anchor = char === '{' ? readProtectedParamDrivenAnchor(value, index) : undefined;
    if (fragment || anchor) {
      const segmentEnd = fragment?.end ?? anchor?.end ?? index + 1;
      const placeholder = `/*__LOCODE_PD_SQL_${segments.length}__*/`;
      segments.push({
        placeholder,
        raw: value.slice(index, segmentEnd),
        kind: fragment ? 'fragment' : 'anchor',
      });
      sql += ` ${placeholder} `;
      index = segmentEnd;
      continue;
    }

    sql += char;
    index += 1;
  }

  return { sql, segments };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function indentLines(value: string, spaces: number): string {
  const indent = ' '.repeat(spaces);
  return value
    .trim()
    .split(/\r?\n/)
    .map((line) => `${indent}${line.trimEnd()}`)
    .join('\n');
}

function extractWhereTail(formattedWrappedSql: string): string | undefined {
  const tail = formattedWrappedSql.replace(/^[\s\S]*?\bWHERE\b\s+1\s*=\s*1\s*/i, '').trim();
  return tail === formattedWrappedSql.trim() ? undefined : tail;
}

function formatSqlWithProtectedExtensions(value: string, options: SqlFormatOptions): string {
  const { sql, segments } = protectParamDrivenSql(value);
  const formattedSql = formatSql(sql, options);
  if (segments.length === 0) {
    return formattedSql;
  }

  return segments.reduce((currentSql, segment) => {
    const replacement =
      segment.kind === 'fragment'
        ? formatParamDrivenFragment(segment.raw, options)
        : segment.raw.trim();
    return currentSql.replace(
      new RegExp(`\\s*${escapeRegExp(segment.placeholder)}\\s*`, 'g'),
      `\n${replacement}\n`,
    );
  }, formattedSql);
}

function formatFragmentBody(body: string, options: SqlFormatOptions): string {
  const trimmedBody = body.trim();
  if (!trimmedBody) {
    return trimmedBody;
  }

  if (/^(?:AND|OR)\b/i.test(trimmedBody)) {
    const wrappedSql = `SELECT * FROM __LOCODE_DUAL__ WHERE 1=1 ${trimmedBody}`;
    const formattedWrappedSql = formatSqlWithProtectedExtensions(wrappedSql, options);
    return extractWhereTail(formattedWrappedSql) ?? trimmedBody;
  }

  try {
    return formatSqlWithProtectedExtensions(trimmedBody, options).trim();
  } catch {
    return trimmedBody;
  }
}

function formatParamDrivenFragment(rawFragment: string, options: SqlFormatOptions): string {
  const fragment = readProtectedParamDrivenFragment(rawFragment, 0);
  if (!fragment) {
    return rawFragment.trim();
  }

  const header = rawFragment.slice(1, fragment.pipeIndex).trim();
  const body = rawFragment.slice(fragment.pipeIndex + 1, -1);
  const formattedBody = (() => {
    try {
      return formatFragmentBody(body, options);
    } catch {
      return body.trim();
    }
  })();

  return formattedBody ? `[${header}|\n${indentLines(formattedBody, 2)}\n]` : `[${header}|]`;
}

export function formatParamDrivenSql(value: string, language: string): string {
  return formatSqlWithProtectedExtensions(value, createSqlFormatOptions(language));
}

export function canFormatCode(language: string | undefined): boolean {
  const normalized = normalizeCodeLanguage(language);
  return (
    SQL_LANGUAGES.has(normalized) ||
    JAVASCRIPT_LANGUAGES.has(normalized) ||
    TYPESCRIPT_LANGUAGES.has(normalized) ||
    JSON_LANGUAGES.has(normalized) ||
    XML_LANGUAGES.has(normalized)
  );
}

export async function formatCode(value: string, language: string | undefined): Promise<string> {
  const normalized = normalizeCodeLanguage(language);
  if (!value.trim()) {
    return value;
  }

  if (SQL_LANGUAGES.has(normalized)) {
    return formatParamDrivenSql(value, normalized);
  }

  if (JAVASCRIPT_LANGUAGES.has(normalized)) {
    return formatPrettier(value, {
      parser: 'babel',
      plugins: [babelPlugin, estreePlugin],
      singleQuote: true,
      trailingComma: 'all',
      semi: true,
      printWidth: 100,
    });
  }

  if (TYPESCRIPT_LANGUAGES.has(normalized)) {
    return formatPrettier(value, {
      parser: 'typescript',
      plugins: [babelPlugin, estreePlugin],
      singleQuote: true,
      trailingComma: 'all',
      semi: true,
      printWidth: 100,
    });
  }

  if (JSON_LANGUAGES.has(normalized)) {
    if (normalized === 'json') {
      return `${JSON.stringify(JSON.parse(value), null, 2)}\n`;
    }
    return formatPrettier(value, {
      parser: normalized === 'json5' ? 'json5' : normalized === 'jsonc' ? 'jsonc' : 'json',
      plugins: [babelPlugin, estreePlugin],
      printWidth: 100,
    });
  }

  if (XML_LANGUAGES.has(normalized)) {
    return formatPrettier(value, {
      parser: 'xml',
      plugins: [xmlPlugin],
      printWidth: 100,
      xmlWhitespaceSensitivity: 'ignore',
    } as Options);
  }

  throw new UnsupportedCodeFormatError(normalized);
}
