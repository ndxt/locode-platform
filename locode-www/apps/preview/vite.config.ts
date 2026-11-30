import { monacoLocalePlugin } from '../../packages/monaco-tools/vite-locale-plugin.mjs';
import { vditorAssetsPlugin } from '../../packages/vditor-tools/vite-assets-plugin.mjs';
import { createLogger, defineConfig } from 'vite';
import type { Logger, ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createLocodeApiProxy } from '../locode-proxy.config';
import { createLocodePublicDefines } from '../locode-public-config';
import { productDocumentsPlugin } from '../documents/vite-plugin';
import { productHomepagePlugin } from '../documents/homepage/vite-plugin';
import { specialtyMcpArtifactPlugin } from '../documents/homepage/specialty-mcp-artifact';
import { readLocodeDevEnv, resolveLocodeServiceOrigin } from '../../scripts/locode-dev-config.mjs';
import {
  assertApplicationsRuntimeTarget,
  resolveApplicationsPort,
} from '../../scripts/applications-runtime-port-utils.mjs';
import { locodeSkillsManifestPlugin } from '../../packages/locode-skills/src/vite-plugin.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const DEFAULT_PREVIEW_PORT = 5173;

function resolvePort(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : fallback;
}

const locodeClientBuildId = resolveLocodeClientBuildId();

function normalizePublicBase(value: string | undefined): string {
  const trimmed = value?.trim() || '/';
  const normalized =
    trimmed.startsWith('/') || /^[a-z][a-z\d+\-.]*:\/\//i.test(trimmed) ? trimmed : `/${trimmed}`;
  return normalized.endsWith('/') ? normalized : `${normalized}/`;
}

// dev 下两类高频代理噪音日志，均无功能影响（浏览器侧会自行重试/展示错误）：
// 1) 浏览器断开被代理的 WS 连接：`ws proxy socket error` + read ECONNRESET / write EPIPE；
// 2) web-api(3100) 前置包构建完成前端口未监听：`http/ws proxy error` + connect ECONNREFUSED。
// vite 对这两类日志没有开关，只能在 logger 层按错误码过滤；其余错误照常输出。
const PROXY_NOISE_PATTERN =
  /proxy (socket )?error[\s\S]*(read ECONNRESET|write EPIPE|connect ECONNREFUSED)/;

function createDevNoiseFilteredLogger(): Logger {
  const base = createLogger();
  const filtered: Logger = {
    ...base,
    error: (msg, opts) => {
      if (typeof msg === 'string' && PROXY_NOISE_PATTERN.test(msg)) {
        return;
      }
      base.error(msg, opts);
    },
  };
  // hasWarned 是普通属性，对象展开只会拷贝创建时的快照值，改为委托读取基础 logger。
  Object.defineProperty(filtered, 'hasWarned', {
    get: () => base.hasWarned,
  });
  return filtered;
}

// web-api (3100) 与 preview 并发启动时可能晚于首个请求就绪（其启动命令前置了
// 两个包的构建），连接被拒时统一回 503：普通 HTTP 请求返回 JSON，WS 升级请求
// 手工写回 503 握手响应，让浏览器立即失败并按自身节奏重试，避免启动窗口期噪音。
const quietWebApiRefusals: NonNullable<ProxyOptions['configure']> = (proxy) => {
  proxy.on('error', (err, req, res) => {
    if ((err as NodeJS.ErrnoException).code !== 'ECONNREFUSED') {
      return; // 其他错误保持默认行为（打日志）。
    }
    const url = req.url ?? '';
    if (!url.startsWith('/api/agent') && !url.startsWith('/locode2/agents')) {
      return;
    }
    if (res && 'writeHead' in res && typeof res.writeHead === 'function') {
      res.writeHead(503, {
        'Content-Type': 'application/json',
        'Retry-After': '2',
      });
      res.end(JSON.stringify({ status: 'starting' }));
      return;
    }
    if (res && typeof (res as { write?: unknown }).write === 'function') {
      const socket = res as { write(chunk: string): void; end(): void };
      socket.write(
        'HTTP/1.1 503 Service Unavailable\r\nRetry-After: 2\r\nConnection: close\r\n\r\n',
      );
      socket.end();
    }
  });
};

