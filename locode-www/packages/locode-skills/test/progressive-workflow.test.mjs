import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageRoot, '..', '..');
const skillRoot = join(repositoryRoot, 'skills', 'locode');

async function read(relativePath) {
  return readFile(join(skillRoot, relativePath), 'utf8');
}

test('business workflow routing reuses native capabilities without per-action Gateway wrappers', async () => {
  const [entry, actions, patterns, ontology] = await Promise.all([
    read('SKILL.md'),
    readFile(join(repositoryRoot, 'skills/locode-flow/references/action-workflow.md'), 'utf8'),
    readFile(join(repositoryRoot, 'skills/locode-flow/references/flow-patterns.md'), 'utf8'),
    readFile(join(repositoryRoot, 'skills/locode-ontology/references/objects-actions.md'), 'utf8'),
  ]);

  assert.doesNotMatch(entry, /actions to APIs/);
  assert.match(entry, /actual\s+`implementation\.kind`/);
  assert.match(entry, /reusing native\s+workflow capabilities first/);
  assert.doesNotMatch(actions, /Use `callGateway` for backend calls/);
  assert.match(actions, /Use `callGateway` for a selected Gateway API/);
  assert.match(actions, /Prefer\s+a thin business save chain/);
  assert.match(
    actions,
    /`create-flow`\/`submit-flow` operators may participate in that necessary business save/,
  );
  assert.match(actions, /current page\/runtime's verified native workflow integration contract/);
  assert.match(actions, /Gateway node names are not PageSchema Action types/);
  assert.match(actions, /Direct page HTTP is not required by\s+native workflow reuse/);
  assert.match(
    actions,
    /management REST endpoint guarded by `requireAdmin` is not an ordinary employee runtime entry/,
  );
  assert.match(
    actions,
    /unavailable, report that concrete platform gap instead of inventing an endpoint/,
  );
  assert.match(patterns, /query\/submit CRUD patterns above do not require wrapping/);
  assert.match(patterns, /inside a necessary business save/);
  assert.match(ontology, /rather than generating one API per semantic action/);
  assert.match(ontology, /`workflow`, `metaobject`, `function` or\s+`dde-api`/);
  assert.match(ontology, /`startApiId` only when an actual custom start API is used/);
  assert.match(ontology, /does not create an employee runtime endpoint or grant access/);
});
