import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { generateOntologyTableDrafts } from '../src/ontologyTableDraft.js';

const fixture = () =>
  JSON.parse(
    readFileSync(
      new URL(
        '../../../../../../locode-platform-core/src/test/resources/ontology/acceptance/oil-outbound-candidate.ontology.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
const options = {
  resourceId: 'test-resource',
  tableNames: {
    outboundRequest: 'ont_test_outbound_request',
    outboundLine: 'ont_test_outbound_line',
  },
  stringLength: 128,
  numericPrecision: 18,
};

test('table projection keeps semantic property names, key/requiredness, confirmed scale and trace', () => {
  const model = fixture();
  const result = generateOntologyTableDrafts(model, options);
  assert.equal(result.ready, true);
  assert.equal(result.trace.length, 13);
  const quantity = result.tables[1].columns.find((column) => column.propertyName === 'quantity')!;
  assert.equal(quantity.scale, 2);
  assert.equal(quantity.maxLength, 18);
  assert.equal(quantity.mandatory, true);
  assert.ok(quantity.columnComment!.includes('单位：升'));
  assert.equal(result.tables[0].columns[0].columnName, 'request_id');
  assert.equal(result.tables[0].columns[0].primaryKey, true);
  assert.ok(result.tables.every((table) => table.confirmWrite === false));
});

test('unknown numeric precision blocks preparation instead of inheriting a money/integer default', () => {
  const model = fixture();
  delete model.objects[1].properties[4].scale;
  const result = generateOntologyTableDrafts(model, options);
  assert.equal(result.ready, false);
  assert.deepEqual(result.issues, [
    { field: 'outboundLine.quantity', code: 'numeric-scale-required' },
  ]);
});

test('derived fields do not create columns and hidden primary keys cannot become keyless tables', () => {
  const model = fixture();
  model.objects[0].properties[0].sensitive = 'hide';
  model.objects[1].properties[4].derived = true;
  const result = generateOntologyTableDrafts(model, options);
  assert.equal(result.ready, false);
  assert.ok(result.issues.some((issue) => issue.code === 'primary-key-unavailable'));
  assert.ok(!result.tables[1].columns.some((column) => column.propertyName === 'quantity'));
});

test('different semantic identifiers cannot map to the same physical column', () => {
  const model = fixture();
  model.objects[0].properties.push({ id: 'request_id', displayName: '冲突字段', type: 'string' });
  assert.throws(() => generateOntologyTableDrafts(model, options), /映射冲突/);
});
