import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { generateOntologyPageDrafts } from '../src/ontologyPageDraft.js';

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

test('real oil model produces valid review pages with every visible field traced and no business execution', () => {
  const model = fixture();
  const original = JSON.stringify(model);
  const result = generateOntologyPageDrafts(model);
  assert.equal(result.runnable, false);
  assert.equal(result.pages.length, 2);
  assert.equal(result.trace.length, 13);
  assert.deepEqual(result.issues, []);
  assert.ok(result.validation.every((item) => item.ok && item.issues.length === 0));
  assert.equal(JSON.stringify(model), original);
  for (const page of result.pages) {
    assert.equal(page.dataSources, undefined);
    assert.equal(page.methods, undefined);
  }
  const text = JSON.stringify(result.pages);
  assert.ok(text.includes('单据审核通过（未出库）'));
  assert.ok(text.includes('"precision":2'));
  assert.ok(text.includes('单位：升'));
});

test('changing requiredness or enum labels updates only the owning object page', () => {
  const model = fixture();
  const before = generateOntologyPageDrafts(model);
  model.objects[1].properties.find((item: { id: string }) => item.id === 'unit').required = true;
  const changed = generateOntologyPageDrafts(model);
  assert.deepEqual(before.pages[0], changed.pages[0]);
  assert.notDeepEqual(before.pages[1], changed.pages[1]);
  assert.deepEqual(before.trace, changed.trace);
  model.valueTypes[0].values[2].label = '新审核标签';
  const relabeled = generateOntologyPageDrafts(model);
  assert.notDeepEqual(changed.pages[0], relabeled.pages[0]);
  assert.deepEqual(changed.pages[1], relabeled.pages[1]);
});

test('missing and duplicate enum contracts do not invent editable choices', () => {
  for (const valueTypes of [[], [...fixture().valueTypes, ...fixture().valueTypes]]) {
    const result = generateOntologyPageDrafts({ ...fixture(), valueTypes });
    assert.deepEqual(result.issues, [
      { field: 'outboundRequest.reviewState', code: 'enum-contract-unavailable' },
    ]);
    assert.ok(!result.trace.some((item) => item.field.endsWith('.reviewState')));
  }
});

test('hidden/masked fields are omitted and unprojected constraints are explicit', () => {
  const model = fixture();
  model.objects[0].properties[0].sensitive = 'hide';
  model.objects[0].properties[1].sensitive = 'mask';
  model.objects[1].properties[4].constraints = [{ kind: 'range', min: 1 }];
  const result = generateOntologyPageDrafts(model);
  assert.equal(result.trace.length, 11);
  assert.deepEqual(result.issues, [
    { field: 'outboundLine.quantity', code: 'constraints-not-projected' },
  ]);
  assert.ok(!JSON.stringify(result.pages).includes('单据主键'));
  assert.ok(!JSON.stringify(result.pages).includes('出库单号'));
});

test('duplicate semantic identity fails instead of producing colliding editor node ids', () => {
  const model = fixture();
  model.objects.push(model.objects[0]);
  assert.throws(() => generateOntologyPageDrafts(model), /对象语义标识/);
  const properties = fixture();
  properties.objects[0].properties.push(properties.objects[0].properties[0]);
  assert.throws(() => generateOntologyPageDrafts(properties), /属性语义标识/);
});

test('unknown scale is not defaulted and an invalid scale cannot generate a numeric control', () => {
  const model = fixture();
  const quantity = model.objects[1].properties.find(
    (item: { id: string }) => item.id === 'quantity',
  );
  delete quantity.scale;
  assert.ok(!JSON.stringify(generateOntologyPageDrafts(model).pages).includes('precision'));
  quantity.scale = 1.5;
  assert.deepEqual(generateOntologyPageDrafts(model).issues, [
    { field: 'outboundLine.quantity', code: 'invalid-numeric-scale' },
  ]);
});
