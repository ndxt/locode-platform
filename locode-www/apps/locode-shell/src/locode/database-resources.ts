import {
  mapBackendDatabaseTypeToDatabaseType,
  normalizeDatabaseResourceSummary,
  type BackendDatabaseType,
  type DatabaseResourceSummary,
  type RemoteColumnSnapshot,
  type RemoteDatabaseSnapshot,
  type RemoteTableSnapshot,
} from '@shenbi/editor-plugin-database-er';
import type { LocodeApiClient } from './client';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractList<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (!isRecord(value)) {
    return [];
  }
  if (Array.isArray(value.list)) {
    return value.list as T[];
  }
  if (Array.isArray(value.objList)) {
    return value.objList as T[];
  }
  if (Array.isArray(value.records)) {
    return value.records as T[];
  }
  return [];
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

function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function pickBoolean(record: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'number') {
      return value !== 0;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1' || normalized === 'y' || normalized === 'yes') {
        return true;
      }
      if (normalized === 'false' || normalized === '0' || normalized === 'n' || normalized === 'no') {
        return false;
      }
    }
  }
  return undefined;
}

function formatColumnType(column: Record<string, unknown>): string | undefined {
  const explicitType = pickString(column, ['columnType', 'fieldType', 'type']);
  if (!explicitType) {
    return undefined;
  }

  if (explicitType.includes('(')) {
    return explicitType;
  }

  const maxLength = pickNumber(column, ['maxLength']);
  const scale = pickNumber(column, ['scale']);
  if (maxLength === undefined || maxLength <= 0) {
    return explicitType;
  }

  if (scale !== undefined && scale > 0) {
    return `${explicitType}(${maxLength},${scale})`;
  }

  return `${explicitType}(${maxLength})`;
}

function normalizePhysicalColumn(value: unknown): RemoteColumnSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const name = pickString(value, ['columnName', 'propertyName', 'name']);
  const type = formatColumnType(value);
  if (!name || !type) {
    return null;
  }

  const comment = pickString(value, ['columnComment', 'fieldLabelName', 'comment']);
  const defaultValue = pickString(value, ['defaultValue']);
  const primaryKey = pickBoolean(value, ['primaryKey', 'isPrimaryKey']);
  const notNull = pickBoolean(value, ['mandatory', 'notNull', 'isNotNull']);

  return {
    name,
    type,
    ...(primaryKey ? { isPrimaryKey: true } : {}),
    ...(comment ? { comment } : {}),
    ...(notNull ? { notNull: true } : {}),
    ...(defaultValue ? { defaultValue } : {}),
  };
}

function buildPhysicalTablePosition(index: number) {
  return {
    x: 80 + (index % 3) * 360,
    y: 80 + Math.floor(index / 3) * 220,
  };
}

function normalizePhysicalTable(
  value: unknown,
  index: number,
  serviceId: string,
): RemoteTableSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  const tableName = pickString(value, ['tableName', 'tableLabelName', 'name']);
  if (!tableName) {
    return null;
  }

  const columns = extractList<unknown>(value.columns)
    .map((column) => normalizePhysicalColumn(column))
    .filter((column): column is RemoteColumnSnapshot => Boolean(column));

  return {
    id: `${serviceId}:${tableName}`,
    tableName,
    position: buildPhysicalTablePosition(index),
    columns,
  };
}

function normalizeCreatedResource(
  payload: unknown,
  fallback: {
    serviceId?: string;
    serviceName: string;
    dbtype: BackendDatabaseType;
    serviceUrl: string;
    serviceDesc?: string;
  },
): DatabaseResourceSummary {
  const normalized = normalizeDatabaseResourceSummary(payload);
  if (normalized) {
    return normalized;
  }

  return {
    serviceId: fallback.serviceId ?? fallback.serviceName,
    serviceName: fallback.serviceName,
    dbtype: fallback.dbtype,
    serviceUrl: fallback.serviceUrl,
    ...(fallback.serviceDesc ? { serviceDesc: fallback.serviceDesc } : {}),
  };
}

export interface CreateLocodeDatabaseResourceInput {
  serviceId?: string;
  serviceName: string;
  topUnit: string;
  serviceUrl: string;
  username: string;
  password: string;
  serviceDesc?: string;
  dbtype: BackendDatabaseType;
}

export interface BindLocodeDatabaseResourceInput {
  applicationId: string;
  resourceId: string;
  topUnit: string;
  associationType: 'R' | 'W';
  asDefault: 'T' | 'F';
}

export interface LocodeDatabaseResourceApi {
  listResources: (input: { applicationId: string }) => Promise<DatabaseResourceSummary[]>;
  testConnection: (input: CreateLocodeDatabaseResourceInput) => Promise<void>;
  createResource: (input: CreateLocodeDatabaseResourceInput) => Promise<DatabaseResourceSummary>;
  bindResource: (input: BindLocodeDatabaseResourceInput) => Promise<void>;
  deleteResource: (input: { resourceId: string }) => Promise<void>;
  readPhysicalSchema: (resource: DatabaseResourceSummary) => Promise<RemoteDatabaseSnapshot>;
}

export interface CreateAndBindLocodeDatabaseResourceWorkflowInput {
  applicationId: string;
  topUnit: string;
  userCode?: string;
  resource: CreateLocodeDatabaseResourceInput;
}

export interface CreateAndBindLocodeDatabaseResourceWorkflowResult {
  resource: DatabaseResourceSummary;
  remoteSnapshot?: RemoteDatabaseSnapshot;
  scanError?: string;
}

