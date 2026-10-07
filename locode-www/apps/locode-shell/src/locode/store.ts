import { setLocodeCache } from './client';

export interface LocodeApplicationDetail {
  applicationId?: string | undefined;
  appName?: string | undefined;
  logoFileId?: string | undefined;
  topUnit?: string | undefined;
  tenantName?: string | undefined;
  appType?: string | undefined;
  appStatus?: string | undefined;
  appSetUp?: Record<string, unknown> | undefined;
  raw: Record<string, unknown>;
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

function normalizeApplicationDetail(payload: unknown): LocodeApplicationDetail | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const applicationId = firstString(payload, ['applicationId']);
  const appName = firstString(payload, ['appName']);
  const logoFileId = firstString(payload, ['logoFileId']);
  const topUnit = firstString(payload, ['topUnit']);
  const tenantName = firstString(payload, ['tenantName', 'topUnitName', 'unitName']);
  const appType = firstString(payload, ['appType']);
  const appStatus = firstString(payload, ['appStatus']);
  const appSetUp = parseOptionalJsonObject(payload.appSetUp);
  return {
    ...(applicationId ? { applicationId } : {}),
    ...(appName ? { appName } : {}),
    ...(logoFileId ? { logoFileId } : {}),
    ...(topUnit ? { topUnit } : {}),
    ...(tenantName ? { tenantName } : {}),
    ...(appType ? { appType } : {}),
    ...(appStatus ? { appStatus } : {}),
    ...(appSetUp ? { appSetUp } : {}),
    raw: payload,
  };
}

function toCachedApplicationDetail(application: LocodeApplicationDetail): Record<string, unknown> {
  return {
    ...(application.applicationId ? { applicationId: application.applicationId } : {}),
    ...(application.appName ? { appName: application.appName } : {}),
    ...(application.logoFileId ? { logoFileId: application.logoFileId } : {}),
    ...(application.topUnit ? { topUnit: application.topUnit } : {}),
    ...(application.tenantName ? { tenantName: application.tenantName } : {}),
    ...(application.appType ? { appType: application.appType } : {}),
    ...(application.appStatus ? { appStatus: application.appStatus } : {}),
  };
}

export function setLocodeCurrentApplication(
  application: unknown,
): LocodeApplicationDetail | undefined {
  const normalized = normalizeApplicationDetail(application);
  if (normalized) {
    setLocodeCache({ currentApplication: toCachedApplicationDetail(normalized) });
  }
  return normalized;
}
