import { expect, it, vi } from 'vitest';
import { loadModelSources } from './model-sources';
import type { PluginContext } from '@shenbi/editor-plugin-api';
const scope = { topUnit: 't', applicationId: 'app', moduleId: 'm' };
const root = { scope, policies: [{ id: 'shared', object: 'order' }] };
const group = { scope, 'x-ontology-group': 'sales', policies: [{ id: 'owner', object: 'order' }] };
function backendFixture() {
  const data: Record<string, unknown> = {
    '/app/ontology/draft/revisions/app/m': { '': 1, sales: 2 },
    '/app/workspace/app/snapshot': {
      revision: 'r1',
      fileTree: {
        nodes: [
          { id: 'root', remoteId: 'r', fileType: 'ontology' },
          { id: 'group', name: '销售模型', remoteId: 'g', fileType: 'ontology' },
        ],
      },
    },
    '/app/document/r': root,
    '/app/document/g': group,
  };
  const context = {
    backend: {
      topUnit: 't',
      applicationId: 'app',
      request: vi.fn(async (path: string) => data[path]),
    },
  } as unknown as PluginContext;
  return { data, context };
}
it('reads all module sources and uses the working document only for the current file', async () => {
  const { context } = backendFixture();
  const working = { ...root, displayName: '未保存名称' };
  const sources = await loadModelSources(context, 'root', working);
  expect(sources.find((source) => source.fileId === 'root')?.definition).toBe(working);
  expect(sources.find((source) => source.fileId === 'group')?.group).toBe('sales');
  expect(group.policies[0]).not.toHaveProperty('group');
});
it('refuses incomplete module indexes and unavailable scoped offline reads', async () => {
  const { context, data } = backendFixture();
  data['/app/workspace/app/snapshot'] = {
    revision: 'r1',
    fileTree: { nodes: [{ id: 'root', remoteId: 'r', fileType: 'ontology' }] },
  };
  await expect(loadModelSources(context, 'root', root)).rejects.toThrow('全部分组');
  await expect(loadModelSources(undefined, 'root', root)).rejects.toThrow('完整模块');
});
