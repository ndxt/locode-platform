export const DEFAULT_TABLE_DESIGN_GROUP_ID = 'default';

export function createDefaultTableDesignGroups(name: string) {
  return [{ id: DEFAULT_TABLE_DESIGN_GROUP_ID, name, order: 10 }];
}

/** New design files start with a real group, but no table memberships or database writes. */
export function createEmptyTableDesignContent(options: {
  id: string;
  name: string;
  defaultGroupName: string;
  resources?: Array<{ resourceId: string; resourceName: string }>;
}) {
  return {
    type: 'database-er-module-table-design' as const,
    format: 'unified' as const,
    version: 2 as const,
    resources: options.resources ?? [],
    tables: [],
    graph: {
      id: options.id,
      name: options.name,
      tables: [],
      tableIds: [],
      relations: [],
      groups: createDefaultTableDesignGroups(options.defaultGroupName),
      viewport: { x: 0, y: 0, zoom: 1 },
    },
  };
}
