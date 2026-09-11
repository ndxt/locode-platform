// Isolated browser validation of the real storage and renderer, without a backend or user profile.
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
const directory = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(directory, '../../..');
const require = createRequire(path.join(repo, 'apps/preview/package.json'));
const { chromium } = require('@playwright/test');
const temporary = await mkdtemp(path.join(tmpdir(), 'locode-startup-memory-'));
await writeFile(
  path.join(temporary, 'index.html'),
  `<div id="root"></div><script type="module" src="/@fs/${directory}/startup-memory-fixture.ts"></script>`,
);
const server = await createServer({
  configFile: false,
  root: temporary,
  logLevel: 'error',
  resolve: { alias: { '@shenbi/schema': path.join(repo, 'packages/schema/types/index.ts') } },
  server: { host: '127.0.0.1', port: 0, fs: { allow: [repo, temporary] } },
});
let browser;
const results = [];
try {
  await server.listen();
  const address = server.httpServer.address();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
      : {}),
    args: ['--enable-precise-memory-info'],
  });
  for (const count of [100, 1000, 3000]) {
    for (const legacy of [false, true]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error(error));
      await page.goto(`http://127.0.0.1:${address.port}`);
      await page.waitForFunction(() => Boolean(globalThis.memoryFixture));
      const cdp = await context.newCDPSession(page);
      const heap = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize;
      const gc = async () => cdp.send('HeapProfiler.collectGarbage');
      await page.evaluate(({ count, legacy }) => globalThis.memoryFixture.seed(count, legacy), {
        count,
        legacy,
      });
      await gc();
      const baseline = await heap();
      let peak = baseline;
      let sampling = true;
      const sample = (async () => {
        while (sampling) {
          peak = Math.max(peak, await heap());
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      })();
      const startedAt = performance.now();
      let first;
      try {
        first = await page.evaluate(() => globalThis.memoryFixture.readTree());
        await page.evaluate(() => globalThis.memoryFixture.openPage());
        await page.getByText('Page ready').waitFor();
      } finally {
        sampling = false;
        await sample.catch(() => {});
      }
      const startupMs = performance.now() - startedAt;
      const pageStats = await page.evaluate(() => globalThis.memoryFixture.stats());
      await gc();
      const retained = await heap();
      await page.reload();
      await page.waitForFunction(() => Boolean(globalThis.memoryFixture));
      const warmStartedAt = performance.now();
      const second = await page.evaluate(() => globalThis.memoryFixture.readTree());
      await page.evaluate(() => globalThis.memoryFixture.openPage());
      await page.getByText('Page ready').waitFor();
      const warmStartupMs = Math.round(performance.now() - warmStartedAt);
      assert.equal(first.count, count);
      assert.equal(second.count, count);
      assert.equal(first.containsDigest, false);
      assert.equal(first.fullRecordReads, 0);
      assert.equal(second.fullRecordReads, 0);
      assert.equal(pageStats.fileLoads, 1);
      assert.equal(pageStats.lifecycleRuns, 0);
      await page.evaluate(() => globalThis.memoryFixture.openPage(true));
      await page.getByText('页面模块循环引用: root → child → root').waitFor();
      const cycle = await page.evaluate(() => globalThis.memoryFixture.stats());
      assert.equal(cycle.fileLoads, 1);
      assert.equal(cycle.lifecycleRuns, 0);
      const result = {
        count,
        legacy,
        startupMs: Math.round(startupMs),
        warmStartupMs,
        baselineHeap: baseline,
        sampledPeakHeap: peak,
        retainedHeap: retained,
        treeBytes: first.bytes,
        ...pageStats,
      };
      results.push(result);
      console.info(JSON.stringify(result));
      await context.close();
    }
  }
  const output = process.env.MEMORY_REPORT_PATH || '/tmp/locode-startup-memory.json';
  await writeFile(
    output,
    JSON.stringify(
      { fixture: 'isolated storage + Model renderer; 64 KiB per document', results },
      null,
      2,
    ),
  );
  console.info(`Report: ${output}`);
} finally {
  await browser?.close();
  await server.close();
  await rm(temporary, { recursive: true, force: true });
}
