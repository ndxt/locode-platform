import { describe, expect, it, vi } from 'vitest';
import type { NavigateFunction } from 'react-router-dom';
import {
  buildRuntimePageSearch,
  createApplicationRuntimeRouterAdapter,
  resolveRuntimeNavigateTarget,
} from './runtime-router';

function createLocation(search = '?pageId=list&id=legacy&token=t&unit=u') {
  return {
    pathname: '/applications/',
    search,
    hash: '#section',
  };
}

describe('runtime-router', () => {
  it('builds application page search params and removes legacy auth keys', () => {
    expect(
      buildRuntimePageSearch(
        '?pageId=list&fileId=old&id=legacy&token=t&unit=u',
        'app-1',
        'detail',
        {
          rowId: 7,
          empty: null,
        },
      ),
    ).toBe('?pageId=detail&rowId=7&applicationId=app-1');
  });

  it('resolves object page targets to the applications runtime route query shape', () => {
    expect(
      resolveRuntimeNavigateTarget(
        {
          pageId: 'detail',
          query: {
            id: '{{state.id}}',
          },
        },
        createLocation('?applicationId=app-1&pageId=list&keep=1'),
        'app-1',
      ),
    ).toEqual({
      pathname: '/applications/',
      search: '?applicationId=app-1&pageId=detail&keep=1&id=%7B%7Bstate.id%7D%7D',
      hash: '#section',
    });
  });

  it('adapter routes push, replace, back, and setQuery through react-router navigate', () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    const router = createApplicationRuntimeRouterAdapter({
      location: createLocation('?applicationId=app-1&pageId=list&status=open'),
      navigate,
      applicationId: 'app-1',
    });

    router.push?.({ pageId: 'detail', query: { id: 7 } });
    router.replace?.('/applications/?pageId=list');
    router.setQuery?.({ status: 'closed', pageNo: 2 });
    router.back?.();

    expect(navigate).toHaveBeenNthCalledWith(1, {
      pathname: '/applications/',
      search: '?applicationId=app-1&pageId=detail&status=open&id=7',
      hash: '#section',
    });
    expect(navigate).toHaveBeenNthCalledWith(2, '/applications/?pageId=list', { replace: true });
    expect(navigate).toHaveBeenNthCalledWith(3, {
      pathname: '/applications/',
      search: '?applicationId=app-1&pageId=list&status=closed&pageNo=2',
      hash: '#section',
    });
    expect(navigate).toHaveBeenNthCalledWith(4, -1);
  });
});
