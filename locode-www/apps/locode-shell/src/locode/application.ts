import { LocodeApiClient } from './client';
import type { LocodeApplicationDetail } from './store';
import { setLocodeCurrentApplication } from './store';

export interface LocodeCreateApplicationInput {
  appName: string;
  topUnit?: string | undefined;
  creator?: string | undefined;
  createTime?: string | undefined;
  projectManager?: string | undefined;
}

export interface LocodeApplicationListItem extends LocodeApplicationDetail {
  createTime?: string | undefined;
  lastUpdateTime?: string | undefined;
  creator?: string | undefined;
}

export interface LocodePersonalAppSet {
  topUnit?: string | undefined;
  raw: Record<string, unknown>;
}

export interface LocodeTenantInfo {
  topUnit?: string | undefined;
  tenantName?: string | undefined;
  raw: Record<string, unknown>;
}

export interface LocodeTenantOption {
  topUnit: string;
  tenantName?: string | undefined;
  raw: Record<string, unknown>;
}

export interface LocodeModuleInfo {
  moduleId: string;
  applicationId: string;
  preModuleId?: string | undefined;
  moduleName: string;
  moduleType?: string | undefined;
  orderInd?: number | undefined;
  topUnit?: string | undefined;
  raw: Record<string, unknown>;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function firstString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function parseOptionalJsonObject(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) {
    return value;
  }
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function normalizeApplicationInfo(payload: unknown): LocodeApplicationDetail {
  const raw = isRecord(payload) ? payload : {};
  const applicationId = firstString(raw, ['applicationId']);
  const appName = firstString(raw, ['appName']);
  const logoFileId = firstString(raw, ['logoFileId']);
  const topUnit = firstString(raw, ['topUnit']);
  const tenantName = firstString(raw, ['tenantName', 'topUnitName', 'unitName']);
  const appType = firstString(raw, ['appType']);
  const appStatus = firstString(raw, ['appStatus']);
  const appSetUp = parseOptionalJsonObject(raw.appSetUp);
  return {
    ...(applicationId ? { applicationId } : {}),
    ...(appName ? { appName } : {}),
    ...(logoFileId ? { logoFileId } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(appType ? { appType } : {}),
    ...(appStatus ? { appStatus } : {}),
    ...(appSetUp ? { appSetUp } : {}),
    raw,
  };
}

function normalizeTenantInfo(payload: unknown): LocodeTenantInfo | undefined {
  const raw = isRecord(payload) ? payload : {};
  const tenantPayload = isRecord(raw.tenant) ? raw.tenant : raw;
  const topUnit = firstString(tenantPayload, ['topUnit', 'unitCode']);
  const tenantName = firstString(tenantPayload, ['tenantName', 'topUnitName', 'unitName', 'name']);
  if (!topUnit && !tenantName) {
    return undefined;
  }
  return {
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    raw: tenantPayload,
  };
}

function normalizeTenantOption(payload: unknown): LocodeTenantOption | null {
  if (!isRecord(payload)) {
    return null;
  }
  const topUnit = firstString(payload, ['topUnit', 'unitCode']);
  if (!topUnit) {
    return null;
  }
  const tenantName = firstString(payload, ['tenantName', 'topUnitName', 'unitName', 'name']);
  return {
    topUnit,
    ...(tenantName ? { tenantName } : {}),
    raw: payload,
  };
}

function normalizePersonalAppSet(payload: unknown): LocodePersonalAppSet {
  const parsed = parseOptionalJsonObject(payload) ?? {};
  const appSetPayload = isRecord(parsed.locode) ? parsed.locode : parsed;
  const topUnit = firstString(appSetPayload, ['topUnit']);
  return {
    ...(topUnit ? { topUnit } : {}),
    raw: appSetPayload,
  };
}

function normalizeApplicationListItem(payload: unknown): LocodeApplicationListItem | null {
  if (!isRecord(payload)) {
    return null;
  }
  const detail = normalizeApplicationInfo(payload);
  if (!detail.applicationId) {
    return null;
  }
  const createTime = firstString(payload, ['createTime']);
  const lastUpdateTime = firstString(payload, ['lastUpdateTime']);
  const creator = firstString(payload, ['creator']);
  return {
    ...detail,
    ...(createTime ? { createTime } : {}),
    ...(lastUpdateTime ? { lastUpdateTime } : {}),
    ...(creator ? { creator } : {}),
  };
}

async function getLocodeTenantDetail(
  client: LocodeApiClient,
  topUnit: string,
): Promise<LocodeTenantInfo | undefined> {
  const payload = await client.request<unknown>('/sys/person/userDetails', {
    query: { details: ['tenant'], topUnit },
  });
  return normalizeTenantInfo(payload);
}

async function hydrateApplicationTenantName(
  client: LocodeApiClient,
  application: LocodeApplicationDetail,
): Promise<LocodeApplicationDetail> {
  if (!application.topUnit || application.tenantName) {
    return application;
  }
  try {
    const tenant = await getLocodeTenantDetail(client, application.topUnit);
    if (!tenant?.tenantName) {
      return application;
    }
    return {
      ...application,
      tenantName: tenant.tenantName,
      raw: {
        ...application.raw,
        tenantName: tenant.tenantName,
      },
    };
  } catch {
    return application;
  }
}

async function hydrateApplicationListTenantNames(
  client: LocodeApiClient,
  applications: LocodeApplicationListItem[],
): Promise<LocodeApplicationListItem[]> {
  const missingTopUnits = Array.from(
    new Set(
      applications
        .filter((application) => application.topUnit && !application.tenantName)
        .map((application) => application.topUnit!),
    ),
  );
  if (missingTopUnits.length === 0) {
    return applications;
  }

  const tenantEntries = await Promise.all(
    missingTopUnits.map(async (topUnit) => {
      try {
        const tenant = await getLocodeTenantDetail(client, topUnit);
        return [topUnit, tenant?.tenantName] as const;
      } catch {
        return [topUnit, undefined] as const;
      }
    }),
  );
  const tenantNameByTopUnit = new Map(
    tenantEntries.filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
  );
  if (tenantNameByTopUnit.size === 0) {
    return applications;
  }

  return applications.map((application) => {
    const tenantName = application.topUnit
      ? tenantNameByTopUnit.get(application.topUnit)
      : undefined;
    if (!tenantName) {
      return application;
    }
    return {
      ...application,
      tenantName,
      raw: {
        ...application.raw,
        tenantName,
      },
    };
  });
}

function normalizeModuleInfo(payload: unknown): LocodeModuleInfo | null {
  if (!isRecord(payload)) {
    return null;
  }
  const moduleId = firstString(payload, ['moduleId']);
  const applicationId = firstString(payload, ['applicationId']);
  const moduleName = firstString(payload, ['moduleName']);
  if (!moduleId || !applicationId || !moduleName) {
    return null;
  }
  const parsedOrderInd =
    payload.orderInd === null || payload.orderInd === '' ? NaN : Number(payload.orderInd);
  const orderInd = Number.isFinite(parsedOrderInd) ? parsedOrderInd : undefined;
  return {
    moduleId,
    applicationId,
    moduleName,
    ...(firstString(payload, ['preModuleId'])
      ? { preModuleId: firstString(payload, ['preModuleId']) }
      : {}),
    ...(firstString(payload, ['moduleType'])
      ? { moduleType: firstString(payload, ['moduleType']) }
      : {}),
    ...(typeof orderInd === 'number' ? { orderInd } : {}),
    ...(firstString(payload, ['topUnit']) ? { topUnit: firstString(payload, ['topUnit']) } : {}),
    raw: payload,
  };
}

function compareModuleOrder(left: LocodeModuleInfo, right: LocodeModuleInfo): number {
  if (left.orderInd !== undefined && right.orderInd !== undefined) {
    return left.orderInd - right.orderInd;
  }
  if (left.orderInd !== undefined || right.orderInd !== undefined) {
    return left.orderInd !== undefined ? -1 : 1;
  }
  return 0;
}

export function getLocodeFileModuleId(applicationId: string): string {
  return `${applicationId}_files`;
}

export function getLocodeFlowModuleId(applicationId: string): string {
  return `${applicationId}_flow`;
}

export function getLocodeResourceModuleId(applicationId: string): string {
  return `${applicationId}_db`;
}

export async function createLocodeApplication(
  client: LocodeApiClient,
  input: LocodeCreateApplicationInput,
): Promise<LocodeApplicationDetail> {
  const payload = await client.request<unknown>('/app/info', {
    method: 'POST',
    body: {
      appName: input.appName,
      ...(input.topUnit ? { topUnit: input.topUnit } : {}),
      ...(input.creator ? { creator: input.creator } : {}),
      ...(input.createTime ? { createTime: input.createTime } : {}),
      ...(input.projectManager ? { projectManager: input.projectManager } : {}),
    },
  });
  if (typeof payload === 'string' && payload.trim()) {
    return {
      applicationId: payload.trim(),
      raw: { applicationId: payload.trim() },
    };
  }
  return normalizeApplicationInfo(payload);
}

export async function getLocodeApplicationDetail(
  client: LocodeApiClient,
  applicationId: string,
): Promise<LocodeApplicationDetail> {
  const payload = await client.request<unknown>(`/app/info/${applicationId}`);
  return hydrateApplicationTenantName(client, normalizeApplicationInfo(payload));
}

export async function listLocodeApplications(
  client: LocodeApiClient,
  input: { topUnit: string },
): Promise<LocodeApplicationListItem[]> {
  const payload = await client.request<unknown>('/app/info', {
    query: { topUnit: input.topUnit },
  });
  if (!isRecord(payload) || !Array.isArray(payload.objList)) {
    return [];
  }
  const applications = payload.objList
    .map((item) => normalizeApplicationListItem(item))
    .filter((item): item is LocodeApplicationListItem => Boolean(item));
  return hydrateApplicationListTenantNames(client, applications);
}

export async function getLocodePersonalAppSet(
  client: LocodeApiClient,
  applicationId = 'locode',
): Promise<LocodePersonalAppSet> {
  const payload = await client.request<unknown>(`/sys/person/appSet/${applicationId}`);
  return normalizePersonalAppSet(payload);
}

export async function saveLocodePersonalAppSet(
  client: LocodeApiClient,
  input: { applicationId?: string | undefined; topUnit: string },
): Promise<void> {
  const applicationId = input.applicationId ?? 'locode';
  await client.request(`/sys/person/appSet/${applicationId}`, {
    method: 'POST',
    body: {
      topUnit: input.topUnit,
    },
  });
}

export async function listLocodeUserTenants(
  client: LocodeApiClient,
): Promise<LocodeTenantOption[]> {
  const payload = await client.request<unknown>('/sys/user/listTenant');
  return extractList<unknown>(payload)
    .map((item) => normalizeTenantOption(item))
    .filter((item): item is LocodeTenantOption => Boolean(item));
}

export async function listLocodeModules(
  client: LocodeApiClient,
  input: { applicationId: string },
): Promise<LocodeModuleInfo[]> {
  const payload = await client.request<unknown>(`/app/module/list/${input.applicationId}`);
  return extractList<unknown>(payload)
    .map((item) => normalizeModuleInfo(item))
    .filter((item): item is LocodeModuleInfo => Boolean(item))
    .sort(compareModuleOrder);
}

export async function ensureLocodeFileModule(
  client: LocodeApiClient,
  input: {
    applicationId: string;
    topUnit?: string | undefined;
    creator?: string | undefined;
    createTime?: string | undefined;
  },
): Promise<LocodeModuleInfo | undefined> {
  const fileModuleId = getLocodeFileModuleId(input.applicationId);
  const existingModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === fileModuleId);
  if (existingModule) {
    return existingModule;
  }

  let creationError: unknown;
  try {
    await client.request('/app/module', {
      method: 'POST',
      body: {
        moduleId: fileModuleId,
        applicationId: input.applicationId,
        preModuleId: '',
        moduleName: '内部文件模块（勿删）',
        moduleType: 'C',
        isInToolbar: 'F',
        ...(input.topUnit ? { topUnit: input.topUnit } : {}),
        ...(input.creator ? { creator: input.creator } : {}),
        ...(input.createTime ? { createTime: input.createTime } : {}),
      },
    });
  } catch (error) {
    creationError = error;
  }

  const createdModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === fileModuleId);
  if (createdModule) {
    return createdModule;
  }
  if (creationError) {
    throw creationError;
  }
  return undefined;
}

