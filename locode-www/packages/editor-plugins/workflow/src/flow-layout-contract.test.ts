import { normalizeWorkflowFlowIntent } from '@shenbi/schema';
import { describe, expect, it } from 'vitest';
import { getWorkflowPortAnchor, layoutWorkflow } from '@shenbi/workflow-layout';
import {
  backendFormatToFlowDocument as mcpRead,
  flowDocumentToBackendFormat as mcpWrite,
} from '../../../../vendor/claude-lib/packages/locode-mcp/src/flowDraft';
import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import { flowDocumentToGraph, flowGraphToDocument, normalizeFlowDocument } from './flow-document';
import type { FlowDocumentSchema } from './types';

function document(): FlowDocumentSchema {
  return normalizeFlowDocument({
    id: 'layout-contract',
    name: '布局回读测试',
    type: 'workflow-flow',
    attrs: { layoutDirection: 'vertical', flowName: '布局回读测试' },
    nodes: [
      { id: 's', type: 'start', x: 0, y: 0, properties: { nodeName: '开始', nodeCode: 'S' } },
      { id: 'work', type: 'commonly', x: 0, y: 0, properties: { nodeName: '处理', nodeCode: 'C' } },
      {
        id: 'route',
        type: 'branch',
        x: 0,
        y: 0,
        properties: { nodeName: '结果分支', nodeCode: 'R' },
      },
      { id: 'e', type: 'end', x: 0, y: 0, properties: { nodeName: '结束', nodeCode: 'E' } },
    ],
    edges: [
      {
        id: 'a',
        startNodeId: 's',
        endNodeId: 'work',
        type: 'customLine',
        properties: { transName: '开始处理', transCondition: '1' },
      },
      {
        id: 'b',
        startNodeId: 'work',
        endNodeId: 'route',
        type: 'customLine',
        properties: { transName: '结果', transCondition: '1' },
      },
      {
        id: 'c',
        startNodeId: 'route',
        endNodeId: 'e',
        type: 'customLine',
        properties: { transName: '完成', transCondition: "state = 'Y'" },
      },
      {
        id: 'd',
        startNodeId: 'route',
        endNodeId: 'work',
        type: 'customLine',
        properties: { transName: '重新处理', transCondition: "state == 'N'" },
      },
    ],
  });
}

