const DEPLOYED_AGENT_PREFIX = '/locode2/agents';
const AGENT_API_PREFIX = '/api/agent';

declare const process:
  | {
      env?: Record<string, string | undefined>;
    }
  | undefined;

export function resolveAgentApiPath(path: string): string {
  if (isAbsoluteUrl(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (normalizedPath === AGENT_API_PREFIX || normalizedPath.startsWith(`${AGENT_API_PREFIX}/`)) {
    const prefix =
      resolveConfiguredAgentPrefix() ??
      (import.meta.env && import.meta.env.PROD ? DEPLOYED_AGENT_PREFIX : AGENT_API_PREFIX);
    return prefix + normalizedPath.slice(AGENT_API_PREFIX.length);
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
    (import.meta.env && import.meta.env.VITE_LOCODE_AGENT_PREFIX) ??
    (typeof process !== 'undefined' ? process.env?.VITE_LOCODE_AGENT_PREFIX : undefined);
  return normalizePathPrefix(configuredPrefix);
}

function normalizePathPrefix(prefix: string | undefined): string | undefined {
  const trimmed = prefix?.trim();
  if (!trimmed) return undefined;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/+$/g, '');
}

function isAbsoluteUrl(path: string): boolean {
  return /^[a-z][a-z\d+\-.]*:\/\//i.test(path) || path.startsWith('//');
}
