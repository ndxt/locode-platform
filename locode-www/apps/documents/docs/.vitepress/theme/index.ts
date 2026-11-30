import DefaultTheme from 'vitepress/theme';
import { dataSymbol, useData, withBase, type DefaultTheme as Theme } from 'vitepress';
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  provide,
  ref,
  watch,
} from 'vue';
import {
  changeLanguage,
  DEFAULT_LOCALE,
  i18n,
  isSupportedLocale,
  type SupportedLocale,
} from '@shenbi/i18n/core';
import { createDocumentsTheme } from '../theme-config';
import { documentsText } from '../../../src/i18n';
import DocumentsFooter from './DocumentsFooter';
import PortalNav from './PortalNav';
import './style.css';
import './toolbar-icons.css';

const DOCUMENTS_LOCALE_KEY = 'locode:documents:locale';

function hasArticle(items: Theme.SidebarItem[], link: string): boolean {
  return items.some((item) => item.link === link || (item.items && hasArticle(item.items, link)));
}

async function revealActiveArticle() {
  await nextTick();
  const sidebar = document.querySelector<HTMLElement>('.VPSidebar');
  const active = sidebar?.querySelector('a[aria-current="page"]');
  if (!sidebar || !active) return;

  const pane = sidebar.getBoundingClientRect();
  const link = active.getBoundingClientRect();
  if (link.height && (link.top < pane.top + 8 || link.bottom > pane.bottom - 8)) {
    sidebar.scrollTop += link.top - pane.top - (pane.height - link.height) / 2;
  }
}

export default {
  extends: DefaultTheme,
  Layout: defineComponent({
    setup() {
      const data = useData();
      const locale = ref<SupportedLocale>(DEFAULT_LOCALE);
      const theme = computed(() => createDocumentsTheme(locale.value));
      const unlistedArticle = computed(() => {
        const page = data.page.value;
        if (page.isNotFound || page.relativePath === 'index.md') return;
        const link = '/' + page.relativePath.replace(/(?:(^|\/)index)?\.md$/, '$1');
        if (!hasArticle(theme.value.sidebar, link)) return { link, title: page.title };
      });
      const updateLocale = () => {
        locale.value = isSupportedLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
      };
      const updatePermalinks = async () => {
        await nextTick();
        if (typeof document === 'undefined') return;
        for (const anchor of document.querySelectorAll<HTMLAnchorElement>(
          '.vp-doc .header-anchor',
        )) {
          const title =
            anchor.parentElement?.textContent?.replace(anchor.textContent ?? '', '').trim() ?? '';
          anchor.setAttribute('aria-label', documentsText('permalinkTo', locale.value, { title }));
        }
      };
      provide(dataSymbol, {
        ...data,
        theme,
        lang: computed(() => locale.value),
      });
      onMounted(() => {
        i18n.on('languageChanged', updateLocale);
        let saved: string | null = null;
        try {
          saved = localStorage.getItem(DOCUMENTS_LOCALE_KEY);
        } catch {
          /* Session-only mode. */
        }
        void changeLanguage(isSupportedLocale(saved) ? saved : DEFAULT_LOCALE);
        void updatePermalinks();
        void revealActiveArticle();
      });
      onUnmounted(() => i18n.off('languageChanged', updateLocale));
      watch(locale, (value) => {
        if (typeof document !== 'undefined') document.documentElement.lang = value;
      });
      watch([locale, data.page], () => void updatePermalinks());
      watch([data.page, data.hash], () => void revealActiveArticle(), { flush: 'post' });
      // A broken in-site link should receive the same HTTP 404 as a direct article visit.
      watch(
        () => data.page.value.isNotFound,
        (missing) => {
          if (missing) window.location.reload();
        },
      );
      const selector = () =>
        h('label', { class: 'documents-locale documents-toolbar-icon' }, [
          h(
            'select',
            {
              value: locale.value,
              title: i18n.t('titleBar.changeLanguage', { ns: 'editorUi', lng: locale.value }),
              'aria-label': documentsText('interfaceLanguage', locale.value),
              onChange: (event: Event) => {
                const value = (event.target as HTMLSelectElement).value;
                if (!isSupportedLocale(value)) return;
                try {
                  localStorage.setItem(DOCUMENTS_LOCALE_KEY, value);
                } catch {
                  /* Session-only mode. */
                }
                void changeLanguage(value);
              },
            },
            [
              h('option', { value: 'zh-CN' }, '简体中文'),
              h('option', { value: 'en-US' }, 'English'),
            ],
          ),
        ]);
      return () =>
        h(
          DefaultTheme.Layout,
          { class: 'portal-layout' },
          {
            'layout-top': () => h(PortalNav, { locale: locale.value }),
            'nav-bar-content-after': selector,
            'sidebar-nav-before': () => {
              const article = unlistedArticle.value;
              return article
                ? h(
                    'a',
                    {
                      class: 'documents-sidebar-current',
                      href: withBase(article.link),
                      'aria-current': 'page',
                    },
                    article.title,
                  )
                : null;
            },
            'layout-bottom': () =>
              data.site.value.themeConfig.showBrandFooter
                ? h(DocumentsFooter, { locale: locale.value })
                : null,
          },
        );
    },
  }),
};
