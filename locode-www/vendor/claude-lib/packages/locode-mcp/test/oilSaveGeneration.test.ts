import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('current model generates exactly the backend graph exercised by Java operator tests', () => {
  const result = spawnSync(process.execPath, ['--import', 'tsx', 'test/generateOilSaveDraft.ts'], {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const root = new URL('../../../../../../', import.meta.url);
  const report = JSON.parse(
    readFileSync(
      new URL(
        'locode-platform-core/target/ontology-generation/oil-outbound/save-draft-report.json',
        root,
      ),
      'utf8',
    ),
  );
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        'locode-platform-core/src/test/resources/ontology/oil-outbound-save-backend.json',
        root,
      ),
      'utf8',
    ),
  );
  assert.deepEqual(report.backend, fixture, '模型/生成器变化后必须重审并更新算子测试用例');
  assert.ok(Array.isArray(report.validation));
  assert.equal(
    report.validation.some((issue: { level: string }) => issue.level === 'error'),
    false,
    JSON.stringify(report.validation),
  );
});