export async function ensureLocodeFlowModule(
  client: LocodeApiClient,
  input: {
    applicationId: string;
    topUnit?: string | undefined;
    creator?: string | undefined;
    createTime?: string | undefined;
  },
): Promise<LocodeModuleInfo | undefined> {
  const flowModuleId = getLocodeFlowModuleId(input.applicationId);
  const existingModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === flowModuleId);
  if (existingModule) {
    return existingModule;
  }

  let creationError: unknown;
  try {
    await client.request('/app/module', {
      method: 'POST',
      body: {
        moduleId: flowModuleId,
        applicationId: input.applicationId,
        preModuleId: '',
        moduleName: '内部流程模块（勿删）',
        moduleType: 'C',
        isInToolbar: 'F',
        ...(input.topUnit ? { topUnit: input.topUnit } : {}),
        ...(input.creator ? { creator: input.creator } : {}),
        ...(input.createTime ? { createTime: input.createTime } : {}),
      },
    });
  } catch (error) {
    creationError = error;
  }

  const createdModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === flowModuleId);
  if (createdModule) {
    return createdModule;
  }
  if (creationError) {
    throw creationError;
  }
  return undefined;
}

export async function ensureLocodeResourceModule(
  client: LocodeApiClient,
  input: {
    applicationId: string;
    topUnit?: string | undefined;
    creator?: string | undefined;
    createTime?: string | undefined;
  },
): Promise<LocodeModuleInfo | undefined> {
  const resourceModuleId = getLocodeResourceModuleId(input.applicationId);
  const existingModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === resourceModuleId);
  if (existingModule) {
    return existingModule;
  }

  let creationError: unknown;
  try {
    await client.request('/app/module', {
      method: 'POST',
      body: {
        moduleId: resourceModuleId,
        applicationId: input.applicationId,
        preModuleId: '',
        moduleName: '内部资源模块（勿删）',
        moduleType: 'C',
        isInToolbar: 'F',
        ...(input.topUnit ? { topUnit: input.topUnit } : {}),
        ...(input.creator ? { creator: input.creator } : {}),
        ...(input.createTime ? { createTime: input.createTime } : {}),
      },
    });
  } catch (error) {
    creationError = error;
  }

  const createdModule = (
    await listLocodeModules(client, { applicationId: input.applicationId })
  ).find((module) => module.moduleId === resourceModuleId);
  if (createdModule) {
    return createdModule;
  }
  if (creationError) {
    throw creationError;
  }
  return undefined;
}

export async function createAndHydrateLocodeApplication(
  client: LocodeApiClient,
  input: LocodeCreateApplicationInput,
): Promise<LocodeApplicationDetail> {
  const created = await createLocodeApplication(client, input);
  if (!created.applicationId) {
    const cachedCreated = setLocodeCurrentApplication(created.raw);
    return cachedCreated ?? created;
  }
  const detail = await getLocodeApplicationDetail(client, created.applicationId);
  const normalizedDetail = {
    ...detail,
    ...(detail.applicationId ? {} : { applicationId: created.applicationId }),
    raw: {
      applicationId: created.applicationId,
      ...detail.raw,
    },
  } satisfies LocodeApplicationDetail;
  const cachedDetail = setLocodeCurrentApplication(normalizedDetail.raw);
  return cachedDetail ?? normalizedDetail;
}
