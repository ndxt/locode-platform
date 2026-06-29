const DEPLOYED_LOCODE_PREFIX = '/locode2';
const DEPLOYED_AGENT_PREFIX = '/locode2/agents';
const AGENT_API_PREFIX = '/api/agent';

export function resolveAgentApiPath(path: string): string {
  if (isAbsoluteUrl(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (isDeployedLocodePath() && normalizedPath.startsWith(AGENT_API_PREFIX)) {
    return `${DEPLOYED_AGENT_PREFIX}${normalizedPath.slice(AGENT_API_PREFIX.length)}`;
  }
  return normalizedPath;
}

function isDeployedLocodePath(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location?.pathname ?? '';
  return pathname === DEPLOYED_LOCODE_PREFIX || pathname.startsWith(`${DEPLOYED_LOCODE_PREFIX}/`);
}

function isAbsoluteUrl(path: string): boolean {
  return /^[a-z][a-z\d+\-.]*:\/\//i.test(path) || path.startsWith('//');
}
