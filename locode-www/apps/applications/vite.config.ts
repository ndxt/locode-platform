import { defineConfig, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createLocodeApiProxy } from '../locode-proxy.config';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const DEFAULT_APPLICATIONS_PORT = 8890;

function resolvePort(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535
    ? parsed
    : DEFAULT_APPLICATIONS_PORT;
}

const applicationsPort = resolvePort(
  process.env.APPLICATIONS_PORT ?? process.env.VITE_APPLICATIONS_PORT,
);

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

export default defineConfig(({ command, mode }) => {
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
  const publicBase =
    command === 'build'
      ? normalizePublicBase(process.env.VITE_APPLICATIONS_PUBLIC_BASE, '/locode2/applications/')
      : '/';
  const locodeApiPrefix =
    command === 'build'
      ? normalizePathPrefix(process.env.VITE_LOCODE_API_PREFIX, '/locode2/api')
      : process.env.VITE_LOCODE_API_PREFIX?.trim() || '';

  return {
    base: publicBase,
    define: {
      'import.meta.env.VITE_LOCODE_API_PREFIX': JSON.stringify(locodeApiPrefix),
    },
    plugins: [react()],
    build: {
      rollupOptions: {
        plugins: visualizerPlugins,
      },
    },
    server: {
      port: applicationsPort,
      strictPort: true,
      proxy: {
        '/api/agent': {
          target: process.env.WEB_API_ORIGIN ?? 'http://127.0.0.1:3100',
          changeOrigin: true,
          ws: true,
        },
        '/locode2/agents': {
          target: process.env.WEB_API_ORIGIN ?? 'http://127.0.0.1:3100',
          changeOrigin: true,
          ws: true,
          rewrite: (proxyPath) => proxyPath.replace(/^\/locode2\/agents/, '/api/agent'),
        },
        '/apis/locode': createLocodeApiProxy({
          appName: 'applications',
          appRoot: __dirname,
          command,
          mode,
        }),
      },
    },
    appType: 'spa',
    resolve: {
      alias: [
        {
          find: 'tslib',
          replacement: require.resolve('tslib/tslib.es6.mjs'),
        },
        {
          find: '@shenbi/engine',
          replacement: path.resolve(__dirname, '../../packages/engine/src/index.ts'),
        },
        {
          find: '@shenbi/schema',
          replacement: path.resolve(__dirname, '../../packages/schema/types/index.ts'),
        },
        {
          find: '@shenbi/editor-plugin-documents',
          replacement: path.resolve(
            __dirname,
            '../../packages/editor-plugins/documents/src/index.ts',
          ),
        },
        {
          find: '@shenbi/editor-plugin-setter',
          replacement: path.resolve(__dirname, '../../packages/editor-plugins/setter/src/index.ts'),
        },
        {
          find: '@shenbi/editor-plugin-api',
          replacement: path.resolve(__dirname, '../../packages/editor-plugins/api/src/index.ts'),
        },
        {
          find: '@shenbi/editor-ui',
          replacement: path.resolve(__dirname, '../../packages/editor-ui/src/index.ts'),
        },
        {
          find: '@shenbi/vditor-tools',
          replacement: path.resolve(__dirname, '../../packages/vditor-tools/src/index.ts'),
        },
      ],
    },
  };
});
