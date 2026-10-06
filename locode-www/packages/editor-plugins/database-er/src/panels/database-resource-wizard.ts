import { erText, ErDisplayError, erMessage } from '../i18n';
import type {
  BackendDatabaseType,
  DatabaseResourceCreateInput,
  DatabaseResourceDetail,
} from '../types';

export type StructuredBackendDatabaseType = 'mysql' | 'postgresql' | 'oracle' | 'sqlserver';

export interface DatabaseConnectionParam {
  key?: string;
  value?: string;
}

export interface DatabaseResourceWizardFormValues {
  serviceName?: string;
  dbtype?: BackendDatabaseType;
  serviceDesc?: string;
  host?: string;
  port?: string;
  databaseName?: string;
  oracleServiceName?: string;
  username?: string;
  password?: string;
  connectionParams?: DatabaseConnectionParam[];
  serviceUrlOverride?: string;
}

export interface DatabaseTypeHint {
  title: string;
  description: string;
  example: string;
}

export interface DatabaseTypeOption {
  value: BackendDatabaseType;
  label: string;
}

interface ParsedDatabaseResourceServiceUrl {
  dbtype: StructuredBackendDatabaseType;
  host: string;
  port: string;
  databaseName?: string;
  oracleServiceName?: string;
  connectionParams: DatabaseConnectionParam[];
}

export const BACKEND_DATABASE_OPTIONS: DatabaseTypeOption[] = [
  { value: 'mysql', label: 'MySQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'oracle', label: 'Oracle' },
  { value: 'sqlserver', label: 'SQL Server' },
  {
    value: 'dm',
    get label() {
      return erText('ui.dm');
    },
  },
  {
    value: 'kingbase',
    get label() {
      return erText('ui.kingbase');
    },
  },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'h2', label: 'H2' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'db2', label: 'DB2' },
  { value: 'access', label: 'Access' },
  { value: 'gbase', label: 'GBase' },
  {
    value: 'shentong',
    get label() {
      return erText('ui.shentong');
    },
  },
];

const DEFAULT_PORT_BY_TYPE: Record<StructuredBackendDatabaseType, string> = {
  mysql: '3306',
  postgresql: '5432',
  oracle: '1521',
  sqlserver: '1433',
};

const DEFAULT_MYSQL_CONNECTION_PARAMS: DatabaseConnectionParam[] = [
  { key: 'characterEncoding', value: 'UTF-8' },
  { key: 'useSSL', value: 'false' },
  { key: 'useUnicode', value: 'true' },
  { key: 'serverTimezone', value: 'UTC' },
];

const TYPE_HINTS: Record<BackendDatabaseType, DatabaseTypeHint> = {
  mysql: {
    title: 'MySQL',
    get description() {
      return erText('ui.pasteAJDBCURLOrGenerateOneByEnteringTheHostPort');
    },
    example: 'jdbc:mysql://127.0.0.1:3306/demo?useSSL=false',
  },
  postgresql: {
    title: 'PostgreSQL',
    get description() {
      return erText('ui.pasteAJDBCURLOrQuicklyBuildOneFromTheHostPort');
    },
    example: 'jdbc:postgresql://127.0.0.1:5432/demo',
  },
  oracle: {
    title: 'Oracle',
    get description() {
      return erText('ui.enterAServiceNameUsingTheStructuredFormOrKeepTheComplete');
    },
    example: 'jdbc:oracle:thin:@//127.0.0.1:1521/ORCLPDB1',
  },
  sqlserver: {
    title: 'SQL Server',
    get description() {
      return erText('ui.pasteAJDBCURLToExtractDatabaseNameAndAdditionalParametersWherePossible');
    },
    example: 'jdbc:sqlserver://127.0.0.1:1433;databaseName=demo',
  },
  dm: {
    get title() {
      return erText('ui.dm');
    },
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:dm://127.0.0.1:5236/demo',
  },
  kingbase: {
    title: 'Kingbase',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:kingbase8://127.0.0.1:54321/demo',
  },
  clickhouse: {
    title: 'ClickHouse',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:clickhouse://127.0.0.1:8123/default',
  },
  h2: {
    title: 'H2',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:h2:file:./data/demo',
  },
  sqlite: {
    title: 'SQLite',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:sqlite:./demo.db',
  },
  db2: {
    title: 'DB2',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:db2://127.0.0.1:50000/demo',
  },
  access: {
    title: 'Access',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:ucanaccess://C:/data/demo.accdb',
  },
  gbase: {
    title: 'GBase',
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:gbase://127.0.0.1:5258/demo',
  },
  shentong: {
    get title() {
      return erText('ui.shentong');
    },
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:oscar://127.0.0.1:2003/demo',
  },
  unknown: {
    get title() {
      return erText('ui.otherDatabases');
    },
    get description() {
      return erText('ui.thisDatabaseTypeHasNoStructuredTemplateEnterTheCompleteJDBCURL');
    },
    example: 'jdbc:vendor://host:port/database',
  },
};

