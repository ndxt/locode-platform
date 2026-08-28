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
});
