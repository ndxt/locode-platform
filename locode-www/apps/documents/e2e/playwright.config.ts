import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', workers: 1,
  use: { baseURL: 'http://127.0.0.1:5192', browserName: 'chromium', headless: true },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: 'node node_modules/vitepress/bin/vitepress.js dev docs --host 127.0.0.1 --port 5192',
    url: 'http://127.0.0.1:5192/documents/', reuseExistingServer: false,
  },
});