function normalizeText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizePort(value: string | undefined): string | undefined {
  const trimmed = normalizeText(value);
  return trimmed ? trimmed : undefined;
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function normalizePathSegment(value: string): string | undefined {
  const trimmed = value.replace(/^\/+/, '').trim();
  return trimmed ? safeDecodeURIComponent(trimmed) : undefined;
}

function normalizeConnectionParams(
  params: DatabaseConnectionParam[] | undefined,
): DatabaseConnectionParam[] {
  if (!Array.isArray(params)) {
    return [];
  }

  return params
    .map((item) => {
      const key = normalizeText(item?.key);
      const value = normalizeText(item?.value);
      return {
        ...(key ? { key } : {}),
        ...(value ? { value } : {}),
      };
    })
    .filter((item) => Boolean(item.key));
}

function createConnectionParamsFromSearchParams(
  searchParams: URLSearchParams,
): DatabaseConnectionParam[] {
  return Array.from(searchParams.entries()).map(([key, value]) => ({
    key,
    value,
  }));
}

function parseSemicolonConnectionParams(value: string | undefined): DatabaseConnectionParam[] {
  if (!value) {
    return [];
  }

  return value
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const separatorIndex = item.indexOf('=');
      if (separatorIndex < 0) {
        return { key: item, value: '' };
      }

      return {
        key: item.slice(0, separatorIndex).trim(),
        value: item.slice(separatorIndex + 1).trim(),
      };
    })
    .filter((item) => Boolean(normalizeText(item.key)));
}

function serializeConnectionParams(
  dbtype: StructuredBackendDatabaseType,
  params: DatabaseConnectionParam[] | undefined,
): string {
  const normalized = normalizeConnectionParams(params);
  if (normalized.length === 0) {
    return '';
  }

  if (dbtype === 'sqlserver') {
    return normalized.map((item) => `${item.key}=${item.value ?? ''}`).join(';');
  }

  return normalized
    .map((item) => `${encodeURIComponent(item.key ?? '')}=${encodeURIComponent(item.value ?? '')}`)
    .join('&');
}

function appendConnectionParamsToJdbcUrl(
  dbtype: StructuredBackendDatabaseType,
  baseUrl: string,
  params: DatabaseConnectionParam[] | undefined,
): string {
  const serialized = serializeConnectionParams(dbtype, params);
  if (!serialized) {
    return baseUrl;
  }

  return dbtype === 'sqlserver' ? `${baseUrl};${serialized}` : `${baseUrl}?${serialized}`;
}

