import assert from 'node:assert/strict';
import test from 'node:test';
import type { FSNodeMetadata, VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { createLocodeWorkspaceAdapter } from '../src/locodeWorkspaceAdapter.js';
import { createLocodeArtifactRuntimeTools } from '../../locode-mcp/src/runtimeTools.js';
import { LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME } from '../../locode-mcp/src/toolDefinitions.js';

function fixture() {
  const node: FSNodeMetadata = {
    id: 'file',
    name: 'before',
    type: 'file',
    fileType: 'api',
    parentId: null,
    path: '/before.api.json',
    createdAt: 1,
    updatedAt: 1,
  };
  let remote = [node];
  let local = remote;
  let remoteContent = new Map([['file', { id: 'file', name: 'before' }]]);
  let localContent = new Map(remoteContent);
  let pulls = 0;
  let reads = 0;
  let waitForPull = Promise.resolve();
  const vfs = {
    initialize: async () => {},
    getSnapshot: async () => ({ nodes: local.slice() }),
    listTree: async () => local.slice(),
    readFile: async (_project: string, fileId: string) => {
      reads += 1;
      return localContent.get(fileId);
    },
    requestRemotePull: async (
      projectId: string,
      options?: { fresh?: boolean; readOnly?: boolean },
    ) => {
      assert.equal(projectId, 'app');
      assert.deepEqual(options, { fresh: true, readOnly: true });
      pulls += 1;
      await waitForPull;
      local = remote.slice();
      localContent = new Map(remoteContent);
      return {};
    },
  } as unknown as VirtualFileSystemAdapter;
  const workspace = createLocodeWorkspaceAdapter({ projectId: 'app', vfs });
  return {
    workspace,
    vfs,
    get pulls() {
      return pulls;
    },
    get reads() {
      return reads;
    },
    change(path: string, name: string) {
      remote = [{ ...node, path, name, updatedAt: node.updatedAt + 1 }];
      remoteContent.set('file', { id: 'file', name });
    },
    copy() {
      remote = [...remote, { ...node, id: 'copy', name: 'copied', path: '/copied.api.json' }];
      remoteContent.set('copy', { id: 'copy', name: 'copied' });
    },
    hold(promise: Promise<void>) {
      waitForPull = promise;
    },
  };
}

test('remote commit waits for the real adapter to expose renamed, moved and updated files without notifications', async () => {
  const state = fixture();
  await state.workspace.listFiles();
  const tool = createLocodeArtifactRuntimeTools(
    {
      withRequestSignal(signal: AbortSignal) {
        signal.throwIfAborted();
        return this;
      },
      applicationId: 'app',
      commitFileOperationStage: async () => ({ status: 'completed', committed: [], revision: '2' }),
    } as never,
    {
      refreshWorkspace: () => state.workspace.refreshAfterRemoteWrite(),
    },
  ).find((candidate) => candidate.name === LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME)!;
  for (const [path, name] of [
    ['/renamed.api.json', 'renamed'],
    ['/nested/moved.api.json', 'moved'],
    ['/nested/moved.api.json', 'updated'],
  ]) {
    state.change(path!, name!);
    let release!: () => void;
    state.hold(
      new Promise<void>((resolve) => {
        release = resolve;
      }),
    );
    let finished = false;
    const iterator = tool.execute({ stageId: 'stage' }, {
      toolUseId: 'use',
      services: {
        abortSignal: new AbortController().signal,
        sessionId: 'session',
        permissionChannel: {
          async *request() {
            return { behavior: 'allow' };
          },
        },
      },
    } as never);
    const pending = (async () => {
      let result = await iterator.next();
      while (!result.done) result = await iterator.next();
      finished = true;
      return result.value;
    })();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(finished, false);
    const readsBefore = state.reads;
    release();
    assert.equal((await pending).isError, undefined);
    assert.equal(state.reads, readsBefore, 'synchronization only reads metadata');
    assert.equal((await state.workspace.listFiles())[0]?.path, path!.slice(1));
    assert.equal(
      JSON.parse((await state.workspace.readTextWithMetadata(`/workspace${path}`)).content).name,
      name,
    );
  }
  assert.equal(state.pulls, 3);
  state.workspace.dispose();
});

test('closed or unsupported workspaces cannot report a successful refresh', async () => {
  const state = fixture();
  delete state.vfs.requestRemotePull;
  await assert.rejects(state.workspace.refreshAfterRemoteWrite(), /does not support/);
  state.workspace.dispose();
  await assert.rejects(state.workspace.refreshAfterRemoteWrite(), /closed/);
});

test('a late remote refresh cannot reactivate a closed adapter or populate another project', async () => {
  const old = fixture();
  const current = fixture();
  let release!: () => void;
  old.hold(
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  old.change('/late.api.json', 'late');
  const pending = old.workspace.refreshAfterRemoteWrite();
  await new Promise((resolve) => setTimeout(resolve, 0));
  old.workspace.dispose();
  release();
  await assert.rejects(pending, /closed during/);
  assert.equal((await current.workspace.listFiles())[0]?.path, 'before.api.json');
  assert.equal(current.pulls, 0);
  current.workspace.dispose();
});

test('copied files are immediately readable after a remote refresh despite a cached old tree', async () => {
  const state = fixture();
  await state.workspace.listFiles();
  state.copy();
  assert.equal(
    (await state.workspace.readTextWithMetadata('/workspace/copied.api.json')).exists,
    false,
  );
  await state.workspace.refreshAfterRemoteWrite();
  assert.equal((await state.workspace.listFiles()).length, 2);
  const copied = await state.workspace.readTextWithMetadata('/workspace/copied.api.json');
  assert.equal(copied.exists, true);
  assert.equal(JSON.parse(copied.content).id, 'copy');
  state.workspace.dispose();
});
