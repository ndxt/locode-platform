import { erText } from '../i18n';
import type { BackendDatabaseType } from '../types';

export interface DatabaseBrandMeta {
  label: string;
  icon: DatabaseBrandIconKind;
  background: string;
  color: string;
  borderColor: string;
}

export type DatabaseBrandIconKind =
  | 'access'
  | 'clickhouse'
  | 'database'
  | 'db2'
  | 'dm'
  | 'gbase'
  | 'h2'
  | 'kingbase'
  | 'mysql'
  | 'oracle'
  | 'postgresql'
  | 'shentong'
  | 'sqlite'
  | 'sqlserver';

export interface DatabaseBrandResolutionInput {
  serviceUrl?: string | undefined;
  dbtype?: BackendDatabaseType | undefined;
}

const DATABASE_BRAND_META: Record<string, DatabaseBrandMeta> = {
  mysql: {
    label: 'MySQL',
    icon: 'mysql',
    background: '#e7f3f7',
    color: '#00758f',
    borderColor: '#b5dbe4',
  },
  postgresql: {
    label: 'PostgreSQL',
    icon: 'postgresql',
    background: '#edf3f8',
    color: '#336791',
    borderColor: '#c2d2e3',
  },
  oracle: {
    label: 'Oracle',
    icon: 'oracle',
    background: '#fdeceb',
    color: '#f80000',
    borderColor: '#f7c0bd',
  },
  sqlserver: {
    label: 'SQL Server',
    icon: 'sqlserver',
    background: '#fdeceb',
    color: '#cc2927',
    borderColor: '#f3c2c1',
  },
  clickhouse: {
    label: 'ClickHouse',
    icon: 'clickhouse',
    background: '#fff5d8',
    color: '#b7791f',
    borderColor: '#f3df9f',
  },
  dm: {
    get label() {
      return erText('ui.dm');
    },
    icon: 'dm',
    background: '#fdecee',
    color: '#c81e3a',
    borderColor: '#f3c1cb',
  },
  kingbase: {
    label: 'Kingbase',
    icon: 'kingbase',
    background: '#edf2ff',
    color: '#4f46e5',
    borderColor: '#c8d0ff',
  },
  sqlite: {
    label: 'SQLite',
    icon: 'sqlite',
    background: '#ebf6fc',
    color: '#0f80cc',
    borderColor: '#bfddf2',
  },
  h2: {
    label: 'H2',
    icon: 'h2',
    background: '#e9f9f1',
    color: '#0f9d58',
    borderColor: '#bde9cf',
  },
  shentong: {
    get label() {
      return erText('ui.shentong');
    },
    icon: 'shentong',
    background: '#ecfeff',
    color: '#0891b2',
    borderColor: '#b7eef5',
  },
  db2: {
    label: 'IBM Db2',
    icon: 'db2',
    background: '#eaf2ff',
    color: '#0f62fe',
    borderColor: '#bfd7ff',
  },
  access: {
    label: 'Access',
    icon: 'access',
    background: '#fbecef',
    color: '#a4373a',
    borderColor: '#efc1c8',
  },
  gbase: {
    label: 'GBase',
    icon: 'gbase',
    background: '#eefaf3',
    color: '#16834f',
    borderColor: '#bee8cf',
  },
};

export const DEFAULT_DATABASE_BRAND_META: DatabaseBrandMeta = {
  get label() {
    return erText('ui.database');
  },
  icon: 'database',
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
    return erText('ui.unrecognized');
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
      return erText('ui.dm');
    case 'h2':
      return 'H2';
    case 'shentong':
      return erText('ui.shentong');
    default:
      return normalized.toUpperCase();
  }
}

export function getDatabaseBrandMeta(dbtype: BackendDatabaseType | undefined): DatabaseBrandMeta {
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
