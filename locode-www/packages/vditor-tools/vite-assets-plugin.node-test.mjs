import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { vditorAssetsPlugin } from './vite-assets-plugin.mjs';

const vendorRoot = dirname(createRequire(import.meta.url).resolve('vditor/package.json'));

test('emits the complete installed runtime, preserving paths used by Vditor and font CSS', () => {
  const assets = new Map();
  vditorAssetsPlugin().generateBundle.call({
    emitFile(asset) {
      assets.set(asset.fileName, asset.source);
    },
  });
  for (const relativePath of [
    'dist/js/lute/lute.min.js',
    'dist/js/highlight.js/highlight.min.js',
    'dist/js/highlight.js/third-languages.js',
    'dist/js/highlight.js/styles/github.min.css',
    'dist/css/content-theme/light.css',
    'dist/css/content-theme/dark.css',
    'dist/js/katex/katex.min.css',
    'dist/js/katex/katex.min.js',
    'dist/js/katex/fonts/KaTeX_Main-Regular.woff2',
    'dist/js/mermaid/mermaid.min.js',
    'dist/js/icons/ant.js',
    'dist/js/i18n/en_US.js',
    'LICENSE',
  ]) {
    assert.deepEqual(
      assets.get(`vendor/vditor/${relativePath}`),
      readFileSync(join(vendorRoot, relativePath)),
    );
  }
  assert.ok([...assets.keys()].some((name) => name.startsWith('vendor/vditor/dist/images/emoji/')));
  assert.ok(![...assets.keys()].some((name) => /\.(ts|map)$/.test(name)));
});

test('serves runtime files at the configured public base and rejects paths outside its inventory', async () => {
  const plugin = vditorAssetsPlugin();
  let handler;
  plugin.configResolved({ base: '/locode2/applications/' });
  plugin.configureServer({
    middlewares: {
      use(prefix, middleware) {
        assert.equal(prefix, '/locode2/applications/vendor/vditor/');
        handler = middleware;
      },
    },
  });
  const response = new PassThrough();
  const buffers = [];
  response.setHeader = (name, value) =>
    assert.equal(`${name}: ${value}`, 'Content-Type: text/javascript');
  response.on('data', (chunk) => buffers.push(chunk));
  const complete = new Promise((resolve, reject) => {
    response.on('end', resolve);
    response.on('error', reject);
  });
  handler({ url: '/dist/js/lute/lute.min.js?v=123' }, response, () =>
    assert.fail('runtime file must exist'),
  );
  await complete;
  assert.deepEqual(
    Buffer.concat(buffers),
    readFileSync(join(vendorRoot, 'dist/js/lute/lute.min.js')),
  );
  for (const url of ['/../package.json', '/%2e%2e/package.json', '/missing.js', '/%E0%A4%A']) {
    let skipped = false;
    handler({ url }, {}, () => {
      skipped = true;
    });
    assert.ok(skipped, url);
  }
});
