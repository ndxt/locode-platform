const DEPLOYED_LOCODE_PREFIX = '/locode/shenbi';

export function resolveAgentApiPath(path: string): string {
  if (isAbsoluteUrl(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${resolveLocodePrefix()}${normalizedPath}`;
}

function resolveLocodePrefix(): string {
  if (typeof window === 'undefined') return '';
  const pathname = window.location?.pathname ?? '';
  if (pathname === DEPLOYED_LOCODE_PREFIX || pathname.startsWith(`${DEPLOYED_LOCODE_PREFIX}/`)) {
    return DEPLOYED_LOCODE_PREFIX;
  }
  return '';
}

function isAbsoluteUrl(path: string): boolean {
  return /^[a-z][a-z\d+\-.]*:\/\//i.test(path) || path.startsWith('//');
}
