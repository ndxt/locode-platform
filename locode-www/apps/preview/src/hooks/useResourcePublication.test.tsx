import { StrictMode, type PropsWithChildren } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useResourcePublication } from './useResourcePublication';
import {
  ResourcePublicationApi,
  needsResourcePublication,
  type ResourcePublicationStatus,
  type PublicationVfs,
} from '../../../locode-shell/src/locode/resource-publication';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fixture() {
  const row: ResourcePublicationStatus = {
    resourceId: 'remote',
    name: '业务助手',
    fileType: 'page',
    status: 'unpublished',
    hasPublishedVersion: false,
    draftDigest: 'd1',
    publishedDigest: null,
    contentRevision: '1',
    publishTime: null,
  };
  const list = vi
    .spyOn(ResourcePublicationApi.prototype, 'list')
    .mockImplementation(async () => [{ ...row }]);
  const publish = vi.spyOn(ResourcePublicationApi.prototype, 'publish').mockResolvedValue();
  const options = {
    enabled: true,
    applicationId: 'app',
    projectId: 'project',
    activeFileId: 'local',
    vfs: {
      captureProjectGeneration: () => '9007199254740993',
      listTree: async () => [
        { id: 'local', remoteId: 'remote', name: '业务助手', type: 'file', fileType: 'page' },
      ],
      getFileSyncState: async () => ({
        status: 'clean',
        remoteId: 'remote',
        remoteContentRevision: '1',
        localRevision: 1,
      }),
      flushPendingChanges: vi.fn(async () => {}),
    } as unknown as PublicationVfs,
    getDirtyFileIds: () => new Set<string>(),
    saveFile: vi.fn(async () => {}),
  };
  return { options, list, publish, row };
}

describe('useResourcePublication', () => {
  it('refreshes directory changes without reporting a draft update or inventing a missing remote status', async () => {
    const { options, list, row } = fixture();
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishedDigest = row.draftDigest;
    options.vfs.getFileSyncState = async () => ({
      fileId: 'local',
      status: 'pending',
      pendingChange: 'metadata',
      remoteId: 'remote',
      localRevision: 2,
      updatedAt: 0,
    });
    const { result } = renderHook(() => useResourcePublication(options));
    await waitFor(() => expect(result.current.targets).toHaveLength(1));
    expect(result.current.targets[0]?.status?.status).toBe('published');
    expect(needsResourcePublication(result.current.targets[0]!, new Set())).toBe(false);
    list.mockResolvedValue([]);
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.targets[0]?.status).toBeUndefined();
    expect(needsResourcePublication(result.current.targets[0]!, new Set())).toBe(false);
  });

  it('marks only the failed resource family unknown and can still publish the other family', async () => {
    const { options, list, publish, row } = fixture();
    const tree = options.vfs.listTree;
    options.vfs.listTree = async (projectId) => [
      ...(await tree(projectId)),
      {
        id: 'local-api',
        remoteId: 'remote-api',
        name: '接口',
        type: 'file',
        fileType: 'api',
        path: '/test.api.json',
        parentId: null,
        createdAt: 0,
        updatedAt: 0,
      },
    ];
    list.mockImplementation(async function (this: ResourcePublicationApi) {
      this.queryErrors = { api: '接口状态不可用' };
      return [{ ...row }];
    });
    const { result } = renderHook(() => useResourcePublication(options));
    await waitFor(() => expect(result.current.targets).toHaveLength(2));
    expect(
      result.current.targets.find((target) => target.fileType === 'api')?.status,
    ).toBeUndefined();
    expect(result.current.error).toBe('接口状态不可用');
    await act(async () => {
      await result.current.publish(result.current.targets);
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith(
      'remote',
      'd1',
      '9007199254740993',
      expect.any(AbortSignal),
      'page',
    );
  });

  it('loads local targets on query failure and can still save and preview without publishing', async () => {
    const { options, list, publish } = fixture();
    list.mockRejectedValue(new Error('后台不可用'));
    const { result } = renderHook(() => useResourcePublication(options));
    await waitFor(() => expect(result.current.targets).toHaveLength(1));
    expect(result.current.error).toBe('后台不可用');
    expect(result.current.targets[0]?.status).toBeUndefined();
    await act(async () => {
      await result.current.saveDraft(result.current.targets[0]!);
    });
    expect(options.saveFile).toHaveBeenCalledWith('local');
    await act(async () => {
      expect(await result.current.preparePreview(result.current.targets[0]!)).toMatchObject({
        resourceId: 'remote',
      });
    });
    await act(async () => {
      expect(await result.current.publish(result.current.targets)).toEqual([]);
    });
    expect(publish).not.toHaveBeenCalled();
  });

  it('prevents duplicate clicks, refreshes status, and works under StrictMode', async () => {
    const { options, publish, row, list } = fixture();
    let finish!: () => void;
    publish.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const wrapper = ({ children }: PropsWithChildren) => <StrictMode>{children}</StrictMode>;
    const { result } = renderHook(() => useResourcePublication(options), { wrapper });
    await waitFor(() => expect(result.current.targets).toHaveLength(1));
    let first!: Promise<unknown>;
    act(() => {
      first = result.current.publish(result.current.targets);
    });
    await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    await act(async () => {
      expect(await result.current.publish(result.current.targets)).toEqual([]);
    });
    row.status = 'published';
    row.hasPublishedVersion = true;
    row.publishedDigest = 'd1';
    await act(async () => {
      finish();
      await first;
    });
    expect(result.current.targets[0]?.status?.status).toBe('published');
    list.mockRejectedValue(new Error('网络异常'));
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(result.current.error).toBe('网络异常'));
    expect(result.current.targets[0]?.status).toBeUndefined();
  });
});
