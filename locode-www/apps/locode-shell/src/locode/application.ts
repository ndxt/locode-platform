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

function normalizeApplicationInfo(payload: unknown): LocodeApplicationDetail {
  const raw = isRecord(payload) ? payload : {};
  const applicationId = firstString(raw, ['applicationId']);
  const appName = firstString(raw, ['appName']);
  const topUnit = firstString(raw, ['topUnit']);
  const appType = firstString(raw, ['appType']);
  const appStatus = firstString(raw, ['appStatus']);
  return {
    ...(applicationId ? { applicationId } : {}),
    ...(appName ? { appName } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(appType ? { appType } : {}),
    ...(appStatus ? { appStatus } : {}),
    raw,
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
  return normalizeApplicationInfo(payload);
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
  return payload.objList
    .map((item) => normalizeApplicationListItem(item))
    .filter((item): item is LocodeApplicationListItem => Boolean(item));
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
