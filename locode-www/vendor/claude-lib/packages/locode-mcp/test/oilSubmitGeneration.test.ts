import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('submit projection matches the DDE evaluator fixture and reports unverified business acceptance', () => {
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'test/generateOilSubmitDraft.ts'],
    {
      cwd: fileURLToPath(new URL('../', import.meta.url)),
      encoding: 'utf8',
      env: { ...process.env, LOCODE_ACCEPTANCE_B_USER_CODE: 'Uscubjwi' },
    },
  );
  assert.equal(result.status, 0, result.stderr);
  const root = new URL('../../../../../../', import.meta.url);
  const report = JSON.parse(
    readFileSync(
      new URL(
        'locode-platform-core/target/ontology-generation/oil-outbound/submit-draft-report.json',
        root,
      ),
      'utf8',
    ),
  );
  const fixture = JSON.parse(
    readFileSync(
      new URL(
        'locode-platform-core/src/test/resources/ontology/oil-outbound-submit-backend.json',
        root,
      ),
      'utf8',
    ),
  );
  assert.deepEqual(report.backend, fixture);
  assert.ok(Array.isArray(report.validation));
  assert.equal(
    report.validation.some((issue: { level: string }) => issue.level === 'error'),
    false,
    JSON.stringify(report.validation),
  );
  assert.equal(report.runnable, false);
  assert.equal(report.extProps.transactionErrorPolicy, 'rollbackOnError');
  assert.ok(report.blockers.some((value: string) => value.includes('atomicity')));
  assert.ok(report.blockers.some((value: string) => value.includes('Concurrent')));
});
