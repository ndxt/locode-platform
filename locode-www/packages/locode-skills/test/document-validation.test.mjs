import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test('portable query diagnostics preserve valid mappings and report paging or parameter defects', () => {
  const directory = mkdtempSync(join(tmpdir(), 'locode-query-validator-'));
  const script = fileURLToPath(
    new URL('../../../skills/locode/scripts/validate-locode-json.mjs', import.meta.url),
  );
  const loadFixture = (name) =>
    JSON.parse(
      readFileSync(
        new URL(`../../schema/validation/fixtures/${name}.api.json`, import.meta.url),
        'utf8',
      ),
    );
  const currentPhase = loadFixture('current-phase');
  const bodyLookup = loadFixture('body-lookup');
  const current = structuredClone(currentPhase);
  current.nodes[1].config.pageNo = { __type__: 'variable', value: '__request_params.current' };
  const badMap = structuredClone(bodyLookup);
  badMap.nodes[1].config.queryParams = 'not-a-map';
  const badTemplate = structuredClone(bodyLookup);
  badTemplate.nodes[1].config.queryParams.recordCode.value = '=__request_body.[';
  const cases = [
    [currentPhase, []],
    [bodyLookup, []],
    [current, ['gateway.paginationPageNoReference']],
    [badMap, ['gateway.queryParamsObjectRequired']],
    [badTemplate, ['gateway.parameterExpressionMalformed']],
  ];
  try {
    for (const [index, [content, codes]] of cases.entries()) {
      const file = join(directory, `case-${index}.api.json`);
      writeFileSync(file, JSON.stringify(content));
      const result = spawnSync(process.execPath, [script, file], { encoding: 'utf8' });
      // A diagnostic is a reminder, including a definite parameter shape error.
      assert.equal(result.status, 0, result.stderr);
      const report = JSON.parse(result.stdout);
      assert.equal(report.files, 1);
      assert.equal(report.issueCount, codes.length);
      assert.deepEqual(report.failures, []);
      assert.deepEqual(
        report.reports[0].issues.map((item) => item.code),
        codes,
      );
      assert.deepEqual(report.reports[0].issues, validateDocument({ kind: 'api', content }));
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
