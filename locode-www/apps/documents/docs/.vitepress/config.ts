import { defineConfig, type createServer, type SiteConfig } from 'vitepress';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDocumentsTheme } from './theme-config';
import { documentsResource as documentsText } from '../../src/locale-resources';
import { documentsAccessibilityPlugin } from './theme-accessibility-plugin.mjs';
import { readLocodeDevEnv } from '../../../../scripts/locode-dev-config.mjs';
import { renderNotFoundPage, sendNotFoundPage } from '../../homepage/not-found-page';
import { decodePublicPath } from '../../site-path';
import { portalFirstPaintScript } from '../../src/portal-first-paint';
import { renderPortalHeader } from '../../src/portal-layout';

const devEnv = readLocodeDevEnv();
const documentsBase = (devEnv.VITEPRESS_BASE?.trim() || '/documents/').replace(/\/?$/, '/');
const themeConfig = {
  ...createDocumentsTheme('zh-CN'),
  showBrandFooter: devEnv.VITE_SHOW_BRAND_FOOTER !== 'false',
  workbenchBase:
    devEnv.VITE_LOCODE_IDE_URL?.trim() ||
    devEnv.VITE_PREVIEW_PUBLIC_BASE?.trim() ||
    new URL('..', new URL(documentsBase, 'http://localhost')).pathname,
};
const viteConfig = {
  // VitePress bundles Vite 5, whose envDir accepts a directory rather than false.
  // Keep documentation builds isolated from application/private .env files.
  envDir: fileURLToPath(new URL('./.no-env/', import.meta.url)),
  envPrefix: [],
  resolve: {
    alias: {
      './VPNavBarTitle.vue': fileURLToPath(
        new URL('./theme/DocumentsNavTitle.vue', import.meta.url),
      ),
    },
  },
  define: {
    'import.meta.env.VITE_LOCODE_API_PREFIX': JSON.stringify(devEnv.VITE_LOCODE_API_PREFIX || ''),
  },
  plugins: [
    documentsAccessibilityPlugin(),
    {
      // VitePress only renders the article in the browser during development.
      name: 'documents-dev-portal-header',
      apply: 'serve' as const,
      transformIndexHtml(
        html: string,
        context: { server: Awaited<ReturnType<typeof createServer>> },
      ) {
        const { vitepress } = context.server.config as typeof context.server.config & {
          vitepress: SiteConfig;
        };
        const read = (source: string) => readFileSync(new URL(source, import.meta.url));
        const css = read('../../src/portal-header.css')
          .toString()
          .replace(/^@import[^;]+;/, '');
        const icon = read('../../src/log-out.svg').toString('base64');
        const accountCss = read('../../src/portal-account.css')
          .toString()
          .replace('./log-out.svg', 'data:image/svg+xml;base64,' + icon);
        const logo = read('../../../../packages/editor-ui/src/assets/locode-logo.png');
        const header = renderPortalHeader({
          active: 'documents',
          base: vitepress.site.themeConfig.workbenchBase,
          logoUrl: 'data:image/png;base64,' + logo.toString('base64'),
        });
        return html
          .replace(
            '</head>',
            () => `<style>${css}${accountCss}
            .documents-site-header{position:fixed;inset:0 0 auto}</style>
            <link rel="expect" href="#public-portal-header" blocking="render" />
            <script>${portalFirstPaintScript}</script></head>`,
          )
          .replace(
            '<body>',
            () =>
              `<body><header id="public-portal-header" class="portal-header documents-site-header" data-portal-docs>${header}</header>`,
          );
      },
    },
    {
      name: 'documents-not-found',
      enforce: 'pre' as const,
      configureServer(server: Awaited<ReturnType<typeof createServer>>) {
        const { vitepress: site } = server.config as typeof server.config & {
          vitepress: SiteConfig;
        };
        server.middlewares.use((req, res, next) => {
          if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
          const pathname = new URL(req.url, 'http://localhost').pathname;
          if (!pathname.startsWith(site.site.base)) return next();
          const relative = decodePublicPath(pathname.slice(site.site.base.length));
          if (relative === undefined)
            return sendNotFoundPage(res, renderNotFoundPage(site.site.base, '返回文档中心'));
          if (relative.startsWith('@') || relative.startsWith('node_modules/')) return next();
          if (
            path.extname(relative) &&
            !relative.endsWith('.html') &&
            (existsSync(path.join(site.srcDir, relative)) ||
              existsSync(path.join(site.srcDir, 'public', relative)))
          ) {
            return next();
          }
          const article = relative.replace(/\.html$/, '').replace(/\/$/, '');
          if (
            existsSync(path.join(site.srcDir, article + '.md')) ||
            existsSync(path.join(site.srcDir, article, 'index.md'))
          )
            return next();
          sendNotFoundPage(res, renderNotFoundPage(site.site.base, '返回文档中心'));
        });
      },
    },
  ],
  ssr: { noExternal: ['@shenbi/i18n'] },
};

export default defineConfig({
  title: 'Locode IDE',
  description: documentsText('locodeIdeUserGuide', 'zh-CN'),
  base: documentsBase,
  lang: 'zh-CN',
  cleanUrls: true,
  scrollOffset: { selector: ['.VPLocalNav:not(.empty)', '.VPNav'], padding: 16 },
  lastUpdated: true,
  head: [
    ['link', { rel: 'expect', href: '#public-portal-header', blocking: 'render' }],
    ['script', {}, portalFirstPaintScript],
  ],
  markdown: {
    config(md) {
      const defaultCodeInline = md.renderer.rules.code_inline;
      md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
        const token = tokens[idx];
        if (token && token.content.includes('{{')) {
          token.attrSet('v-pre', '');
        }
        return defaultCodeInline
          ? defaultCodeInline(tokens, idx, options, env, self)
          : self.renderToken(tokens, idx, options);
      };
    },
  },
  themeConfig,
  vite: viteConfig,
  buildEnd(site) {
    writeFileSync(
      path.join(site.outDir, '404.html'),
      renderNotFoundPage(site.site.base, '返回文档中心'),
    );
  },
});
