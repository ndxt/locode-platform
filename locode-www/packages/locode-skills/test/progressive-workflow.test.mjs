import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readSkillFile } from '../src/index.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositoryRoot = resolve(packageRoot, '..', '..');
const skillRoot = join(repositoryRoot, 'skills', 'locode');

async function read(relativePath) {
  return readFile(join(skillRoot, relativePath), 'utf8');
}

function assertOrdered(content, markers) {
  let previous = -1;
  for (const marker of markers) {
    const current = content.indexOf(marker);
    assert.notEqual(current, -1, `missing workflow marker: ${marker}`);
    assert.ok(current > previous, `workflow marker is out of order: ${marker}`);
    previous = current;
  }
}

test('Locode skill routes live multi-file creation to the progressive workflow', async () => {
  const [entry, workflow] = await Promise.all([
    read('SKILL.md'),
    read('references/live-mcp-progressive-workflow.md'),
  ]);

  assert.match(entry, /read `references\/live-mcp-progressive-workflow\.md`/);
  // The entry routes to these rules; they need not also be inlined into every Skill call.
  assert.equal(
    readSkillFile('locode', 'references/live-mcp-progressive-workflow.md'),
    workflow.replaceAll('\r\n', '\n'),
  );
  assert.match(workflow, /key-to-id map before the first commit/);
  assert.match(workflow, /standing[\s\n]+authorization/);
  assert.match(workflow, /delete a file, folder, menu/);
  assert.match(workflow, /overwrite or replace an existing target id\/path/);
  assert.match(workflow, /expand to a capability, artifact, menu, or application/);
  assert.match(workflow, /When the user explicitly requests a batch, bulk migration/);

  assertOrdered(workflow, [
    '## 1. Freeze Scope And Stable Ids',
    '## 2. Commit One Capability Folder',
    '## 3. Commit APIs One File At A Time',
    '## 4. Commit Form And Detail Pages',
    '## 5. Commit The List Page',
    '## 6. Commit The Menu Entry',
  ]);
});

test('progressive workflow enforces one successful file cycle before dependents', async () => {
  const workflow = await read('references/live-mcp-progressive-workflow.md');
  const apiSection = workflow.slice(
    workflow.indexOf('## 3. Commit APIs One File At A Time'),
    workflow.indexOf('## 4. Commit Form And Detail Pages'),
  );

  assert.match(apiSection, /exactly one file by one of these mutually exclusive transports/);
  assert.match(apiSection, /`artifacts: \[artifact\]`/);
  assert.match(apiSection, /`localFiles: \[\{ path \}\]`/);
  assert.match(apiSection, /Do not combine `artifacts` and[s\n]+`localFiles`/);
  assert.match(apiSection, /never `\.\.`/);
  assert.match(apiSection, /stage` snapshots the resolved bytes and content hash/);
  assertOrdered(apiSection, [
    '`artifact_validate`',
    '`artifact_diff`',
    '`artifact_stage`',
    '`artifact_commit`',
  ]);
  assert.match(workflow, /Advance only when the current call succeeds/);
  assert.match(workflow, /Stop the failed dependency branch immediately/);
  assert.match(workflow, /Preserve every successfully committed folder and file/);
  assert.match(workflow, /original frozen ids/);
});

test('progressive workflow verifies commit results and authoritative read-back', async () => {
  const workflow = await read('references/live-mcp-progressive-workflow.md');

  assert.match(workflow, /file_operation_commit[\s\S]+`status: "completed"`/);
  assert.match(workflow, /non-empty `revision`[\s\S]+`file_tree_list`/);
  assert.match(workflow, /find the directory[\s\n]+node at the expected path/);
  assert.match(workflow, /`committed` contains exactly the current preallocated `fileId`/);
  assert.match(workflow, /`published: false`; this is a successful draft commit, not a release/);
  assert.doesNotMatch(workflow, /`published: false` for a React Page/);
  assertOrdered(workflow, [
    'After every `artifact_commit`',
    'A fresh `file_tree_list`',
    '`file_read(fileId)` returns the authoritative remote artifact',
  ]);
  assert.match(workflow, /Compare semantic parsed content rather than formatting alone/);
});

test('progressive workflow keeps authorization boundaries and explicit batch compatibility', async () => {
  const [workflow, readme] = await Promise.all([
    read('references/live-mcp-progressive-workflow.md'),
    readFile(join(packageRoot, 'README.md'), 'utf8'),
  ]);

  assert.match(workflow, /standing[\s\n]+authorization/);
  assert.match(workflow, /delete a file, folder, menu/);
  assert.match(workflow, /overwrite or replace an existing target id\/path/);
  assert.match(workflow, /expand to a capability, artifact, menu, or application/);
  assert.match(workflow, /Do not infer authorization for database publication/);
  assert.match(workflow, /production data writes/);
  assert.match(workflow, /batch arrays remain supported/);
  assert.match(workflow, /Do not infer batch[\s\n]+mode merely from the number of requested files/);

  assert.match(readme, /API、表单\/详情页、列表页、菜单入口/);
  assert.match(readme, /validate -> diff -> stage -> commit/);
  assert.match(readme, /删除、覆盖已有目标或扩展范围仍需单独确认/);
  assert.match(readme, /不自动覆盖 DB 发布等未纳入[\s\n]+范围的高风险写/);
  assert.match(readme, /现有 MCP 批量数组协议仍兼容/);
});

test('business workflow routing reuses native capabilities without per-action Gateway wrappers', async () => {
  const [entry, actions, patterns, ontology] = await Promise.all([
    read('SKILL.md'),
    readFile(join(repositoryRoot, 'skills/locode-flow/references/action-workflow.md'), 'utf8'),
    readFile(join(repositoryRoot, 'skills/locode-flow/references/flow-patterns.md'), 'utf8'),
    readFile(join(repositoryRoot, 'skills/locode-ontology/references/objects-actions.md'), 'utf8'),
  ]);

  assert.doesNotMatch(entry, /actions to APIs/);
  assert.match(entry, /actual\s+`implementation\.kind`/);
  assert.match(entry, /reusing native workflow capabilities first/);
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
  assert.match(
    actions,
    /custom Gateway workflow APIs only when the developer explicitly requests them/,
  );
  assert.match(patterns, /query\/submit CRUD patterns above do not require wrapping/);
  assert.match(
    patterns,
    /inside a necessary business save or explicitly requested custom Gateway workflow API/,
  );
  assert.match(ontology, /rather than generating one API per semantic action/);
  assert.match(ontology, /`workflow`, `metaobject`, `function` or\s+`dde-api`/);
  assert.match(ontology, /`startApiId` only when an actual custom start API is used/);
  assert.match(ontology, /does not create an employee runtime endpoint or grant access/);
});
