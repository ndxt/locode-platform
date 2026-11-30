import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { locodeSkillsManifestPlugin } from '../../packages/locode-skills/src/vite-plugin.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const monacoEditorMockId = path.resolve(__dirname, 'src/test/monaco-editor.mock.ts');
const monacoWorkerMockId = path.resolve(__dirname, 'src/test/monaco-worker.mock.ts');

export default defineConfig({
  plugins: [
    locodeSkillsManifestPlugin(),
    {
      name: 'preview-vitest-monaco-editor-mock',
      enforce: 'pre',
      resolveId(id) {
        if (id === 'monaco-editor') {
          return monacoEditorMockId;
        }
        if (id.startsWith('monaco-editor/') && id.includes('?worker')) {
          return monacoWorkerMockId;
        }
        return null;
      },
    },
    react(),
  ],
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      react: path.resolve(__dirname, 'node_modules/react'),
      'react/jsx-runtime': path.resolve(__dirname, 'node_modules/react/jsx-runtime.js'),
      'react/jsx-dev-runtime': path.resolve(__dirname, 'node_modules/react/jsx-dev-runtime.js'),
      'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
      'react-dom/client': path.resolve(__dirname, 'node_modules/react-dom/client.js'),
      antd: path.resolve(__dirname, 'node_modules/antd'),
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
      '@shenbi/editor-plugin-workflow/instance-view': path.resolve(
        __dirname,
        '../../packages/editor-plugins/workflow/src/instance-view.ts',
      ),
      '@shenbi/editor-plugin-workflow': path.resolve(
        __dirname,
        '../../packages/editor-plugins/workflow/src/index.ts',
      ),
      '@shenbi/editor-plugin-app-settings/template-center': path.resolve(
        __dirname,
        '../../packages/editor-plugins/app-settings/src/template-center.ts',
      ),
      '@shenbi/editor-plugin-app-settings': path.resolve(
        __dirname,
        '../../packages/editor-plugins/app-settings/src/index.ts',
      ),
      '@shenbi/editor-plugin-gateway': path.resolve(
        __dirname,
        '../../packages/editor-plugins/gateway/src/index.ts',
      ),
      '@shenbi/editor-plugin-page-canvas': path.resolve(
        __dirname,
        '../../packages/editor-plugins/page-canvas/src/index.ts',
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
      '@shenbi/editor-plugin-shadow-docs-viewer': path.resolve(
        __dirname,
        '../../packages/editor-plugins/shadow-docs-viewer/src/index.ts',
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
      '@shenbi/formula-tools': path.resolve(__dirname, '../../packages/formula-tools/src/index.ts'),
      '@shenbi/monaco-tools': path.resolve(__dirname, '../../packages/monaco-tools/src/index.ts'),
      '@shenbi/vditor-tools': path.resolve(__dirname, '../../packages/vditor-tools/src/index.ts'),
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
      '@shenbi/agent-runtime': path.resolve(__dirname, '../../packages/agent-runtime/src/index.ts'),
      '@shenbi/agent-pi': path.resolve(__dirname, '../../packages/agent-pi/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'test/integration/**/*.test.tsx'],
    server: {
      deps: {
        // Workspace and vendor packages can resolve different physical React copies.
        inline: ['react-i18next', 'zustand', '@tanstack/react-virtual'],
      },
    },
  },
});
