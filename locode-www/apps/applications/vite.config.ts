import { monacoLocalePlugin } from '../../packages/monaco-tools/vite-locale-plugin.mjs';
import { vditorAssetsPlugin } from '../../packages/vditor-tools/vite-assets-plugin.mjs';
import { defineConfig, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createLocodeApiProxy } from '../locode-proxy.config';
import { createLocodePublicDefines } from '../locode-public-config';
import { buildRuntimePath } from '../application-runtime-path';
import { renderNotFoundPage, sendNotFoundPage } from '../documents/homepage/not-found-page';
import {
  matchRuntimeEntryPath,
  readRuntimeApplicationId,
  relativeRuntimePath,
} from './src/runtime/entry-path';
import type { Connect } from 'vite';
import { readLocodeDevEnv, resolveLocodeServiceOrigin } from '../../scripts/locode-dev-config.mjs';
import { resolveApplicationsPort } from '../../scripts/applications-runtime-port-utils.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function normalizePublicBase(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() || fallback;
  const normalized =
    trimmed.startsWith('/') || /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `/${trimmed}`;
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

function normalizePathPrefix(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim() || fallback;
  const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return normalized.replace(/\/+$/g, '');
}

type RollupPlugins = NonNullable<
  NonNullable<NonNullable<UserConfig['build']>['rollupOptions']>['plugins']
>;
type RollupPluginOption = RollupPlugins extends Array<infer Plugin> ? Plugin : never;

