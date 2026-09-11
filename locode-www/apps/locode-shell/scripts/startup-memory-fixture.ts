import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import {
  listLocodeDraftLinkMetadata,
  loadLocodeDraftLink,
  saveLocodeDraftLinks,
} from '../src/locode/draft-link-store';
import { draftDigest } from '../src/locode/draft-digest';
import { useDesignRuntime } from '../../../packages/engine/src/runtime/design-runtime';
import { compileSchema } from '../../../packages/engine/src/compiler/schema';
import { ShenbiPage } from '../../../packages/engine/src/renderer/shenbi-page';
import { createResolver } from '../../../packages/engine/src/resolver';
import { Model } from '../../../packages/engine/src/renderer/builtins/model';

const projectId = 'startup-memory-fixture';
let fullRecordReads = 0;
const originalGetAll = IDBIndex.prototype.getAll;
IDBIndex.prototype.getAll = function (...args) {
  if (this.objectStore.name === 'draft_links') fullRecordReads++;
  return originalGetAll.apply(this, args);
};
let fileLoads = 0;
let lifecycleRuns = 0;
const root = createRoot(document.getElementById('root')!);
const resolver = createResolver({
  Model,
  Box: (props: any) => createElement('div', null, props.children),
});
const record = (index: number, digest: string) => ({
  key: `${projectId}:${String(index).padStart(5, '0')}`,
  projectId,
  fileId: String(index).padStart(5, '0'),
  remoteId: `remote-${index}`,
  fileType: 'page' as const,
  syncStatus: 'synced' as const,
  lastSyncedDigest: digest,
  lastPublishedDigest: digest,
});
const finish = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });

async function seed(count: number, legacy: boolean) {
  const raw = JSON.stringify({
    fileType: 'page',
    name: 'Large page',
    content: { text: 'x'.repeat(64 * 1024) },
  });
  if (!legacy) {
    for (let start = 0; start < count; start += 100) {
      await saveLocodeDraftLinks(
        Array.from({ length: Math.min(100, count - start) }, (_, i) =>
          record(start + i, draftDigest(raw)),
        ),
      );
    }
    return;
  }
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('locode-draft-links', 2);
    request.onupgradeneeded = () =>
      request.result
        .createObjectStore('draft_links', { keyPath: 'key' })
        .createIndex('by-project', 'projectId');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  for (let start = 0; start < count; start += 100) {
    const transaction = db.transaction('draft_links', 'readwrite');
    for (let i = start; i < Math.min(count, start + 100); i++)
      transaction.objectStore('draft_links').put(record(i, raw));
    await finish(transaction);
  }
  db.close();
}

function DesignPage({ schema, fileLoader }: any) {
  const runtime = useDesignRuntime(schema);
  return createElement(ShenbiPage, {
    schema,
    fileId: 'root',
    runtime,
    resolver,
    compiledBody: compileSchema(schema.body, resolver),
    mode: 'design',
    fileLoader,
  });
}

async function openPage(circular = false) {
  fileLoads = 0;
  lifecycleRuns = 0;
  (globalThis as any).__startupLifecycle = () => lifecycleRuns++;
  const rootSchema = { id: 'root', body: { component: 'Model', props: { fileId: 'child' } } };
  const loader = async () => {
    fileLoads++;
    await loadLocodeDraftLink(projectId, '00000');
    return {
      id: 'child',
      body: circular
        ? { component: 'Model', props: { fileId: 'root' } }
        : { component: 'Box', props: { children: 'Page ready' } },
      lifecycle: { onMount: [{ type: 'script', code: 'globalThis.__startupLifecycle()' }] },
    };
  };
  flushSync(() =>
    root.render(createElement(DesignPage, { schema: rootSchema, fileLoader: loader })),
  );
}

(globalThis as any).memoryFixture = {
  seed,
  async readTree() {
    const rows = await listLocodeDraftLinkMetadata(projectId);
    return {
      count: rows.length,
      bytes: JSON.stringify(rows).length,
      fullRecordReads,
      containsDigest: rows.some((row) => 'lastSyncedDigest' in row || 'lastPublishedDigest' in row),
    };
  },
  openPage,
  stats: () => ({
    fileLoads,
    lifecycleRuns,
    fullRecordReads,
    domNodes: document.querySelectorAll('*').length,
  }),
};
