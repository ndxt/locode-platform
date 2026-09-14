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
const temporary = await mkdtemp(path.join(tmpdir(), 'locode-long-edit-'));
const sources = [
  ...(process.env.BASELINE_ROOT ? [['before', process.env.BASELINE_ROOT]] : []),
  ['after', repo],
];
await writeFile(
  path.join(temporary, 'index.html'),
  `<script type="module" src="/@fs/${directory}/long-edit-memory-fixture.js"></script>`,
);
const server = await createServer({
  configFile: false,
  root: temporary,
  logLevel: 'error',
  resolve: { alias: { '@shenbi/schema': path.join(repo, 'packages/schema/types/index.ts') } },
  server: {
    host: '127.0.0.1',
    port: 0,
    hmr: false,
    fs: { allow: [repo, temporary, ...sources.map(([, root]) => root)] },
  },
});
let browser;
const results = [];
try {
  await server.listen();
  browser = await chromium.launch({
    headless: true,
    args: ['--enable-precise-memory-info'],
    ...(process.env.CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH }
      : {}),
  });
  for (const [revision, source] of sources) {
    for (const [kind, count] of [
      ['close', 100],
      ['close', 1000],
      ['edit', 1000],
      ['debug', 500],
      ['outbox', 100],
      ['outbox', 1000],
    ]) {
      const context = await browser.newContext();
      const page = await context.newPage();
      page.on('pageerror', (error) => console.error(error));
      await page.goto(
        `http://127.0.0.1:${server.httpServer.address().port}/?source=${encodeURIComponent(source)}`,
      );
      await page.waitForFunction(() => Boolean(globalThis.longEditFixture), undefined, {
        timeout: 60000,
      });
      await page.evaluate(({ kind, count }) => globalThis.longEditFixture.prepare(kind, count), {
        kind,
        count,
      });
      const cdp = await context.newCDPSession(page);
      const gc = () => cdp.send('HeapProfiler.collectGarbage');
      const heap = async () => (await cdp.send('Runtime.getHeapUsage')).usedSize;
      await gc();
      const baselineHeap = await heap();
      let sampledPeakHeap = baselineHeap;
      let sampling = true;
      const sample = (async () => {
        while (sampling) {
          sampledPeakHeap = Math.max(sampledPeakHeap, await heap());
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      })();
      const started = performance.now();
      let stats;
      try {
        stats = await page.evaluate(
          ({ kind, count }) => globalThis.longEditFixture.run(kind, count),
          { kind, count },
        );
      } finally {
        sampling = false;
        await sample;
      }
      const durationMs = Math.round(performance.now() - started);
      await gc();
      const retainedHeap = await heap();
      const dom = await cdp.send('Memory.getDOMCounters');
      await page.evaluate(() => globalThis.longEditFixture.cleanup());
      await gc();
      const releasedHeap = await heap();
      if (revision === 'after') {
        if (kind === 'close') {
          assert.equal(stats.sessions, 0);
          assert.equal(stats.tabs, 0);
        }
        if (kind === 'edit') {
          assert.equal(stats.siblingShared, true);
          assert.equal(stats.history, 50);
        }
        if (kind === 'debug') {
          assert.ok(stats.count <= 500);
          assert.ok(stats.estimatedBytes <= 8 * 1024 ** 2);
          assert.equal(stats.truncated, true);
        }
        if (kind === 'outbox') {
          assert.equal(stats.fullRecordReads, 0);
          assert.equal(stats.listContainsPayload, false);
        }
      }
      const result = {
        revision,
        kind,
        count,
        durationMs,
        baselineHeap,
        sampledPeakHeap,
        retainedHeap,
        releasedHeap,
        dom,
        stats,
      };
      results.push(result);
      console.info(JSON.stringify(result));
      await context.close();
    }
  }
  const output = process.env.MEMORY_REPORT_PATH || '/tmp/locode-long-edit-memory.json';
  await writeFile(
    output,
    JSON.stringify(
      {
        fixture:
          'isolated real modules; sampled peak is a lower bound, not a full IDE/production OOM reproduction',
        baselineRevision: process.env.BASELINE_REVISION,
        browser: browser.version(),
        results,
      },
      null,
      2,
    ) + '\n',
  );
  console.info(`Report: ${output}`);
} finally {
  await browser?.close();
  await server.close();
  await rm(temporary, { recursive: true, force: true });
}
