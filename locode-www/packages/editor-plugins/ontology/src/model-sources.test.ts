import { expect, it, vi } from 'vitest';
import { loadModelSources } from './model-sources';
import type { PluginContext, PluginFSTreeNode } from '@shenbi/editor-plugin-api';

const scope = { topUnit: 't', applicationId: 'app', moduleId: 'm' };
const root = { scope, policies: [{ id: 'shared', object: 'order' }] };
const group = { scope, 'x-ontology-group': 'sales', policies: [{ id: 'owner', object: 'order' }] };
function fixture() {
  const nodes: PluginFSTreeNode[] = [
    {
      id: 'root',
      type: 'file',
      fileType: 'ontology',
      path: '/root',
      name: 'Root',
      remoteContentRevision: '1',
      remoteModuleId: 'm',
    },
    {
      id: 'group',
      type: 'file',
      fileType: 'ontology',
      path: '/sales',
      name: '销售模型',
      remoteContentRevision: '2',
      remoteModuleId: 'm',
    },
    {
      id: 'other',
      type: 'file',
      fileType: 'ontology',
      path: '/other',
      name: '其他模块',
      remoteContentRevision: '3',
      remoteModuleId: 'other',
    },
    { id: 'api', type: 'file', fileType: 'api', path: '/api', name: '接口' },
  ];
  const data: Record<string, unknown> = {
    root,
    group,
    other: { ...group, scope: { ...scope, moduleId: 'other' } },
  };
  const context = {
    backend: { topUnit: 't', applicationId: 'app', request: vi.fn() },
    filesystem: {
      listTree: vi.fn(async () => nodes),
      readFile: vi.fn(async (id: string) => data[id]),
    },
  } as unknown as PluginContext;
  return { data, nodes, context };
}
it('reuses the authorized VFS index and saved contents, overlaying only the active document', async () => {
  const { context } = fixture();
  const working = { ...root, displayName: '未保存名称' };
  const sources = await loadModelSources(context, 'root', working);
  expect(sources.find((source) => source.fileId === 'root')?.definition).toBe(working);
  expect(sources.find((source) => source.fileId === 'group')?.group).toBe('sales');
  expect(sources.some((source) => source.fileId === 'other')).toBe(false);
  expect(context.filesystem?.readFile).not.toHaveBeenCalledWith('root');
  expect(context.filesystem?.readFile).not.toHaveBeenCalledWith('api');
  expect(context.backend?.request).not.toHaveBeenCalled();
  expect(group.policies[0]).not.toHaveProperty('group');
});
it('keeps scope-less group fragments in their native module and skips known other modules', async () => {
  const { context, nodes, data } = fixture();
  nodes.forEach((node) => {
    if (node.fileType === 'ontology') node.remoteModuleId = node.id === 'other' ? 'other' : 'm';
  });
  const fragment = { 'x-ontology-group': 'sales', policies: group.policies };
  data.group = fragment;
  const sources = await loadModelSources(context, 'root', root);
  expect(sources.find((source) => source.fileId === 'group')?.definition).toBe(fragment);
  expect(context.filesystem?.readFile).not.toHaveBeenCalledWith('other');
  const activeGroup = await loadModelSources(context, 'group', fragment);
  expect(activeGroup.map((source) => source.fileId).sort()).toEqual(['group', 'root']);
  expect(fragment).not.toHaveProperty('scope');
  expect(context.backend?.request).not.toHaveBeenCalled();
});
it('does not silently drop a scope-less group whose native ownership has not synchronized', async () => {
  const { context, data, nodes } = fixture();
  delete nodes.find((node) => node.id === 'group')!.remoteModuleId;
  data.group = { 'x-ontology-group': 'sales', policies: group.policies };
  await expect(loadModelSources(context, 'root', root)).rejects.toThrow('原生模块归属');
});
it('rejects a partial unreadable module source instead of returning a clean partial report', async () => {
  const { context } = fixture();
  vi.mocked(context.filesystem!.readFile).mockRejectedValueOnce(new Error('not loaded'));
  await expect(loadModelSources(context, 'root', root)).rejects.toThrow('not loaded');
  await expect(loadModelSources(undefined, 'root', root)).resolves.toHaveLength(1);
});
it('uses native module identity and preserves conflicting or missing body scope as auxiliary JSON', async () => {
  const { context, data } = fixture();
  data.group = { ...group, scope: { applicationId: 'other', moduleId: 'other', topUnit: 'other' } };
  const current = { ...root, scope: { moduleId: 'untrusted' } };
  const sources = await loadModelSources(context, 'root', current);
  expect(sources.map((source) => source.fileId).sort()).toEqual(['group', 'root']);
  expect(sources.find((source) => source.fileId === 'group')?.definition).toBe(data.group);
  expect(sources.find((source) => source.fileId === 'root')?.definition).toBe(current);
});
it('detects a known content revision change without issuing another manifest request', async () => {
  const { context, nodes } = fixture();
  vi.mocked(context.filesystem!.listTree!)
    .mockResolvedValueOnce(nodes)
    .mockResolvedValueOnce(
      nodes.map((node) => (node.id === 'group' ? { ...node, remoteContentRevision: '4' } : node)),
    );
  await expect(loadModelSources(context, 'root', root)).rejects.toThrow('模块文件已变化');
  expect(context.backend?.request).not.toHaveBeenCalled();
});
it('allows cache hydration to change availability without changing the saved source identity', async () => {
  const { context, nodes } = fixture();
  vi.mocked(context.filesystem!.listTree!)
    .mockResolvedValueOnce(
      nodes.map((node) => ({
        ...node,
        syncStatus: 'metadata-only',
        localRevision: 1,
        contentCached: false,
      })),
    )
    .mockResolvedValueOnce(
      nodes.map((node) => ({
        ...node,
        syncStatus: 'clean',
        localRevision: 2,
        contentCached: true,
      })),
    );
  await expect(loadModelSources(context, 'root', root)).resolves.toHaveLength(2);
});