describe('workflow layout across editor and MCP persistence', () => {
  it.each(['vertical', 'horizontal'] as const)(
    'keeps %s paths and manual edits through both serializers',
    async (direction) => {
      const before = document();
      const result = await layoutWorkflow(before, { direction, operation: 'rearrange' });
      expect(result.status).toBe('candidate');
      expect(result.document.attrs.layoutDirection).toBe(direction);
      expect(result.document.attrs.stageLayoutDirection).toBe(direction);
      expect(before.nodes.every((node) => node.x === 0 && node.y === 0)).toBe(true);
      expect(result.document.nodes.map((node) => node.properties)).toEqual(
        before.nodes.map((node) => node.properties),
      );
      expect(result.document.edges.map((edge) => edge.properties)).toEqual(
        before.edges.map((edge) => edge.properties),
      );
      const intended = result.document;
      intended.edges[0]!.layout!.mode = 'manual';
      const backend = flowDocumentToBackendFormat(intended);
      const fromMcp = mcpRead(backend, intended.id, intended.name);
      const secondBackend = mcpWrite(fromMcp);
      const reopened = backendFormatToFlowDocument(secondBackend, intended.id, intended.name);
      expect(reopened.layout).toEqual(intended.layout);
      expect(reopened.edges.map((edge) => edge.layout)).toEqual(
        intended.edges.map((edge) => edge.layout),
      );
      expect(reopened.edges.map((edge) => edge.properties.transCondition)).toEqual(
        before.edges.map((edge) => edge.properties.transCondition),
      );
      const graph = flowDocumentToGraph(reopened);
      const saved = flowGraphToDocument({ ...reopened, ...graph });
      expect(saved.edges.map((edge) => edge.layout)).toEqual(
        intended.edges.map((edge) => edge.layout),
      );
    },
  );

  it('rebinds persisted anchors after published node and edge IDs change', async () => {
    const { document: original } = await layoutWorkflow(document(), { operation: 'rearrange' });
    original.nodes[1]!.layout = { version: 1, mode: 'manual', fixed: true };
    const backend = flowDocumentToBackendFormat(original);
    for (const node of backend.nodeList) node.nodeId = `published-${node.nodeId}`;
    for (const edge of backend.transList) {
      edge.transId = `published-${edge.transId}`;
      edge.startNodeId = `published-${edge.startNodeId}`;
      edge.endNodeId = `published-${edge.endNodeId}`;
    }
    const reopened = backendFormatToFlowDocument(backend, original.id, original.name);
    expect(reopened.nodes.find((node) => node.id === 'published-work')?.layout).toEqual({
      version: 1,
      mode: 'manual',
      fixed: true,
    });
    const graph = flowDocumentToGraph(reopened);
    for (const edge of graph.edges) {
      expect(edge.sourceHandle).toBe(`source:${edge.id}`);
      expect(edge.targetHandle).toBe(`target:${edge.id}`);
      const source = graph.nodes.find((node) => node.id === edge.source)!;
      const port = source.data.ports!.find((entry) => entry.id === edge.sourceHandle)!;
      expect(port).toBeDefined();
      const anchor = getWorkflowPortAnchor(
        {
          id: source.id,
          type: source.data.nodeType,
          x: source.position.x,
          y: source.position.y,
          properties: source.data.properties,
        },
        port,
      );
      expect(edge.data!.layout!.points[0]).toEqual(anchor);
    }
  });

  it('preserves groups, stage memberships and execution configuration across editor and MCP', async () => {
    const before = document();
    before.groups = [
      {
        id: 'g',
        name: '处理区域',
        x: 0,
        y: 0,
        width: 240,
        height: 180,
        entryNodeId: 'work',
        exits: [{ id: 'exit', nodeId: 'route' }],
      },
    ];
    before.stages = [
      {
        stageCode: 'review',
        stageName: '审核',
        timeLimit: 'P1D',
        laneX: 0,
        laneY: 0,
        laneWidth: 400,
        laneHeight: 600,
      },
    ];
    before.nodes[1]!.properties.groupId = 'g';
    before.nodes[1]!.properties.stageCode = 'review';
    before.nodes[2]!.properties.groupId = 'g';
    before.nodes[2]!.properties.stageCode = 'review';
    before.variables = [{ varName: 'decision', defaultValue: 'pending' }];
    before.roles = [{ roleCode: 'reviewer', roleName: '审核人' }];
    before.organizes = [{ roleCode: 'department', roleName: '办理部门' }];
    const result = await layoutWorkflow(before, { operation: 'rearrange' });
    expect(result.status).toBe('candidate');
    const intended = result.document;
    const throughMcp = mcpRead(flowDocumentToBackendFormat(intended), intended.id, intended.name);
    const reopened = backendFormatToFlowDocument(mcpWrite(throughMcp), intended.id, intended.name);
    for (const field of ['groups', 'stages', 'variables', 'roles', 'organizes'] as const) {
      expect(reopened[field]).toEqual(intended[field]);
    }
    expect(
      reopened.nodes.map((node) => [node.id, node.properties.groupId, node.properties.stageCode]),
    ).toEqual(
      intended.nodes.map((node) => [node.id, node.properties.groupId, node.properties.stageCode]),
    );
    expect(reopened.edges.map((edge) => edge.layout)).toEqual(
      intended.edges.map((edge) => edge.layout),
    );
  });

  it('does not manufacture persisted routes or mutate an old document when merely opening it', () => {
    const old = document();
    const frozen = JSON.stringify(old);
    const graph = flowDocumentToGraph(old);
    expect(JSON.stringify(old)).toBe(frozen);
    expect(graph.edges.every((edge) => !edge.data?.layout)).toBe(true);
    expect(graph.nodes.every((node) => !node.data.layout)).toBe(true);
  });

  it('keeps node, group and stage protection through editor, backend, MCP and graph saves', () => {
    const before = document();
    before.variables = [{ varName: 'decision', defaultValue: 'pending' }];
    before.roles = [{ roleCode: 'reviewer', roleName: '审核人' }];
    before.organizes = [{ roleCode: 'department', roleName: '办理部门' }];
    before.nodes[0]!.layout = { version: 1, mode: 'auto' };
    before.nodes[1]!.layout = { version: 1, mode: 'manual', fixed: true };
    before.nodes[2]!.layout = { version: 1, mode: 'manual', fixed: false };
    before.nodes[1]!.properties.groupId = 'protected-group';
    before.nodes[1]!.properties.stageCode = 'protected-stage';
    before.groups = [
      {
        id: 'protected-group',
        name: '固定区域',
        x: 100,
        y: 100,
        width: 400,
        height: 300,
        entryNodeId: 'work',
        exits: [{ id: 'exit-work', nodeId: 'work' }],
        layout: { version: 1, mode: 'manual', fixed: true },
      },
    ];
    before.stages = [
      {
        stageCode: 'protected-stage',
        stageName: '固定泳道',
        laneX: 0,
        laneY: 0,
        laneWidth: 700,
        laneHeight: 600,
        layout: { version: 1, mode: 'auto', fixed: true },
      },
    ];
    const backend = flowDocumentToBackendFormat(before);
    expect(backend.nodeList.find((node) => node.nodeId === 'work')?.editorLayout).toEqual(
      before.nodes[1]!.layout,
    );
    expect(backend.groups?.[0]?.editorLayout).toEqual(before.groups[0]!.layout);
    expect(backend.stages?.[0]?.editorLayout).toEqual(before.stages[0]!.layout);
    expect(backend.groups?.[0]).not.toHaveProperty('layout');
    expect(backend.stages?.[0]).not.toHaveProperty('layout');
    const throughMcp = mcpRead(backend, before.id, before.name);
    const reopened = backendFormatToFlowDocument(mcpWrite(throughMcp), before.id, before.name);
    const graph = flowDocumentToGraph(reopened);
    const saved = flowGraphToDocument({ ...reopened, ...graph });
    expect(saved.nodes.map((node) => node.layout)).toEqual(before.nodes.map((node) => node.layout));
    expect(saved.groups?.map((group) => group.layout)).toEqual(
      before.groups.map((group) => group.layout),
    );
    expect(saved.stages?.map((stage) => stage.layout)).toEqual(
      before.stages.map((stage) => stage.layout),
    );
    expect(saved.variables).toEqual(before.variables);
    expect(saved.roles).toEqual(before.roles);
    expect(saved.organizes).toEqual(before.organizes);
    expect(saved.nodes[3]?.layout).toBeUndefined();
    expect(JSON.parse(JSON.stringify(saved.nodes[3]))).not.toHaveProperty('layout');
  });
});

