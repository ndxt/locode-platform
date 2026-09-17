import { StrictMode, type PropsWithChildren } from 'react';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePagePublication } from './usePagePublication';
import {
  PagePublicationApi,
  type PagePublicationStatus,
  type PublicationVfs,
} from '../../../locode-shell/src/locode/page-publication';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function fixture() {
  const row: PagePublicationStatus = {
    pageId: 'remote',
    pageName: '业务助手',
    fileType: 'page',
    status: 'unpublished',
    hasPublishedVersion: false,
    draftDigest: 'd1',
    publishedDigest: null,
    contentRevision: '1',
    publishTime: null,
  };
  const list = vi
    .spyOn(PagePublicationApi.prototype, 'list')
    .mockImplementation(async () => [{ ...row }]);
  const publish = vi.spyOn(PagePublicationApi.prototype, 'publish').mockResolvedValue();
  const options = {
    enabled: true,
    applicationId: 'app',
    projectId: 'project',
    activeFileId: 'local',
    vfs: {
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

describe('usePagePublication', () => {
  it('loads local targets on query failure and can still save and preview without publishing', async () => {
    const { options, list, publish } = fixture();
    list.mockRejectedValue(new Error('后台不可用'));
    const { result } = renderHook(() => usePagePublication(options));
    await waitFor(() => expect(result.current.targets).toHaveLength(1));
    expect(result.current.error).toBe('后台不可用');
    expect(result.current.targets[0]?.status).toBeUndefined();
    await act(async () => {
      await result.current.saveDraft(result.current.targets[0]!);
    });
    expect(options.saveFile).toHaveBeenCalledWith('local');
    await act(async () => {
      expect(await result.current.preparePreview(result.current.targets[0]!)).toMatchObject({
        pageId: 'remote',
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
    const { result } = renderHook(() => usePagePublication(options), { wrapper });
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
