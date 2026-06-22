const DEFAULT_DEVELOPMENT_RUNTIME_BASE = 'http://localhost:8888/applications';
const DEFAULT_PRODUCTION_RUNTIME_BASE = '/locode/v2/applications';

export interface BuildApplicationRuntimeUrlOptions {
  runtimeBase?: string;
  isDev?: boolean;
  origin?: string;
}

function readConfiguredRuntimeBase(runtimeBase: string | undefined): string | undefined {
  if (runtimeBase !== undefined) {
    return runtimeBase.trim() || undefined;
  }

  return import.meta.env.VITE_APPLICATIONS_RUNTIME_BASE?.trim() || undefined;
}

export function buildApplicationRuntimeUrl(
  applicationId = '',
  options: BuildApplicationRuntimeUrlOptions = {},
): string {
  const normalizedApplicationId = applicationId.trim();
  if (!normalizedApplicationId) {
    return '';
  }

  const configuredBase = readConfiguredRuntimeBase(options.runtimeBase);
  const base =
    configuredBase ||
    ((options.isDev ?? import.meta.env.DEV)
      ? DEFAULT_DEVELOPMENT_RUNTIME_BASE
      : DEFAULT_PRODUCTION_RUNTIME_BASE);
  const origin = options.origin ?? window.location.origin;
  const baseWithSlash = base.endsWith('/') ? base : `${base}/`;
  const url = new URL(baseWithSlash, origin);

  url.search = '';
  url.hash = `/app/${encodeURIComponent(normalizedApplicationId)}`;
  return url.toString();
}
