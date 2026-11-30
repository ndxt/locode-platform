import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { inspectInstallation, installSkills, readSkillFile } from '../src/index.mjs';

const references = new URL('../../../skills/locode-api/references/', import.meta.url);
const definitionPath = 'nodes/gateway-data-proc/define-data.md';
const usagePath = 'usage/gateway-data-proc/define-data.md';
const read = (path) => readFile(new URL(path, references), 'utf8');

function assertDefineDataGuidance(definition, usage) {
  assert.match(definition, /`input`: [^\n]*; any/);
  assert.match(definition, /`output`: [^\n]*; any/);
  assert.match(usage, /object, array or scalar/);
  assert.match(usage, /prior node's output to this node's `input`/);
  assert.match(usage, /edge schedules execution/);
  assert.match(usage, /named\r?\ndataset reference does not schedule its producer/);
  assert.doesNotMatch(usage, /no input port|do not invent an incoming handle|port is `object`/);
}

test('define-data guidance follows generated execution ports and preserves every output shape', async (t) => {
  const output = await mkdtemp(join(tmpdir(), 'define-data-reference-'));
  t.after(() => rm(output, { recursive: true, force: true }));
  execFileSync(
    process.execPath,
    [
      fileURLToPath(
        new URL('../../../skills/locode-api/scripts/generate-api-node-refs.mjs', import.meta.url),
      ),
      '--output-dir',
      output,
    ],
    { stdio: 'pipe' },
  );
  const definition = await read(definitionPath);
  assert.equal(
    definition.replaceAll('\r\n', '\n'),
    await readFile(join(output, 'gateway-data-proc/define-data.md'), 'utf8'),
  );
  assertDefineDataGuidance(definition, await read(usagePath));
  assert.equal(
    readSkillFile('locode-api', `references/${definitionPath}`),
    definition.replaceAll('\r\n', '\n'),
  );
});

test('native skill installation delivers the current define-data contract and authored usage together', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'define-data-installation-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  await installSkills({ client: 'codex', home, cwd: home });
  const inspection = await inspectInstallation({ client: 'codex', home, cwd: home });
  assert.equal(inspection.ok, true, JSON.stringify(inspection));
  const apiSkill = inspection.installed.find((skill) => skill.name === 'locode-api');
  assert.equal(apiSkill?.current, true);
  const installed = join(home, '.agents/skills/locode-api/references');
  const definition = await readFile(join(installed, definitionPath), 'utf8');
  const usage = await readFile(join(installed, usagePath), 'utf8');
  assert.equal(definition, (await read(definitionPath)).replaceAll('\r\n', '\n'));
  assert.equal(usage, (await read(usagePath)).replaceAll('\r\n', '\n'));
  assertDefineDataGuidance(definition, usage);
});

test('metadata get guidance preserves body and prior sources separately from the standard GET recipe', async () => {
  for (const path of [
    'validation-rules.md',
    'checklist.md',
    'recipes/metadata-query-base.md',
    'usage/gateway-database/query.md',
  ]) {
    const guidance = await read(path);
    assert.match(guidance, /__request_body/);
    assert.match(guidance, /prior node|prior dataset/);
    assert.match(guidance, /standard detail GET/i);
    assert.doesNotMatch(guidance, /Metadata detail `queryType: "get"` nodes omit `queryParams`/);
  }
  const usage = await read('usage/gateway-database/query.md');
  const example = JSON.parse(/```json\r?\n([\s\S]*?)\r?\n```/.exec(usage)[1]);
  assert.deepEqual(example, {
    tableId: '<metadataTableId>',
    queryType: 'get',
    isAppendRequestParams: false,
    queryParams: { id: { __type__: 'template', value: '=__request_body.id' } },
  });
});
