/** Vite's public base keeps editor resources on the same host, including nested installs. */
export function getVditorAssetBase(
  publicBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/',
): string {
  return `${publicBase.replace(/\/+$/, '')}/vendor/vditor`;
}
