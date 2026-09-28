import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  type LocodeGatewayDocument,
} from '../src/gatewayDraft.js';
import { mergeReviewedApiMetadata } from '../src/apiDocumentation.js';
import { mergeLocodePageDraftToSchema, splitPageSchemaForDraft } from '../src/pageDraft.js';

const document: LocodeGatewayDocument = {
  id: 'metadata-test',
  name: 'Project lookup',
  type: 'api-gateway',
  nodes: [],
  edges: [],
  params: { projectId: 'debug-only' },
};
const contract = {
  params: [{ paramName: 'projectId', paramIn: 'query', type: 'string', required: true }],
  responses: [
    {
      statusCode: '200',
      schema: { type: 'object', properties: { projectId: { type: 'string' } } },
    },
  ],
  'x-agent': { execution: { effect: 'read' } },
  custom: { keep: true },
};

test('generated API carries MCP metadata into the backend JSON column without debug defaults replacing params', () => {
  const saved = buildGatewayExtProps({ ...document, extProps: contract });
  for (const key of Object.keys(contract))
    assert.deepEqual(saved[key], contract[key as keyof typeof contract]);
  assert.equal(saved.type, 'api-gateway');
});

test('API editing reads authoritative extProps and preserves it across save, including the runtime-graph path', () => {
  for (const schemaProps of [
    undefined,
    { gatewayEditorDocument: { ...document, extProps: { stale: true } } },
  ]) {
    const loaded = backendDraftToGatewayDocument(
      {
        optApiId: document.id,
        optName: document.name,
        schemaProps,
        dataOptDescJson: { nodes: [], edges: [] },
        extProps: JSON.stringify(contract),
      },
      { id: document.id, name: document.name },
    );
    assert.deepEqual(loaded.extProps, contract);
    const saved = buildGatewayExtProps(loaded);
    assert.deepEqual(saved.params, contract.params);
    assert.deepEqual(saved['x-agent'], contract['x-agent']);
    assert.deepEqual(saved.custom, contract.custom);
    assert.equal(saved.stale, undefined);
  }
});

test('explicit metadata edits and documentation updates preserve unrelated contract fields', () => {
  const saved = buildGatewayExtProps({ ...document, extProps: { responses: [] } }, contract);
  assert.deepEqual(saved.responses, []);
  assert.deepEqual(saved.params, contract.params);
  assert.deepEqual(saved.custom, contract.custom);
  const refreshed = mergeReviewedApiMetadata({ extProps: saved }, { optDesc: 'updated' })
    .extProps as Record<string, unknown>;
  assert.deepEqual(refreshed['x-agent'], contract['x-agent']);
  assert.deepEqual(refreshed.params, contract.params);
  assert.equal(refreshed.openapi, undefined);
});

test('page purpose and input contract survive split, persistence and reopen without another extProps schema', () => {
  const page = {
    id: 'project-detail',
    name: 'Project detail',
    description: 'View stages and tasks',
    aliases: ['Project overview'],
    params: { projectId: '' },
    paramsSchema: {
      projectId: { kind: 'string' as const, required: true, description: 'Project ID' },
    },
    body: { id: 'root', component: 'Container' },
  };
  const split = splitPageSchemaForDraft(page);
  assert.deepEqual(split.dataStructure.params, page.params);
  assert.deepEqual(split.pageDefinition.paramsSchema, page.paramsSchema);
  const reopened = mergeLocodePageDraftToSchema({
    pageId: page.id,
    pageName: page.name,
    pageDefinition: JSON.stringify(split.pageDefinition),
    dataStructure: JSON.stringify(split.dataStructure),
  });
  assert.deepEqual(reopened, page);
});
