import {
  mapBackendDatabaseTypeToDatabaseType,
  type DatabaseResourceDetail,
  type DatabaseResourceUpdateInput,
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
      if (
        normalized === 'true' ||
        normalized === '1' ||
        normalized === 'y' ||
        normalized === 'yes'
      ) {
        return true;
      }
      if (
        normalized === 'false' ||
        normalized === '0' ||
        normalized === 'n' ||
        normalized === 'no'
      ) {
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
    serviceId: fallback.serviceName,
    serviceName: fallback.serviceName,
    dbtype: fallback.dbtype,
    serviceUrl: fallback.serviceUrl,
    ...(fallback.serviceDesc ? { serviceDesc: fallback.serviceDesc } : {}),
  };
}

function normalizeResourceDetail(value: unknown): DatabaseResourceDetail | null {
  const normalized = normalizeDatabaseResourceSummary(value);
  if (!normalized || !isRecord(value)) {
    return normalized;
  }

  const username = pickString(value, ['username', 'userName']);
  const password = pickString(value, ['password']);

  return {
    ...normalized,
    ...(username ? { username } : {}),
    ...(password ? { password } : {}),
  };
}

export interface CreateLocodeDatabaseResourceInput {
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
  listAllResources: () => Promise<DatabaseResourceSummary[]>;
  getResourceDetail: (input: { resourceId: string }) => Promise<DatabaseResourceDetail>;
  testConnection: (input: CreateLocodeDatabaseResourceInput) => Promise<void>;
  createResource: (input: CreateLocodeDatabaseResourceInput) => Promise<DatabaseResourceSummary>;
  updateResource: (input: UpdateLocodeDatabaseResourceInput) => Promise<DatabaseResourceSummary>;
  bindResource: (input: BindLocodeDatabaseResourceInput) => Promise<void>;
  unbindResource: (input: { applicationId: string; resourceId: string }) => Promise<void>;
  deleteResource: (input: { resourceId: string }) => Promise<void>;
  readPhysicalSchema: (resource: DatabaseResourceSummary) => Promise<RemoteDatabaseSnapshot>;
}

export interface UpdateLocodeDatabaseResourceInput extends CreateLocodeDatabaseResourceInput {
  serviceId: string;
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
  const payload = await client.request<unknown>(
    `/app/info/resources/services/${input.applicationId}`,
    {
      query: {
        pageNo: 1,
        pageSize: 500,
        serviceType: 'D',
      },
    },
  );

  return extractList<unknown>(payload)
    .map((item) => normalizeDatabaseResourceSummary(item))
    .filter((item): item is DatabaseResourceSummary => Boolean(item));
}

export async function listLocodeAllDatabaseResources(
  client: LocodeApiClient,
): Promise<DatabaseResourceSummary[]> {
  const payload = await client.request<unknown>('/res/service', {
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

export async function getLocodeDatabaseResourceDetail(
  client: LocodeApiClient,
  input: { resourceId: string },
): Promise<DatabaseResourceDetail> {
  const payload = await client.request<unknown>(`/res/service/${input.resourceId}`);
  const detail = normalizeResourceDetail(payload);
  if (!detail) {
    throw new Error('数据库资源详情读取失败');
  }
  return detail;
}

export async function testLocodeDatabaseConnection(
  client: LocodeApiClient,
  input: CreateLocodeDatabaseResourceInput,
): Promise<void> {
  await client.request('/res/service/testConnect', {
    method: 'POST',
    body: {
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
    ...(input.serviceDesc ? { serviceDesc: input.serviceDesc } : {}),
  });
}

export async function updateLocodeDatabaseResource(
  client: LocodeApiClient,
  input: UpdateLocodeDatabaseResourceInput,
): Promise<DatabaseResourceSummary> {
  const payload = await client.request<unknown>('/res/service', {
    method: 'PUT',
    body: {
      serviceId: input.serviceId,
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

export async function unbindLocodeDatabaseResource(
  client: LocodeApiClient,
  input: { applicationId: string; resourceId: string },
): Promise<void> {
  await client.request(`/app/info/resources/${input.applicationId}/${input.resourceId}`, {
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
    listAllResources: () => listLocodeAllDatabaseResources(client),
    getResourceDetail: (input) => getLocodeDatabaseResourceDetail(client, input),
    testConnection: (input) => testLocodeDatabaseConnection(client, input),
    createResource: (input) => createLocodeDatabaseResource(client, input),
    updateResource: (input) => updateLocodeDatabaseResource(client, input),
    bindResource: (input) => bindLocodeDatabaseResource(client, input),
    unbindResource: (input) => unbindLocodeDatabaseResource(client, input),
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
      const bindMessage = error instanceof Error && error.message ? error.message : '资源绑定失败';
      const rollbackMessage =
        rollbackError instanceof Error && rollbackError.message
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
      scanError: error instanceof Error && error.message ? error.message : '物理表结构读取失败',
    };
  }
}

export async function bindExistingLocodeDatabaseResourceWorkflow(
  api: LocodeDatabaseResourceApi,
  input: {
    applicationId: string;
    topUnit: string;
    resource: DatabaseResourceSummary;
  },
): Promise<CreateAndBindLocodeDatabaseResourceWorkflowResult> {
  const existingResources = await api.listResources({ applicationId: input.applicationId });
  const isAlreadyBound = existingResources.some(
    (resource) => resource.serviceId === input.resource.serviceId,
  );
  const asDefault: 'T' | 'F' = existingResources.length === 0 ? 'T' : 'F';

  if (!isAlreadyBound) {
    await api.bindResource({
      applicationId: input.applicationId,
      resourceId: input.resource.serviceId,
      topUnit: input.topUnit,
      associationType: 'W',
      asDefault,
    });
  }

  const boundResource: DatabaseResourceSummary = {
    ...input.resource,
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
      scanError: error instanceof Error && error.message ? error.message : '物理表结构读取失败',
    };
  }
}

export async function updateLocodeDatabaseResourceWorkflow(
  api: LocodeDatabaseResourceApi,
  input: {
    topUnit: string;
    resource: DatabaseResourceUpdateInput;
  },
): Promise<DatabaseResourceSummary> {
  await api.testConnection({
    serviceName: input.resource.serviceName,
    topUnit: input.topUnit,
    serviceUrl: input.resource.serviceUrl,
    username: input.resource.username,
    password: input.resource.password,
    ...(input.resource.serviceDesc ? { serviceDesc: input.resource.serviceDesc } : {}),
    dbtype: input.resource.dbtype,
  });

  return await api.updateResource({
    serviceId: input.resource.serviceId,
    serviceName: input.resource.serviceName,
    topUnit: input.topUnit,
    serviceUrl: input.resource.serviceUrl,
    username: input.resource.username,
    password: input.resource.password,
    ...(input.resource.serviceDesc ? { serviceDesc: input.resource.serviceDesc } : {}),
    dbtype: input.resource.dbtype,
  });
}
