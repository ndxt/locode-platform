import { describe, expect, it, vi } from 'vitest';
import type {
  FileContent,
  FSNodeMetadata,
  WorkspaceSyncRecoveryPreview,
} from '@shenbi/editor-core';
import {
  readWorkspaceConflictComparison,
  readWorkspaceRecoveryLocalVersion,
  type ComparisonVfs,
} from './workspace-conflict-comparison';

function node(id: string, extra: Partial<FSNodeMetadata> = {}): FSNodeMetadata {
  return {
    id,
    type: 'file',
    fileType: 'page',
    name: id,
    path: `/${id}.page.json`,
    parentId: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  };
}
function fixture() {
  const preview: WorkspaceSyncRecoveryPreview = {
    fileId: 'local',
    affectedFileIds: ['local', 'canonical'],
    expectedLocalRevisions: { local: 2, canonical: 1 },
    remoteRevisions: {
      local: { exists: false },
      canonical: { exists: true, nodeRevision: 'n1', contentRevision: 'r1' },
    },
    conflicts: [
      { id: 'metadata-alias:local', fileId: 'local', remoteFileId: 'canonical' },
    ] as never,
    unknownOperationIds: [],
    localContent: { text: 'saved' },
    localContents: { local: { text: 'saved' } },
    remoteContent: { text: 'remote' },
    localVersion: { available: true },
    remoteVersion: { available: true },
  };
  const vfs = {
    inspectSyncRecovery: vi.fn(async () => preview),
    getNode: vi.fn(async (_p: string, id: string) => node(id)),
    readFile: vi.fn<(projectId: string, fileId: string) => Promise<FileContent>>(async () => ({
      text: 'saved',
    })),
    readRemoteFile: vi.fn(async () => ({ text: 'remote' })),
    listTree: vi.fn(async () => [] as FSNodeMetadata[]),
  };
  return {
    preview,
    vfs,
    options: {
      vfs: vfs as unknown as ComparisonVfs,
      projectId: 'project',
      fileId: 'local',
      getWorkingContent: vi.fn<(fileId: string) => FileContent | undefined>(() => undefined),
      assertScope: vi.fn(),
    },
  };
}
describe('shared panel and MCP conflict comparison', () => {
  it('reports UTF-8 serialized bytes and keeps empty content distinct from unavailable content', async () => {
    const f = fixture();
    f.options.getWorkingContent.mockReturnValue('中文');
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      localVersion: { available: true, updatedAt: 123 },
      remoteVersion: { available: true, updatedAt: 456 },
      remoteContent: '',
      restore: { allowed: true, reason: 'verified' },
    } as never);
    const result = await readWorkspaceConflictComparison(f.options);
    expect(result.localVersion).toMatchObject({ available: true, byteSize: 6, working: true });
    expect(result.localVersion.updatedAt).toBeUndefined();
    expect(result.remoteVersion).toMatchObject({ available: true, byteSize: 0, updatedAt: 456 });
    expect(result.remote).toBe('');
    f.options.getWorkingContent.mockReturnValue(undefined);
    f.vfs.inspectSyncRecovery.mockResolvedValue({ ...f.preview, localContent: undefined } as never);
    const unavailable = await readWorkspaceConflictComparison({
      ...f.options,
    });
    expect(unavailable.localVersion.available).toBe(false);
    expect(unavailable.localVersion.byteSize).toBeUndefined();
  });
  it('keeps local comparison available when the remote body cannot be read', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      remoteContent: undefined,
      remoteVersion: { available: false, reason: 'HTTP 503' },
    } as never);
    const result = await readWorkspaceConflictComparison({
      ...f.options,
      allowUnavailableVersions: true,
    });
    expect(result.local).toEqual({ text: 'saved' });
    expect(result.remote).toBeUndefined();
    expect(result.remoteVersion).toMatchObject({ available: false, reason: 'HTTP 503' });
    expect(result.remoteVersion.byteSize).toBeUndefined();
    await expect(readWorkspaceConflictComparison(f.options)).rejects.toThrow('HTTP 503');
  });
  it('throws unavailable remote inspection errors by default while allowing local recovery UI previews', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      remoteContent: undefined,
      remoteVersion: { available: false, reason: 'remote snapshot unavailable' },
    } as never);
    await expect(readWorkspaceConflictComparison(f.options)).rejects.toThrow(
      'remote snapshot unavailable',
    );
    const preview = await readWorkspaceConflictComparison({
      ...f.options,
      allowUnavailableVersions: true,
    });
    expect(preview.local).toEqual({ text: 'saved' });
    expect(preview.remote).toBeUndefined();
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  });
  it('uses durable content availability even when stale metadata claims the body is cached', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      localContent: undefined,
      localVersion: { available: false, reason: 'cached metadata has no body' },
    } as never);
    const result = await readWorkspaceConflictComparison({
      ...f.options,
    });
    expect(result.local).toBeUndefined();
    expect(result.remote).toEqual({ text: 'remote' });
    expect(f.vfs.readFile).not.toHaveBeenCalled();
  });
  it('resolves a local identity alias to the unique canonical remote version', async () => {
    const f = fixture();
    const result = await readWorkspaceConflictComparison(f.options);
    expect(f.vfs.inspectSyncRecovery).toHaveBeenCalledOnce();
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
    expect(f.vfs.readFile).not.toHaveBeenCalled();
    expect(result.remote).toEqual({ text: 'remote' });
  });
  it('does not hide storage errors returned by local inspection', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      localContent: undefined,
      localVersion: { available: false, reason: 'IndexedDB unavailable' },
    } as never);
    const result = await readWorkspaceConflictComparison(f.options);
    expect(result.localVersion.reason).toBe('IndexedDB unavailable');
    expect(result.remote).toEqual({ text: 'remote' });
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  });
  it('rejects an old callback after switching workspaces', async () => {
    const f = fixture();
    f.vfs.inspectSyncRecovery.mockImplementation(async () => {
      f.options.assertScope.mockImplementation(() => {
        throw new Error('scope changed');
      });
      return f.preview;
    });
    await expect(readWorkspaceConflictComparison(f.options)).rejects.toThrow('scope changed');
    expect(f.vfs.readFile).not.toHaveBeenCalled();
  });
  it('shows the complete React project including unsaved module editors', async () => {
    const f = fixture();
    const owner = node('owner', { fileType: 'react-page', path: '/Page.page.tsx' });
    const child = node('react-page-module:owner:Button.tsx', {
      fileType: 'react-page-module',
      path: '/Page.modules/Button.tsx',
    });
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      fileId: child.id,
      ownerFileId: owner.id,
      affectedFileIds: [owner.id, child.id],
      localContent: {
        source: 'export default () => null',
        entry: 'Page.page.tsx',
        modules: { './Button.tsx': 'persisted module' },
      },
      localContents: { [owner.id]: 'export default () => null', [child.id]: 'persisted module' },
      conflicts: [],
    } as never);
    f.vfs.getNode.mockImplementation(async (_p, id) => (id === owner.id ? owner : child));
    f.vfs.listTree.mockResolvedValue([owner, child]);
    f.vfs.readFile.mockResolvedValue('export default () => null');
    f.options.getWorkingContent.mockImplementation((id) =>
      id === child.id ? 'export const edited = true' : undefined,
    );
    const result = await readWorkspaceConflictComparison({ ...f.options, fileId: child.id });
    expect(result.local).toMatchObject({
      source: 'export default () => null',
      modules: { './Button.tsx': 'export const edited = true' },
    });
    expect(result.localVersion.working).toBe(true);
    expect(result.localVersion.updatedAt).toBeUndefined();
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
    expect(f.vfs.readFile).not.toHaveBeenCalled();
  });
  it.each([true, false])(
    'keeps remote visible when a React module body is missing (working copy: %s)',
    async (working) => {
      const f = fixture();
      const owner = node('owner', {
        fileType: 'react-page',
        path: '/Page.page.tsx',
        contentCached: true,
      });
      const child = node('react-page-module:owner:Child.tsx', {
        fileType: 'react-page-module',
        path: '/Page.modules/Child.tsx',
        contentCached: false,
      });
      f.vfs.inspectSyncRecovery.mockResolvedValue({
        ...f.preview,
        fileId: owner.id,
        ownerFileId: owner.id,
        affectedFileIds: [owner.id, child.id],
        localContent: undefined,
        localContents: { [owner.id]: 'export default () => null' },
        localVersion: {
          available: false,
          reason: 'Child.tsx: persisted module body missing',
        },
        conflicts: [],
      } as never);
      f.vfs.getNode.mockImplementation(async (_p, id) => (id === owner.id ? owner : child));
      f.vfs.listTree.mockResolvedValue([owner, child]);
      f.options.getWorkingContent.mockImplementation((id) =>
        working && id === child.id ? 'export const edited = true' : undefined,
      );
      const result = await readWorkspaceConflictComparison({
        ...f.options,
        fileId: owner.id,
        allowUnavailableVersions: true,
      });
      expect(result.remote).toEqual({ text: 'remote' });
      if (working) {
        expect(result.local).toEqual({
          source: 'export default () => null',
          entry: 'Page.page.tsx',
          modules: { './Child.tsx': 'export const edited = true' },
        });
        expect(result.localVersion).toMatchObject({ available: true, working: true });
        expect(result.localVersion.updatedAt).toBeUndefined();
      } else {
        expect(result.local).toBeUndefined();
        expect(result.localVersion).toMatchObject({
          available: false,
          reason: 'Child.tsx: persisted module body missing',
        });
        expect(result.localVersion.byteSize).toBeUndefined();
      }
    },
  );
  it('reuses a supplied preview without re-reading either endpoint', async () => {
    const f = fixture();
    const result = await readWorkspaceConflictComparison({ ...f.options, preview: f.preview });
    expect(result.local).toEqual({ text: 'saved' });
    expect(result.remote).toEqual({ text: 'remote' });
    expect(f.vfs.inspectSyncRecovery).not.toHaveBeenCalled();
    expect(f.vfs.readFile).not.toHaveBeenCalled();
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  });
  it('reads local recovery contents without waiting for a remote comparison', async () => {
    const f = fixture();
    const result = await readWorkspaceRecoveryLocalVersion(f.options);
    expect(result.local).toEqual({ text: 'saved' });
    expect(f.vfs.inspectSyncRecovery).toHaveBeenCalledWith('project', 'local', { localOnly: true });
    expect(f.vfs.readFile).not.toHaveBeenCalled();
    expect(f.vfs.readRemoteFile).not.toHaveBeenCalled();
  });
});
