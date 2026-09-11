// Real editor/storage/debug modules in an isolated browser. No user data or backend.
// Dynamic imports let this probe exercise either revision of the internal APIs.
const source = new URL(location.href).searchParams.get('source');
const load = (file) => import(/* @vite-ignore */ `/@fs/${source}/${file}`);
const [{ createEditor }, { TabManager }, { History }, patches, debug, pageDebug, storage, outbox] =
  await Promise.all([
    load('packages/editor-core/src/create-editor.ts'),
    load('packages/editor-core/src/tab-manager.ts'),
    load('packages/editor-core/src/history.ts'),
    load('packages/editor-core/src/schema-editor.ts'),
    load('packages/engine/src/runtime/action-debug.ts'),
    load('packages/editor-ui/src/store/pageDebugStore.ts'),
    load('packages/editor-core/src/adapters/indexeddb-fs.ts'),
    load('apps/locode-shell/src/locode/workspace-sync-outbox.ts'),
  ]);
let retained;
let bodyReads = 0;
const originalGetAll = IDBObjectStore.prototype.getAll;
IDBObjectStore.prototype.getAll = function (...args) {
  if (['fs_outbox', 'fs_conflicts', 'fs_content'].includes(this.name)) bodyReads++;
  return originalGetAll.apply(this, args);
};
let fs;
const projectId = 'long-edit-probe';
const yieldFrame = () => new Promise((resolve) => setTimeout(resolve, 0));
globalThis.longEditFixture = {
  async prepare(kind, count) {
    if (kind !== 'outbox') return;
    fs = new storage.IndexedDBFileSystemAdapter();
    for (let i = 0; i < count; i++) {
      await fs.putOutboxRecord(projectId, {
        id: `op-${String(i).padStart(4, '0')}`,
        projectId,
        transactionId: String(i),
        aggregateIds: ['db'],
        localRevisions: { db: 1 },
        state: 'pending',
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: i,
        updatedAt: i,
        payload: { text: 'x'.repeat(65536) },
      });
    }
    bodyReads = 0;
  },
  async run(kind, count) {
    if (kind === 'close') {
      let contentReads = 0;
      const tabs = new TabManager();
      const editor = createEditor({
        projectId,
        tabManager: tabs,
        vfs: {
          async readFile(_project, id) {
            contentReads++;
            return {
              id,
              name: id,
              body: [{ component: 'Text', props: { text: `${id}:` + 'x'.repeat(65536) } }],
            };
          },
          async getNode(_project, id) {
            return {
              id,
              name: id,
              path: `/${id}`,
              type: 'file',
              fileType: 'page',
              parentId: null,
              createdAt: 0,
              updatedAt: 0,
            };
          },
        },
      });
      retained = editor;
      for (let i = 0; i < count; i++) {
        await editor.commands.execute('tab.open', { fileId: `file-${i}` });
        await editor.commands.execute('tab.closeSaved');
        if (i % 20 === 0) await yieldFrame();
      }
      return {
        tabs: tabs.getTabs().length,
        sessions: Array.from({ length: count }, (_, i) =>
          editor.sessions.getSession(`file-${i}`),
        ).filter(Boolean).length,
        contentReads,
      };
    }
    if (kind === 'edit') {
      const initial = {
        id: 'large',
        name: 'large',
        body: Array.from({ length: count }, (_, i) => ({
          id: `node-${i}`,
          component: 'Text',
          props: { text: `${i}:` + `value-${i}`.repeat(40) },
        })),
      };
      const history = new History(initial);
      retained = history;
      for (let i = 0; i < 60; i++) {
        history.push(
          patches.patchSchemaNodeProps(history.getCurrent(), 'body.0', { text: `edit-${i}` }),
        );
        await yieldFrame();
      }
      return {
        history: history.getSize(),
        siblingShared: history.getCurrent().body[1] === initial.body[1],
        pageBytes: JSON.stringify(initial).length,
      };
    }
    if (kind === 'debug') {
      for (let i = 0; i < count; i++) {
        const contextSnapshot = debug.createRuntimeActionContextSnapshot({
          state: { rows: Array.from({ length: 128 }, (_, j) => `${i}-${j}:` + 'x'.repeat(2048)) },
          computed: {},
          ds: {},
        });
        pageDebug.usePageDebugStore.getState().recordActionEvent('trace', {
          executionId: `e-${i}`,
          scope: { kind: 'event', id: 'click' },
          actionType: 'script',
          actionPath: '0',
          actionKey: 'click:0',
          depth: 0,
          timestamp: i,
          phase: 'after',
          contextSnapshot,
        });
        if (i % 10 === 0) await yieldFrame();
      }
      const trace = pageDebug.usePageDebugStore.getState().files.trace.trace;
      return {
        count: trace.length,
        estimatedBytes: trace.reduce((sum, item) => sum + (item.estimatedBytes ?? 0), 0),
        truncated: trace.some(
          (item) => item.truncated || item.contextSnapshot.__debugCapture?.truncated,
        ),
      };
    }
    if (kind === 'outbox') {
      const queue = new outbox.WorkspaceSyncOutbox(projectId, fs, {});
      let metadata;
      for (let i = 0; i < 10; i++) {
        // Mirrors getSyncDetails: task list and status summary use the same metadata read.
        metadata = fs.listOutboxMetadata
          ? await fs.listOutboxMetadata(projectId)
          : await fs.listOutboxRecords(projectId);
        await queue.getSummary(fs.listOutboxMetadata ? metadata : undefined);
      }
      queue.dispose();
      return {
        count: metadata.length,
        fullRecordReads: bodyReads,
        listContainsPayload: metadata.some((item) => 'payload' in item),
      };
    }
  },
  cleanup() {
    const hadRetainedState = Boolean(retained);
    retained = undefined;
    const store = pageDebug.usePageDebugStore.getState();
    if (store.releaseFile) store.releaseFile('trace');
    else pageDebug.usePageDebugStore.setState({ files: {} });
    return hadRetainedState;
  },
};
