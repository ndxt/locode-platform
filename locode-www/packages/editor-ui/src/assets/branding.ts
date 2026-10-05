export const locodeLogoUrl = new URL('./locode-logo.png', import.meta.url).href;
export const locodeLogoMaskUrl = `url("${locodeLogoUrl}")`;

export function applyLocodeFavicon(): void {
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.type = 'image/png';
  favicon.href = locodeLogoUrl;
  document.head.appendChild(favicon);
}
