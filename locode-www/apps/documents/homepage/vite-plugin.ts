import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { createServer } from 'vitepress';
import {
  buildDocumentPortalLinks,
  buildPlatformPageUrl,
  decodePublicPath,
  platformBasePath,
  productDocumentsPath,
  resolvePlatformPage,
} from '../site-path';
import { renderPortalFooter, renderPortalHeader } from '../src/portal-layout';
import { portalFirstPaintScript } from '../src/portal-first-paint';
import { renderNotFoundPage, sendNotFoundPage } from './not-found-page';

const homepageDir = fileURLToPath(new URL('.', import.meta.url));
const marker = '<!-- product-homepage -->';
type HostServer = Pick<Awaited<ReturnType<typeof createServer>>, 'middlewares'>;

/** Include the public page in the host HTML so reading it never requires the IDE or an API. */
export function productHomepagePlugin(showBrandFooter: boolean) {
  let hostBase = '/';
  let rootDir: string;
  let distDir: string;
  let notFoundPage: string;
  const serveEntryPaths = (server: HostServer, htmlDir: string) => {
    const root = hostBase.replace(/\/+$/, '');
    const docs = productDocumentsPath(hostBase);
    const documentsNotFoundPage = renderNotFoundPage(docs, '返回文档中心');
    server.middlewares.use((req, res, next) => {
      if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
      const [pathname = ''] = req.url.split('?', 1);
      if (pathname.includes('%') && decodePublicPath(pathname) === undefined) {
        return sendNotFoundPage(
          res,
          pathname.startsWith(docs) ? documentsNotFoundPage : notFoundPage,
        );
      }
      const search = req.url.slice(pathname.length);
      const isRoot = pathname === root || pathname === `${root}/`;
      if (pathname === docs + '404.html') return sendNotFoundPage(res, documentsNotFoundPage);
      if (
        (isRoot && search) ||
        pathname === `${root}/index` ||
        pathname === `${root}/index.html` ||
        pathname === `${root}/404.html`
      ) {
        return sendNotFoundPage(res, notFoundPage);
      }
      if (isRoot || pathname === docs.slice(0, -1)) {
        res.writeHead(302, {
          Location: isRoot ? buildPlatformPageUrl('home', hostBase) : docs + search,
        });
        return res.end();
      }
      if (resolvePlatformPage(pathname, search, hostBase)) req.url = `${root}/index.html${search}`;
      next();
    });
    // Vite has served assets and resolved real HTML paths by the time this middleware runs.
    return () => {
      server.middlewares.use((req, res, next) => {
        if (!req.url || (req.method !== 'GET' && req.method !== 'HEAD')) return next();
        const [pathname = ''] = req.url.split('?', 1);
        if (
          pathname.endsWith('.html') &&
          existsSync(path.join(htmlDir, decodePublicPath(pathname) ?? pathname))
        )
          return next();
        sendNotFoundPage(
          res,
          pathname.startsWith('/documents/') ? documentsNotFoundPage : notFoundPage,
        );
      });
    };
  };
  return {
    name: 'product-homepage',
    configResolved(config: { base: string; root: string; build: { outDir: string } }) {
      hostBase = platformBasePath(config.base);
      rootDir = config.root;
      distDir = path.resolve(rootDir, config.build.outDir);
      notFoundPage = renderNotFoundPage(buildPlatformPageUrl('home', hostBase));
    },
    configureServer(server: HostServer) {
      return serveEntryPaths(server, rootDir);
    },
    configurePreviewServer(server: HostServer) {
      return serveEntryPaths(server, distDir);
    },
    generateBundle(this: {
      emitFile(asset: { type: 'asset'; fileName: string; source: string }): string;
    }) {
      this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPage });
    },
    transformIndexHtml: {
      order: 'pre' as const,
      handler(html: string, context: { filename: string; server?: unknown }) {
        if (!html.includes(marker)) return html;
        const asset = (source: string) => {
          const absolute = path.resolve(homepageDir, source);
          const url = context.server
            ? '/@fs/' + absolute
            : path.relative(path.dirname(context.filename), absolute);
          return url.split(path.sep).join('/');
        };
        const home = new URL(buildPlatformPageUrl('home', hostBase), 'http://localhost');
        const links = buildDocumentPortalLinks(hostBase, home);
        const values: Record<string, string> = {
          HOME: home.pathname,
          DOCS: productDocumentsPath(hostBase),
          TEMPLATE: buildPlatformPageUrl('template', hostBase),
          ADMIN: links.admin,
          LOGO: asset('../../../packages/editor-ui/src/assets/locode-logo.png'),
          // Homepage illustrations are separate from the documentation's real captures.
          DESIGNER_IMAGE: asset('./assets/page-designer-showcase.png'),
          GATEWAY_IMAGE: asset('./assets/gateway-showcase.png'),
          WORKFLOW_IMAGE: asset('./assets/workflow-showcase.png'),
          SILK_RIBBON: asset('./assets/light-silk-ribbon.jpg'),
        };
        const template = readFileSync(path.join(homepageDir, 'index.html'), 'utf8');
        const story = readFileSync(path.join(homepageDir, 'approval-story.html'), 'utf8');
        const aiShowcase = readFileSync(path.join(homepageDir, 'ai-showcase.html'), 'utf8');
        const brandFooter = showBrandFooter
          ? renderPortalFooter(
              'zh-CN',
              asset('../../../packages/editor-ui/src/assets/centit-locode-footer.png'),
            )
          : '';
        const portalHeader = renderPortalHeader({
          active: 'home',
          base: hostBase,
          logoUrl: values.LOGO!,
          location: home,
        });
        const content = template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
          if (key === 'PORTAL_HEADER') return portalHeader;
          if (key === 'APPROVAL_STORY') return story;
          if (key === 'AI_SHOWCASE') return aiShowcase.replaceAll('{{DOCS}}', values.DOCS!);
          if (key === 'BRAND_FOOTER') return brandFooter;
          const value = values[key];
          if (value === undefined) throw new Error(`Unknown homepage template field: ${key}`);
          return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
        });
        const styles = ['style.css', 'ai-showcase.css', 'approval-story.css']
          .map((file) => `<link rel="stylesheet" href="${asset(file)}" />`)
          .join('\n');
        const description =
          '<meta name="description" content="乐扣 Locode 将 AI 辅助研发与可视化设计器结合，用于开发和维护业务应用。" />';
        return html
          .replace(
            '</head>',
            () => `${description}\n${styles}
<link rel="expect" href="#public-portal-header" blocking="render" />
<script>${portalFirstPaintScript}</script>
</head>`,
          )
          .replace(marker, () => content);
      },
    },
  };
}
