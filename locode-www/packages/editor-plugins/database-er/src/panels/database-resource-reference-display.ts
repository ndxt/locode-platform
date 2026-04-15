import type { BackendDatabaseType, DatabaseResourceSummary } from '../types';
import { parseDatabaseResourceServiceUrl } from './database-resource-wizard';

const FALLBACK_FIELD_VALUE = '--';

export interface DatabaseResourceReferenceDisplayFields {
  databaseTypeLabel: string;
  resolvedDbtype?: BackendDatabaseType;
  host: string;
  port: string;
  instanceName: string;
  fullJdbc?: string;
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

function parseGenericJdbcDisplayFields(serviceUrl: string | undefined): {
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
  const resolvedDbtype =
    resource.dbtype ?? inferBackendDatabaseTypeFromServiceUrl(resource.serviceUrl);
  const parsed = resource.serviceUrl ? parseDatabaseResourceServiceUrl(resource.serviceUrl) : null;
  const genericParsed = parsed ? null : parseGenericJdbcDisplayFields(resource.serviceUrl);
  const instanceName = parsed
    ? parsed.dbtype === 'oracle'
      ? parsed.oracleServiceName
      : parsed.databaseName
    : undefined;

  return {
    databaseTypeLabel: formatBackendDatabaseTypeLabel(resolvedDbtype),
    ...(resolvedDbtype ? { resolvedDbtype } : {}),
    host: parsed?.host ?? genericParsed?.host ?? FALLBACK_FIELD_VALUE,
    port: parsed?.port ?? genericParsed?.port ?? FALLBACK_FIELD_VALUE,
    instanceName: instanceName ?? FALLBACK_FIELD_VALUE,
    ...(resource.serviceUrl ? { fullJdbc: resource.serviceUrl } : {}),
  };
}
