export interface ShellSettings {
  apiBaseUrl: string;
  h5BaseUrl: string;
  applicationId: string;
}

/** Local emulator defaults. adb reverse maps these ports back to the computer. */
export const defaultShellSettings: ShellSettings = {
  apiBaseUrl: 'http://127.0.0.1:8080/apis',
  h5BaseUrl: 'http://127.0.0.1:8890/applications',
  applicationId: 'TestOnt02',
};

export type ShellSettingsError = 'apiBaseUrlInvalid' | 'h5BaseUrlInvalid' | 'applicationIdRequired';

export type ParsedShellSettings =
  | { ok: true; settings: ShellSettings }
  | { ok: false; key: ShellSettingsError };

export function parseShellSettings(value: unknown): ParsedShellSettings {
  const record = isRecord(value) ? value : {};
  const apiBaseUrl = normalizeHttpUrl(record.apiBaseUrl);
  if (!apiBaseUrl) return { ok: false, key: 'apiBaseUrlInvalid' };
  const h5BaseUrl = normalizeHttpUrl(record.h5BaseUrl);
  if (!h5BaseUrl) return { ok: false, key: 'h5BaseUrlInvalid' };
  const applicationId = typeof record.applicationId === 'string' ? record.applicationId.trim() : '';
  if (!applicationId) return { ok: false, key: 'applicationIdRequired' };
  return { ok: true, settings: { apiBaseUrl, h5BaseUrl, applicationId } };
}

function normalizeHttpUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/+$/, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}
