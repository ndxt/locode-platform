import type { SupportedLocale } from '@shenbi/i18n/core';
import { defineComponent, h, onBeforeUnmount, onMounted, ref, type PropType } from 'vue';
import footerLogo from '../../../../../packages/editor-ui/src/assets/centit-locode-footer.png';
import { renderPortalFooter, reservePortalFooterSpace } from '../../../src/portal-layout';

export default defineComponent({
  props: { locale: { type: String as PropType<SupportedLocale>, required: true } },
  setup(props) {
    const dock = ref<HTMLElement>();
    let releaseSpace: (() => void) | undefined;
    onMounted(() => {
      releaseSpace = reservePortalFooterSpace(dock.value!);
    });
    onBeforeUnmount(() => releaseSpace?.());
    return () =>
      h('div', {
        ref: dock,
        class: 'portal-footer-dock',
        innerHTML: renderPortalFooter(props.locale, footerLogo),
      });
  },
});
