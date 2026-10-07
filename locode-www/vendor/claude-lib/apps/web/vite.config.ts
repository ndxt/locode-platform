import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocodePublicDefines } from '../../../../apps/locode-public-config';
import {
  readLocodeDevEnv,
  resolveLocodeServiceOrigin,
} from '../../../../scripts/locode-dev-config.mjs';

const appDir = dirname(fileURLToPath(import.meta.url));
const workspaceRoot = resolve(appDir, '../..');
const devEnv = readLocodeDevEnv();
const webApiOrigin =
  devEnv.WEB_API_ORIGIN?.trim() ||
  resolveLocodeServiceOrigin(devEnv, Number(devEnv.WEB_API_PORT) || 3100);

export default defineConfig({
  envDir: false,
  envPrefix: [],
  plugins: [react()],
  define: createLocodePublicDefines(devEnv),
  resolve: {
    alias: [
      {
        find: '@local/claude-code-agent-web-ui/styles.css',
        replacement: resolve(workspaceRoot, 'packages/web-ui/src/styles.css'),
      },
      {
        find: /^@local\/claude-code-agent-core\/browser$/,
        replacement: resolve(workspaceRoot, 'packages/core/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-core$/,
        replacement: resolve(workspaceRoot, 'packages/core/src/index.ts'),
      },
      {
        find: /^@local\/claude-code-agent-runtime\/browser$/,
        replacement: resolve(workspaceRoot, 'packages/node/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-runtime$/,
        replacement: resolve(workspaceRoot, 'packages/node/src/browser.ts'),
      },
      {
        find: /^@local\/claude-code-agent-web-ui$/,
        replacement: resolve(workspaceRoot, 'packages/web-ui/src/index.ts'),
      },
      {
        find: /^@local\/claude-code-agent-web$/,
        replacement: resolve(workspaceRoot, 'packages/web/src/index.ts'),
      },
    ],
  },
  server: {
    port: Number(devEnv.AGENT_WEB_PORT) || 5173,
    strictPort: true,
    host: devEnv.VITE_DEV_HOST ?? '127.0.0.1',
    proxy: {
      '/api': {
        target: webApiOrigin,
        changeOrigin: true,
      },
    },
  },
});
