import { describe, expect, it, vi } from 'vitest';
import type { NavigateFunction } from 'react-router-dom';
import {
  buildRuntimeDraftPreviewSearch,
  buildRuntimePagePath,
  buildRuntimePageSearch,
  createApplicationRuntimeRouterAdapter,
  isRuntimeDraftPreviewSearch,
  resolveRuntimeNavigateTarget,
  readRuntimePageQuery,
} from './runtime-router';

function createLocation(search = '?pageId=list&id=legacy&token=t&unit=u') {
  return {
    pathname: '/applications/',
    search,
    hash: '#section',
  };
}

describe('runtime-router', () => {
  it('builds the standard application runtime page path', () => {
    expect(buildRuntimePagePath('app-1', 'detail')).toBe('/app/app-1/page/detail');
    expect(buildRuntimePagePath(undefined, 'detail')).toBe('/page/detail');
  });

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
      pathname: '/app/app-1/page/detail',
      search: '?keep=1&status=from-query&id=%7B%7Bstate.id%7D%7D',
      hash: '#section',
    });
  });

  it('keeps the application query when navigating between direct page routes', () => {
    expect(
      resolveRuntimeNavigateTarget(
        { pageId: 'detail', query: { requestId: 'LV-1' } },
        {
          pathname: '/page/list',
          search: '?applicationId=app-1&__locodePreview=draft',
          hash: '',
        },
      ),
    ).toEqual({
      pathname: '/page/detail',
      search: '?__locodePreview=draft&applicationId=app-1&requestId=LV-1',
      hash: '',
    });
  });

  it('adapter routes push, replace, back, and setQuery through react-router navigate', () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    const onBackResult = vi.fn();
    const router = createApplicationRuntimeRouterAdapter({
      location: createLocation('?applicationId=app-1&pageId=list&status=open'),
      navigate,
      applicationId: 'app-1',
      onBackResult,
    });

    router.push?.({ pageId: 'detail', query: { id: 7 } });
    router.replace?.('/applications/?pageId=list');
    router.setQuery?.({ status: 'closed', pageNo: 2 });
    router.back?.();
    router.back?.({ changed: true, primaryKey: 'u1' });

    expect(navigate).toHaveBeenNthCalledWith(1, {
      pathname: '/app/app-1/page/detail',
      search: '?status=open&id=7',
      hash: '#section',
    });
    expect(navigate).toHaveBeenNthCalledWith(2, '/applications/?pageId=list', { replace: true });
    expect(navigate).toHaveBeenNthCalledWith(3, {
      pathname: '/applications/',
      search: '?applicationId=app-1&pageId=list&status=closed&pageNo=2',
      hash: '#section',
    });
    expect(navigate).toHaveBeenNthCalledWith(4, -1);
    expect(navigate).toHaveBeenNthCalledWith(5, -1);
    expect(onBackResult).toHaveBeenCalledTimes(1);
    expect(onBackResult).toHaveBeenCalledWith({ changed: true, primaryKey: 'u1' });
  });
});

it('keeps business ids while excluding runtime markers from every workspace instance', () => {
  expect(
    readRuntimePageQuery(
      '?id=contract-a&filter=open&__locodePreview=draft&__locodeShell=native&token=secret&unit=tenant&applicationId=app',
    ),
  ).toEqual({ id: 'contract-a', filter: 'open' });
  expect(readRuntimePageQuery('?id=legacy-app&contractCode=A', true)).toEqual({
    contractCode: 'A',
  });
});
