import type { RuntimeAccessErrorKind } from '@shenbi/engine';

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function code(value: unknown): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** Classify actual Locode/React request errors without treating ordinary failures as denial. */
export function classifyRuntimeAccessError(error: unknown): RuntimeAccessErrorKind | undefined {
  const value = record(error);
  if (
    value?.runtimeAccessHandled === true &&
    (value.kind === 'login' || value.kind === 'forbidden')
  ) {
    return value.kind;
  }
  const payload = record(value?.payload);
  const payloadData = record(payload?.data);
  const payloadError = record(payload?.error);
  const codes = [
    value?.httpStatus,
    value?.businessCode,
    value?.status,
    value?.code,
    payload?.code,
  ].map(code);
  if (codes.some((value) => value === 401 || value === 302)) return 'login';
  if (codes.includes(403)) return 'forbidden';

  const message = [
    typeof error === 'string' ? error : value?.message,
    payload?.message,
    payloadData?.originMessage,
    typeof payload?.error === 'string' ? payload.error : payloadError?.message,
  ]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  if (
    /未登录|尚未登录|登录(?:状态)?(?:已)?失效|登录(?:状态)?已过期|请(?:先|重新)登录|需要登录|^\s*unauthorized\b|^\s*(?:request failed with status|请求失败[：:])\s*401\b/i.test(
      message,
    )
  ) {
    return 'login';
  }
  if (
    /\bno\s+auth\s*:|\bneed\s+role\s*:|^\s*(?:forbidden|access denied)\b|无权访问|无(?:访问|操作)?权限|没有(?:访问|操作)?权限|权限不足|暂无访问权限|^\s*(?:request failed with status|请求失败[：:])\s*403\b/i.test(
      message,
    )
  ) {
    return 'forbidden';
  }
  return undefined;
}

/** Inspect a response clone so the caller's original JSON/download body stays readable. */
export async function classifyRuntimeAccessResponse(
  response: Response,
): Promise<RuntimeAccessErrorKind | undefined> {
  const statusKind = classifyRuntimeAccessError({ httpStatus: response.status });
  if (statusKind) return statusKind;
  if (!/\bapplication\/(?:[\w.-]+\+)?json\b/i.test(response.headers.get('content-type') ?? '')) {
    return undefined;
  }
  let payload: unknown;
  try {
    payload = await response.clone().json();
  } catch {
    return undefined;
  }
  // A successful envelope or ordinary domain object is not an error merely due to its text.
  const payloadCode = code(record(payload)?.code);
  if (response.ok && (payloadCode === undefined || payloadCode === 0)) return undefined;
  return classifyRuntimeAccessError({ httpStatus: response.status, payload });
}
