import type { BackendDatabaseType, DatabaseResourceSummary } from '../types';
import { parseDatabaseResourceServiceUrl } from './database-resource-wizard';
import { formatBackendDatabaseTypeLabel, resolveDatabaseBrandDbtype } from './database-resource-branding';

export {
  formatBackendDatabaseTypeLabel,
  inferBackendDatabaseTypeFromServiceUrl,
} from './database-resource-branding';

const FALLBACK_FIELD_VALUE = '--';

export interface DatabaseResourceReferenceDisplayFields {
  databaseTypeLabel: string;
  resolvedDbtype?: BackendDatabaseType;
  host: string;
  port: string;
  instanceName: string;
  fullJdbc?: string;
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
  const resolvedDbtype = resolveDatabaseBrandDbtype({
    serviceUrl: resource.serviceUrl,
    dbtype: resource.dbtype,
  });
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
