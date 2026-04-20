import type { BackendDatabaseType } from '../types';

export interface DatabaseBrandMeta {
  label: string;
  abbr: string;
  background: string;
  color: string;
  borderColor: string;
}

export interface DatabaseBrandResolutionInput {
  serviceUrl?: string | undefined;
  dbtype?: BackendDatabaseType | undefined;
}

const DATABASE_BRAND_META: Record<string, DatabaseBrandMeta> = {
  mysql: {
    label: 'MySQL',
    abbr: 'MY',
    background: '#e7f3f7',
    color: '#00758f',
    borderColor: '#b5dbe4',
  },
  postgresql: {
    label: 'PostgreSQL',
    abbr: 'PG',
    background: '#edf3f8',
    color: '#336791',
    borderColor: '#c2d2e3',
  },
  oracle: {
    label: 'Oracle',
    abbr: 'OR',
    background: '#fdeceb',
    color: '#f80000',
    borderColor: '#f7c0bd',
  },
  sqlserver: {
    label: 'SQL Server',
    abbr: 'MS',
    background: '#fdeceb',
    color: '#cc2927',
    borderColor: '#f3c2c1',
  },
  clickhouse: {
    label: 'ClickHouse',
    abbr: 'CH',
    background: '#fff5d8',
    color: '#b7791f',
    borderColor: '#f3df9f',
  },
  dm: {
    label: '达梦 DM',
    abbr: 'DM',
    background: '#fdecee',
    color: '#c81e3a',
    borderColor: '#f3c1cb',
  },
  kingbase: {
    label: 'Kingbase',
    abbr: 'KB',
    background: '#edf2ff',
    color: '#4f46e5',
    borderColor: '#c8d0ff',
  },
  sqlite: {
    label: 'SQLite',
    abbr: 'SQ',
    background: '#ebf6fc',
    color: '#0f80cc',
    borderColor: '#bfddf2',
  },
  h2: {
    label: 'H2',
    abbr: 'H2',
    background: '#e9f9f1',
    color: '#0f9d58',
    borderColor: '#bde9cf',
  },
  shentong: {
    label: '神通数据库',
    abbr: 'ST',
    background: '#ecfeff',
    color: '#0891b2',
    borderColor: '#b7eef5',
  },
};

export const DEFAULT_DATABASE_BRAND_META: DatabaseBrandMeta = {
  label: '数据库',
  abbr: 'DB',
  background: '#f1f5f9',
  color: '#475569',
  borderColor: '#cbd5e1',
};

function normalizeBackendDatabaseType(
  dbtype: BackendDatabaseType | undefined,
): BackendDatabaseType | undefined {
  if (!dbtype || dbtype === 'unknown') {
    return undefined;
  }

  return dbtype;
}

export function inferBackendDatabaseTypeFromServiceUrl(
  serviceUrl: string | undefined,
): BackendDatabaseType | undefined {
  const normalized = serviceUrl?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (/^jdbc:mysql:\/\//.test(normalized)) {
    return 'mysql';
  }
  if (/^jdbc:postgresql:\/\//.test(normalized)) {
    return 'postgresql';
  }
  if (/^jdbc:oracle:/.test(normalized)) {
    return 'oracle';
  }
  if (/^jdbc:sqlserver:\/\//.test(normalized)) {
    return 'sqlserver';
  }
  if (/^jdbc:clickhouse:\/\//.test(normalized)) {
    return 'clickhouse';
  }
  if (/^jdbc:dm:\/\//.test(normalized)) {
    return 'dm';
  }
  if (/^jdbc:kingbase(?:8)?:\/\//.test(normalized)) {
    return 'kingbase';
  }
  if (/^jdbc:sqlite:/.test(normalized)) {
    return 'sqlite';
  }
  if (/^jdbc:h2:/.test(normalized)) {
    return 'h2';
  }
  if (/^jdbc:shentong:\/\//.test(normalized)) {
    return 'shentong';
  }

  return undefined;
}

export function resolveDatabaseBrandDbtype(
  input: DatabaseBrandResolutionInput,
): BackendDatabaseType | undefined {
  return (
    inferBackendDatabaseTypeFromServiceUrl(input.serviceUrl) ??
    normalizeBackendDatabaseType(input.dbtype)
  );
}

export function formatBackendDatabaseTypeLabel(dbtype: BackendDatabaseType | undefined): string {
  const normalized = normalizeBackendDatabaseType(dbtype);
  if (!normalized) {
    return '未识别';
  }

  switch (normalized) {
    case 'mysql':
      return 'MySQL';
    case 'postgresql':
      return 'PostgreSQL';
    case 'sqlserver':
      return 'SQL Server';
    case 'oracle':
      return 'Oracle';
    case 'clickhouse':
      return 'ClickHouse';
    case 'sqlite':
      return 'SQLite';
    case 'kingbase':
      return 'Kingbase';
    case 'dm':
      return '达梦 DM';
    case 'h2':
      return 'H2';
    case 'shentong':
      return '神通数据库';
    default:
      return normalized.toUpperCase();
  }
}

export function getDatabaseBrandMeta(
  dbtype: BackendDatabaseType | undefined,
): DatabaseBrandMeta {
  const normalized = normalizeBackendDatabaseType(dbtype);
  return normalized
    ? (DATABASE_BRAND_META[normalized] ?? DEFAULT_DATABASE_BRAND_META)
    : DEFAULT_DATABASE_BRAND_META;
}

export function resolveDatabaseBrandMeta(input: DatabaseBrandResolutionInput): {
  resolvedDbtype?: BackendDatabaseType;
  meta: DatabaseBrandMeta;
} {
  const resolvedDbtype = resolveDatabaseBrandDbtype(input);

  return {
    ...(resolvedDbtype ? { resolvedDbtype } : {}),
    meta: getDatabaseBrandMeta(resolvedDbtype),
  };
}
