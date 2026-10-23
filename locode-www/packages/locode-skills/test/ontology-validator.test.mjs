import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const repositoryRoot = new URL('../../../../', import.meta.url);
const validator = fileURLToPath(
  new URL('locode-www/skills/locode-ontology/scripts/validate-ontology-json.mjs', repositoryRoot),
);
const canonicalSchema = fileURLToPath(
  new URL(
    'locode-platform-core/src/main/resources/ontology/ontology-schema-v1.json',
    repositoryRoot,
  ),
);
const sourcePath = new URL(
  'locode-platform-core/src/test/resources/ontology/pilot/approval-pilot.ontology.json',
  repositoryRoot,
);

async function validateCase(model, schema = canonicalSchema) {
  const tempRoot = await mkdtemp(join(tmpdir(), 'ontology-tracking-schema-'));
  try {
    const documentPath = join(tempRoot, 'model.ontology.json');
    const body = JSON.stringify(model);
    await writeFile(documentPath, body);
    let schemaPath = schema;
    if (typeof schema !== 'string') {
      schemaPath = join(tempRoot, 'schema.json');
      await writeFile(schemaPath, JSON.stringify(schema));
    }
    const result = spawnSync(process.execPath, [validator, documentPath, '--schema', schemaPath], {
      encoding: 'utf8',
    });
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
  assert.match(result.stderr, /1 schema warning\(s\), requires review/);
  assert.equal(result.stderr.match(/warning · ONT-IMPL-407/g)?.length, 1);
  assert.match(result.stderr, /实现关联待核实 \/ Implementation association needs verification/);
  assert.match(result.stderr, /does not mean the action is unimplemented/);
  assert.match(result.stderr, /Original content is preserved/);
  assert.match(result.stderr, /\$\.actions\[0\]\.implementation/);
  assert.match(result.stderr, /gatewayFileId/);
  assert.match(result.stderr, /kind: must be one of/);
  assert.match(result.stdout, /semantic and implementation checks pending/);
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
    assert.doesNotMatch(result.stderr, /schema warning/);
  }
});

test('diagnostic severity and grouping follow supplied schema annotations rather than ontology paths', async () => {
  const schema = {
    type: 'object',
    properties: {
      evidence: {
        $ref: '#/$defs/clue',
        'x-diagnostic-severity': 'warning',
        'x-diagnostic-code': 'FIXTURE-TRACKING',
      },
    },
    $defs: {
      clue: {
        type: 'object',
        required: ['identity'],
        properties: {
          kind: { enum: ['known'] },
          core: {
            type: 'integer',
            'x-diagnostic-severity': 'error',
            'x-diagnostic-code': 'FIXTURE-CORE',
          },
        },
        additionalProperties: false,
      },
    },
  };
  const result = await validateCase(
    { evidence: { kind: 'unknown', extra: true, core: 'broken' } },
    schema,
  );
  assert.equal(result.status, 1);
  assert.equal(result.stderr.match(/warning · FIXTURE-TRACKING/g)?.length, 1);
  assert.match(result.stderr, /identity: required property is missing/);
  assert.match(result.stderr, /extra: additional property is not allowed/);
  assert.match(result.stderr, /error · FIXTURE-CORE · \$\.evidence\.core/);
});
