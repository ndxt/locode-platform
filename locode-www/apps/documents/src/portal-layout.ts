import { companyBranding } from '../../../packages/editor-ui/src/assets/branding';
import i18n from '../../../packages/i18n/src/instance';
import { buildDocumentPortalLinks, buildPlatformPageUrl, productDocumentsPath } from '../site-path';
import { documentsResource, type DocumentsLocale } from './locale-resources';

export type PortalSection = 'home' | 'specialty' | 'documents' | 'template';

interface PortalHeaderOptions {
  active: PortalSection;
  base: string;
  logoUrl: string;
  locale?: DocumentsLocale;
  location?: Pick<Location, 'origin' | 'pathname' | 'search' | 'hash'>;
}

const labels = {
  'zh-CN': {
    home: '返回首页',
    nav: '站点导航',
    specialty: '领域中心',
    documents: '文档中心',
    template: '模板中心',
    admin: '研发中心',
    newTab: '在新标签页打开',
    logout: '退出登录',
  },
  'en-US': {
    home: 'Back to homepage',
    nav: 'Site navigation',
    specialty: 'Domains',
    documents: 'Docs',
    template: 'Templates',
    admin: 'Development Center',
    newTab: 'Open in a new tab',
    logout: 'Sign out',
  },
};

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/** The homepage, VitePress and React render the same public navigation. */
export function renderPortalHeader({
  active,
  base,
  logoUrl,
  locale = 'zh-CN',
  location,
}: PortalHeaderOptions): string {
  const text = labels[locale];
  const links = buildDocumentPortalLinks(base, location);
  const current = (section: PortalSection) => (active === section ? ' aria-current="page"' : '');
  return `<div class="portal-header__inner">
    <a class="portal-header__brand" data-portal-section="home" href="${escapeHtml(buildPlatformPageUrl('home', base))}" target="_self" aria-label="${text.home}"${current('home')}>
      <img src="${escapeHtml(logoUrl)}" alt="" width="30" height="30" />
      <span>乐扣 Locode</span>
    </a>
    <nav class="portal-header__nav" aria-label="${text.nav}">
      <a data-portal-section="documents" href="${escapeHtml(productDocumentsPath(base))}" target="_self"${current('documents')}>${text.documents}<span class="portal-header__selection" aria-hidden="true"></span></a>
      <a data-portal-section="template" href="${escapeHtml(buildPlatformPageUrl('template', base))}" target="_self"${current('template')}>${text.template}<span class="portal-header__selection" aria-hidden="true"></span></a>
      <a data-portal-section="specialty" href="${escapeHtml(buildPlatformPageUrl('specialty', base))}" target="_self"${current('specialty')}>${text.specialty}<span class="portal-header__selection" aria-hidden="true"></span></a>
      <a class="portal-header__external" href="${escapeHtml(links.admin)}" target="_blank" rel="noopener noreferrer" title="${text.newTab}">${text.admin}<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 5h6v6m0-6-8 8"/><path d="M17 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5"/></svg></a>
    </nav>
    <div class="portal-header__account">
      <a href="${escapeHtml(links.login)}" target="_self" data-portal-login>${documentsResource('login', locale)}</a>
      <a class="portal-header__register" href="${escapeHtml(links.register)}" target="_self" data-portal-register>${documentsResource('register', locale)}</a>
      <div class="portal-account-actions" data-portal-user-actions hidden>
        <span class="portal-user" data-portal-user>
          <span class="portal-header__sr-only">${documentsResource('currentUser', locale)}</span>
          <span class="portal-avatar" aria-hidden="true">
            <span data-portal-user-initial></span>
            <img alt="" hidden />
          </span>
          <strong class="portal-user-name" data-portal-user-name></strong>
        </span>
        <button type="button" class="portal-logout" title="${text.logout}" aria-label="${text.logout}" disabled></button>
      </div>
      <button type="button" class="portal-header__appearance" role="switch" aria-checked="false" data-dark-label="${documentsResource('darkTheme', locale)}" data-light-label="${documentsResource('lightTheme', locale)}" disabled hidden>
        <svg class="portal-header__sun" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42"/></svg>
        <svg class="portal-header__moon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.99 12.87a9 9 0 1 1-9.86-9.86 7 7 0 0 0 9.86 9.86Z"/></svg>
      </button>
    </div>
  </div>`;
}

export function renderPortalFooter(locale: DocumentsLocale, logoUrl: string): string {
  const t = i18n.getFixedT(locale, 'editorUi');
  const brand = escapeHtml(t('statusBar.brand'));
  const { filingUrl, filingNumber, companyName, supportPhone } = companyBranding;
  return `<footer class="documents-brand-footer" aria-label="${brand}">
    <img src="${escapeHtml(logoUrl)}" alt="${brand}" height="16" />
    <a href="${escapeHtml(filingUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(filingNumber)}</a>
    <span>${escapeHtml(t('statusBar.copyright', { company: companyName }))}</span>
    <span>${escapeHtml(t('statusBar.hotline', { phone: supportPhone }))}</span>
  </footer>`;
}

export function reservePortalFooterSpace(dock: HTMLElement) {
  const layout = dock.parentElement!;
  const measure = () =>
    layout.style.setProperty('--portal-footer-height', `${dock.offsetHeight}px`);
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(dock);
  return () => {
    observer.disconnect();
    layout.style.removeProperty('--portal-footer-height');
  };
}