export default defineConfig(({ command }) => {
  const devEnv = readLocodeDevEnv();
  const applicationsPort = resolveApplicationsPort(devEnv);
  const agentOrigin =
    devEnv.WEB_API_ORIGIN?.trim() ||
    resolveLocodeServiceOrigin(devEnv, Number(devEnv.WEB_API_PORT) || 3100);
  const ideOrigin =
    devEnv.VITE_LOCODE_IDE_ORIGIN?.trim() ||
    resolveLocodeServiceOrigin(devEnv, Number(devEnv.PREVIEW_PORT) || 5173);
  const visualizerPlugins: RollupPlugins =
    command === 'build'
      ? [
          visualizer({
            filename: 'dist/stats.html',
            template: 'treemap',
            gzipSize: true,
            brotliSize: true,
            open: false,
          }) as unknown as RollupPluginOption,
        ]
      : [];
  const publicBase = normalizePublicBase(devEnv.VITE_APPLICATIONS_PUBLIC_BASE, '/applications/');
  const locodeApiPrefix =
    command === 'build'
      ? normalizePathPrefix(devEnv.VITE_LOCODE_API_PREFIX, '/locode2/api')
      : devEnv.VITE_LOCODE_API_PREFIX?.trim() || '';
  const locodeProxy = createLocodeApiProxy({
    appName: 'applications',
    command,
  });
  const runtimeMount = new URL(publicBase, 'http://localhost').pathname;
  const notFoundPage = renderNotFoundPage(undefined, '返回应用首页', runtimeMount);
  const handlePageRequest: Connect.NextHandleFunction = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    if (/^\/(?:api\/|apis\/|locode2\/(?:api|agents)\/)/.test(pathname)) return next();
    const relativePath = relativeRuntimePath(pathname, runtimeMount);
    if (relativePath !== undefined) {
      const entry = matchRuntimeEntryPath(relativePath);
      if (entry) {
        req.url = `${runtimeMount}index.html${url.search}`;
        return next();
      }
      if (/^\/(?:@|src\/|node_modules\/|assets\/|vendor\/)/.test(relativePath)) return next();
    }
    const isDocument =
      req.headers.accept?.includes('text/html') || req.headers['sec-fetch-dest'] === 'document';
    if (!isDocument && path.extname(pathname) && !pathname.endsWith('.html')) return next();
    const applicationId = readRuntimeApplicationId(url, runtimeMount);
    sendNotFoundPage(
      res,
      applicationId
        ? renderNotFoundPage(buildRuntimePath(runtimeMount, applicationId, 'app'), '返回应用首页')
        : notFoundPage,
    );
  };

  return {
    envDir: false,
    envPrefix: [],
    base: publicBase,
    define: {
      ...createLocodePublicDefines(devEnv),
      'import.meta.env.VITE_LOCODE_API_PREFIX': JSON.stringify(locodeApiPrefix),
      ...(command === 'serve'
        ? { 'import.meta.env.VITE_LOCODE_IDE_ORIGIN': JSON.stringify(ideOrigin) }
        : {}),
    },
    plugins: [
      vditorAssetsPlugin(),
      monacoLocalePlugin(),
      react(),
      {
        name: 'applications-runtime-target',
        configureServer(server) {
          server.middlewares.use('/__locode_runtime', (_request, response) => {
            response.setHeader('Content-Type', 'application/json');
            response.setHeader('Cache-Control', 'no-store');
            response.end(JSON.stringify({ target: locodeProxy.target }));
          });
          server.middlewares.use(handlePageRequest);
        },
        configurePreviewServer(server) {
          server.middlewares.use(handlePageRequest);
        },
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: '404.html', source: notFoundPage });
        },
      },
    ],
    build: {
      rollupOptions: {
        plugins: visualizerPlugins,
      },
    },
    server: {
      port: applicationsPort,
      strictPort: true,
      // Allow the dev server to be opened through the host machine's LAN IP.
      // Override with VITE_DEV_HOST when a narrower bind address is preferred.
      host: devEnv.VITE_DEV_HOST ?? '0.0.0.0',
      proxy: {
        '/api/agent': {
          target: agentOrigin,
          changeOrigin: true,
          ws: true,
        },
        '/locode2/agents': {
          target: agentOrigin,
          changeOrigin: true,
          ws: true,
          rewrite: (proxyPath) => proxyPath.replace(/^\/locode2\/agents/, '/api/agent'),
        },
        '/apis/locode': locodeProxy,
      },
    },
    appType: 'mpa',
    resolve: {
      alias: [
        {
          find: 'tslib',
          replacement: require.resolve('tslib/tslib.es6.mjs'),
        },
        // @shenbi/schema 仍以 dist 为入口，需显式 alias 到源码；
        // 其余 @shenbi/* 包均由各自 package.json 直接指向 src，无需 alias。
        {
          find: '@shenbi/schema/ontology',
          replacement: path.resolve(__dirname, '../../packages/schema/contracts/ontology/index.ts'),
        },
        {
          find: '@shenbi/schema',
          replacement: path.resolve(__dirname, '../../packages/schema/types/index.ts'),
        },
        {
          find: '@shenbi/editor-plugin-api',
          replacement: path.resolve(__dirname, '../../packages/editor-plugins/api/src/index.ts'),
        },
        // Subpaths must precede the package alias; otherwise they resolve below index.ts.
        ...Object.entries({
          'context-schema-editor': 'context-schema-editor.tsx',
          'canvas-preview': 'canvas-preview.ts',
          'json-document-editor': 'ui/JsonDocumentEditor.tsx',
          'canvas-controls': 'canvas-controls.ts',
          'resizable-split-pane': 'ui/ResizableSplitPane.tsx',
          'workbench-navigation': 'ui/WorkbenchNavigation.tsx',
        }).map(([subpath, source]) => ({
          find: `@shenbi/editor-ui/${subpath}`,
          replacement: path.resolve(__dirname, '../../packages/editor-ui/src', source),
        })),
        // editor-ui ↔ logic-flow/page-canvas 存在循环依赖：插件侧无法在
        // package.json 中声明对 editor-ui 的依赖，需 alias 兜底。
        {
          find: '@shenbi/editor-ui',
          replacement: path.resolve(__dirname, '../../packages/editor-ui/src/index.ts'),
        },
      ],
    },
  };
});
