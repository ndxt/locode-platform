import assert from 'node:assert/strict';
import test from 'node:test';
import { gatewayDocumentToBackendFlow } from '../src/gatewayDraft.js';

test('gatewayDocumentToBackendFlow writes branch expressions and else markers', () => {
  const flow = gatewayDocumentToBackendFlow({
    id: 'branch-api',
    name: 'branch api',
    type: 'api-gateway',
    nodes: [
      {
        id: 'branch',
        kind: 'branch',
        config: {
          conditions: [
            {
              id: 'allowed',
              name: '允许访问',
              expression: '${node_auth.authorized == true}',
              order: 2,
            },
          ],
          elseBranch: true,
        },
      },
      { id: 'success', kind: 'end', config: {} },
      { id: 'forbidden', kind: 'end', config: {} },
    ],
    edges: [
      {
        id: 'success-edge',
        source: 'branch',
        sourceHandle: 'allowed',
        target: 'success',
        targetHandle: 'result',
      },
      {
        id: 'else-edge',
        source: 'branch',
        sourceHandle: 'else',
        target: 'forbidden',
        targetHandle: 'result',
      },
    ],
  });

  assert.deepEqual(
    flow.edges,
    [
      {
        id: 'success-edge',
        sourceNodeId: 'branch',
        targetNodeId: 'success',
        label: '允许访问',
        expression: '${node_auth.authorized == true}',
        stepOrder: '2',
      },
      {
        id: 'else-edge',
        sourceNodeId: 'branch',
        targetNodeId: 'forbidden',
        label: '否则',
        expression: 'else',
        stepOrder: '3',
      },
    ].map((entry) => ({
      ...entry,
      edgeType: 'T',
      layout: {
        labelPoint: { x: 0, y: 0 },
        pointsList: [
          { x: 0, y: 0 },
          { x: 0, y: 0 },
        ],
      },
    })),
  );
});
