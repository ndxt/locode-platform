import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDocument } from '../../../skills/locode/scripts/document-validation.mjs';

test('portable CLI presents the generated rule result unchanged and treats issues as reminders', () => {
  const directory = mkdtempSync(join(tmpdir(), 'locode-shared-validator-'));
  const script = fileURLToPath(
    new URL('../../../skills/locode/scripts/validate-locode-json.mjs', import.meta.url),
  );
  const documents = [
    {
      kind: 'page',
      suffix: 'page',
      content: { id: 'page', name: 'Page', body: { component: 'Model' } },
    },
    {
      kind: 'mobile',
      suffix: 'mobile',
      content: {
        id: 'mobile',
        name: 'Mobile',
        surface: 'mobile',
        body: { component: 'Container', if: false },
      },
    },
    {
      kind: 'api',
      suffix: 'api',
      content: { id: 'api', name: 'API', type: 'api-gateway', nodes: [], edges: [] },
    },
    {
      kind: 'flow',
      suffix: 'flow',
      content: { id: 'flow', name: 'Flow', type: 'workflow-flow', attrs: {}, nodes: [], edges: [] },
    },
  ];
  try {
    for (const sample of documents) {
      const file = join(directory, `sample.${sample.suffix}.json`);
      writeFileSync(file, JSON.stringify(sample.content));
      const result = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      const report = JSON.parse(result.stdout);
      assert.deepEqual(
        report.reports[0].issues,
        validateDocument({ kind: sample.kind, content: sample.content }),
      );
      assert.equal(report.issueCount, report.reports[0].issues.length);
      assert.deepEqual(report.failures, []);
    }
    const broken = join(directory, 'broken.page.json');
    writeFileSync(broken, '{');
    const failure = spawnSync(process.execPath, [script, broken], { encoding: 'utf8' });
    assert.equal(failure.status, 1);
    assert.equal(JSON.parse(failure.stdout).failures[0].file, broken);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
