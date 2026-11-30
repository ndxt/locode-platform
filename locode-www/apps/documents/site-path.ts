export function platformBasePath(hostBase = '/'): string {
  return new URL(hostBase, 'http://localhost').pathname;
}

export function decodePublicPath(pathname: string): string | undefined {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
}

type PlatformPage = 'specialty' | 'home' | 'admin' | 'template' | 'ide' | 'helpdoc';

export function specialtyCenterPath(pathname: string): string | undefined {
  return /^(.*\/specialty)(?:\/(?:categories|search|entry|manage))?\/?$/.exec(pathname)?.[1];
}

export function resolvePlatformPage(
  pathname: string,
  search: string,
  hostBase = '/',
): PlatformPage | undefined {
  const prefix = platformBasePath(hostBase).replace(/\/+$/, '') + '/';
  if (!pathname.startsWith(prefix)) return;
  if (specialtyCenterPath(pathname) === prefix + 'specialty') return 'specialty';
  const page = pathname.slice(prefix.length).replace(/\/$/, '');
  if (
    page === 'home' ||
    page === 'admin' ||
    page === 'template' ||
    (page === 'ide' && (!search || search === '?'))
  ) {
    return page;
  }
  if ((page === 'ide' || page === 'helpdoc') && new URLSearchParams(search).get('id')?.trim()) {
    return page;
  }
}

export function buildPlatformPageUrl(
  page: PlatformPage,
  hostBase = '/',
  params?: Record<string, string>,
): string {
  const base = hostBase.replace(/\/+$/, '');
  const query = new URLSearchParams(params).toString();
  return `${base}/${page}${query ? `?${query}` : ''}`;
}

export function productDocumentsPath(hostBase = '/'): string {
  const hostPath = platformBasePath(hostBase).replace(/\/+$/, '');
  return `${hostPath}/documents/`;
}

export const specialtyMcpAsset = 'locode-mcp/locode2-mcp-specialty.tgz';
// npm caches the package by download URL, including when the npm version is unchanged.
export const specialtyMcpAssetQuery = '?v=11';

export function specialtyMcpAssetPath(hostBase = '/'): string {
  return platformBasePath(hostBase).replace(/\/+$/, '') + '/' + specialtyMcpAsset;
}

export function buildDocumentPortalLinks(
  hostBase: string,
  documentLocation?: Pick<Location, 'pathname' | 'search' | 'hash' | 'origin'>,
) {
  const host = new URL(hostBase, documentLocation?.origin ?? 'http://localhost');
  const admin = buildPlatformPageUrl('admin', hostBase);
  const returnTo =
    documentLocation && documentLocation.origin === host.origin
      ? {
          redirect: documentLocation.pathname + documentLocation.search + documentLocation.hash,
        }
      : undefined;
  const auth = buildPlatformPageUrl('admin', hostBase, returnTo);
  return { admin, login: `${auth}#login`, register: `${auth}#register` };
}
