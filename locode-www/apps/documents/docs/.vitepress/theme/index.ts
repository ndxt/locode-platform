import DefaultTheme from 'vitepress/theme';
import { dataSymbol, useData } from 'vitepress';
import { computed, defineComponent, h, nextTick, onMounted, onUnmounted, provide, ref, watch } from 'vue';
import {
  changeLanguage,
  DEFAULT_LOCALE,
  i18n,
  isSupportedLocale,
  type SupportedLocale,
} from '@shenbi/i18n/core';
import { createDocumentsTheme } from '../theme-config';
import { documentsText } from '../../../src/i18n';
import './style.css';

const DOCUMENTS_LOCALE_KEY = 'locode:documents:locale';

export default {
  extends: DefaultTheme,
  Layout: defineComponent({
    setup() {
      const data = useData();
      const locale = ref<SupportedLocale>(DEFAULT_LOCALE);
      const updateLocale = () => {
        locale.value = isSupportedLocale(i18n.language) ? i18n.language : DEFAULT_LOCALE;
      };
      const updatePermalinks = async () => {
        await nextTick();
        if (typeof document === 'undefined') return;
        for (const anchor of document.querySelectorAll<HTMLAnchorElement>('.vp-doc .header-anchor')) {
          const title = anchor.parentElement?.textContent?.replace(anchor.textContent ?? '', '').trim() ?? '';
          anchor.setAttribute('aria-label', documentsText('permalinkTo', locale.value, { title }));
        }
      };
      provide(dataSymbol, {
        ...data,
        theme: computed(() => createDocumentsTheme(locale.value)),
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
      });
      onUnmounted(() => i18n.off('languageChanged', updateLocale));
      watch(locale, (value) => {
        if (typeof document !== 'undefined') document.documentElement.lang = value;
      });
      watch([locale, data.page], () => void updatePermalinks());
      const selector = () =>
        h('label', { class: 'documents-locale' }, [
          h('span', { class: 'sr-only' }, documentsText('interfaceLanguage', locale.value)),
          h(
            'select',
            {
              value: locale.value,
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
        h(DefaultTheme.Layout, null, {
          'nav-bar-content-after': selector,
          'nav-screen-content-after': selector,
        });
    },
  }),
};
