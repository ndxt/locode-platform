import assert from 'node:assert/strict';
import test from 'node:test';
import type { FSNodeMetadata, VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { createMoveTool } from '../../core/src/tools/file/createMoveTool.js';
import { createReadTool } from '../../core/src/tools/file/createReadTool.js';
import type { RuntimeTool, ToolExecutionContext } from '../../core/src/tools/types.js';
import { createLocodeWorkspaceAdapter } from '../src/locodeWorkspaceAdapter.js';

const sourcePath = '/workspace/source.api.json';
const destinationPath = '/workspace/renamed.api.json';

function fixture() {
  let node: FSNodeMetadata = {
    id: 'file',
    name: 'source',
    type: 'file',
    fileType: 'api',
    parentId: null,
    path: '/source.api.json',
    createdAt: 1,
    updatedAt: 1,
  };
  let content = { id: 'file', explicitNull: null, value: 'original' };
  let localRevision = 46;
  let renames = 0;
  const vfs = {
    initialize: async () => {},
    getSnapshot: async () => ({ nodes: [{ ...node }] }),
    listTree: async () => [{ ...node }],
    readFile: async () => ({ ...content }),
    readFileVersioned: async () => ({ node: { ...node }, content: { ...content }, localRevision }),
    rename: async (_project: string, fileId: string, name: string) => {
      assert.equal(fileId, node.id);
      renames += 1;
      localRevision += 1;
      node = { ...node, name, path: `/${name}.api.json`, updatedAt: node.updatedAt + 1 };
      return { ...node };
    },
  } as unknown as VirtualFileSystemAdapter;
  const workspace = createLocodeWorkspaceAdapter({ projectId: 'app', vfs });
  return {
    workspace,
    get renames() {
      return renames;
    },
    changeContent() {
      content = { ...content, value: 'concurrent edit' };
      localRevision += 1;
      // Two writes may have the same timestamp. The revision must still reject the stale move.
    },
  };
}

function contextFor(
  workspace: ReturnType<typeof createLocodeWorkspaceAdapter>,
  beforePermission?: () => void,
): ToolExecutionContext {
  return {
    toolUseId: 'use',
    services: {
      workspace,
      currentDirectory: '/workspace',
      abortSignal: new AbortController().signal,
      fileState: new Map(),
      appState: { get: () => ({ permissionMode: 'default' }) },
      permissionChannel: {
        async *request() {
          beforePermission?.();
          return { behavior: 'allow' };
        },
      },
    },
  } as unknown as ToolExecutionContext;
}

async function runTool(tool: RuntimeTool, input: unknown, context: ToolExecutionContext) {
  const iterator = tool.execute(input, context);
  let result = await iterator.next();
  while (!result.done) result = await iterator.next();
  return result.value;
}

test('versioned native Read, stat and Move share the same revision and preserve the file identity', async () => {
  const state = fixture();
  try {
    const context = contextFor(state.workspace);
    assert.equal(
      (await runTool(createReadTool(), { file_path: sourcePath }, context)).isError,
      undefined,
    );
    const read = await state.workspace.readTextWithMetadata(sourcePath);
    const stat = await state.workspace.stat(sourcePath);
    assert.equal(stat.version, read.version);
    assert.equal(stat.mtimeMs, read.mtimeMs);
    const moved = await runTool(
      createMoveTool(),
      {
        source_path: sourcePath,
        destination_path: destinationPath,
      },
      context,
    );
    assert.equal(moved.isError, undefined, moved.content);
    assert.equal(state.renames, 1);
    assert.equal((await state.workspace.stat(sourcePath)).exists, false);
    assert.equal(await state.workspace.fileIdForPath(destinationPath), 'file');
    assert.equal(
      (await state.workspace.readTextWithMetadata(destinationPath)).content,
      read.content,
    );
  } finally {
    state.workspace.dispose();
  }
});

test('a versioned file changed after Read rejects a guarded Move even when its timestamp is unchanged', async () => {
  const state = fixture();
  try {
    const read = await state.workspace.readTextWithMetadata(sourcePath);
    state.changeContent();
    assert.equal((await state.workspace.stat(sourcePath)).mtimeMs, read.mtimeMs);
    await assert.rejects(
      state.workspace.movePath(sourcePath, destinationPath, {
        expectedSourceExists: true,
        expectedSourceVersion: read.version,
        expectedSourceMtimeMs: read.mtimeMs,
        expectedDestinationExists: false,
      }),
      { code: 'AGENT_WRITE_CONFLICT' },
    );
    assert.equal(state.renames, 0);
    assert.equal((await state.workspace.stat(sourcePath)).exists, true);
    assert.equal((await state.workspace.stat(destinationPath)).exists, false);
  } finally {
    state.workspace.dispose();
  }
});

test('native Move still rejects a concurrent revision change while waiting for permission', async () => {
  const state = fixture();
  try {
    const moved = await runTool(
      createMoveTool(),
      {
        source_path: sourcePath,
        destination_path: destinationPath,
      },
      contextFor(state.workspace, () => state.changeContent()),
    );
    assert.equal(moved.isError, true);
    assert.equal(moved.errorCode, 'AGENT_WRITE_CONFLICT');
    assert.equal(state.renames, 0);
  } finally {
    state.workspace.dispose();
  }
});
