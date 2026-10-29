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
  await base.applyRemoteMetadataSnapshot(
    projectId,
    [
      {
        node: {
          id: 'node',
          type: 'file',
          docType: 'page',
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
    ],
    [],
    { projectVersion: { generation: '0', projectRevision: '0' } },
  );
  await base.writeRemoteFileAtomic(
    projectId,
    'node',
    { id: 'stale-body-id', value: 'original' },
    (await base.getFileSyncState(projectId, 'node'))!,
    '0',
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
  it('checks the selected synced draft before a read-only fresh pull and uses VFS resource identity', async () => {
    const { workspace, flush, pull } = await fixture();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    pull.mockImplementation(async () => {
      await gate;
      return { pending: 0, syncing: 0, failed: 0, conflicts: 0 };
    });
    const pending = workspace.prepareArtifactStage({ paths: [path] });
    await vi.waitFor(() => expect(pull).toHaveBeenCalledOnce());
    expect(flush).not.toHaveBeenCalled();
    release();
    await pending;
    expect(pull).toHaveBeenCalledWith(projectId, { fresh: true, readOnly: true });
    const source = await workspace.readTextWithMetadata(path);
    expect(await workspace.resolveArtifactReference(path, source, true)).toEqual({
      fileId: 'real-resource',
      docType: 'page',
      expectedNodeRevision: '4',
      expectedContentRevision: '3',
    });
    workspace.dispose();
  });

  it('allows an exact new local Markdown draft to be staged without syncing or flushing it', async () => {
    const { base, workspace, flush, pull } = await fixture();
    await base.createFile(projectId, null, 'NewRequirement', 'requirement', '# New requirement', {
      id: 'local-requirement',
    });
    await base.putFileSyncState(projectId, {
      fileId: 'local-requirement',
      docType: 'requirement',
      remoteId: 'local-requirement',
      status: 'local-only',
      localRevision: 1,
      updatedAt: 5,
    });
    const path = '/workspace/NewRequirement.md';
    const pending = await workspace.readTextWithMetadata(path);
    await workspace.prepareArtifactStage({ paths: [path] });
    expect(flush).not.toHaveBeenCalled();
    expect(pull).toHaveBeenCalledWith(projectId, { fresh: true, readOnly: true });
    expect(await workspace.resolveArtifactReference(path, pending, true)).toEqual({
      fileId: 'local-requirement',
      docType: 'requirement',
    });
    expect(await base.getFileSyncState(projectId, 'local-requirement')).toMatchObject({
      status: 'local-only',
      remoteId: 'local-requirement',
    });
    workspace.dispose();
  });

  it('allows one new Markdown artifact under a local-only parent without staging that directory', async () => {
    const { base, workspace, flush, pull } = await fixture();
    const directory = await base.createDirectory(projectId, null, 'requirements', {
      id: 'local-requirements-directory',
    });
    await base.putFileSyncState(projectId, {
      fileId: directory.id,
      status: 'local-only',
      pendingChange: 'metadata',
      localRevision: 1,
      updatedAt: 5,
    });
    await base.createFile(
      projectId,
      directory.id,
      'NewRequirement',
      'requirement',
      '# New requirement',
      {
        id: 'local-nested-requirement',
      },
    );
    await base.putFileSyncState(projectId, {
      fileId: 'local-nested-requirement',
      docType: 'requirement',
      remoteId: 'local-nested-requirement',
      status: 'local-only',
      localRevision: 1,
      updatedAt: 5,
    });
    const nestedPath = '/workspace/requirements/NewRequirement.md';
    const source = await workspace.readTextWithMetadata(nestedPath);

    await workspace.prepareArtifactStage({ paths: [nestedPath] });

    expect(flush).not.toHaveBeenCalled();
    expect(pull).toHaveBeenCalledWith(projectId, { fresh: true, readOnly: true });
    expect(await workspace.resolveArtifactReference(nestedPath, source, true)).toEqual({
      fileId: 'local-nested-requirement',
      docType: 'requirement',
    });
    expect(await base.getFileSyncState(projectId, directory.id)).toMatchObject({
      status: 'local-only',
      pendingChange: 'metadata',
    });
    workspace.dispose();
  });

  it('does not use a local-only parent exception for a multi-artifact stage', async () => {
    const { base, workspace, flush, pull } = await fixture();
    const directory = await base.createDirectory(projectId, null, 'requirements', {
      id: 'local-requirements-directory',
    });
    await base.putFileSyncState(projectId, {
      fileId: directory.id,
      status: 'local-only',
      pendingChange: 'metadata',
      localRevision: 1,
      updatedAt: 5,
    });
    for (const fileId of ['local-nested-requirement', 'local-nested-plan']) {
      const docType = fileId.endsWith('plan') ? 'plan' : 'requirement';
      const name = fileId.endsWith('plan') ? 'NewPlan' : 'NewRequirement';
      await base.createFile(projectId, directory.id, name, docType, `# ${name}`, {
        id: fileId,
      });
      await base.putFileSyncState(projectId, {
        fileId,
        docType: 'requirement',
        remoteId: fileId,
        status: 'local-only',
        localRevision: 1,
        updatedAt: 5,
      });
    }

    await expect(
      workspace.prepareArtifactStage({
        paths: ['/workspace/requirements/NewRequirement.md', '/workspace/requirements/NewPlan.md'],
      }),
    ).rejects.toThrow('not synchronized');
    expect(flush).not.toHaveBeenCalled();
    expect(pull).not.toHaveBeenCalled();
    workspace.dispose();
  });

  it('does not treat an unsynced edit to an existing Markdown document as a new artifact', async () => {
    const { base, workspace, flush, pull } = await fixture();
    await base.putFileSyncState(projectId, {
      ...(await base.getFileSyncState(projectId, 'node'))!,
      status: 'pending',
    });
    await expect(workspace.prepareArtifactStage({ paths: [path] })).rejects.toThrow(
      'syncStatus=pending, missingRemoteId=false, missingNodeRevision=false, missingContentRevision=false',
    );
    expect(flush).not.toHaveBeenCalled();
    expect(pull).not.toHaveBeenCalled();
    workspace.dispose();
  });

  it('rejects an unresolved selected draft without flushing any queue', async () => {
    const { base, workspace, flush, pull } = await fixture();
    await base.putFileSyncState(projectId, {
      ...(await base.getFileSyncState(projectId, 'node'))!,
      status: 'conflict',
      lastError: 'Private original error: SQL and credentials must not be copied.',
    });
    const rejected = workspace.prepareArtifactStage({ paths: [path] });
    await expect(rejected).rejects.toThrow(
      'syncStatus=conflict, missingRemoteId=false, missingNodeRevision=false, missingContentRevision=false',
    );
    await expect(rejected).rejects.not.toThrow('Private original error');
    expect(flush).not.toHaveBeenCalled();
    expect(pull).not.toHaveBeenCalled();
    workspace.dispose();
  });

  it('identifies missing remote versions without flushing or changing the draft', async () => {
    const { base, workspace, flush, pull } = await fixture();
    await base.putFileSyncState(projectId, {
      ...(await base.getFileSyncState(projectId, 'node'))!,
      remoteId: undefined,
      remoteNodeRevision: undefined,
      remoteContentRevision: undefined,
    });
    await expect(workspace.prepareArtifactStage({ paths: [path] })).rejects.toThrow(
      'syncStatus=clean, missingRemoteId=true, missingNodeRevision=true, missingContentRevision=true',
    );
    expect(await base.readFile(projectId, 'node')).toEqual({
      id: 'stale-body-id',
      value: 'original',
    });
    expect(flush).not.toHaveBeenCalled();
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
      '0',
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
