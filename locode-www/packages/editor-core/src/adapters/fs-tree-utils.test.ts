import { describe, expect, it } from 'vitest';
import { buildFSTree } from './fs-tree-utils';
import type { FSNodeMetadata } from './file-storage';

describe('buildFSTree', () => {
  it('preserves api swagger metadata on tree nodes', () => {
    const nodes: FSNodeMetadata[] = [
      {
        id: 'api-1',
        name: '保存接口',
        type: 'file',
        fileType: 'api',
        parentId: null,
        path: '/保存接口.api.json',
        createdAt: 1,
        updatedAt: 1,
        hasSwaggerDoc: true,
      },
    ];

    const tree = buildFSTree(nodes);

    expect(tree[0]?.hasSwaggerDoc).toBe(true);
  });
});
