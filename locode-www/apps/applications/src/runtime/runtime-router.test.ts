import { describe, expect, it, vi } from 'vitest';
import type { NavigateFunction } from 'react-router-dom';
import {
  buildRuntimeDraftPreviewSearch,
  buildRuntimePageSearch,
  createApplicationRuntimeRouterAdapter,
  isRuntimeDraftPreviewSearch,
  resolveRuntimeNavigateTarget,
  readRuntimePageQuery,
} from './runtime-router';

function createLocation(search: string) {
  return {
    pathname: '/app-1/app',
    search,
    hash: '#section',
  };
}

describe('runtime-router', () => {
  it('builds page business search params and removes legacy route/auth keys', () => {
    expect(
      buildRuntimePageSearch('?pageId=list&fileId=old&id=legacy&token=t&unit=u', {
        rowId: 7,
        empty: null,
      }),
    ).toBe('?rowId=7');
  });

  it('recognizes and preserves the internal draft-preview marker across page navigation', () => {
    const previewSearch = buildRuntimeDraftPreviewSearch(true);

    expect(isRuntimeDraftPreviewSearch(previewSearch)).toBe(true);
    expect(
      buildRuntimePageSearch(`${previewSearch}&pageId=list`, {
        rowId: 7,
        __locodePreview: 'definition',
      }),
    ).toBe('?__locodePreview=draft&rowId=7');
    expect(buildRuntimePageSearch('', { __locodePreview: 'draft' })).toBe('');
  });

  it('resolves object page targets to the standard applications runtime route shape', () => {
    expect(
      resolveRuntimeNavigateTarget(
        {
          pageId: 'detail',
          params: {
            status: 'from-params',
            stale: 'remove-me',
          },
          query: {
            id: '{{state.id}}',
            stale: null,
            status: 'from-query',
          },
        },
        createLocation('?applicationId=app-1&pageId=list&keep=1'),
        'app-1',
      ),
    ).toEqual({
      pathname: '/app-1/page/detail',
      search: '?keep=1&status=from-query&id=%7B%7Bstate.id%7D%7D',
      hash: '#section',
    });
  });

  it('keeps the application path and standalone view when navigating from a direct page', () => {
    expect(
      resolveRuntimeNavigateTarget(
        { pageId: 'detail', query: { requestId: 'LV-1' } },
        {
          pathname: '/app-1/page/list',
          search: '?view=standalone&__locodePreview=draft',
          hash: '',
        },
      ),
    ).toEqual({
      pathname: '/app-1/page/detail',
      search: '?view=standalone&__locodePreview=draft&requestId=LV-1',
      hash: '',
    });
  });

  it('keeps the mounted standalone draft when its initialization writes the same filters', () => {
    const navigate = vi.fn();
    const router = createApplicationRuntimeRouterAdapter({
      location: createLocation(
        '?view=standalone&__locodePreview=draft&keyword=a%20b&dateStart=&pageNo=1',
      ),
      navigate,
    });
    router.setQuery?.({ pageNo: 1, keyword: 'a b', dateStart: '', missing: null });
    expect(navigate).not.toHaveBeenCalled();
    router.setQuery?.({ pageNo: 2 });
    expect(navigate).toHaveBeenCalledExactlyOnceWith(
      {
        pathname: '/app-1/app',
        search: '?view=standalone&__locodePreview=draft&keyword=a+b&dateStart=&pageNo=2',
        hash: '#section',
      },
      {
        state: {
          __locodePageQuery: {
            initial: 'dateStart=&keyword=a+b&pageNo=1',
            current: 'dateStart=&keyword=a+b&pageNo=2',
          },
        },
      },
    );
  });

  it('adapter routes push, replace, back, and setQuery through react-router navigate', () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    const onBackResult = vi.fn();
    const router = createApplicationRuntimeRouterAdapter({
      location: createLocation('?status=open'),
      navigate,
      applicationId: 'app-1',
      onBackResult,
    });

    router.push?.({ pageId: 'detail', query: { id: 7 } });
    router.replace?.('/app-1/page/list');
    router.setQuery?.({ status: 'closed', pageNo: 2 });
    router.back?.();
    router.back?.({ changed: true, primaryKey: 'u1' });

    expect(navigate).toHaveBeenNthCalledWith(1, {
      pathname: '/app-1/page/detail',
      search: '?status=open&id=7',
      hash: '#section',
    });
    expect(navigate).toHaveBeenNthCalledWith(2, '/app-1/page/list', { replace: true });
    expect(navigate).toHaveBeenNthCalledWith(
      3,
      {
        pathname: '/app-1/app',
        search: '?status=closed&pageNo=2',
        hash: '#section',
      },
      {
        state: { __locodePageQuery: { initial: 'status=open', current: 'pageNo=2&status=closed' } },
      },
    );
    expect(navigate).toHaveBeenNthCalledWith(4, -1);
    expect(navigate).toHaveBeenNthCalledWith(5, -1);
    expect(onBackResult).toHaveBeenCalledTimes(1);
    expect(onBackResult).toHaveBeenCalledWith({ changed: true, primaryKey: 'u1' });
  });
});

it('keeps business ids while excluding runtime markers from every workspace instance', () => {
  expect(
    readRuntimePageQuery(
      '?id=contract-a&filter=open&view=standalone&__locodePreview=draft&token=secret&unit=tenant&applicationId=app',
    ),
  ).toEqual({ id: 'contract-a', filter: 'open' });
});
