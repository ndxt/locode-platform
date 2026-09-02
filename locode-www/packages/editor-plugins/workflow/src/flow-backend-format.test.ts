import { describe, expect, it } from 'vitest';

import { backendFormatToFlowDocument, flowDocumentToBackendFormat } from './flow-backend-format';
import type { FlowDocumentSchema } from './types';

describe('flow backend format', () => {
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
    expect(roundTrip.nodes[0]?.properties.optParam).toBe('{"flowResult":"驳回","optTag":"#leaveNo#"}');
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
    expect(roundTrip.nodes[0]?.properties.optParam).toBe('{"flowResult":"驳回","optTag":"#leaveNo#"}');
  });
});
