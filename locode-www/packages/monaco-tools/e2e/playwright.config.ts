import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5191', browserName: 'chromium', headless: true },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: 'node node_modules/vite/bin/vite.js --config e2e/vite.config.ts',
    url: 'http://127.0.0.1:5191/e2e/locale.html',
    reuseExistingServer: false,
  },
});
