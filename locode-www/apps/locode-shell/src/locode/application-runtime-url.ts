import { buildRuntimePath } from '../../../application-runtime-path';
import { buildPlatformPageUrl, platformBasePath } from '../../../documents/site-path';
import { buildLocodeRuntimeDraftPreviewSearch } from '../../../runtime-preview';

const DEFAULT_APPLICATIONS_RUNTIME_PATH = '/applications/';

export interface BuildApplicationRuntimeEntryUrlOptions {
  isLocalDev?: boolean | undefined;
  applicationsOrigin?: string | undefined;
  applicationsPublicBase?: string | undefined;
  currentOrigin?: string | undefined;
  token?: string | undefined;
  draftPreview?: boolean | undefined;
}

export interface BuildApplicationDocumentsEntryUrlOptions extends Pick<
  BuildApplicationRuntimeEntryUrlOptions,
  'currentOrigin'
> {
  docId?: string | undefined;
}

function normalizePublicBase(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() || fallback;
  const normalized =
    trimmed.startsWith('/') || /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `/${trimmed}`;
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

function resolveCurrentOrigin(option: string | undefined): string | undefined {
  return option ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
}

export function resolveApplicationsRuntimeBase(
  options: BuildApplicationRuntimeEntryUrlOptions,
): string {
  if (options.isLocalDev ?? import.meta.env.DEV) {
    const configuredOrigin = (
      options.applicationsOrigin ?? import.meta.env.VITE_APPLICATIONS_ORIGIN
    )?.trim();
    if (configuredOrigin) return new URL(DEFAULT_APPLICATIONS_RUNTIME_PATH, configuredOrigin).href;

    const currentOrigin = resolveCurrentOrigin(options.currentOrigin);
    if (!currentOrigin) return DEFAULT_APPLICATIONS_RUNTIME_PATH;
    const runtimeUrl = new URL(DEFAULT_APPLICATIONS_RUNTIME_PATH, currentOrigin);
    const runtimePort = import.meta.env.VITE_APPLICATIONS_DEV_PORT;
    if (runtimePort) runtimeUrl.port = runtimePort;
    return runtimeUrl.href;
  }

  const publicBase =
    options.applicationsPublicBase ?? import.meta.env.VITE_APPLICATIONS_PUBLIC_BASE;
  return normalizePublicBase(publicBase, DEFAULT_APPLICATIONS_RUNTIME_PATH);
}

export function buildRuntimeAuthFragment(token?: string): string {
  const value = token?.trim();
  return value ? `#${new URLSearchParams({ token: value })}` : '';
}

function buildApplicationEntryUrl(
  applicationId: string,
  view: 'app' | 'swagger',
  options: BuildApplicationRuntimeEntryUrlOptions,
): string {
  const id = applicationId.trim();
  if (!id) return '';
  const path = buildRuntimePath(resolveApplicationsRuntimeBase(options), id, view);
  const preview = buildLocodeRuntimeDraftPreviewSearch(options.draftPreview === true);
  return path + preview + buildRuntimeAuthFragment(options.token);
}

export function buildApplicationRuntimeEntryUrl(
  applicationId: string,
  options: BuildApplicationRuntimeEntryUrlOptions = {},
): string {
  return buildApplicationEntryUrl(applicationId, 'app', options);
}

export function buildApplicationSwaggerEntryUrl(
  applicationId: string,
  options: BuildApplicationRuntimeEntryUrlOptions = {},
): string {
  return buildApplicationEntryUrl(applicationId, 'swagger', options);
}

export function buildApplicationDocumentsEntryUrl(
  applicationId: string,
  options: BuildApplicationDocumentsEntryUrlOptions = {},
): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) return '';
  const docId = options.docId?.trim();
  const path = buildPlatformPageUrl('helpdoc', platformBasePath(import.meta.env.BASE_URL), {
    id: normalizedApplicationId,
    ...(docId ? { docId } : {}),
  });
  const origin = resolveCurrentOrigin(options.currentOrigin);
  return origin ? new URL(path, origin).href : path;
}
