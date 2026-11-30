import { useData, useRoute } from 'vitepress';
import {
  computed,
  defineComponent,
  h,
  onMounted,
  onUnmounted,
  ref,
  watch,
  type PropType,
} from 'vue';
import locodeLogo from '../../../../../packages/editor-ui/src/assets/locode-logo.png';
import type { DocumentsLocale } from '../../../src/locale-resources';
import { renderPortalHeader } from '../../../src/portal-layout';
import { bindPortalHeader } from '../../../src/portal-header-client';

export default defineComponent({
  props: { locale: { type: String as PropType<DocumentsLocale>, required: true } },
  setup(props) {
    const { site, isDark } = useData();
    const route = useRoute();
    const header = ref<HTMLElement>();
    const devHeader =
      typeof document === 'undefined'
        ? undefined
        : document.querySelector<HTMLElement>('[data-portal-docs]');
    const base = computed(() => site.value.themeConfig.workbenchBase);
    const markup = computed(() =>
      renderPortalHeader({
        active: 'documents',
        base: base.value,
        logoUrl: locodeLogo,
        locale: props.locale,
      }),
    );
    let account: ReturnType<typeof bindPortalHeader> | undefined;
    const bind = () => {
      account?.stop();
      const element = devHeader ?? header.value;
      if (element) {
        account = bindPortalHeader(element, base.value, {
          onAppearanceChange: (appearance) => {
            isDark.value = appearance === 'dark';
          },
        });
      }
    };
    const updateLinks = () => account?.updateLinks();
    onMounted(() => {
      bind();
      window.addEventListener('hashchange', updateLinks);
    });
    onUnmounted(() => {
      window.removeEventListener('hashchange', updateLinks);
      account?.stop();
    });
    watch(
      markup,
      () => {
        if (devHeader) devHeader.innerHTML = markup.value;
        bind();
      },
      { flush: 'post' },
    );
    watch(() => route.path, updateLinks, { flush: 'post' });
    return () =>
      devHeader
        ? null
        : h('header', {
            ref: header,
            id: 'public-portal-header',
            class: 'portal-header documents-site-header',
            innerHTML: markup.value,
          });
  },
});
