import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  backendDraftToGatewayDocument,
  gatewayDocumentToBackendFlow,
  gatewayDocumentToDraftFields,
} from '../src/gatewayDraft.js';

// Complete native DETAIL DTO captured by the authorized read-only F06 review.
// Keeping its real graph catches destructive metadata-only save conversions.
const nativeDetail = JSON.parse(
  readFileSync(new URL('./fixtures/f06-detail-native-description.json', import.meta.url), 'utf8'),
);

function document() {
  return backendDraftToGatewayDocument(structuredClone(nativeDetail), {
    id: nativeDetail.optApiId,
    name: nativeDetail.optName,
  });
}

test('reading and saving an embedded graph retains its native parameter dependency', () => {
  const draft = structuredClone(nativeDetail);
  const edge = draft.dataOptDescJson.edges[0];
  edge.edgeType = 'P';

  const read = backendDraftToGatewayDocument(draft, { id: draft.optApiId, name: draft.optName });
  const embeddedEdge = draft.schemaProps.gatewayEditorDocument.edges.find(
    (item: { id: string }) => item.id === edge.id,
  );
  assert.deepEqual(read.edges[0], { ...embeddedEdge, edgeType: 'P' });
  assert.deepEqual(
    gatewayDocumentToDraftFields(read, draft.dataOptDescJson).dataOptDescJson,
    draft.dataOptDescJson,
  );
});

test('canonical body metadata migration preserves the complete captured DETAIL graph', () => {
  const edited = document();
  edited.extProps = {
    ...edited.extProps,
    params: [],
    requestBody: {
      required: true,
      schema: {
        type: 'object',
        properties: {
          objectKey: { type: 'string', minLength: 1 },
          nodeInstId: { type: 'string', minLength: 1 },
        },
        required: ['objectKey', 'nodeInstId'],
      },
    },
  };
  const fields = gatewayDocumentToDraftFields(edited, nativeDetail.dataOptDescJson);
  assert.deepEqual(fields.dataOptDescJson, nativeDetail.dataOptDescJson);
  assert.deepEqual((fields.extProps as Record<string, unknown>).params, []);
  assert.deepEqual(
    (fields.extProps as Record<string, unknown>).requestBody,
    edited.extProps.requestBody,
  );
  assert.notEqual(nativeDetail.dataOptDescJson.description, edited.name);
});

test('renaming the captured API retains its independent native graph description', () => {
  const edited = document();
  edited.name = 'reviewed detail API rename';
  const fields = gatewayDocumentToDraftFields(edited, nativeDetail.dataOptDescJson);
  assert.deepEqual(fields.dataOptDescJson, nativeDetail.dataOptDescJson);
  assert.equal((fields.extProps as Record<string, unknown>).name, edited.name);
});

for (const description of ['', null]) {
  test(`an existing graph preserves its explicit ${description === null ? 'null' : 'empty'} description`, () => {
    const previous = {
      ...structuredClone(nativeDetail.dataOptDescJson),
      description,
    };
    assert.deepEqual(gatewayDocumentToBackendFlow(document(), previous), previous);
    assert.deepEqual(gatewayDocumentToBackendFlow(document(), JSON.stringify(previous)), previous);
  });
}

test('an existing graph with no description remains absent instead of inheriting the API name', () => {
  const previous = structuredClone(nativeDetail.dataOptDescJson);
  delete previous.description;
  const converted = gatewayDocumentToBackendFlow(document(), previous);
  assert.deepEqual(converted, previous);
  assert.equal(Object.hasOwn(converted, 'description'), false);
});

test('a newly created graph still initializes its description from the API name', () => {
  const created = gatewayDocumentToBackendFlow({
    id: 'new-detail',
    name: 'new detail',
    type: 'api-gateway',
    nodes: [],
    edges: [],
  });
  assert.deepEqual(created, {
    description: 'new detail',
    nodes: [],
    edges: [],
  });
});