describe('lossless authored flow writer contract', () => {
  it('keeps native multi-instance nodes without a business code unnamed on the next save', () => {
    const native = {
      nodeList: [
        { nodeId: 'router-1', nodeType: 'R', optType: 'G', multiInstType: 'U' },
        { nodeId: 'router-2', nodeType: 'R', optType: 'G', nodeCode: 'reviewers' },
      ],
      transList: [],
    };
    const expected = {
      nodeList: [
        { nodeId: 'router-1', nodeCode: null },
        { nodeId: 'router-2', nodeCode: 'reviewers' },
      ],
    };
    const editor = backendFormatToFlowDocument(native, 'flow', 'Flow');
    expect(flowDocumentToBackendFormat(editor)).toMatchObject(expected);
    const mcp = mcpRead(native, 'flow', 'Flow');
    expect(mcpWrite(mcp)).toMatchObject(expected);
  });

  const make = (): FlowDocumentSchema => ({
    id: 'projection',
    name: '  Author Name  ',
    type: 'workflow-flow',
    attrs: {
      flowName: '  Author Name  ',
      flowDesc: null,
      custom: { n: null },
    } as unknown as FlowDocumentSchema['attrs'],
    nodes: [
      { id: 's', type: 'start', x: 0, y: 0, properties: {} },
      {
        id: 'c',
        type: 'commonly',
        x: 100,
        y: 100,
        properties: {
          nodeName: '',
          nodeCode: 'C',
          label: 'custom-label',
          optCode: 'NO',
          roleCode: null,
          powerExp: false,
          inheritType: '',
          inheritNodeCode: null,
        },
      },
      { id: 'e', type: 'end', x: 200, y: 200, properties: {} },
    ],
    edges: [
      {
        id: 'a',
        startNodeId: 's',
        endNodeId: 'c',
        properties: {
          label: '',
          transName: '',
          transCondition: '1',
          canIgnore: false,
          timeLimit: 0,
          lineAttrs: null,
        },
        sourceHandle: null,
      },
      { id: 'b', startNodeId: 'c', endNodeId: 'e', properties: { transCondition: '1' } },
    ],
    groups: [
      { id: 'g', name: '', description: null, x: 0, y: 0, width: 200, height: 200 },
    ] as unknown as FlowDocumentSchema['groups'],
    stages: [
      { stageCode: 'stage', stageName: '', timeLimit: null },
    ] as unknown as FlowDocumentSchema['stages'],
    variables: [{ varName: 'v', defaultValue: null }] as unknown as FlowDocumentSchema['variables'],
    roles: [{ roleCode: 'r', roleOrder: 0 }],
    organizes: [{ roleCode: 'o', roleName: '' }],
  });
  it('keeps all declared collections/null/blank/false/zero without layout through both actual codecs', () => {
    const source = make(),
      expected = normalizeWorkflowFlowIntent(source).document;
    const mcp = mcpRead(flowDocumentToBackendFormat(source), source.id, source.name);
    const result = backendFormatToFlowDocument(mcpWrite(mcp), source.id, source.name);
    expect(result).toEqual(expected);
    expect(source.layout).toBeUndefined();
    expect(result.layout).toBeUndefined();
  });
  it.each([
    ['C', 'C', '{ "mode": "form", "params": [] }'],
    ['C', 'C', { mode: 'form', params: [] }],
    ['C', 'C', null],
    ['C', 'C', ''],
    ['D', 'S', 'return 1;'],
    ['D', 'M', 'param=value'],
    ['D', 'C', '{"id": "$' + '{itemId}"}'],
  ] as const)(
    'keeps %s/%s parameter presentation and exposes formal mutations',
    (nodeType, optType, value) => {
      const source = make(),
        node = source.nodes[1]!;
      node.type = nodeType === 'C' ? 'commonly' : 'auto';
      node.properties = { optType, optParam: value };
      const backend = flowDocumentToBackendFormat(source);
      const native = backend.nodeList[1]!;
      expect(mcpRead(backend, source.id, source.name).nodes[1]).toMatchObject({
        properties: { optParam: value },
      });
      expect(
        backendFormatToFlowDocument(
          mcpWrite(mcpRead(backend, source.id, source.name)),
          source.id,
          source.name,
        ).nodes[1]!.properties.optParam,
      ).toEqual(value);
      native.optParam = { independentMutation: true };
      expect(() => mcpRead(backend, source.id, source.name)).toThrow('/properties/optParam');
      expect(() => backendFormatToFlowDocument(backend, source.id, source.name)).toThrow(
        '/properties/optParam',
      );
    },
  );
  it('rejects conflicting authored aliases before either codec can return a payload', () => {
    const source = make();
    source.attrs.flowName = 'Other';
    expect(() => flowDocumentToBackendFormat(source)).toThrow('/attrs/flowName');
    expect(() => mcpWrite(source)).toThrow('/attrs/flowName');
  });
});

