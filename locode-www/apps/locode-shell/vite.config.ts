import { monacoLocalePlugin } from '../../packages/monaco-tools/vite-locale-plugin.mjs';
import { vditorAssetsPlugin } from '../../packages/vditor-tools/vite-assets-plugin.mjs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createLocodeApiProxy } from '../locode-proxy.config';
import { createLocodePublicDefines } from '../locode-public-config';
import { productDocumentsPlugin } from '../documents/vite-plugin';
import { productHomepagePlugin } from '../documents/homepage/vite-plugin';
import { specialtyMcpArtifactPlugin } from '../documents/homepage/specialty-mcp-artifact';
import { readLocodeDevEnv, resolveLocodeServiceOrigin } from '../../scripts/locode-dev-config.mjs';
import { resolveApplicationsPort } from '../../scripts/applications-runtime-port-utils.mjs';
import { resolvePort } from '../../scripts/preview-web-port-utils.mjs';
import { locodeSkillsManifestPlugin } from '../../packages/locode-skills/src/vite-plugin.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const locodeClientBuildId = resolveLocodeClientBuildId();

export default defineConfig(({ command, isPreview }) => {
  const devEnv = readLocodeDevEnv();
  const agentOrigin =
    devEnv.WEB_API_ORIGIN?.trim() ||
    resolveLocodeServiceOrigin(devEnv, resolvePort(devEnv.WEB_API_PORT, 3100));
  return {
    // Layout workers load ELK lazily and therefore need module chunks in production.
    worker: { format: 'es' },
    envDir: false,
    envPrefix: [],
    base: command === 'build' || isPreview ? devEnv.VITE_SHELL_PUBLIC_BASE?.trim() || '/' : '/',
    define: {
      ...createLocodePublicDefines(devEnv),
      __LOCODE_CLIENT_BUILD_ID__: JSON.stringify(locodeClientBuildId),
      ...(command === 'serve'
        ? {
            'import.meta.env.VITE_APPLICATIONS_DEV_PORT': JSON.stringify(
              String(resolveApplicationsPort(devEnv)),
            ),
          }
        : {}),
    },
    server: {
      port: resolvePort(devEnv.PREVIEW_PORT, 5173),
      strictPort: true,
      // Allow the dev server to be opened through the host machine's LAN IP.
      // Override with VITE_DEV_HOST when a narrower bind address is preferred.
      host: devEnv.VITE_DEV_HOST ?? '0.0.0.0',
      proxy: {
        '/apis/locode': createLocodeApiProxy({
          appName: 'locode-shell',
          command,
        }),
        '/api/agent': {
          target: agentOrigin,
          changeOrigin: true,
          ws: true,
        },
      },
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
    ],
    appType: 'mpa',
    optimizeDeps: {
      exclude: ['monaco-editor'],
    },
    resolve: {
      alias: {
        '@shenbi/editor-core': path.resolve(__dirname, '../../packages/editor-core/src/index.ts'),
        '@shenbi/editor-plugin-api': path.resolve(
          __dirname,
          '../../packages/editor-plugins/api/src/index.ts',
        ),
        '@shenbi/editor-plugin-files': path.resolve(
          __dirname,
          '../../packages/editor-plugins/files/src/index.ts',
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
        '@shenbi/expression-tools': path.resolve(
          __dirname,
          '../../packages/expression-tools/src/index.ts',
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
        '@shenbi/expression-input': path.resolve(
          __dirname,
          '../../packages/expression-input/src/index.ts',
        ),
        '@shenbi/editor-plugin-shadow-docs-viewer': path.resolve(
          __dirname,
          '../../packages/editor-plugins/shadow-docs-viewer/src/index.ts',
        ),
        '@shenbi/editor-plugin-database-er': path.resolve(
          __dirname,
          '../../packages/editor-plugins/database-er/src/index.ts',
        ),
        '@shenbi/editor-plugin-permission/i18n': path.resolve(
          __dirname,
          '../../packages/editor-plugins/permission/src/i18n.ts',
        ),
        '@shenbi/editor-plugin-permission': path.resolve(
          __dirname,
          '../../packages/editor-plugins/permission/src/index.ts',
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
        '@shenbi/editor-plugin-react-page': path.resolve(
          __dirname,
          '../../packages/editor-plugins/react-page/src/index.ts',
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
