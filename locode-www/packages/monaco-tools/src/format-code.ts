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

export class UnsupportedCodeFormatError extends Error {
  constructor(language: string) {
    super(`${language || 'plaintext'} 暂不支持格式化`);
    this.name = 'UnsupportedCodeFormatError';
  }
}

function normalizeCodeLanguage(language: string | undefined): string {
  return language?.trim().toLowerCase() || 'plaintext';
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
    return formatSql(value, {
      language: normalized === 'sqlite' ? 'sqlite' : 'sql',
      keywordCase: 'upper',
      tabWidth: 2,
      paramTypes: {
        named: [':', '@', '$'],
        positional: true,
      },
    });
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
