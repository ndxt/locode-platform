import type { BackendDatabaseType, DatabaseResourceSummary } from '../types';
import { parseDatabaseResourceServiceUrl } from './database-resource-wizard';

const FALLBACK_FIELD_VALUE = '--';

export interface DatabaseResourceReferenceDisplayFields {
  databaseTypeLabel: string;
  host: string;
  port: string;
  instanceName: string;
  fullJdbc?: string;
}

export function formatBackendDatabaseTypeLabel(dbtype: BackendDatabaseType | undefined): string {
  if (!dbtype) {
    return '未识别';
  }

  switch (dbtype) {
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
    case 'shentong':
      return '神通数据库';
    default:
      return dbtype.toUpperCase();
  }
}

function parseGenericJdbcDisplayFields(
  serviceUrl: string | undefined,
): {
  host?: string;
  port?: string;
} {
  const normalized = serviceUrl?.trim();
  if (!normalized) {
    return {};
  }

  const match = normalized.match(/^jdbc:[a-z0-9]+:\/\/([^/?;]+)(?:[/?;].*)?$/i);
  const authority = match?.[1]?.trim();
  if (!authority) {
    return {};
  }

  if (authority.startsWith('[')) {
    const closingBracketIndex = authority.indexOf(']');
    if (closingBracketIndex < 0) {
      return {
        host: authority,
      };
    }

    const host = authority.slice(0, closingBracketIndex + 1);
    const port =
      authority.charAt(closingBracketIndex + 1) === ':'
        ? authority.slice(closingBracketIndex + 2).trim()
        : undefined;

    return {
      ...(host ? { host } : {}),
      ...(port ? { port } : {}),
    };
  }

  const separatorIndex = authority.lastIndexOf(':');
  if (separatorIndex < 0) {
    return {
      host: authority,
    };
  }

  const host = authority.slice(0, separatorIndex).trim();
  const port = authority.slice(separatorIndex + 1).trim();

  return {
    ...(host ? { host } : {}),
    ...(port ? { port } : {}),
  };
}

export function deriveDatabaseResourceReferenceDisplayFields(
  resource: DatabaseResourceSummary,
): DatabaseResourceReferenceDisplayFields {
  const parsed = resource.serviceUrl ? parseDatabaseResourceServiceUrl(resource.serviceUrl) : null;
  const genericParsed = parsed ? null : parseGenericJdbcDisplayFields(resource.serviceUrl);
  const instanceName = parsed
    ? parsed.dbtype === 'oracle'
      ? parsed.oracleServiceName
      : parsed.databaseName
    : undefined;

  return {
    databaseTypeLabel: formatBackendDatabaseTypeLabel(resource.dbtype),
    host: parsed?.host ?? genericParsed?.host ?? FALLBACK_FIELD_VALUE,
    port: parsed?.port ?? genericParsed?.port ?? FALLBACK_FIELD_VALUE,
    instanceName: instanceName ?? FALLBACK_FIELD_VALUE,
    ...(resource.serviceUrl ? { fullJdbc: resource.serviceUrl } : {}),
  };
}
