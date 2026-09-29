import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectFlowTopologyIssues } from '../../../skills/locode-flow/scripts/workflow-topology.mjs';

const cases = JSON.parse(
  readFileSync(
    new URL('../../schema/tests/fixtures/workflow-topology.json', import.meta.url),
    'utf8',
  ),
);
for (const { name, document, codes } of cases) {
  test(`portable topology: ${name}`, () => {
    const before = JSON.stringify(document);
    assert.deepEqual(
      [...new Set(collectFlowTopologyIssues(document).map((issue) => issue.code))],
      codes,
    );
    assert.equal(JSON.stringify(document), before);
  });
}
