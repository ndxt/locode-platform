export const DEFAULT_PAGE_ROOT_CONTAINER_ID = 'root-container';

export function createPageRootContainer(children = []) {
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

export function createRootContainerPageSchema(options = {}) {
    return {
        ...(options.id ? { id: options.id } : {}),
        ...(options.name ? { name: options.name } : {}),
        body: [createPageRootContainer(options.children ?? [])],
    };
}