export async function listLocodeDatabaseResources(
  client: LocodeApiClient,
  input: { applicationId: string },
): Promise<DatabaseResourceSummary[]> {
  const payload = await client.request<unknown>(`/app/info/resources/services/${input.applicationId}`, {
    query: {
      pageNo: 1,
      pageSize: 500,
      serviceType: 'D',
    },
  });

  return extractList<unknown>(payload)
    .map((item) => normalizeDatabaseResourceSummary(item))
    .filter((item): item is DatabaseResourceSummary => Boolean(item));
}

export async function testLocodeDatabaseConnection(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseResourceInput,
): Promise<void> {
  await client.request('/res/service/testConnect', {
    method: 'POST',
    body: {
      ...(input.serviceId ? { serviceId: input.serviceId } : {}),
      serviceName: input.serviceName,
      topUnit: input.topUnit,
      serviceType: 'D',
      serviceUrl: input.serviceUrl,
      username: input.username,
      password: input.password,
      ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
      dbtype: input.dbtype,
    },
  });
}

export async function createLocodeDatabaseResource(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseResourceInput,
): Promise<DatabaseResourceSummary> {
  const payload = await client.request<unknown>('/res/service', {
    method: 'POST',
    body: {
      ...(input.serviceId ? { serviceId: input.serviceId } : {}),
      serviceName: input.serviceName,
      topUnit: input.topUnit,
      serviceType: 'D',
      serviceUrl: input.serviceUrl,
      username: input.username,
      password: input.password,
      ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
      dbtype: input.dbtype,
    },
  });

  return normalizeCreatedResource(payload, {
    serviceName: input.serviceName,
    dbtype: input.dbtype,
    serviceUrl: input.serviceUrl,
    ...(input.serviceId ? { serviceId: input.serviceId } : {}),
    ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
  });
}

export async function bindLocodeDatabaseResource(
  client: LocodeApiClient,
  input: BindLocodeDatabaseResourceInput,
): Promise<void> {
  await client.request('/app/info/resources', {
    method: 'POST',
    body: {
      applicationId: input.applicationId,
      resourceId: input.resourceId,
      topUnit: input.topUnit,
      resourceType: '1',
      associationType: input.associationType,
      asDefault: input.asDefault,
    },
  });
}

export async function deleteLocodeDatabaseResource(
  client: LocodeApiClient,
  input: { resourceId: string },
): Promise<void> {
  await client.request(`/res/service/${input.resourceId}`, {
    method: 'DELETE',
  });
}

export async function readLocodeDatabasePhysicalSchema(
  client: LocodeApiClient,
  resource: DatabaseResourceSummary,
): Promise<RemoteDatabaseSnapshot> {
  const payload = await client.request<unknown>(`/res/meta/database/${resource.serviceId}`);
  const tables = extractList<unknown>(payload)
    .map((table, index) => normalizePhysicalTable(table, index, resource.serviceId))
    .filter((table): table is RemoteTableSnapshot => Boolean(table));

  return {
    id: resource.serviceId,
    name: resource.serviceName,
    databaseType: mapBackendDatabaseTypeToDatabaseType(resource.dbtype),
    tables,
  };
}

export function createLocodeDatabaseResourceApi(
  client: LocodeApiClient,
): LocodeDatabaseResourceApi {
  return {
    listResources: (input) => listLocodeDatabaseResources(client, input),
    testConnection: (input) => testLocodeDatabaseConnection(client, input),
    createResource: (input) => createLocodeDatabaseResource(client, input),
    bindResource: (input) => bindLocodeDatabaseResource(client, input),
    deleteResource: (input) => deleteLocodeDatabaseResource(client, input),
    readPhysicalSchema: (resource) => readLocodeDatabasePhysicalSchema(client, resource),
  };
}

export async function createAndBindLocodeDatabaseResourceWorkflow(
  api: LocodeDatabaseResourceApi,
  input: CreateAndBindLocodeDatabaseResourceWorkflowInput,
): Promise<CreateAndBindLocodeDatabaseResourceWorkflowResult> {
  const existingResources = await api.listResources({ applicationId: input.applicationId });
  const asDefault: 'T' | 'F' = existingResources.length === 0 ? 'T' : 'F';

  await api.testConnection(input.resource);
  const createdResource = await api.createResource(input.resource);

  try {
    await api.bindResource({
      applicationId: input.applicationId,
      resourceId: createdResource.serviceId,
      topUnit: input.topUnit,
      associationType: 'W',
      asDefault,
    });
  } catch (error) {
    try {
      await api.deleteResource({ resourceId: createdResource.serviceId });
    } catch (rollbackError) {
      const bindMessage = error instanceof Error && error.message
        ? error.message
        : '资源绑定失败';
      const rollbackMessage = rollbackError instanceof Error && rollbackError.message
        ? rollbackError.message
        : '资源回滚删除失败';
      throw new Error(
        `资源已创建但未绑定，且回滚删除失败（serviceId: ${createdResource.serviceId}）：${bindMessage}；${rollbackMessage}`,
      );
    }

    if (error instanceof Error) {
      throw new Error(`资源绑定失败，已回滚创建：${error.message}`);
    }
    throw new Error('资源绑定失败，已回滚创建');
  }

  const boundResource: DatabaseResourceSummary = {
    ...createdResource,
    asDefault,
  };

  try {
    const remoteSnapshot = await api.readPhysicalSchema(boundResource);
    return {
      resource: boundResource,
      remoteSnapshot,
    };
  } catch (error) {
    return {
      resource: boundResource,
      scanError:
        error instanceof Error && error.message
          ? error.message
          : '物理表结构读取失败',
    };
  }
}