function parseStandardJdbcUrl(
  dbtype: 'mysql' | 'postgresql',
  value: string,
): ParsedDatabaseResourceServiceUrl | null {
  try {
    const url = new URL(value.replace(/^jdbc:/i, ''));
    const databaseName = normalizePathSegment(url.pathname);
    const host = normalizeText(url.hostname);
    const port = normalizeText(url.port) ?? DEFAULT_PORT_BY_TYPE[dbtype];

    if (!host || !databaseName) {
      return null;
    }

    return {
      dbtype,
      host,
      port,
      databaseName,
      connectionParams: createConnectionParamsFromSearchParams(url.searchParams),
    };
  } catch {
    return null;
  }
}

function parseOracleJdbcUrl(value: string): ParsedDatabaseResourceServiceUrl | null {
  try {
    const url = new URL(value.replace(/^jdbc:oracle:thin:@\/\//i, 'oracle://'));
    const host = normalizeText(url.hostname);
    const oracleServiceName = normalizePathSegment(url.pathname);
    const port = normalizeText(url.port) ?? DEFAULT_PORT_BY_TYPE.oracle;

    if (!host || !oracleServiceName) {
      return null;
    }

    return {
      dbtype: 'oracle',
      host,
      port,
      oracleServiceName,
      connectionParams: createConnectionParamsFromSearchParams(url.searchParams),
    };
  } catch {
    return null;
  }
}

function parseSqlServerJdbcUrl(value: string): ParsedDatabaseResourceServiceUrl | null {
  const normalized = normalizeText(value);
  if (!normalized) {
    return null;
  }

  const match = normalized.match(/^jdbc:sqlserver:\/\/([^;?]+)(?:;(.*))?$/i);
  if (!match) {
    return null;
  }

  const authority = normalizeText(match[1]);
  if (!authority) {
    return null;
  }

  const authorityMatch = authority.match(/^(.*?)(?::(\d+))?$/);
  const host = normalizeText(authorityMatch?.[1]);
  const port = normalizeText(authorityMatch?.[2]) ?? DEFAULT_PORT_BY_TYPE.sqlserver;

  if (!host) {
    return null;
  }

  const params = parseSemicolonConnectionParams(match[2]);
  const databaseNameIndex = params.findIndex((item) => item.key?.toLowerCase() === 'databasename');
  const databaseName =
    databaseNameIndex >= 0 ? normalizeText(params[databaseNameIndex]?.value) : undefined;
  const connectionParams =
    databaseNameIndex >= 0 ? params.filter((_, index) => index !== databaseNameIndex) : params;

  return {
    dbtype: 'sqlserver',
    host,
    port,
    ...(databaseName ? { databaseName } : {}),
    connectionParams,
  };
}

export function createDefaultConnectionParams(
  dbtype: BackendDatabaseType | undefined,
): DatabaseConnectionParam[] {
  if (dbtype === 'mysql') {
    return DEFAULT_MYSQL_CONNECTION_PARAMS.map((item) => ({ ...item }));
  }
  return [];
}

export function supportsStructuredConnection(
  dbtype: BackendDatabaseType | undefined,
): dbtype is StructuredBackendDatabaseType {
  return (
    dbtype === 'mysql' || dbtype === 'postgresql' || dbtype === 'oracle' || dbtype === 'sqlserver'
  );
}

export function getDefaultPort(dbtype: BackendDatabaseType | undefined): string | undefined {
  return dbtype && supportsStructuredConnection(dbtype) ? DEFAULT_PORT_BY_TYPE[dbtype] : undefined;
}

export function createInitialDatabaseResourceWizardValues(): DatabaseResourceWizardFormValues {
  return {
    dbtype: 'mysql',
    port: DEFAULT_PORT_BY_TYPE.mysql,
    connectionParams: createDefaultConnectionParams('mysql'),
    serviceUrlOverride: '',
  };
}

export function createDatabaseResourceWizardValuesFromDetail(
  detail: Pick<
    DatabaseResourceDetail,
    'serviceName' | 'dbtype' | 'serviceDesc' | 'serviceUrl' | 'username' | 'password'
  >,
): DatabaseResourceWizardFormValues {
  const dbtype = detail.dbtype ?? 'mysql';
  const defaultPort = getDefaultPort(dbtype);
  const baseValues: DatabaseResourceWizardFormValues = {
    ...createInitialDatabaseResourceWizardValues(),
    serviceName: detail.serviceName,
    dbtype,
    ...(detail.serviceDesc ? { serviceDesc: detail.serviceDesc } : {}),
    ...(detail.username ? { username: detail.username } : {}),
    ...(detail.password ? { password: detail.password } : {}),
    ...(defaultPort ? { port: defaultPort } : {}),
    connectionParams: createDefaultConnectionParams(dbtype),
    ...(detail.serviceUrl ? { serviceUrlOverride: detail.serviceUrl } : {}),
  };

  const parsedJdbcUrl = parseDatabaseResourceServiceUrl(detail.serviceUrl);
  if (!parsedJdbcUrl) {
    return baseValues;
  }

  return {
    ...baseValues,
    dbtype: parsedJdbcUrl.dbtype,
    host: parsedJdbcUrl.host,
    port: parsedJdbcUrl.port,
    ...(parsedJdbcUrl.databaseName ? { databaseName: parsedJdbcUrl.databaseName } : {}),
    ...(parsedJdbcUrl.oracleServiceName
      ? { oracleServiceName: parsedJdbcUrl.oracleServiceName }
      : {}),
    connectionParams: parsedJdbcUrl.connectionParams,
    ...(detail.serviceUrl ? { serviceUrlOverride: detail.serviceUrl } : {}),
  };
}

export function getDatabaseTypeHint(dbtype: BackendDatabaseType | undefined): DatabaseTypeHint {
  return TYPE_HINTS[dbtype ?? 'mysql'] ?? TYPE_HINTS.unknown;
}

export function validateDatabaseResourceWizardStepOne(
  values: DatabaseResourceWizardFormValues,
): string[] {
  const errors: string[] = [];

  if (!normalizeText(values.serviceName)) {
    errors.push('serviceName');
  }
  if (!values.dbtype) {
    errors.push('dbtype');
  }

  return errors;
}

export function isValidPort(value: string | undefined): boolean {
  const normalized = normalizePort(value);
  if (!normalized) {
    return false;
  }

  const port = Number(normalized);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function isJdbcServiceUrlValid(value: string | undefined): boolean {
  const normalized = normalizeText(value);
  return Boolean(normalized && /^jdbc:[a-z0-9]+:/i.test(normalized));
}

export function buildDatabaseResourceServiceUrlPreview(
  values: DatabaseResourceWizardFormValues,
): string {
  const dbtype = values.dbtype;
  if (!dbtype || !supportsStructuredConnection(dbtype)) {
    return '';
  }

  const host = normalizeText(values.host);
  const port = normalizePort(values.port);
  const databaseName = normalizeText(values.databaseName);
  const oracleServiceName = normalizeText(values.oracleServiceName);

  if (!host || !port) {
    return '';
  }

  switch (dbtype) {
    case 'mysql':
      return databaseName
        ? appendConnectionParamsToJdbcUrl(
            dbtype,
            `jdbc:mysql://${host}:${port}/${databaseName}`,
            values.connectionParams,
          )
        : '';
    case 'postgresql':
      return databaseName
        ? appendConnectionParamsToJdbcUrl(
            dbtype,
            `jdbc:postgresql://${host}:${port}/${databaseName}`,
            values.connectionParams,
          )
        : '';
    case 'oracle':
      return oracleServiceName
        ? appendConnectionParamsToJdbcUrl(
            dbtype,
            `jdbc:oracle:thin:@//${host}:${port}/${oracleServiceName}`,
            values.connectionParams,
          )
        : '';
    case 'sqlserver':
      return databaseName
        ? appendConnectionParamsToJdbcUrl(
            dbtype,
            `jdbc:sqlserver://${host}:${port};databaseName=${databaseName}`,
            values.connectionParams,
          )
        : '';
    default:
      return '';
  }
}

export function parseDatabaseResourceServiceUrl(
  value: string | undefined,
): ParsedDatabaseResourceServiceUrl | null {
  const normalized = normalizeText(value);
  if (!normalized) {
    return null;
  }

  if (/^jdbc:mysql:\/\//i.test(normalized)) {
    return parseStandardJdbcUrl('mysql', normalized);
  }

  if (/^jdbc:postgresql:\/\//i.test(normalized)) {
    return parseStandardJdbcUrl('postgresql', normalized);
  }

  if (/^jdbc:oracle:thin:@\/\//i.test(normalized)) {
    return parseOracleJdbcUrl(normalized);
  }

  if (/^jdbc:sqlserver:\/\//i.test(normalized)) {
    return parseSqlServerJdbcUrl(normalized);
  }

  return null;
}

export function resolveDatabaseResourceServiceUrl(
  values: DatabaseResourceWizardFormValues,
): string {
  const override = normalizeText(values.serviceUrlOverride);
  if (override) {
    return override;
  }
  return buildDatabaseResourceServiceUrlPreview(values);
}

export function validateDatabaseResourceWizardStepTwo(
  values: DatabaseResourceWizardFormValues,
): string[] {
  const errors: string[] = [];
  const dbtype = values.dbtype;

  if (!dbtype) {
    return ['dbtype'];
  }

  if (!normalizeText(values.username)) {
    errors.push('username');
  }
  if (!normalizeText(values.password)) {
    errors.push('password');
  }

  const serviceUrl = normalizeText(values.serviceUrlOverride);
  if (serviceUrl) {
    if (!isJdbcServiceUrlValid(serviceUrl)) {
      errors.push('serviceUrlOverride');
    }
    return errors;
  }

  if (supportsStructuredConnection(dbtype)) {
    if (!normalizeText(values.host)) {
      errors.push('host');
    }
    if (!isValidPort(values.port)) {
      errors.push('port');
    }
    if (dbtype === 'oracle') {
      if (!normalizeText(values.oracleServiceName)) {
        errors.push('oracleServiceName');
      }
    } else if (!normalizeText(values.databaseName)) {
      errors.push('databaseName');
    }
    return errors;
  }

  errors.push('serviceUrlOverride');
  return errors;
}

export function getDatabaseResourceWizardStepTwoFieldNames(
  values: DatabaseResourceWizardFormValues,
): Array<keyof DatabaseResourceWizardFormValues> {
  const dbtype = values.dbtype;
  if (!dbtype) {
    return ['serviceUrlOverride', 'username', 'password'];
  }

  if (supportsStructuredConnection(dbtype)) {
    return dbtype === 'oracle'
      ? ['serviceUrlOverride', 'host', 'port', 'oracleServiceName', 'username', 'password']
      : ['serviceUrlOverride', 'host', 'port', 'databaseName', 'username', 'password'];
  }

  return ['serviceUrlOverride', 'username', 'password'];
}

export function toDatabaseResourceCreateInput(
  values: DatabaseResourceWizardFormValues,
): DatabaseResourceCreateInput {
  const serviceName = normalizeText(values.serviceName);
  const username = normalizeText(values.username);
  const password = normalizeText(values.password);
  const serviceUrl = resolveDatabaseResourceServiceUrl(values);
  const serviceDesc = normalizeText(values.serviceDesc);

  if (!serviceName || !values.dbtype || !username || !password || !serviceUrl) {
    throw new ErDisplayError(
      erMessage('ui.theDatabaseConnectionConfigurationIsIncompleteTheResourceCannotBeCreated'),
    );
  }

  return {
    serviceName,
    serviceUrl,
    username,
    password,
    dbtype: values.dbtype,
    ...(serviceDesc ? { serviceDesc } : {}),
  };
}
