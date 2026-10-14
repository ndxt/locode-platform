import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { validateFixture } from './validate-ontology-acceptance-fixture.mjs';

const fixture = JSON.parse(await readFile(new URL('../../resources/ontology/acceptance/scenario.fixture.json', import.meta.url), 'utf8'));
test('isolated fixtures have exact amounts, legal journeys and timezone-aware statistics', () => {
  const result = validateFixture(fixture);
  assert.equal(result.analyticsTotal, '35.50');
  assert.deepEqual(result.anomalyIds, ['stat-null']);
});
for (const [name, mutate] of [
  ['incorrect authoritative total', (f) => { f.business.requests[0].amount = '0.01'; }],
  ['orphan detail', (f) => { f.business.lines[0].requestId = 'missing'; }],
  ['duplicate detail identity', (f) => { f.business.lines[1].id = f.business.lines[0].id; }],
  ['non-integer quantity', (f) => { f.business.lines[0].quantity = 1.5; }],
  ['floating money input', (f) => { f.business.lines[0].unitPrice = 10; }],
  ['terminal action repetition', (f) => { f.business.journeys[0].actions.push('approve'); }],
  ['join fanout counted as additional money', (f) => { f.analytics.expected.total = '61.00'; }],
  ['UTC dates substituted for business dates', (f) => { f.analytics.expected.dailyTotals = { '2026-09-10': '35.50' }; }],
  ['missing anomaly evidence', (f) => { f.analytics.expected.anomalyIds = []; }],
]) {
  test(`rejects ${name}`, () => {
    const changed = structuredClone(fixture);
    mutate(changed);
    assert.throws(() => validateFixture(changed));
  });
}