export default defineConfig(({ command, mode, isPreview }) => {
  const devEnv = readLocodeDevEnv();
  const previewPort = resolvePort(devEnv.PREVIEW_PORT, DEFAULT_PREVIEW_PORT);
  const applicationsPort = resolveApplicationsPort(devEnv);
  const applicationsProbeOrigin =
    devEnv.VITE_APPLICATIONS_ORIGIN?.trim() || resolveLocodeServiceOrigin(devEnv, applicationsPort);
  const agentOrigin =
    devEnv.WEB_API_ORIGIN?.trim() ||
    resolveLocodeServiceOrigin(devEnv, resolvePort(devEnv.WEB_API_PORT, 3100));
  return {
    // Layout workers load ELK lazily and therefore need module chunks in production.
    worker: { format: 'es' },
    envDir: false,
    envPrefix: [],
    customLogger: createDevNoiseFilteredLogger(),
    base:
      command === 'build' || isPreview ? normalizePublicBase(devEnv.VITE_PREVIEW_PUBLIC_BASE) : '/',
    define: {
      ...createLocodePublicDefines(devEnv),
      __LOCODE_CLIENT_BUILD_ID__: JSON.stringify(locodeClientBuildId),
      ...(command === 'serve'
        ? { 'import.meta.env.VITE_APPLICATIONS_DEV_PORT': JSON.stringify(String(applicationsPort)) }
        : {}),
      global: 'globalThis',
      process: JSON.stringify({
        env: {
          NODE_ENV: mode,
        },
      }),
    },
    plugins: [
      productDocumentsPlugin(),
      productHomepagePlugin(devEnv.VITE_SHOW_BRAND_FOOTER !== 'false'),
      specialtyMcpArtifactPlugin(),
      vditorAssetsPlugin(),
      monacoLocalePlugin(),
      locodeSkillsManifestPlugin(),
      react(),
      tailwindcss(),
      {
        name: 'check-applications-runtime-target',
        async configureServer() {
          const proxy = createLocodeApiProxy({ appName: 'preview' });
          await assertApplicationsRuntimeTarget(applicationsProbeOrigin, proxy.target);
        },
      },
    ],
    server: {
      port: previewPort,
      strictPort: true,
      // Allow the dev server to be opened through the host machine's LAN IP.
      // Override with VITE_DEV_HOST when a narrower bind address is preferred.
      host: devEnv.VITE_DEV_HOST ?? '0.0.0.0',
      proxy: {
        '/api/agent': {
          target: agentOrigin,
          changeOrigin: true,
          ws: true,
          configure: quietWebApiRefusals,
        },
        '/locode2/agents': {
          target: agentOrigin,
          changeOrigin: true,
          ws: true,
          rewrite: (proxyPath) => proxyPath.replace(/^\/locode2\/agents/, '/api/agent'),
          configure: quietWebApiRefusals,
        },
        '/apis/locode': createLocodeApiProxy({
          appName: 'preview',
          command,
        }),
      },
    },
    appType: 'mpa',
    optimizeDeps: {
      exclude: ['monaco-editor'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        react: path.resolve(__dirname, 'node_modules/react'),
        'react/jsx-runtime': path.resolve(__dirname, 'node_modules/react/jsx-runtime.js'),
        'react/jsx-dev-runtime': path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        'react-dom/client': path.resolve(__dirname, 'node_modules/react-dom/client.js'),
        'react-i18next': path.resolve(
          __dirname,
          '../../packages/i18n/node_modules/react-i18next/dist/es/index.js',
        ),
        '@shenbi/editor-core': path.resolve(__dirname, '../../packages/editor-core/src/index.ts'),
        '@shenbi/editor-plugin-api': path.resolve(
          __dirname,
          '../../packages/editor-plugins/api/src/index.ts',
        ),
        '@shenbi/editor-plugin-files': path.resolve(
          __dirname,
          '../../packages/editor-plugins/files/src/index.ts',
        ),
        '@shenbi/editor-plugin-admin/components/AdminDatabaseView': path.resolve(
          __dirname,
          '../../packages/editor-plugins/admin/src/components/AdminDatabaseView.tsx',
        ),
        '@shenbi/editor-plugin-admin/components/AdminDictionaryView': path.resolve(
          __dirname,
          '../../packages/editor-plugins/admin/src/components/AdminDictionaryView.tsx',
        ),
        '@shenbi/editor-plugin-admin/i18n': path.resolve(
          __dirname,
          '../../packages/editor-plugins/admin/src/i18n.ts',
        ),
        '@shenbi/editor-plugin-admin': path.resolve(
          __dirname,
          '../../packages/editor-plugins/admin/src/index.ts',
        ),
        '@shenbi/editor-plugin-app-settings/template-center': path.resolve(
          __dirname,
          '../../packages/editor-plugins/app-settings/src/template-center.ts',
        ),
        '@shenbi/editor-plugin-app-settings': path.resolve(
          __dirname,
          '../../packages/editor-plugins/app-settings/src/index.ts',
        ),
        '@shenbi/editor-plugin-documents': path.resolve(
          __dirname,
          '../../packages/editor-plugins/documents/src/index.ts',
        ),
        '@shenbi/editor-plugin-workflow/instance-view': path.resolve(
          __dirname,
          '../../packages/editor-plugins/workflow/src/instance-view.ts',
        ),
        '@shenbi/editor-plugin-workflow': path.resolve(
          __dirname,
          '../../packages/editor-plugins/workflow/src/index.ts',
        ),
        '@shenbi/editor-plugin-setter': path.resolve(
          __dirname,
          '../../packages/editor-plugins/setter/src/index.ts',
        ),
        '@shenbi/expression-input': path.resolve(
          __dirname,
          '../../packages/expression-input/src/index.ts',
        ),
        '@shenbi/editor-plugin-database-er': path.resolve(
          __dirname,
          '../../packages/editor-plugins/database-er/src/index.ts',
        ),
        '@shenbi/editor-plugin-dictionary': path.resolve(
          __dirname,
          '../../packages/editor-plugins/dictionary/src/index.ts',
        ),
        '@shenbi/expression-tools': path.resolve(
          __dirname,
          '../../packages/expression-tools/src/index.ts',
        ),
        '@shenbi/figma-importer/fixtures': path.resolve(
          __dirname,
          '../../packages/figma-importer/src/fixtures/index.ts',
        ),
        '@shenbi/figma-importer': path.resolve(
          __dirname,
          '../../packages/figma-importer/src/index.ts',
        ),
        '@shenbi/formula-tools': path.resolve(
          __dirname,
          '../../packages/formula-tools/src/index.ts',
        ),
        '@shenbi/monaco-tools': path.resolve(__dirname, '../../packages/monaco-tools/src/index.ts'),
        '@shenbi/vditor-tools': path.resolve(__dirname, '../../packages/vditor-tools/src/index.ts'),
        '@prettier/plugin-xml': path.resolve(
          __dirname,
          '../../packages/monaco-tools/node_modules/@prettier/plugin-xml',
        ),
        'sql-formatter': path.resolve(
          __dirname,
          '../../packages/monaco-tools/node_modules/sql-formatter',
        ),
        '@shenbi/editor-plugin-permission/i18n': path.resolve(
          __dirname,
          '../../packages/editor-plugins/permission/src/i18n.ts',
        ),
        '@shenbi/editor-plugin-permission': path.resolve(
          __dirname,
          '../../packages/editor-plugins/permission/src/index.ts',
        ),
        '@shenbi/editor-plugin-shadow-docs-viewer': path.resolve(
          __dirname,
          '../../packages/editor-plugins/shadow-docs-viewer/src/index.ts',
        ),
        '@shenbi/engine': path.resolve(__dirname, '../../packages/engine/src/index.ts'),
        '@shenbi/i18n/core': path.resolve(__dirname, '../../packages/i18n/src/core.ts'),
        '@shenbi/i18n': path.resolve(__dirname, '../../packages/i18n/src/index.ts'),
        '@shenbi/schema/ontology': path.resolve(
          __dirname,
          '../../packages/schema/contracts/ontology/index.ts',
        ),
        '@shenbi/schema': path.resolve(__dirname, '../../packages/schema/types/index.ts'),
        '@shenbi/editor-ui/context-schema-editor': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/context-schema-editor.tsx',
        ),
        '@shenbi/editor-ui/canvas-preview': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/canvas-preview.ts',
        ),
        '@shenbi/editor-ui/json-document-editor': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/ui/JsonDocumentEditor.tsx',
        ),
        '@shenbi/editor-ui/canvas-controls': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/canvas-controls.ts',
        ),
        '@shenbi/editor-ui/validation': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/diagnostics/validation-message.ts',
        ),
        '@shenbi/editor-ui/workbench-navigation': path.resolve(
          __dirname,
          '../../packages/editor-ui/src/ui/WorkbenchNavigation.tsx',
        ),
        '@shenbi/editor-ui': path.resolve(__dirname, '../../packages/editor-ui/src/index.ts'),
        '@shenbi/editor-plugin-gateway': path.resolve(
          __dirname,
          '../../packages/editor-plugins/gateway/src/index.ts',
        ),
        '@shenbi/editor-plugin-page-canvas': path.resolve(
          __dirname,
          '../../packages/editor-plugins/page-canvas/src/index.ts',
        ),
        'monaco-editor': path.resolve(
          __dirname,
          '../../packages/monaco-tools/node_modules/monaco-editor',
        ),
        '@local/claude-code-agent-core/browser': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/core/src/browser.ts',
        ),
        '@local/claude-code-agent-core': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/core/src/index.ts',
        ),
        '@local/claude-code-agent-runtime/browser': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/node/src/browser.ts',
        ),
        '@local/claude-code-agent-runtime': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/node/src/browser.ts',
        ),
        '@local/claude-code-agent-web-ui/styles.css': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/web-ui/src/styles.css',
        ),
        '@local/claude-code-agent-web-ui': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/web-ui/src/index.ts',
        ),
        '@local/claude-code-agent-web': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/web/src/index.ts',
        ),
        '@locode2/skills': path.resolve(__dirname, '../../packages/locode-skills/src/browser.mjs'),
        '@local/claude-code-agent-locode-mcp/browser': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/locode-mcp/src/browser.ts',
        ),
        '@local/claude-code-agent-locode-mcp/runtime-tools': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/locode-mcp/src/runtimeTools.ts',
        ),
        '@local/claude-code-agent-locode-mcp': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/locode-mcp/src/index.ts',
        ),
        '@local/claude-code-agent-locode-bridge': path.resolve(
          __dirname,
          '../../vendor/claude-lib/packages/locode-bridge/src/index.ts',
        ),
        '@shenbi/editor-plugin-agent': path.resolve(
          __dirname,
          '../../packages/editor-plugins/agent/src/index.ts',
        ),
        '@shenbi/agent-runtime': path.resolve(
          __dirname,
          '../../packages/agent-runtime/src/index.ts',
        ),
        '@shenbi/agent-pi': path.resolve(__dirname, '../../packages/agent-pi/src/index.ts'),
        tslib: require.resolve('tslib/tslib.es6.mjs'),
      },
    },
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          'gateway-debug': path.resolve(__dirname, 'gateway-debug.html'),
        },
      },
    },
  };
});

function resolveLocodeClientBuildId(): string {
  const configured =
    process.env.VITE_LOCODE_CLIENT_BUILD_ID ?? process.env.GITHUB_SHA ?? process.env.CI_COMMIT_SHA;
  let sha = configured?.trim();
  if (!sha) {
    try {
      sha = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
        cwd: path.resolve(__dirname, '../..'),
        encoding: 'utf8',
      }).trim();
    } catch {
      sha = 'unknown';
    }
  }
  return `${sha || 'unknown'}-${new Date().toISOString()}`;
}
