import assert from 'node:assert/strict';
import test from 'node:test';
import { comparePublishedContract, missingSchemaDescriptions } from './contract-verification.mjs';

const status = {
  optApiId: 'api',
  status: 'published',
  hasPublishedVersion: true,
  draftDigest: 'same',
  publishedDigest: 'same',
  contentRevision: '1',
};
const metadata = {
  params: [],
  requestBody: { schema: { type: 'object' } },
  responses: [{ statusCode: '200' }],
  optDesc: 'description',
  fakeData: '{"a":1}',
};
const doc = {
  optApiId: 'api',
  parameters: [],
  requestBody: { schema: { type: 'object' } },
  responses: [{ statusCode: '200' }],
  optDesc: 'description',
  fakeData: { a: 1 },
};

test('current published equality preserves unknown semantic and runtime acceptance', () => {
  const result = comparePublishedContract(metadata, doc, status, structuredClone(status));
  assert.equal(result.currentPublished, true);
  assert.ok(Object.values(result.metadataAgreement).every((value) => value === true));
  assert.equal(result.semanticAcceptance, null);
  assert.equal(result.runtimeAcceptance, null);
});
test('draft edits and concurrent publication changes cannot receive an equality pass', () => {
  for (const [before, after] of [
    [status, { ...status, contentRevision: '2' }],
    [
      { ...status, status: 'modified', draftDigest: 'new' },
      { ...status, status: 'modified', draftDigest: 'new' },
    ],
  ]) {
    const result = comparePublishedContract(metadata, doc, before, after);
    assert.equal(result.currentPublished, false);
    assert.ok(Object.values(result.metadataAgreement).every((value) => value === null));
  }
});
test('wrong or missing document identity remains explicitly unverifiable', () => {
  for (const document of [undefined, { ...doc, optApiId: 'other' }]) {
    const result = comparePublishedContract(metadata, document, status, status);
    assert.ok(Object.values(result.metadataAgreement).every((value) => value === null));
  }
});
test('missing metadata is not equated to empty arrays and null is not a fake default', () => {
  assert.equal(comparePublishedContract({}, doc, status, status).metadataAgreement.params, null);
  assert.equal(
    comparePublishedContract({ fakeData: '{"a":null}' }, doc, status, status).metadataAgreement
      .fakeData,
    false,
  );
  assert.equal(
    comparePublishedContract(metadata, { ...doc, responses: [] }, status, status).metadataAgreement
      .responses,
    false,
  );
});
test('nested response fields and alternatives retain missing descriptions', () => {
  const schema = {
    properties: {
      items: {
        type: 'array',
        description: 'items',
        items: { properties: { quantity: { type: 'integer' } } },
      },
    },
    oneOf: [{ properties: { error: { type: 'string', description: ' ' } } }],
  };
  assert.deepEqual(missingSchemaDescriptions(schema), [
    '$.properties.items.items.properties.quantity',
    '$.oneOf[0].properties.error',
  ]);
  assert.deepEqual(missingSchemaDescriptions(null), ['$']);
});
