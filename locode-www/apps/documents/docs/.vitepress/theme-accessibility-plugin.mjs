// VitePress 1.6 does not expose these three accessibility labels through themeConfig.
// Bind their exact component attributes to our semantic theme resources at build time.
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
      if (component === 'VPNavBarHamburger.vue') {
        return source
          .replace(
            '<script lang="ts" setup>',
            '<script lang="ts" setup>\nimport { useData } from "../composables/data"\nconst { theme } = useData()',
          )
          .replace('aria-label="mobile navigation"', ':aria-label="theme.mobileNavigationLabel"');
      }
      if (component === 'VPSidebarItem.vue') {
        return source
          .replace(
            '<script setup lang="ts">',
            '<script setup lang="ts">\nimport { useData } from "../composables/data"\nconst { theme } = useData()',
          )
          .replace('aria-label="toggle section"', ':aria-label="theme.toggleSectionLabel"');
      }
      if (component === 'VPNavBarMenu.vue') return source.replace('Main Navigation', '{{ theme.mainNavigationLabel }}');
      if (component === 'VPSidebar.vue') return source.replace(/<script\b[^>]*\bsetup\b[^>]*>/, '$&\nimport { useData } from "../composables/data"\nconst { theme } = useData()')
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
