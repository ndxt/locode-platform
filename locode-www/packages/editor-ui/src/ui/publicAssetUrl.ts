export function resolvePublicAssetUrl(path: string): string {
  const base = (import.meta as ImportMeta & { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = path.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

export function resolvePublicAssetCssUrl(path: string): string {
  return `url("${resolvePublicAssetUrl(path)}")`;
}
