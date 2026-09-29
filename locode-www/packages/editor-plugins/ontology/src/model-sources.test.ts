import { expect, it, vi } from 'vitest';
import { diagnosticSource, loadModelSources } from './model-sources';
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
  const attribution = diagnosticSource(
    'policies[1].object',
    { policies: [...root.policies, ...group.policies] },
    sources,
  );
  expect(attribution?.source.name).toBe('销售模型');
  expect(attribution?.target).toBe('policies:0');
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
it('keeps duplicate IDs attributable by the checked merge order and does not guess semantic ID paths', () => {
  const sources = [
    { fileId: 'root', name: '默认', group: '', definition: root },
    { fileId: 'group', name: '重复组', group: 'sales', definition: root },
  ];
  const merged = { policies: [...root.policies, ...root.policies] };
  expect(diagnosticSource('$.policies[1].object', merged, sources)?.source.fileId).toBe('group');
  expect(diagnosticSource('policies.shared.object', merged, sources)).toBeUndefined();
});
it('attributes lifecycle transition diagnostics to the file that owns the lifecycle', () => {
  const localDefinition = {
    scope,
    lifecycles: [{ id: 'localLifecycle', object: 'order' }],
  };
  const groupDefinition = {
    scope,
    'x-ontology-group': 'sales',
    lifecycles: [{ id: 'transferLifecycle', object: 'order' }],
  };
  const sources = [
    { fileId: 'local', name: '当前文件', group: '', definition: localDefinition },
    { fileId: 'group', name: '销售模型', group: 'sales', definition: groupDefinition },
  ];
  const merged = {
    scope,
    lifecycles: [...groupDefinition.lifecycles, ...localDefinition.lifecycles],
  };
  // ONT-REF-202 (transition id) and ONT-SEM-107 (index) path shapes.
  const attribution = diagnosticSource(
    'lifecycles.transferLifecycle.transitions.transferCancel.action',
    merged,
    sources,
  );
  expect(attribution?.source.fileId).toBe('group');
  expect(
    diagnosticSource('lifecycles.transferLifecycle.transitions[0].action', merged, sources)?.source
      .fileId,
  ).toBe('group');
  expect(diagnosticSource('lifecycles.localLifecycle.object', merged, sources)?.source.fileId).toBe(
    'local',
  );
  expect(diagnosticSource('lifecycles.unknownLifecycle.object', merged, sources)).toBeUndefined();
});
it('attributes provenance diagnostics to the file that owns the element', () => {
  const localDefinition = { scope, objects: [{ id: 'order', properties: [{ id: 'amount' }] }] };
  const groupDefinition = {
    scope,
    'x-ontology-group': 'sales',
    objects: [{ id: 'asset' }],
  };
  const sources = [
    { fileId: 'local', name: '当前文件', group: '', definition: localDefinition },
    { fileId: 'group', name: '销售模型', group: 'sales', definition: groupDefinition },
  ];
  const merged = { scope, objects: [...localDefinition.objects, ...groupDefinition.objects] };
  expect(
    diagnosticSource('$.provenance.objects.asset.status', merged, sources)?.source.fileId,
  ).toBe('group');
  expect(
    diagnosticSource('$.provenance.objects.order.status', merged, sources)?.source.fileId,
  ).toBe('local');
  // Compound `object.property` provenance keys follow the owning object.
  expect(
    diagnosticSource('$.provenance.properties.order.amount.status', merged, sources)?.source.fileId,
  ).toBe('local');
  expect(diagnosticSource('$.provenance.objects.missing.status', merged, sources)).toBeUndefined();
});
