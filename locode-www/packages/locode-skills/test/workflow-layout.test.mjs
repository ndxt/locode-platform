import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

test('offline workflow validation rejects malformed element ownership for new definitions', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-layout-ownership-'));
  try {
    const sample = JSON.parse(
      await readFile(
        new URL(
          '../../../skills/locode-flow/references/examples/approval-flow.flow.json',
          import.meta.url,
        ),
        'utf8',
      ),
    );
    const script = fileURLToPath(
      new URL('../../../skills/locode-flow/scripts/validate-flow-json.mjs', import.meta.url),
    );
    for (const kind of ['node', 'group', 'stage']) {
      const document = structuredClone(sample);
      const invalid = { version: 1, mode: 'auto', fixed: 'false' };
      if (kind === 'node') document.nodes[0].layout = invalid;
      if (kind === 'group')
        document.groups = [{ id: 'g', x: 0, y: 0, width: 100, height: 100, layout: invalid }];
      if (kind === 'stage') document.stages = [{ stageCode: 'stage-1', layout: invalid }];
      const file = join(root, `${kind}.flow.json`);
      await writeFile(file, JSON.stringify(document));
      const result = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stdout + result.stderr, /FLOW_LAYOUT_INVALID_ELEMENT_METADATA/);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
