import assert from 'node:assert/strict';
import test from 'node:test';
import { buildGatewayExtProps, backendDraftToGatewayDocument } from '../src/gatewayDraft.js';

test('published Gateway metadata retains editable migration contract alongside existing metadata', () => {
  const migration = { schemaVersion: 2, order: 1, projections: { USER: { userName: 'username' } } };
  const document = {
    id: 'api',
    name: 'stage',
    type: 'api-gateway' as const,
    nodes: [],
    edges: [],
    extProps: { migration },
  };
  const extProps = buildGatewayExtProps(document, { retained: true });
  assert.deepEqual(extProps.migration, migration);
  assert.equal(extProps.retained, true);
  const read = backendDraftToGatewayDocument(
    { optApiId: 'api', extProps, schemaProps: { gatewayEditorDocument: document } },
    { id: 'api', name: 'stage' },
  );
  assert.deepEqual(read.extProps, extProps);
  assert.deepEqual(read.extProps?.migration, migration);
  assert.deepEqual(buildGatewayExtProps(read), extProps);
});
