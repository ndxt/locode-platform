import { IndexedDBFileSystemAdapter, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { IDBFactory, IDBKeyRange, IDBRequest } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocodeWorkspaceAdapter } from '../../../../vendor/claude-lib/packages/locode-bridge/src/locodeWorkspaceAdapter';

const projectId = 'embedded-stage';
const path = '/workspace/Page.page.json';
beforeEach(() => {
  vi.stubGlobal('IDBRequest', IDBRequest);
  vi.stubGlobal('IDBKeyRange', IDBKeyRange);
  vi.stubGlobal('indexedDB', new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());

async function fixture() {
  const base = new IndexedDBFileSystemAdapter();
  await base.applyRemoteMetadataSnapshot(projectId, [
    {
      node: {
        id: 'node',
        type: 'file',
        fileType: 'page',
        name: 'Page',
        path: '/Page.page.json',
        parentId: null,
        createdAt: 1,
        updatedAt: 1,
      },
      state: {
        fileId: 'node',
        remoteId: 'real-resource',
        status: 'clean',
        localRevision: 1,
        remoteNodeRevision: '4',
        remoteContentRevision: '3',
        updatedAt: 1,
      },
    },
  ]);
  await base.writeRemoteFileAtomic(
    projectId,
    'node',
    { id: 'stale-body-id', value: 'original' },
    (await base.getFileSyncState(projectId, 'node'))!,
  );
  const flush = vi.fn(async () => ({ pending: 0, syncing: 0, failed: 0, conflicts: 0 }));
  const pull = vi.fn(async () => ({}));
  const vfs = {
    initialize: base.initialize.bind(base),
    getSnapshot: base.getWorkspaceSnapshot.bind(base),
    readFileVersioned: base.readFileVersioned.bind(base),
    readFile: base.readFile.bind(base),
    flushPendingChanges: flush,
    requestRemotePull: pull,
  } as unknown as VirtualFileSystemAdapter;
  const workspace = createLocodeWorkspaceAdapter({ projectId, vfs });
  return { base, workspace, flush, pull };
}

describe('embedded artifact staging over the durable VFS', () => {
  it('waits for synchronization confirmation before a fresh pull and uses VFS resource identity', async () => {
    const { workspace, flush, pull } = await fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    flush.mockImplementation(async () => {
      await gate;
      return { pending: 0, syncing: 0, failed: 0, conflicts: 0 };
    });
    const pending = workspace.prepareArtifactStage();
    await vi.waitFor(() => expect(flush).toHaveBeenCalledOnce());
    expect(pull).not.toHaveBeenCalled();
    release();
    await pending;
    expect(pull).toHaveBeenCalledWith(projectId, { fresh: true });
    const source = await workspace.readTextWithMetadata(path);
    expect(await workspace.resolveArtifactReference(path, source, true)).toEqual({
      fileId: 'real-resource',
      expectedNodeRevision: '4',
      expectedContentRevision: '3',
    });
    workspace.dispose();
  });

  it('rejects a pending queue instead of bypassing an unresolved conflict', async () => {
    const { workspace, flush, pull } = await fixture();
    flush.mockResolvedValue({ pending: 118, syncing: 0, failed: 0, conflicts: 1 });
    await expect(workspace.prepareArtifactStage()).rejects.toThrow('本地草稿尚未同步');
    expect(pull).not.toHaveBeenCalled();
    workspace.dispose();
  });

  it('rejects an edit made after the artifact was read and keeps the newer content', async () => {
    const { base, workspace } = await fixture();
    const source = await workspace.readTextWithMetadata(path);
    await base.writeFileAtomic(projectId, 'node', { id: 'stale-body-id', value: 'new local edit' });
    await expect(workspace.resolveArtifactReference(path, source, true)).rejects.toMatchObject({
      code: 'AGENT_WRITE_CONFLICT',
    });
    expect(await base.readFile(projectId, 'node')).toMatchObject({ value: 'new local edit' });
    workspace.dispose();
  });

  it('does not attach a newer remote revision to previously read content with the same local revision', async () => {
    const { base, workspace } = await fixture();
    const source = await workspace.readTextWithMetadata(path);
    const state = {
      ...(await base.getFileSyncState(projectId, 'node'))!,
      remoteContentRevision: '5',
    };
    await base.putFileSyncState(projectId, state);
    await base.writeRemoteFileAtomic(
      projectId,
      'node',
      { id: 'stale-body-id', value: 'other client' },
      state,
    );
    const after = await workspace.readTextWithMetadata(path);
    expect(after.version).toBe(source.version);
    await expect(workspace.resolveArtifactReference(path, source, true)).rejects.toMatchObject({
      code: 'AGENT_WRITE_CONFLICT',
    });
    expect(await workspace.resolveArtifactReference(path, after, true)).toMatchObject({
      expectedContentRevision: '5',
    });
    workspace.dispose();
  });
});
