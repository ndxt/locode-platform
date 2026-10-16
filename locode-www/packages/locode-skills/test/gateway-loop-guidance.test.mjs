import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readSkillFile } from '../src/index.mjs';

const referenceRoot = new URL('../../../skills/locode-api/references/', import.meta.url);
const read = (path) => readFile(new URL(path, referenceRoot), 'utf8');
const startPath = 'usage/gateway-flow/loop-start.md';
const endPath = 'usage/gateway-flow/loop-end.md';

test('loop references are generated from canonical contracts and link bundled authored usage', async () => {
  const root = await mkdtemp(join(tmpdir(), 'locode-loop-guidance-'));
  try {
    execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL('../../../skills/locode-api/scripts/generate-api-node-refs.mjs', import.meta.url),
        ),
        '--output-dir',
        root,
      ],
      { stdio: 'pipe' },
    );
    for (const path of ['gateway-flow/loop-start.md', 'gateway-flow/loop-end.md', 'index.md']) {
      const actual = (await read(`nodes/${path}`)).replaceAll('\r\n', '\n');
      assert.equal(actual, await readFile(join(root, path), 'utf8'));
      assert.equal(readSkillFile('locode-api', `references/nodes/${path}`), actual);
      if (path !== 'index.md') {
        assert.ok(actual.includes(`skill://locode-api/references/usage/${path}`));
      }
    }
    for (const path of [startPath, endPath]) {
      assert.equal(readSkillFile('locode-api', `references/${path}`), await read(path));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('loop topology uses engine iteration with a forward exit and no fabricated backedge', async () => {
  const start = await read(startPath);
  const end = await read(endPath);
  assert.match(start, /prepare → loop-start → body → loop-end → after/);
  assert.match(start, /Do not add a backedge/);
  assert.match(start, /Do not wire the post-loop work directly from `loop-start`/);
  assert.match(start, /use an `end` node as a loop boundary/);
  assert.match(end, /Do not add an explicit backedge/);
});

test('forEach exposes the current item by actual loop ID and preserves empty-input behavior', async () => {
  const content = await read(startPath);
  assert.match(content, /bizModel\.getDataSet\('node_each'\)/);
  assert.match(content, /node_each\.flowInstId/);
  assert.match(content, /does not create `node_each\.item`/);
  assert.match(content, /automatic `index` field/);
  assert.match(content, /empty `forEach` input skips all body nodes/);
  assert.match(content, /reaches `after` once/);
  assert.match(content, /body dataset may\r?\nnot exist/);
});

test('loop-end does not fabricate a dataset or automatic aggregation', async () => {
  const usage = await read(endPath);
  const contract = await read('nodes/gateway-flow/loop-end.md');
  const index = await read('nodes/index.md');
  assert.match(usage, /does not create a dataset with its own ID/);
  assert.match(usage, /does not automatically aggregate body/);
  assert.match(usage, /last written values, not one result per item/);
  assert.match(contract, /不创建数据集或自动汇总/);
  assert.doesNotMatch(contract + index, /结束当前循环体并输出汇总结果/);
  assert.match(contract, /`input`: 输入; any/);
  assert.match(contract, /`output`: 输出; any/);
});

test('collection examples initialize once and explicitly append to the writable target dataset', async () => {
  const content = await read(endPath);
  const examples = [...content.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((match) =>
    JSON.parse(match[1]),
  );
  assert.deepEqual(examples, [
    {
      targetData: { __type__: 'leftValue', value: 'collected' },
      assignType: 'assign',
      data: [],
    },
    {
      targetData: { __type__: 'leftValue', value: 'collected' },
      assignType: 'append',
      data: { __type__: 'variable', value: 'node_verify' },
    },
  ]);
  assert.match(content, /after` reads `collected`/);
  assert.match(content, /for zero items it must remain the initialized empty collection/);
  const assignment = await read('usage/gateway-data-proc/assignment.md');
  assert.match(assignment, /collection selected by `targetData`/);
  assert.match(assignment, /`property` does not select the append destination/);
  assert.doesNotMatch(assignment, /Append data under the named `property` list/);
});

test('nested scopes, bounded input and mutation retry rules remain explicit', async () => {
  const start = await read(startPath);
  const end = await read(endPath);
  assert.match(start, /Nested loops need distinct start\/end node IDs/);
  assert.match(start, /To preserve grouping, wrap the outer item's identity/);
  assert.match(start, /Appending the inner\r?\narray directly concatenates its records/);
  assert.match(start, /separate outer collection/);
  assert.match(start, /loop does not fetch more query pages/);
  assert.match(start, /finite `maxLoopTimes`/);
  assert.match(end, /retryCount: 0/);
  assert.match(end, /unknown external result must be read back by its original/);
});
