import type { PageSchema } from './page';
import type { SchemaNode } from './node';

export const DEFAULT_PAGE_ROOT_CONTAINER_ID = 'root-container';

export function createPageRootContainer(children: SchemaNode[] = []): SchemaNode {
  return {
    id: DEFAULT_PAGE_ROOT_CONTAINER_ID,
    component: 'Container',
    props: {
      style: {
        minHeight: '100%',
      },
    },
    children,
  };
}

export function createRootContainerPageSchema(options: {
  id?: string | undefined;
  name?: string | undefined;
  children?: SchemaNode[] | undefined;
} = {}): PageSchema {
  return {
    ...(options.id ? { id: options.id } : {}),
    ...(options.name ? { name: options.name } : {}),
    body: [createPageRootContainer(options.children ?? [])],
  };
}
