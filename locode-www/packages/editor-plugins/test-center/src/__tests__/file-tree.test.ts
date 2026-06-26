import { describe, expect, it } from 'vitest';
import {
  buildCaseStats,
  flattenTestTargetTree,
  loadTestTargetTree,
  normalizeTestTargetFiles,
  normalizeTestTargetTree,
} from '../file-tree';
import type { TestCaseDraft } from '../types';

describe('test target file tree', () => {
  it('filters VFS nodes to page, mobile and api files', () => {
    const targets = normalizeTestTargetFiles([
      { id: 'dir', type: 'directory', name: 'folder' },
      {
        id: 'page',
        type: 'file',
        name: 'index.page.json',
        fileType: 'page',
        path: '/index.page.json',
      },
      { id: 'mobile', type: 'file', name: 'm.mobile.json', path: '/m.mobile.json' },
      { id: 'api', type: 'file', name: 'save.api.json', fileType: 'api', path: '/save.api.json' },
      { id: 'flow', type: 'file', name: 'x.flow.json', fileType: 'flow' },
    ]);

    expect(targets.map((item) => item.id).sort()).toEqual(['api', 'mobile', 'page']);
  });

  it('normalizes test target tree while preserving directories with matching children', () => {
    const tree = normalizeTestTargetTree([
      {
        id: 'dir',
        type: 'directory',
        name: '空白证管理',
        path: '/空白证管理',
        children: [
          {
            id: 'page',
            type: 'file',
            name: '查询.page.json',
            fileType: 'page',
            path: '/空白证管理/查询.page.json',
          },
          {
            id: 'api',
            type: 'file',
            name: '查询.api.json',
            fileType: 'api',
            path: '/空白证管理/查询.api.json',
          },
          {
            id: 'flow',
            type: 'file',
            name: '流程.flow.json',
            fileType: 'flow',
            path: '/空白证管理/流程.flow.json',
          },
        ],
      },
      {
        id: 'flow-dir',
        type: 'directory',
        name: '只有流程',
        children: [{ id: 'flow-2', type: 'file', name: '审批.flow.json', fileType: 'flow' }],
      },
    ]);

    expect(tree).toHaveLength(1);
    expect(tree[0]?.name).toBe('空白证管理');
    expect(tree[0]?.children?.map((item) => item.id)).toEqual(['page', 'api']);
    expect(
      flattenTestTargetTree(tree)
        .map((item) => item.id)
        .sort(),
    ).toEqual(['api', 'page']);
  });

  it('loads target tree from plugin filesystem and filters recycle bin nodes', async () => {
    const result = await loadTestTargetTree({
      filesystem: {
        listTree: async () => [
          {
            id: 'dir',
            type: 'directory',
            name: '空白证管理',
            path: '/空白证管理',
            children: [
              {
                id: 'page',
                type: 'file',
                name: '查询.page.json',
                fileType: 'page',
                path: '/空白证管理/查询.page.json',
              },
            ],
          },
          {
            id: '__locode_recycle_bin__',
            type: 'directory',
            name: '回收站',
            path: '/__recycle_bin__',
            children: [
              {
                id: 'deleted-page',
                type: 'file',
                name: '已删.page.json',
                fileType: 'page',
                path: '/__recycle_bin__/已删.page.json',
              },
            ],
          },
        ],
        createFile: async () => 'created',
        readFile: async () => ({}),
        writeFile: async () => undefined,
        deleteFile: async () => undefined,
      },
    });

    expect(result.tree).toHaveLength(1);
    expect(result.tree[0]?.name).toBe('空白证管理');
    expect(result.targets.map((item) => item.id)).toEqual(['page']);
  });

  it('builds case pass totals and latest run status by target', () => {
    const cases = [
      { caseId: 'api-passed', targetFileId: 'api', enabled: true, lastRun: { status: 'passed' } },
      { caseId: 'api-failed', targetFileId: 'api', enabled: false, lastRun: { status: 'failed' } },
      { caseId: 'api-pending', targetFileId: 'api', enabled: true },
      { targetFileId: 'page', enabled: true },
    ] as TestCaseDraft[];

    expect(buildCaseStats(cases)).toMatchObject({
      api: {
        total: 3,
        enabled: 2,
        passed: 1,
        failed: 1,
        skipped: 0,
        notRun: 1,
        lastStatus: 'failed',
      },
      page: { total: 1, enabled: 1, passed: 0, failed: 0, skipped: 0, notRun: 1 },
    });
  });

  it('uses session run results before persisted lastRun when building stats', () => {
    const cases = [
      { caseId: 'case-1', targetFileId: 'api', enabled: true, lastRun: { status: 'failed' } },
    ] as TestCaseDraft[];

    expect(
      buildCaseStats(cases, {
        'case-1': {
          status: 'passed',
          duration: 1,
          logs: [],
          requestLogs: [],
          assertionResults: [],
        },
      }),
    ).toMatchObject({
      api: { total: 1, enabled: 1, passed: 1, failed: 0, notRun: 0, lastStatus: 'passed' },
    });
  });
});
