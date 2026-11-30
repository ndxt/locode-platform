import { buildDefaults } from './build-config';

export interface ShellSettings {
  apiBaseUrl: string;
  h5BaseUrl: string;
  applicationId: string;
  entryPageId?: string;
}

/** Build defaults apply on first launch; saved server settings keep their precedence. */
export function createDefaultShellSettings(values: Partial<ShellSettings>): ShellSettings {
  const applicationId = values.applicationId || 'Pntkpkaw';
  return {
    apiBaseUrl: values.apiBaseUrl || 'http://10.0.2.2:8080/apis',
    h5BaseUrl: values.h5BaseUrl || 'http://10.0.2.2:8890/applications',
    applicationId,
    ...(values.entryPageId
      ? { entryPageId: values.entryPageId }
      : applicationId === 'Pntkpkaw'
        ? { entryPageId: 'b47297c03c5fccc96f7f39babff17790' }
        : {}),
  };
}

export const defaultShellSettings = createDefaultShellSettings(buildDefaults);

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
  const entryPageId = typeof record.entryPageId === 'string' ? record.entryPageId.trim() : '';
  return {
    ok: true,
    settings: {
      apiBaseUrl,
      h5BaseUrl,
      applicationId,
      ...(entryPageId ? { entryPageId } : {}),
    },
  };
}

/** Page opened after login when the application has no visible toolbar menu. */
export function resolveEntryPageId(settings: ShellSettings): string {
  const explicit = settings.entryPageId?.trim() ?? '';
  if (explicit) return explicit;
  if (settings.applicationId === defaultShellSettings.applicationId) {
    return defaultShellSettings.entryPageId ?? '';
  }
  return '';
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
