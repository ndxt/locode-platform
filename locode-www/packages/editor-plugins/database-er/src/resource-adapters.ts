import type { BackendDatabaseType, DatabaseResourceSummary, DatabaseType } from './types';

const BACKEND_DATABASE_TYPE_ALIASES: Record<string, BackendDatabaseType> = {
  postgres: 'postgresql',
  pg: 'postgresql',
  pgsql: 'postgresql',
  mssql: 'sqlserver',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim().length > 0) {
      return value.trim();
    }
  }
  return undefined;
}

export function normalizeBackendDatabaseType(value: unknown): BackendDatabaseType | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  const candidate = BACKEND_DATABASE_TYPE_ALIASES[normalized] ?? normalized;
  switch (candidate) {
    case 'unknown':
    case 'sqlserver':
    case 'oracle':
    case 'db2':
    case 'access':
    case 'mysql':
    case 'h2':
    case 'postgresql':
    case 'dm':
    case 'kingbase':
    case 'gbase':
    case 'shentong':
    case 'sqlite':
    case 'clickhouse':
      return candidate;
    default:
      return undefined;
  }
}

/** JDBC response dialects take precedence over the bound resource configuration. */
export function resolveDatabaseResourceBackendType(
  resource: { dbtype?: unknown; serviceUrl?: unknown },
  physicalDatabaseType?: unknown,
): BackendDatabaseType | undefined {
  const knownType = (value: unknown) => {
    const type = normalizeBackendDatabaseType(value);
    return type === 'unknown' ? undefined : type;
  };
  const explicit = knownType(physicalDatabaseType) ?? knownType(resource.dbtype);
  if (explicit) return explicit;
  if (typeof resource.serviceUrl !== 'string') return undefined;
  const driver = resource.serviceUrl
    .trim()
    .match(/^jdbc:([^:]+):/i)?.[1]
    ?.toLowerCase();
  if (driver === 'mariadb') return 'mysql';
  if (driver === 'kingbase8') return 'kingbase';
  if (/^jdbc:jtds:sqlserver:/i.test(resource.serviceUrl.trim())) return 'sqlserver';
  return knownType(driver);
}

export function mapBackendDatabaseTypeToDatabaseType(value: unknown): DatabaseType {
  switch (normalizeBackendDatabaseType(value)) {
    case 'h2':
      return 'h2';
    case 'mysql':
      return 'mysql';
    case 'oracle':
      return 'oracle';
    case 'postgresql':
    case 'kingbase':
      return 'postgresql';
    case 'sqlserver':
      return 'sqlserver';
    default:
      return 'generic';
  }
}

export function normalizeDatabaseResourceSummary(value: unknown): DatabaseResourceSummary | null {
  if (!isRecord(value)) {
    return null;
  }

  const serviceId = pickString(value, ['serviceId', 'resourceId']);
  const serviceName = pickString(value, ['serviceName', 'resourceName', 'name']);
  if (!serviceId || !serviceName) {
    return null;
  }

  const serviceUrl = pickString(value, ['serviceUrl']);
  const dbtype = resolveDatabaseResourceBackendType({ dbtype: value.dbtype, serviceUrl });
  const serviceDesc = pickString(value, ['serviceDesc']);
  const asDefault = pickString(value, ['asDefault']);

  return {
    serviceId,
    serviceName,
    ...(dbtype ? { dbtype } : {}),
    ...(serviceUrl ? { serviceUrl } : {}),
    ...(serviceDesc ? { serviceDesc } : {}),
    ...(asDefault ? { asDefault } : {}),
  };
}
