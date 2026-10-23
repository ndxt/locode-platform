import { describe, expect, it, vi } from 'vitest';
import type { FileContent, FSNodeMetadata } from '@shenbi/editor-core';
import {
  readWorkspaceConflictComparison,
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
  const preview = {
    fileId: 'local',
    affectedFileIds: ['local', 'canonical'],
    expectedLocalRevisions: { local: 2, canonical: 1 },
    remoteRevisions: {
      local: { exists: false },
      canonical: { exists: true, nodeRevision: 'n1', contentRevision: 'r1' },
    },
    conflicts: [{ id: 'metadata-alias:local', fileId: 'local', remoteFileId: 'canonical' }],
    unknownOperationIds: [],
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
    f.vfs.readRemoteFile.mockResolvedValue('' as never);
    f.vfs.inspectSyncRecovery.mockResolvedValue({
      ...f.preview,
      localVersion: { available: true, updatedAt: 123 },
      remoteVersion: { available: true, updatedAt: 456 },
      restore: { allowed: true, reason: 'verified' },
    } as never);
    const result = await readWorkspaceConflictComparison(f.options);
    expect(result.localVersion).toMatchObject({ available: true, byteSize: 6, working: true });
    expect(result.localVersion.updatedAt).toBeUndefined();
    expect(result.remoteVersion).toMatchObject({ available: true, byteSize: 0, updatedAt: 456 });
    expect(result.remote).toBe('');
    f.options.getWorkingContent.mockReturnValue(undefined);
    const unavailable = await readWorkspaceConflictComparison({
      ...f.options,
      getLocalContentAvailability: () => false,
    });
    expect(unavailable.localVersion.available).toBe(false);
    expect(unavailable.localVersion.byteSize).toBeUndefined();
  });
  it('keeps local comparison available when the remote body cannot be read', async () => {
    const f = fixture();
    f.vfs.readRemoteFile.mockRejectedValue(new Error('HTTP 503'));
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
    const result = await readWorkspaceConflictComparison({
      ...f.options,
      getLocalContentAvailability: () => false,
    });
    expect(result.local).toBeUndefined();
    expect(result.remote).toEqual({ text: 'remote' });
    expect(f.vfs.readFile).not.toHaveBeenCalled();
  });
  it('resolves a local identity alias to the unique canonical remote version', async () => {
    const f = fixture();
    const result = await readWorkspaceConflictComparison(f.options);
    expect(f.vfs.readRemoteFile).toHaveBeenCalledWith('project', 'canonical', {
      expectedNodeRevision: 'n1',
      expectedContentRevision: 'r1',
      includeProject: true,
    });
    expect(result.remote).toEqual({ text: 'remote' });
  });
  it('does not hide storage errors as an absent local draft', async () => {
    const f = fixture();
    f.vfs.readFile.mockRejectedValue(new Error('IndexedDB unavailable'));
    await expect(readWorkspaceConflictComparison(f.options)).rejects.toThrow(
      'IndexedDB unavailable',
    );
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
    expect(f.vfs.readRemoteFile).toHaveBeenCalledWith('project', owner.id, {
      includeProject: true,
    });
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
        localVersion: {
          available: !working,
          reason: working ? 'persisted Child.tsx body missing' : undefined,
        },
        conflicts: [],
      } as never);
      f.vfs.getNode.mockImplementation(async (_p, id) => (id === owner.id ? owner : child));
      f.vfs.listTree.mockResolvedValue([owner, child]);
      f.vfs.readFile.mockImplementation(async (_projectId, id) => {
        if (id === owner.id) return 'export default () => null';
        throw new Error('Child.tsx: persisted module body missing');
      });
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
});
