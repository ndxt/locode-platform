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
    readFile: vi.fn(async () => ({ text: 'saved' }) as FileContent),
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
    expect(f.vfs.readRemoteFile).toHaveBeenCalledWith('project', owner.id, {
      includeProject: true,
    });
  });
});
