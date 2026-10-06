import { defineConfig } from '@playwright/test';

const host = '127.0.0.1';
const port = Number(process.env.SHENBI_TEST_CENTER_PORT ?? 5192);
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './e2e',
  testMatch: 'test-center-workbench.spec.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.TEMP
    ? `${process.env.TEMP}/locode-test-center-playwright`
    : './test-results',
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    viewport: { width: 1600, height: 1000 },
  },
  webServer: {
    command: `node node_modules/vite/bin/vite.js --config vite.test-center.config.ts --host ${host} --port ${port} --strictPort`,
    url: `${baseURL}/test-center-e2e.html`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
