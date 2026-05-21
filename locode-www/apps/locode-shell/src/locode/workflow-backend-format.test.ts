import { describe, expect, it } from 'vitest';
import { flowDocumentToBackendFormat, type FlowDocumentSchema } from '@shenbi/editor-plugin-workflow';

describe('workflow backend format', () => {
  it('adds routerType to route nodes in flowJsonDesc nodeList', () => {
    const document: FlowDocumentSchema = {
      id: 'flow-1',
      name: '流程',
      type: 'workflow-flow',
      attrs: { flowName: '流程', expireOpt: 'O' },
      nodes: [
        {
          id: 'parallel-1',
          type: 'parallel',
          x: 120,
          y: 160,
          properties: { nodeName: '并行' },
        },
      ],
      edges: [],
      variables: [],
      stages: [],
      roles: [],
      organizes: [],
    };

    const flowJsonDesc = flowDocumentToBackendFormat(document);

    expect(flowJsonDesc.nodeList[0]).toEqual(
      expect.objectContaining({
        nodeId: 'parallel-1',
        nodeType: 'R',
        optType: 'H',
        routerType: 'H',
      }),
    );
  });
});
