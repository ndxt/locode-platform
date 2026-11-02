import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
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

test('portable geometry retains malformed ownership diagnostics in its own layout inspection', async () => {
  const sample = JSON.parse(
    await readFile(
      new URL(
        '../../../skills/locode-flow/references/examples/approval-flow.flow.json',
        import.meta.url,
      ),
      'utf8',
    ),
  );
  for (const kind of ['node', 'group', 'stage']) {
    const document = structuredClone(sample);
    const invalid = { version: 1, mode: 'auto', fixed: 'false' };
    if (kind === 'node') document.nodes[0].layout = invalid;
    if (kind === 'group')
      document.groups = [{ id: 'g', x: 0, y: 0, width: 100, height: 100, layout: invalid }];
    if (kind === 'stage') document.stages = [{ stageCode: 'stage-1', layout: invalid }];
    assert.equal(
      inspectWorkflowLayout(document).issues.some(
        (issue) => issue.code === 'FLOW_LAYOUT_INVALID_ELEMENT_METADATA',
      ),
      true,
    );
  }
});
