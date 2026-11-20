const DEPLOYED_LOCODE_PREFIX = '/locode2';
const DEPLOYED_AGENT_PREFIX = '/locode2/agents';
const AGENT_API_PREFIX = '/api/agent';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    VITE_LOCODE_AGENT_PREFIX?: string | undefined;
  };
};

declare const process:
  | {
      env?: Record<string, string | undefined>;
    }
  | undefined;

export function resolveAgentApiPath(path: string): string {
  if (isAbsoluteUrl(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (normalizedPath.startsWith(AGENT_API_PREFIX)) {
    const suffix = normalizedPath.slice(AGENT_API_PREFIX.length);
    const configuredPrefix = resolveConfiguredAgentPrefix();
    if (configuredPrefix) {
      return `${configuredPrefix}${suffix}`;
    }
    if (isDeployedLocodePath()) {
      return `${DEPLOYED_AGENT_PREFIX}${suffix}`;
    }
  }
  return normalizedPath;
}

export function resolveApplicationAgentApiPath(path: string, applicationId?: string): string {
  const endpoint = resolveAgentApiPath(path);
  return applicationId
    ? `${endpoint}?applicationId=${encodeURIComponent(applicationId)}`
    : endpoint;
}

function resolveConfiguredAgentPrefix(): string | undefined {
  const configuredPrefix =
    (import.meta as ImportMetaWithOptionalEnv).env?.VITE_LOCODE_AGENT_PREFIX ??
    (typeof process !== 'undefined' ? process.env?.VITE_LOCODE_AGENT_PREFIX : undefined);
  return normalizePathPrefix(configuredPrefix);
}

function normalizePathPrefix(prefix: string | undefined): string | undefined {
  const trimmed = prefix?.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/+$/g, '');
}

function isDeployedLocodePath(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location?.pathname ?? '';
  return pathname === DEPLOYED_LOCODE_PREFIX || pathname.startsWith(`${DEPLOYED_LOCODE_PREFIX}/`);
}

function isAbsoluteUrl(path: string): boolean {
  return /^[a-z][a-z\d+\-.]*:\/\//i.test(path) || path.startsWith('//');
}
