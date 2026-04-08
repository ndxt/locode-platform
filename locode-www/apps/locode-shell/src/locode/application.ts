import { LocodeApiClient } from './client';
import type { LocodeApplicationDetail } from './store';
import { setLocodeCurrentApplication } from './store';

export interface LocodeCreateApplicationInput {
  applicationId?: string | undefined;
  appName: string;
  topUnit?: string | undefined;
  creator?: string | undefined;
  createTime?: string | undefined;
  projectManager?: string | undefined;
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

export async function createLocodeApplication(
  client: LocodeApiClient,
  input: LocodeCreateApplicationInput,
): Promise<LocodeApplicationDetail> {
  const payload = await client.request<unknown>('/app/info', {
    method: 'POST',
    body: {
      ...(input.applicationId ? { applicationId: input.applicationId } : {}),
      appName: input.appName,
      ...(input.topUnit ? { topUnit: input.topUnit } : {}),
      ...(input.creator ? { creator: input.creator } : {}),
      ...(input.createTime ? { createTime: input.createTime } : {}),
      ...(input.projectManager ? { projectManager: input.projectManager } : {}),
    },
  });
  return normalizeApplicationInfo(payload);
}

export async function getLocodeApplicationDetail(
  client: LocodeApiClient,
  applicationId: string,
): Promise<LocodeApplicationDetail> {
  const payload = await client.request<unknown>(`/app/info/${applicationId}`);
  return normalizeApplicationInfo(payload);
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
  const cachedDetail = setLocodeCurrentApplication(detail.raw);
  return cachedDetail ?? detail;
}
