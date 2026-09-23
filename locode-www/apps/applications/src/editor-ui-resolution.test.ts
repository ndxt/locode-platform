// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer, type ViteDevServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const importer = fileURLToPath(
  new URL('../../../packages/editor-plugins/ontology/src/plugin.tsx', import.meta.url),
);
let server: ViteDevServer;
let cacheDir: string;

beforeAll(async () => {
  // A test server must not replace the dependency cache of a running portal.
  cacheDir = await mkdtemp(join(tmpdir(), 'locode-portal-resolution-'));
  server = await createServer({
    root,
    cacheDir,
    configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    logLevel: 'silent',
  });
}, 30000);

afterAll(async () => {
  try {
    await server?.close();
  } finally {
    if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
  }
});

it.each([
  ['', 'index.ts'],
  ['/json-document-editor', 'ui/JsonDocumentEditor.tsx'],
  ['/canvas-controls', 'canvas-controls.ts'],
  ['/canvas-preview', 'canvas-preview.ts'],
  ['/context-schema-editor', 'context-schema-editor.tsx'],
])('resolves editor-ui%s through the real portal Vite configuration', async (subpath, source) => {
  const resolved = await server.pluginContainer.resolveId(`@shenbi/editor-ui${subpath}`, importer);
  expect(resolved?.id.replaceAll('\\', '/')).toBe(
    fileURLToPath(new URL(`../../../packages/editor-ui/src/${source}`, import.meta.url)).replaceAll(
      '\\',
      '/',
    ),
  );
});
