import { describe, expect, it } from 'vitest';
import { buildFSTree } from './fs-tree-utils';
import type { FSNodeMetadata } from './file-storage';

describe('buildFSTree', () => {
  it('preserves document types on root and nested tree nodes', () => {
    const tree = buildFSTree([
      {
        id: 'requirements',
        name: '需求',
        type: 'file',
        fileType: 'md',
        docType: 'requirement',
        remoteModuleId: 'native-requirements',
        parentId: null,
        path: '/需求.md',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'plans',
        name: '计划',
        type: 'directory',
        parentId: null,
        path: '/计划',
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: 'plan',
        name: '研发计划',
        type: 'file',
        fileType: 'md',
        docType: 'plan',
        remoteModuleId: '',
        parentId: 'plans',
        path: '/计划/研发计划.md',
        createdAt: 1,
        updatedAt: 1,
      },
    ]);

    expect(tree.find((node) => node.id === 'requirements')?.docType).toBe('requirement');
    expect(tree.find((node) => node.id === 'requirements')?.remoteModuleId).toBe(
      'native-requirements',
    );
    expect(tree.find((node) => node.id === 'plans')?.children?.[0]?.docType).toBe('plan');
    expect(tree.find((node) => node.id === 'plans')?.children?.[0]?.remoteModuleId).toBe('');
  });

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