it('preserves a declared custom handle through both codecs and the actual graph renderer', async () => {
  const { document: original } = await layoutWorkflow(document(), { operation: 'rearrange' });
  const edge = original.edges[0]!,
    old = edge.sourceHandle;
  edge.sourceHandle = 'custom-source';
  const source = original.nodes.find((node) => node.id === edge.startNodeId)!;
  source.ports = source.ports!.map((port) =>
    port.id === old ? { ...port, id: 'custom-source' } : port,
  );
  const reopened = backendFormatToFlowDocument(
    mcpWrite(mcpRead(flowDocumentToBackendFormat(original), original.id, original.name)),
    original.id,
    original.name,
  );
  const graph = flowDocumentToGraph(reopened);
  expect(graph.edges[0]!.sourceHandle).toBe('custom-source');
  expect(
    graph.nodes
      .find((node) => node.id === edge.startNodeId)!
      .data.ports!.some((port) => port.id === 'custom-source'),
  ).toBe(true);
});
it('reports independent saved alias mutations instead of using native values to repair intent', () => {
  const source = document(),
    native = flowDocumentToBackendFormat(source);
  native.attrs!.flowName = 'independent-native-alias';
  const actual = mcpRead(native, source.id, source.name);
  expect(actual.attrs?.flowName).toBe('independent-native-alias');
  expect(() => mcpWrite(actual)).toThrow('/attrs/flowName');
});

describe('current generic structured parameter semantics', () => {
  it.each(['child', 'synchro', 'auto'] as const)(
    'keeps %s generic object text/object/plain/null/array and null literal through actual codecs',
    (kind) => {
      for (const value of [
        '{ "key": null, "nested": { "a": 1 } }',
        { key: null, nested: { a: 1 } },
        'plain text',
        null,
        '[1,2]',
        'null',
      ]) {
        const source = document();
        source.nodes[1]!.type = kind;
        source.nodes[1]!.properties = { optType: 'O', optParam: value };
        const backend = flowDocumentToBackendFormat(source);
        const expectedFormal =
          typeof value === 'string' && value.startsWith('{') ? JSON.parse(value) : value;
        expect(backend.nodeList[1]!.optParam).toEqual(expectedFormal);
        const mcp = mcpRead(backend, source.id, source.name);
        expect(
          (mcp.nodes[1] as { properties: Record<string, unknown> }).properties.optParam,
        ).toEqual(value);
        expect(
          backendFormatToFlowDocument(mcpWrite(mcp), source.id, source.name).nodes[1]!.properties
            .optParam,
        ).toEqual(value);
        backend.nodeList[1]!.optParam = { independentFormalChange: true };
        expect(() => mcpRead(backend, source.id, source.name)).toThrow('/properties/optParam');
        expect(() => backendFormatToFlowDocument(backend, source.id, source.name)).toThrow(
          '/properties/optParam',
        );
      }
    },
  );
});
