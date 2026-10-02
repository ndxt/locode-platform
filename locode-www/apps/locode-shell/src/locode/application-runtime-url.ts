import { appendLocodeRuntimeDraftPreviewParam } from './runtime-preview';

const DEFAULT_LOCAL_APPLICATIONS_RUNTIME_PATH = '/applications/';
const DEFAULT_APPLICATIONS_RUNTIME_PATH = '/locode2/applications/';
const DEFAULT_DOCUMENTS_RUNTIME_PATH = '/documents';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    DEV?: boolean;
    VITE_APPLICATIONS_ORIGIN?: string;
    VITE_APPLICATIONS_PUBLIC_BASE?: string;
    VITE_DOCUMENTS_PUBLIC_BASE?: string;
  };
};

export interface BuildApplicationRuntimeEntryUrlOptions {
  isLocalDev?: boolean | undefined;
  applicationsOrigin?: string | undefined;
  applicationsPublicBase?: string | undefined;
  currentOrigin?: string | undefined;
  token?: string | undefined;
  unit?: string | undefined;
  draftPreview?: boolean | undefined;
}

export type BuildApplicationSwaggerEntryUrlOptions = BuildApplicationRuntimeEntryUrlOptions;

export interface BuildApplicationDocumentsEntryUrlOptions extends Pick<
  BuildApplicationRuntimeEntryUrlOptions,
  'currentOrigin'
> {
  docId?: string | undefined;
  topUnit?: string | undefined;
}

function normalizePublicBase(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() || fallback;
  const normalized =
    trimmed.startsWith('/') || /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `/${trimmed}`;
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

function readApplicationsEnv(
  key: 'VITE_APPLICATIONS_ORIGIN' | 'VITE_APPLICATIONS_PUBLIC_BASE' | 'VITE_DOCUMENTS_PUBLIC_BASE',
) {
  const processEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env;
  return (import.meta.env as ImportMetaWithOptionalEnv['env'])?.[key] ?? processEnv?.[key];
}

function resolveIsLocalDev(option: boolean | undefined): boolean {
  if (option !== undefined) return option;
  const processDev = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env?.DEV;
  if (processDev !== undefined) {
    return processDev === 'true' || processDev === '1';
  }
  return (import.meta as ImportMetaWithOptionalEnv).env?.DEV === true;
}

function resolveCurrentOrigin(option: string | undefined): string | undefined {
  return option ?? (typeof window !== 'undefined' ? window.location.origin : undefined);
}

function resolveApplicationsRuntimeBase(options: BuildApplicationRuntimeEntryUrlOptions): string {
  if (resolveIsLocalDev(options.isLocalDev)) {
    const origin =
      options.applicationsOrigin ?? readApplicationsEnv('VITE_APPLICATIONS_ORIGIN')?.trim();
    if (origin) return new URL(DEFAULT_LOCAL_APPLICATIONS_RUNTIME_PATH, origin).toString();

    const currentOrigin = resolveCurrentOrigin(options.currentOrigin);
    if (currentOrigin) {
      return new URL(DEFAULT_LOCAL_APPLICATIONS_RUNTIME_PATH, currentOrigin).toString();
    }
    return normalizePublicBase(undefined, DEFAULT_LOCAL_APPLICATIONS_RUNTIME_PATH);
  }

  const publicBase =
    options.applicationsPublicBase ?? readApplicationsEnv('VITE_APPLICATIONS_PUBLIC_BASE');
  return normalizePublicBase(publicBase, DEFAULT_APPLICATIONS_RUNTIME_PATH);
}

function buildRuntimeAuthSearch(options: BuildApplicationRuntimeEntryUrlOptions): string {
  const params = new URLSearchParams();
  appendLocodeRuntimeDraftPreviewParam(params, options.draftPreview === true);
  const token = options.token?.trim();
  const unit = options.unit?.trim();
  if (token) params.set('token', token);
  if (unit) params.set('unit', unit);
  return params.size > 0 ? `?${params.toString()}` : '';
}

export function buildApplicationRuntimeEntryUrl(
  applicationId: string,
  options: BuildApplicationRuntimeEntryUrlOptions = {},
): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) return '';
  const base = resolveApplicationsRuntimeBase(options);
  const search = buildRuntimeAuthSearch(options);
  return `${base}#/app/${encodeURIComponent(normalizedApplicationId)}${search}`;
}

export function buildApplicationSwaggerEntryUrl(
  applicationId: string,
  options: BuildApplicationSwaggerEntryUrlOptions = {},
): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) return '';
  const base = resolveApplicationsRuntimeBase(options);
  const search = buildRuntimeAuthSearch(options);
  return `${base}#/swagger/${encodeURIComponent(normalizedApplicationId)}${search}`;
}

export function buildApplicationDocumentsEntryUrl(
  applicationId: string,
  options: BuildApplicationDocumentsEntryUrlOptions = {},
): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) return '';
  const params = new URLSearchParams();
  params.set('id', normalizedApplicationId);
  const docId = options.docId?.trim();
  if (docId) params.set('docId', docId);
  const topUnit = options.topUnit?.trim();
  if (topUnit) params.set('topUnit', topUnit);
  const currentOrigin = resolveCurrentOrigin(options.currentOrigin);
  if (currentOrigin) {
    const url = new URL(DEFAULT_DOCUMENTS_RUNTIME_PATH, currentOrigin);
    url.search = params.toString();
    return url.toString();
  }
  const documentsPublicBase = readApplicationsEnv('VITE_DOCUMENTS_PUBLIC_BASE')?.trim();
  const base = documentsPublicBase
    ? normalizePublicBase(documentsPublicBase, DEFAULT_DOCUMENTS_RUNTIME_PATH)
    : DEFAULT_DOCUMENTS_RUNTIME_PATH;
  return `${base}?${params.toString()}`;
}
