import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = new URL('../../../../', import.meta.url);
const validator = fileURLToPath(
  new URL('locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs', repositoryRoot),
);
const sourcePath = new URL(
  'locode-platform-core/src/test/resources/ontology/pilot/approval-pilot.ontology.json',
  repositoryRoot,
);

async function validateCase(model) {
  const tempRoot = await mkdtemp(join(tmpdir(), 'ontology-tracking-schema-'));
  try {
    const documentPath = join(tempRoot, 'model.ontology.json');
    const body = JSON.stringify(model);
    await writeFile(documentPath, body);
    const result = spawnSync(process.execPath, [validator, documentPath], { encoding: 'utf8' });
    assert.equal(await readFile(documentPath, 'utf8'), body, 'validation must never rewrite clues');
    return result;
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

test('canonical tracking clues are preserved as one review warning without blocking core validity', async () => {
  const model = JSON.parse(await readFile(sourcePath, 'utf8'));
  model.actions[0].implementation = {
    kind: 'gateway-node',
    gatewayFileId: 'native-gateway-file',
    nodeId: 'node_record',
  };
  const result = await validateCase(model);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /1 warning\(s\), requires review/);
  assert.equal(result.stderr.match(/warning · ONT-IMPL-407/g)?.length, 1);
  assert.match(result.stderr, /Implementation association needs verification/);
  assert.match(result.stderr, /does not mean the action is unimplemented/);
  assert.match(result.stderr, /Original content is preserved/);
  assert.match(result.stderr, /\$\.actions\[0\]\.implementation/);
  assert.match(result.stderr, /gatewayFileId/);
  assert.match(result.stderr, /kind: must be one of/);
  assert.match(result.stdout, /document checks completed with shared rules/);
});

test('requirements design without an implementation association produces no warning, as does supported API node tracking', async () => {
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));
  for (const implementation of [
    undefined,
    { kind: 'dde-api', optApiId: 'api-identity', nodeId: 'node_record' },
  ]) {
    const model = structuredClone(source);
    if (implementation === undefined) delete model.actions[0].implementation;
    else model.actions[0].implementation = implementation;
    const result = await validateCase(model);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
  }
});

test('tracking warnings cannot hide an unrelated core schema error', async () => {
  const model = JSON.parse(await readFile(sourcePath, 'utf8'));
  model.actions[0].implementation = { kind: 'dde-api' };
  delete model.ontologyId;
  const result = await validateCase(model);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /ontologyId: required property is missing/);
  assert.match(result.stderr, /warning · ONT-IMPL-407/);
});

test('technical tracking containers retain core type errors', async () => {
  const source = JSON.parse(await readFile(sourcePath, 'utf8'));
  for (const implementation of ['broken', [], null]) {
    const model = structuredClone(source);
    model.actions[0].implementation = implementation;
    const result = await validateCase(model);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /implementation: expected object/);
    assert.doesNotMatch(result.stderr, /warning\(s\)/);
  }
});

test('portable installed Skill runs the shared body rules without workspace dependencies or schema fetches', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'ontology-installed-skill-'));
  try {
    const scripts = join(tempRoot, 'installed', 'locode-ontology', 'scripts');
    await mkdir(scripts, { recursive: true });
    for (const file of ['validate-ontology-json.mjs', 'ontology-validation.mjs'])
      await copyFile(
        new URL(file, new URL('.', `file:///${validator.replaceAll('\\', '/')}`)),
        join(scripts, file),
      );
    const model = JSON.parse(await readFile(sourcePath, 'utf8'));
    model.objects.push(structuredClone(model.objects[0]));
    const target = join(tempRoot, 'model.ontology.json');
    const before = JSON.stringify(model);
    await writeFile(target, before);
    const result = spawnSync(
      process.execPath,
      [join(scripts, 'validate-ontology-json.mjs'), target],
      { cwd: tempRoot, encoding: 'utf8' },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /ONT-SEM-001/);
    assert.match(result.stdout, /shared rules 2026-10-23.2/);
    assert.equal(await readFile(target, 'utf8'), before);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});
