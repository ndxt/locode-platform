import { describe, expect, it } from 'vitest';
import { applyApiWorkspacePaths } from './api-workspace-paths';
import {
  buildApiGrantRows,
  buildBusinessGrantRows,
  toggleResourceRoleGrant,
} from '../grant/grant-matrix-utils';
import type { PermissionApiResource, PermissionMenuItem } from '../../types';

const api = (id: string, moduleId = 'business'): PermissionApiResource => ({
  id,
  moduleId,
  group: moduleId,
  name: id,
  method: 'GET',
  path: `/${id}`,
  permission: id,
  description: '',
});
const snapshot = {
  fileTree: {
    nodes: [
      { id: 'orders', type: 'directory', name: '订单' },
      { id: 'query', type: 'directory', name: '查询', parentId: 'orders' },
      { id: 'empty', type: 'directory', name: '空目录' },
      { id: 'pages', type: 'directory', name: '页面目录' },
      {
        id: 'page',
        type: 'file',
        fileType: 'page',
        remoteId: 'page-1',
        name: '页面',
        parentId: 'pages',
      },
      {
        id: 'local-api-node',
        type: 'file',
        fileType: 'api',
        remoteId: 'query-api',
        name: '查询订单',
        parentId: 'query',
      },
      { id: 'root-api-node', type: 'file', fileType: 'api', remoteId: 'root-api', name: '根接口' },
    ],
  },
};

describe('workspace API permission paths', () => {
  it('joins by remote API identity, keeps hierarchy, and hides directories without APIs', () => {
    const resources = applyApiWorkspacePaths([api('query-api'), api('root-api')], snapshot);
    expect(resources[0]).toMatchObject({
      id: 'query-api',
      moduleId: 'business',
      group: '订单/查询',
    });
    const rows = buildApiGrantRows(resources);
    expect(rows.map((row) => [row.label, row.depth])).toEqual([
      ['订单', 0],
      ['查询', 1],
      ['query-api', 2],
      ['root-api', 0],
    ]);
    expect(rows[0]?.targetIds).toEqual(['query-api']);
    expect(rows[2]?.ancestorIds).toEqual(['api-group:订单', 'api-group:订单/查询']);
  });

  it('preserves published APIs without workspace files in the complete grant inventory', () => {
    const resources = applyApiWorkspacePaths([api('published-only')], snapshot);
    expect(resources).toEqual([{ ...api('published-only'), group: '无活动文件的接口' }]);
  });

  it('moving a file changes only the directory projection, not module or grant identities', () => {
    const moved = {
      fileTree: {
        nodes: snapshot.fileTree.nodes.map((node) =>
          node.remoteId === 'query-api' ? { ...node, parentId: 'orders' } : node,
        ),
      },
    };
    expect(applyApiWorkspacePaths([api('query-api')], moved)[0]).toEqual({
      ...api('query-api'),
      group: '订单',
    });
  });

  it('rejects incomplete or cyclic manifests instead of treating them as an empty API list', () => {
    expect(() => applyApiWorkspacePaths([api('query-api')], {})).toThrow('完整加载');
    const cyclic = {
      fileTree: {
        nodes: snapshot.fileTree.nodes.map((node) =>
          node.id === 'orders' ? { ...node, parentId: 'query' } : node,
        ),
      },
    };
    expect(() => applyApiWorkspacePaths([api('query-api')], cyclic)).toThrow('目录结构无效');
  });
});

describe('business permission expansion', () => {
  const business = {
    id: 'business',
    name: '订单业务',
    visible: true,
    children: [{ id: 'child', name: '子业务', visible: false }],
  } as PermissionMenuItem;
  const apis = [api('business'), api('child-api', 'child')];

  it('shows non-menu businesses with APIs but excludes them from cascading menu grants', () => {
    const rows = buildBusinessGrantRows([business], apis, new Set());
    expect(rows.map((row) => [row.id, row.apiCount])).toEqual([
      ['business', 1],
      ['child', 1],
    ]);
    expect(rows[0]?.targetIds).toEqual(['business']);
    expect(rows[1]?.grantDisabled).toBe(true);
    const grants = toggleResourceRoleGrant(
      new Map([['child', new Set(['reader'])]]),
      rows[0]!.targetIds,
      'reader',
    );
    const revoked = toggleResourceRoleGrant(grants, rows[0]!.targetIds, 'reader');
    expect(revoked.get('child')?.has('reader')).toBe(true);
    expect(revoked.has('business')).toBe(false);
  });

  it('hides non-menu businesses without direct APIs while retaining eligible descendants', () => {
    const tree = [
      {
        ...business,
        id: 'hidden-parent',
        visible: false,
        children: [
          { ...business, id: 'visible-empty', children: [] },
          { ...business, id: 'hidden-empty', visible: false, children: [] },
          { ...business, id: 'api-module', visible: false, children: [] },
        ],
      },
    ];
    const rows = buildBusinessGrantRows(
      tree,
      [api('only-api', 'api-module')],
      new Set(['api-module']),
    );
    expect(rows.map((row) => [row.id, row.depth])).toEqual([
      ['visible-empty', 0],
      ['api-module', 0],
      ['only-api', 1],
    ]);
    expect(rows[0]?.grantDisabled).toBe(false);
    expect(rows[1]?.grantDisabled).toBe(true);
    expect(rows[2]?.grantDisabled).not.toBe(true);
    expect(
      buildBusinessGrantRows([{ ...business, visible: false, children: [] }], [], new Set()),
    ).toEqual([]);
  });

  it('expands APIs independently of child businesses and keeps M/A IDs separate', () => {
    const rows = buildBusinessGrantRows([business], apis, new Set(['business']));
    expect(rows.map((row) => [row.kind, row.id, row.depth])).toEqual([
      ['menu', 'business', 0],
      ['api', 'business', 1],
      ['menu', 'child', 1],
    ]);
    const modules = toggleResourceRoleGrant(new Map(), rows[0]!.targetIds, 'reader');
    const interfaces = new Map<string, Set<string>>();
    expect(modules.get('business')?.has('reader')).toBe(true);
    expect(interfaces.size).toBe(0);
  });
});
