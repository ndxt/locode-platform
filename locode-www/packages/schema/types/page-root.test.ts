import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PAGE_ROOT_CONTAINER_ID,
  createPageRootContainer,
  createRootContainerPageSchema,
} from './page-root';

describe('page-root', () => {
  it('creates the standard page root container', () => {
    expect(createPageRootContainer()).toEqual({
      id: DEFAULT_PAGE_ROOT_CONTAINER_ID,
      component: 'Container',
      props: {
        style: {
          minHeight: '100%',
        },
      },
      children: [],
    });
  });

  it('creates a page schema with a single root container', () => {
    const child = { id: 'title', component: 'Typography.Title', children: 'Title' };

    expect(createRootContainerPageSchema({ id: 'page-1', name: 'Page 1', children: [child] }))
      .toEqual({
        id: 'page-1',
        name: 'Page 1',
        body: [
          {
            id: DEFAULT_PAGE_ROOT_CONTAINER_ID,
            component: 'Container',
            props: {
              style: {
                minHeight: '100%',
              },
            },
            children: [child],
          },
        ],
      });
  });
});
