import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectWorkflowLayout } from '../../../skills/locode-flow/scripts/workflow-layout.mjs';
import { workflowLayoutCases } from './workflow-layout-fixtures.mjs';

for (const fixture of workflowLayoutCases) {
  test(`portable geometry: ${fixture.name}`, () => {
    const before = JSON.stringify(fixture.document);
    const quality = inspectWorkflowLayout(fixture.document);
    assert.deepEqual([...new Set(quality.issues.map((issue) => issue.code))], fixture.codes);
    assert.equal(JSON.stringify(fixture.document), before);
  });
}
