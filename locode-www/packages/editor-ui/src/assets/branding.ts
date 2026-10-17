export const locodeLogoUrl = new URL('./locode-logo.png', import.meta.url).href;
export const locodeLogoMaskUrl = `url("${locodeLogoUrl}")`;

export const companyBranding = {
  logoUrl: new URL('./centit-locode-footer.png', import.meta.url).href,
  supportPhone: '025-84207500-100',
  filingNumber: '苏ICP备10211477号-3',
  filingUrl: 'http://beian.miit.gov.cn/',
  companyName: '江苏南大先腾信息产业股份有限公司',
};

export function applyLocodeFavicon(): void {
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.type = 'image/png';
  favicon.href = locodeLogoUrl;
  document.head.appendChild(favicon);
}
