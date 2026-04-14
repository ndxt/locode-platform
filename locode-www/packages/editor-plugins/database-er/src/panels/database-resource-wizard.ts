import type { BackendDatabaseType, DatabaseResourceCreateInput } from '../types';

export type StructuredBackendDatabaseType = 'mysql' | 'postgresql' | 'oracle' | 'sqlserver';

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
  advancedMode?: boolean;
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

export const BACKEND_DATABASE_OPTIONS: DatabaseTypeOption[] = [
  { value: 'mysql', label: 'MySQL' },
  { value: 'postgresql', label: 'PostgreSQL' },
  { value: 'oracle', label: 'Oracle' },
  { value: 'sqlserver', label: 'SQL Server' },
  { value: 'dm', label: '达梦 DM' },
  { value: 'kingbase', label: '人大金仓 Kingbase' },
  { value: 'clickhouse', label: 'ClickHouse' },
  { value: 'h2', label: 'H2' },
  { value: 'sqlite', label: 'SQLite' },
  { value: 'db2', label: 'DB2' },
  { value: 'access', label: 'Access' },
  { value: 'gbase', label: 'GBase' },
  { value: 'shentong', label: '神通数据库' },
];

const DEFAULT_PORT_BY_TYPE: Record<StructuredBackendDatabaseType, string> = {
  mysql: '3306',
  postgresql: '5432',
  oracle: '1521',
  sqlserver: '1433',
};

const TYPE_HINTS: Record<BackendDatabaseType, DatabaseTypeHint> = {
  mysql: {
    title: 'MySQL',
    description: '使用主机、端口和数据库名自动生成 JDBC 地址，适合大多数标准部署。',
    example: '127.0.0.1:3306 / demo',
  },
  postgresql: {
    title: 'PostgreSQL',
    description: '使用主机、端口和数据库名自动生成 JDBC 地址，默认端口 5432。',
    example: '127.0.0.1:5432 / demo',
  },
  oracle: {
    title: 'Oracle',
    description: '首版按 service name 方式生成连接地址；SID、TNS 等复杂场景走高级模式。',
    example: '127.0.0.1:1521 / ORCLPDB1',
  },
  sqlserver: {
    title: 'SQL Server',
    description: '自动生成带 databaseName 的 JDBC 地址；命名实例等场景走高级模式。',
    example: '127.0.0.1:1433 / demo',
  },
  dm: {
    title: '达梦 DM',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:dm://127.0.0.1:5236/demo',
  },
  kingbase: {
    title: 'Kingbase',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:kingbase8://127.0.0.1:54321/demo',
  },
  clickhouse: {
    title: 'ClickHouse',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:clickhouse://127.0.0.1:8123/default',
  },
  h2: {
    title: 'H2',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:h2:file:./data/demo',
  },
  sqlite: {
    title: 'SQLite',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:sqlite:./demo.db',
  },
  db2: {
    title: 'DB2',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:db2://127.0.0.1:50000/demo',
  },
  access: {
    title: 'Access',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:ucanaccess://C:/data/demo.accdb',
  },
  gbase: {
    title: 'GBase',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:gbase://127.0.0.1:5258/demo',
  },
  shentong: {
    title: '神通数据库',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
    example: 'jdbc:oscar://127.0.0.1:2003/demo',
  },
  unknown: {
    title: '其他数据库',
    description: '当前类型暂不提供结构化连接表单，请在高级模式手动填写 JDBC 地址。',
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
    advancedMode: false,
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
      return databaseName ? `jdbc:mysql://${host}:${port}/${databaseName}` : '';
    case 'postgresql':
      return databaseName ? `jdbc:postgresql://${host}:${port}/${databaseName}` : '';
    case 'oracle':
      return oracleServiceName ? `jdbc:oracle:thin:@//${host}:${port}/${oracleServiceName}` : '';
    case 'sqlserver':
      return databaseName ? `jdbc:sqlserver://${host}:${port};databaseName=${databaseName}` : '';
    default:
      return '';
  }
}

export function resolveDatabaseResourceServiceUrl(
  values: DatabaseResourceWizardFormValues,
): string {
  const override = normalizeText(values.serviceUrlOverride);
  if (values.advancedMode && override) {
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

  if (!normalizeText(values.serviceUrlOverride)) {
    errors.push('serviceUrlOverride');
  }
  return errors;
}

export function getDatabaseResourceWizardStepTwoFieldNames(
  values: DatabaseResourceWizardFormValues,
): Array<keyof DatabaseResourceWizardFormValues> {
  const dbtype = values.dbtype;
  if (!dbtype) {
    return ['username', 'password'];
  }

  if (supportsStructuredConnection(dbtype)) {
    return dbtype === 'oracle'
      ? ['host', 'port', 'oracleServiceName', 'username', 'password']
      : ['host', 'port', 'databaseName', 'username', 'password'];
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
    throw new Error('数据库连接信息不完整，无法创建资源');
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
