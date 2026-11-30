// Adapt the bundled VitePress sidebar controls and accessibility labels.
export function documentsAccessibilityPlugin() {
  return {
    name: 'documents-theme-accessibility',
    enforce: 'pre',
    transform(source, id) {
      const component = id.replaceAll('\\', '/').split('/').at(-1)?.split('?')[0];
      if (
        id.includes('?') ||
        !id.includes('vitepress') ||
        !id.includes('theme-default/components/')
      )
        return;
      if (component === 'VPSidebarItem.vue') {
        return source
          .replace(
            "import { computed } from 'vue'",
            "import { computed, watch } from 'vue'\nimport { useData } from '../composables/data'",
          )
          .replace(
            'const sectionTag =',
            'const { page, hash } = useData()\n' +
              'watch([page, hash], () => { if (hasActiveLink.value) collapsed.value = false })\n\n' +
              'const sectionTag =',
          )
          .replace("const itemRole = computed(() => (isLink.value ? undefined : 'button'))", '')
          .replace(':role="itemRole"', '')
          .replace(':tabindex="item.items && 0"', '')
          .replace(', keydown: onItemInteraction', '')
          .replace(
            ':href="item.link"',
            ':href="item.link"\n' +
              '        :aria-current="isActiveLink && !item.items?.some(child => child.link === item.link) ? \'page\' : undefined"',
          )
          .replace(
            /<div\s+v-if="item\.collapsed != null[^"]*"\s+class="caret"[\s\S]*?<\/div>/,
            `<button
              v-if="collapsible && hasChildren"
              type="button"
              class="caret"
              :aria-label="item.text"
              :aria-expanded="!collapsed"
              @click.stop="toggle"
            >
              <span class="vpi-chevron-right caret-icon" aria-hidden="true" />
            </button>`,
          );
      }
      if (component === 'VPSidebar.vue')
        return source
          .replace(
            /<script\b[^>]*\bsetup\b[^>]*>/,
            '$&\nimport { useData } from "../composables/data"\nconst { theme } = useData()',
          )
          .replace('Sidebar Navigation', '{{ theme.sidebarNavigationLabel }}');
      if (component === 'VPDocFooter.vue') {
        return source.replace(
          'id="doc-footer-aria-label">Pager</span>',
          'id="doc-footer-aria-label">{{ theme.pagerLabel }}</span>',
        );
      }
    },
  };
}
