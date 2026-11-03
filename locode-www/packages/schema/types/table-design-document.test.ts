import { describe, expect, it } from 'vitest';
import {
  createEmptyTableDesignContent,
  DEFAULT_TABLE_DESIGN_GROUP_ID,
} from './table-design-document';
import { collectTableDesignStructureIssues } from './table-design-structure';

describe('new table design documents', () => {
  it.each([{ resources: [] }, { resources: [{ resourceId: 'database', resourceName: '数据库' }] }])(
    'starts empty with a real default group and resources $resources',
    ({ resources }) => {
      const content = createEmptyTableDesignContent({
        id: 'design',
        name: '表结构',
        defaultGroupName: '默认分组',
        resources,
      });
      expect(collectTableDesignStructureIssues(content)).toEqual([]);
      expect(content.resources).toEqual(resources);
      expect(content.tables).toEqual([]);
      expect(content.graph.tables).toEqual([]);
      expect(content.graph.relations).toEqual([]);
      expect(content.graph.groups).toEqual([
        { id: DEFAULT_TABLE_DESIGN_GROUP_ID, name: '默认分组', order: 10 },
      ]);
    },
  );
});
