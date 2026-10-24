import assert from 'node:assert/strict';
import test from 'node:test';
import { validateDocument } from '@shenbi/schema';
import {
  backendDraftToGatewayDocument,
  gatewayDocumentToBackendFlow,
  gatewayDocumentToDraftFields,
} from '../src/gatewayDraft.js';

test('MCP saves one bounded summary in native fields and graph mirrors while preserving detailed content', () => {
  const detail = 'x'.repeat(255) + '😀 full detailed body';
  const document = {
    id: 'summary',
    name: 'Summary API',
    type: 'api-gateway' as const,
    meta: { optDesc: detail, fakeData: detail },
    nodes: [{ id: 'sql', kind: 'sql-query', config: { sql: detail } }],
    edges: [],
    extProps: { requestBody: { description: detail }, responses: [{ description: detail }] },
  };
  const original = structuredClone(document);
  const previousFlow = { description: detail, nodes: [], edges: [] };
  const fields = gatewayDocumentToDraftFields(document, previousFlow);
  assert.equal(fields.optDesc, 'x'.repeat(255));
  assert.equal(fields.fakeData, detail);
  const props = fields.schemaProps as {
    gatewayEditorDocument: typeof document;
    meta: typeof document.meta;
  };
  assert.equal(props.gatewayEditorDocument.meta.optDesc, fields.optDesc);
  assert.equal(props.meta.optDesc, fields.optDesc);
  assert.equal((fields.dataOptDescJson as Record<string, unknown>).description, detail);
  assert.deepEqual(props.gatewayEditorDocument.nodes, document.nodes);
  assert.deepEqual(
    (fields.extProps as Record<string, unknown>).requestBody,
    document.extProps.requestBody,
  );
  assert.equal(
    backendDraftToGatewayDocument({ optApiId: document.id, ...fields }, document).meta?.optDesc,
    fields.optDesc,
  );
  assert.deepEqual(document, original);
});

test('metadata saves preserve existing node behavior while explicit edits take precedence', () => {
  for (const [config, previousFlow, expected] of [
    [{}, undefined, { exceptionAsError: undefined, logLevel: undefined }],
    [
      {},
      { nodes: [{ id: 'start', type: 'start', exceptionAsError: false, logLevel: 'error' }] },
      { exceptionAsError: false, logLevel: 'error' },
    ],
    [
      { exceptionAsError: true, logLevel: 'debug' },
      { nodes: [{ id: 'start', type: 'start', exceptionAsError: false, logLevel: 'error' }] },
      { exceptionAsError: true, logLevel: 'debug' },
    ],
    [
      {},
      { nodes: [{ id: 'start', type: 'script', exceptionAsError: false, logLevel: 'error' }] },
      { exceptionAsError: undefined, logLevel: undefined },
    ],
  ]) {
    const flow = gatewayDocumentToBackendFlow(
      {
        id: 'defaults',
        name: 'defaults',
        type: 'api-gateway',
        nodes: [{ id: 'start', kind: 'start', config }],
        edges: [],
      },
      previousFlow,
    );
    const node = (flow.nodes as Array<Record<string, unknown>>)[0]!;
    assert.deepEqual(
      { exceptionAsError: node.exceptionAsError, logLevel: node.logLevel },
      expected,
    );
    assert.deepEqual(node.callParams, {});
  }
});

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

test('native encoding preserves absent and invalid identity fields without inventing replacements', () => {
  const document = {
    id: 'incomplete',
    name: 'Incomplete API',
    type: 'api-gateway' as const,
    nodes: [{}, { id: '', kind: '' }, { id: 0, kind: false }],
    edges: [{}, { id: '', source: 0, target: null }],
  };
  const original = structuredClone(document);
  const diagnostics = validateDocument({ kind: 'api', content: document });
  const fields = gatewayDocumentToDraftFields(document);
  const flow = fields.dataOptDescJson as Record<string, unknown[]>;
  const nodes = flow.nodes as Record<string, unknown>[];
  const edges = flow.edges as Record<string, unknown>[];
  assert.equal(nodes.length, document.nodes.length);
  assert.equal(Object.hasOwn(nodes[0]!, 'id'), false);
  assert.equal(Object.hasOwn(nodes[0]!, 'type'), false);
  assert.equal(nodes[1]!.id, '');
  assert.equal(nodes[1]!.type, '');
  assert.equal(nodes[2]!.id, 0);
  assert.equal(nodes[2]!.type, false);
  assert.equal(edges.length, document.edges.length);
  assert.equal(Object.hasOwn(edges[0]!, 'id'), false);
  assert.equal(Object.hasOwn(edges[0]!, 'sourceNodeId'), false);
  assert.equal(Object.hasOwn(edges[0]!, 'targetNodeId'), false);
  assert.equal(edges[1]!.id, '');
  assert.equal(edges[1]!.sourceNodeId, 0);
  assert.equal(edges[1]!.targetNodeId, null);
  assert.deepEqual((fields.schemaProps as Record<string, unknown>).gatewayEditorDocument, original);
  assert.deepEqual(validateDocument({ kind: 'api', content: document }), diagnostics);
  assert.deepEqual(document, original);
});

test('native encoding maps registered operators and retains unknown kind spelling', () => {
  const flow = gatewayDocumentToBackendFlow({
    id: 'operator-types',
    name: 'Operator types',
    type: 'api-gateway',
    nodes: [
      { id: 'sql', kind: 'sql-query' },
      { id: 'external', kind: 'External-HTTPFormat' },
    ],
    edges: [],
  });
  assert.deepEqual(
    (flow.nodes as Record<string, unknown>[]).map((node) => node.type),
    ['sqlQuery', 'External-HTTPFormat'],
  );
});

for (const collection of ['nodes', 'edges'] as const) {
  test(`native encoding explicitly rejects an unrepresentable ${collection} member without dropping it`, () => {
    const document = {
      id: 'unrepresentable',
      name: 'Unrepresentable API',
      type: 'api-gateway' as const,
      nodes: [] as unknown[],
      edges: [] as unknown[],
    };
    document[collection] = [null];
    const original = structuredClone(document);
    assert.throws(
      () => gatewayDocumentToDraftFields(document),
      new RegExp(`GATEWAY_NATIVE_GRAPH_UNSUPPORTED: /${collection}/0`),
    );
    assert.deepEqual(document, original);
  });
}
