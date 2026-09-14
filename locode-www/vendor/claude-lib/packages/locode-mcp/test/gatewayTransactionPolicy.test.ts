import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backendDraftToGatewayDocument,
  buildGatewayExtProps,
  type LocodeGatewayDocument,
} from '../src/gatewayDraft.js';

const document: LocodeGatewayDocument = {
  id: 'test',
  name: 'test',
  type: 'api-gateway',
  nodes: [],
  edges: [],
};

test('explicit transaction policy reaches actual backend extProps and invalid policies fail closed', () => {
  for (const transactionErrorPolicy of ['rollbackOnError', 'commitPartial']) {
    const result = buildGatewayExtProps(
      { ...document, meta: { transactionErrorPolicy } },
      { custom: true },
    );
    assert.equal(result.transactionErrorPolicy, transactionErrorPolicy);
    assert.equal(result.custom, true);
  }
  for (const transactionErrorPolicy of ['', 'typo', null, false, {}]) {
    assert.throws(
      () => buildGatewayExtProps({ ...document, meta: { transactionErrorPolicy } }),
      /transactionErrorPolicy/,
    );
  }
  assert.equal(buildGatewayExtProps(document).transactionErrorPolicy, undefined);
});

test('read and resave preserve backend transaction policy with or without stored editor JSON', () => {
  for (const stored of [false, true]) {
    const draft = {
      extProps: JSON.stringify({ transactionErrorPolicy: 'rollbackOnError' }),
      ...(stored
        ? {
            schemaProps: {
              gatewayEditorDocument: {
                ...document,
                meta: { transactionErrorPolicy: 'commitPartial' },
              },
            },
          }
        : { dataOptDescJson: { nodes: [], edges: [] } }),
    };
    const result = backendDraftToGatewayDocument(draft, { id: 'test', name: 'test' });
    assert.equal(result.meta?.transactionErrorPolicy, 'rollbackOnError');
    assert.equal(buildGatewayExtProps(result).transactionErrorPolicy, 'rollbackOnError');
  }
});
