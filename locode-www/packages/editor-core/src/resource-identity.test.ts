import { describe, expect, it, vi } from 'vitest';
import { matchFileReference, resolveFileIdentity, requireRuntimeFileId } from './resource-identity';
import { buildFSTree } from './adapters/fs-tree-utils';
import type { FSNodeMetadata } from './adapters/file-storage';
import type { VirtualFileSystemAdapter } from './adapters/virtual-fs';
const page: FSNodeMetadata = {
  id: 'node-a',
  remoteId: 'page-a',
  type: 'file',
  fileType: 'page',
  name: 'A',
  path: '/A.page.json',
  parentId: null,
  createdAt: 1,
  updatedAt: 1,
};
describe('resource identity boundary', () => {
  it('never constructs a runtime target from an unresolved online node', () => {
    expect(() => requireRuntimeFileId({ nodeId: 'node-a', fileType: 'page' })).toThrow('尚未同步');
  });
  it('keeps editor identity and runtime identity distinct through tree projection', () => {
    expect(buildFSTree([page])[0]).toMatchObject({ id: 'node-a', remoteId: 'page-a' });
    for (const id of ['node-a', 'page-a'])
      expect(matchFileReference([page], { kind: 'legacy', id })).toBe(page);
    expect(matchFileReference([page], { kind: 'node', id: 'page-a' })).toBeUndefined();
  });
  it('rejects ambiguity and incompatible types rather than picking the first node', () => {
    expect(() =>
      matchFileReference([page, { ...page, id: 'page-a', remoteId: 'other' }], {
        kind: 'legacy',
        id: 'page-a',
      }),
    ).toThrow('歧义');
    expect(() =>
      matchFileReference([page], { kind: 'node', id: 'node-a', fileType: 'api' }),
    ).toThrow('类型');
  });
  it('does not assume unknown adapters have local runtime identities', async () => {
    const vfs = { listTree: vi.fn().mockResolvedValue([{ ...page, remoteId: undefined }]) };
    expect(
      (await resolveFileIdentity(vfs, 'app-a', { kind: 'node', id: 'node-a' })).runtimeId,
    ).toBeUndefined();
    vfs.listTree.mockResolvedValue([page]);
    expect(
      (await resolveFileIdentity(vfs, 'app-a', { kind: 'node', id: 'node-a', requireRemote: true }))
        .runtimeId,
    ).toBe('page-a');
  });
  it('uses metadata only, and preserves local-only adapters', async () => {
    const readFile = vi.fn();
    const vfs = {
      listTree: vi.fn().mockResolvedValue([{ ...page, remoteId: undefined }]),
      readFile,
      capabilities: { localRuntimeIdentity: true },
    } as unknown as VirtualFileSystemAdapter;
    expect(await resolveFileIdentity(vfs, 'app-a', { kind: 'node', id: 'node-a' })).toEqual({
      nodeId: 'node-a',
      remoteId: undefined,
      runtimeId: 'node-a',
      fileType: 'page',
    });
    await expect(
      resolveFileIdentity(vfs, 'app-a', { kind: 'node', id: 'node-a', requireRemote: true }),
    ).rejects.toThrow('尚未同步');
    expect(readFile).not.toHaveBeenCalled();
    await expect(
      resolveFileIdentity(vfs, 'app-a', { kind: 'node', id: 'missing' }),
    ).rejects.toThrow('不存在');
  });
});
