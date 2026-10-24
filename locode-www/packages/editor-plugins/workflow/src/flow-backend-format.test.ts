import { describe, expect, it } from 'vitest';

import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import type { FlowDocumentSchema } from './types';

describe('flow backend format', () => {
  it('rejects a lossy native conversion without changing or discarding the source elements', () => {
    for (const source of [
      { nodeList: [{}], transList: [] },
      { nodeList: [], transList: [{}] },
    ]) {
      const original = structuredClone(source);
      expect(() => backendFormatToFlowDocument(source)).toThrow('FLOW_NATIVE_GRAPH_UNSUPPORTED');
      expect(source).toEqual(original);
    }
  });

  it('retains an unknown native node kind through import and save', () => {
    const source = { nodeList: [{ nodeId: 'n', nodeType: 'UNKNOWN' }], transList: [] };
    const document = backendFormatToFlowDocument(source);
    expect(document.nodes).toMatchObject([{ id: 'n', type: 'UNKNOWN' }]);
    expect(flowDocumentToBackendFormat(document).nodeList).toMatchObject(source.nodeList);
    expect(source).toEqual({ nodeList: [{ nodeId: 'n', nodeType: 'UNKNOWN' }], transList: [] });
  });

  it('preserves editor context when a legacy document first pins one node before any layout run', () => {
    const document: FlowDocumentSchema = {
      id: 'legacy-pin',
      name: '旧图固定',
      type: 'workflow-flow',
      attrs: { flowName: '旧图固定', moduleId: 'module' },
      nodes: [
        {
          id: 'a',
          type: 'commonly',
          x: 120,
          y: 130,
          properties: { nodeName: '审核', groupId: 'g', stageCode: 's' },
          layout: { version: 1, mode: 'manual', fixed: true },
        },
      ],
      edges: [],
      groups: [{ id: 'g', name: '区域', x: 100, y: 100, width: 300, height: 200, exits: [] }],
      stages: [
        {
          stageCode: 's',
          stageName: '泳道',
          laneX: 80,
          laneY: 80,
          laneWidth: 360,
          laneHeight: 260,
        },
      ],
      variables: [{ variableName: '结果' }],
      roles: [{ roleCode: 'r' }],
      organizes: [{ unitCode: 'u' }],
    };
    const backend = flowDocumentToBackendFormat(document);
    expect(backend.editorLayout).toBeUndefined();
    expect(backend.nodeList[0]!.editorLayout).toEqual(document.nodes[0]!.layout);
    expect(backend.groups).toEqual(document.groups);
    const restored = backendFormatToFlowDocument(backend, document.id, document.name);
    expect(restored).toMatchObject({
      groups: document.groups,
      stages: document.stages,
      variables: document.variables,
      roles: document.roles,
      organizes: document.organizes,
    });
    expect(restored.nodes[0]!.layout).toEqual(document.nodes[0]!.layout);
  });
  it('preserves automatic-node bean and message configuration', () => {
    const document: FlowDocumentSchema = {
      id: '001592',
      name: '行政审批迁移流程',
      type: 'workflow-flow',
      attrs: { flowName: '行政审批迁移流程', expireOpt: 'O' },
      nodes: [
        {
          id: 'decision-1',
          type: 'auto',
          x: 120,
          y: 200,
          properties: {
            nodeName: '是否受理',
            nodeCode: 'decision-1',
            nodeType: 'D',
            optType: 'B',
            optBean: 'com.centit.workflow.AutoDecision',
            messageCode: 'approval.changed',
            optParam: '{"source":"legacy"}',
          },
        },
      ],
      edges: [],
      variables: [],
      stages: [],
      roles: [],
      organizes: [],
    };

    const backend = flowDocumentToBackendFormat(document);
    expect(backend.nodeList[0]).toMatchObject({
      optBean: 'com.centit.workflow.AutoDecision',
      messageCode: 'approval.changed',
    });

    const roundTrip = backendFormatToFlowDocument(backend, document.id, document.name);
    expect(roundTrip.nodes[0]?.properties).toMatchObject({
      optBean: 'com.centit.workflow.AutoDecision',
      messageCode: 'approval.changed',
    });
  });

  it('preserves automatic-node API-call optParam as string', () => {
    const document: FlowDocumentSchema = {
      id: '001593',
      name: '自动节点接口调用流程',
      type: 'workflow-flow',
      attrs: { flowName: '自动节点接口调用流程', expireOpt: 'O' },
      nodes: [
        {
          id: 'auto-api-1',
          type: 'auto',
          x: 120,
          y: 200,
          properties: {
            nodeName: '自动驳回处理',
            nodeCode: 'auto-api-1',
            nodeType: 'D',
            optType: 'C',
            optCode: '2e737c3dd528',
            optParam: '{"flowResult":"驳回","optTag":"#leaveNo#"}',
          },
        },
      ],
      edges: [],
      variables: [],
      stages: [],
      roles: [],
      organizes: [],
    };

    const backend = flowDocumentToBackendFormat(document);
    expect(backend.nodeList[0]).toMatchObject({
      optType: 'C',
      optCode: '2e737c3dd528',
      optParam: '{"flowResult":"驳回","optTag":"#leaveNo#"}',
    });

    const roundTrip = backendFormatToFlowDocument(backend, document.id, document.name);
    expect(roundTrip.nodes[0]?.properties.optParam).toBe(
      '{"flowResult":"驳回","optTag":"#leaveNo#"}',
    );
  });

  it('recovers legacy object-shaped D+C optParam back to string', () => {
    const backend = {
      nodeList: [
        {
          nodeId: 'auto-api-2',
          nodeName: '自动驳回处理',
          nodeCode: 'auto-api-2',
          nodeType: 'D',
          optType: 'C',
          optCode: '2e737c3dd528',
          iconPos: { x: 120, y: 200 },
          optParam: { flowResult: '驳回', optTag: '#leaveNo#' },
        },
      ],
      transList: [],
    };

    const roundTrip = backendFormatToFlowDocument(backend, '001594', 'legacy');
    expect(roundTrip.nodes[0]?.properties.optParam).toBe(
      '{"flowResult":"驳回","optTag":"#leaveNo#"}',
    );
  });

  it('persists adjusted edge anchor ports and handles into the backend format', () => {
    const document: FlowDocumentSchema = {
      id: '001600',
      name: '调整线起止位置流程',
      type: 'workflow-flow',
      attrs: { flowName: '调整线起止位置流程', expireOpt: 'O' },
      nodes: [
        {
          id: 'start-1',
          type: 'start',
          x: 120,
          y: 120,
          ports: [
            { id: 'source:trans-1', kind: 'source', side: 'right', offset: 0.3, mode: 'auto' },
          ],
          properties: { nodeName: '开始', nodeCode: 'start-1', nodeType: 'A' },
        },
        {
          id: 'end-1',
          type: 'end',
          x: 320,
          y: 320,
          ports: [
            { id: 'target:trans-1', kind: 'target', side: 'left', offset: 0.7, mode: 'auto' },
          ],
          properties: { nodeName: '结束', nodeCode: 'end-1', nodeType: 'F' },
        },
      ],
      edges: [
        {
          id: 'trans-1',
          startNodeId: 'start-1',
          endNodeId: 'end-1',
          type: 'customLine',
          sourceHandle: 'source:trans-1',
          targetHandle: 'target:trans-1',
          properties: { transName: '提交' },
        },
      ],
      variables: [],
      stages: [],
      roles: [],
      organizes: [],
    };

    const backend = flowDocumentToBackendFormat(document);
    expect(backend.nodeList[0]?.ports).toEqual([
      { id: 'source:trans-1', kind: 'source', side: 'right', offset: 0.3, mode: 'auto' },
    ]);
    expect(backend.transList[0]).toMatchObject({
      sourceHandle: 'source:trans-1',
      targetHandle: 'target:trans-1',
    });

    const roundTrip = backendFormatToFlowDocument(backend, document.id, document.name);
    expect(roundTrip.nodes[0]?.ports).toEqual([
      { id: 'source:trans-1', kind: 'source', side: 'right', offset: 0.3, mode: 'auto' },
    ]);
    expect(roundTrip.nodes[1]?.ports).toEqual([
      { id: 'target:trans-1', kind: 'target', side: 'left', offset: 0.7, mode: 'auto' },
    ]);
    expect(roundTrip.edges[0]?.sourceHandle).toBe('source:trans-1');
    expect(roundTrip.edges[0]?.targetHandle).toBe('target:trans-1');
  });

  it('omits ports and handles for plain nodes and edges', () => {
    const document: FlowDocumentSchema = {
      id: '001601',
      name: '默认连线流程',
      type: 'workflow-flow',
      attrs: { flowName: '默认连线流程', expireOpt: 'O' },
      nodes: [
        {
          id: 'start-1',
          type: 'start',
          x: 120,
          y: 120,
          properties: { nodeName: '开始', nodeCode: 'start-1', nodeType: 'A' },
        },
        {
          id: 'end-1',
          type: 'end',
          x: 320,
          y: 320,
          properties: { nodeName: '结束', nodeCode: 'end-1', nodeType: 'F' },
        },
      ],
      edges: [
        {
          id: 'trans-1',
          startNodeId: 'start-1',
          endNodeId: 'end-1',
          type: 'customLine',
          properties: {},
        },
      ],
      variables: [],
      stages: [],
      roles: [],
      organizes: [],
    };

    const backend = flowDocumentToBackendFormat(document);
    expect(backend.nodeList[0]?.ports).toBeUndefined();
    expect('ports' in (backend.nodeList[0] ?? {})).toBe(false);
    expect('sourceHandle' in (backend.transList[0] ?? {})).toBe(false);
    expect('targetHandle' in (backend.transList[0] ?? {})).toBe(false);
  });
});
