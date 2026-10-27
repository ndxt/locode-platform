import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { computeDirectoryDigestSync } from '../packages/locode-skills/src/manifest.mjs';
import { createSyncPayload, validateRemoteRoot } from './sync-cloud-agent-skills.mjs';
import { activateSkills } from './sync-cloud-agent-skills-remote.mjs';

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'locode-skill-sync-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stage = join(root, '.skills-sync-123-456');
  mkdirSync(stage);
  const manifest = createSyncPayload(stage);
  const old = join(root, 'skills/locode/references');
  mkdirSync(old, { recursive: true });
  writeFileSync(join(old, 'saved-test-workflow.md'), 'old managed guide');
  return { root, stage, manifest, old };
}

test('activation removes retired discoveries, preserves backup, and verifies all canonical digests', async (t) => {
  const { root, stage, manifest } = fixture(t);
  mkdirSync(join(root, 'skills/locode-application-map'));
  writeFileSync(join(root, 'skills/locode-application-map/SKILL.md'), 'retired skill');
  writeFileSync(join(root, 'skills/locode.zip'), 'old product archive');
  const receipt = await activateSkills(root, stage, computeDirectoryDigestSync);
  assert.equal(receipt.skillCount, manifest.skills.length);
  assert.deepEqual(
    readdirSync(join(root, 'skills')).sort(),
    [...manifest.skills.map((s) => s.name), 'AGENTS.md'].sort(),
  );
  assert.equal(existsSync(join(root, 'skills/locode/references/saved-test-workflow.md')), false);
  assert.equal(existsSync(join(root, 'skills/locode-application-map')), false);
  assert.equal(existsSync(join(root, 'skills/locode.zip')), false);
  assert.equal(readFileSync(join(receipt.backup, 'locode.zip'), 'utf8'), 'old product archive');
  assert.equal(
    readFileSync(join(receipt.backup, 'locode/references/saved-test-workflow.md'), 'utf8'),
    'old managed guide',
  );
  assert.equal(
    readFileSync(join(receipt.backup, 'locode-application-map/SKILL.md'), 'utf8'),
    'retired skill',
  );
});

test('corrupted incoming content is rejected before the active tree is moved', async (t) => {
  const { root, stage, old } = fixture(t);
  writeFileSync(join(stage, 'skills/locode/SKILL.md'), 'corrupted payload');
  await assert.rejects(activateSkills(root, stage, computeDirectoryDigestSync));
  assert.equal(readFileSync(join(old, 'saved-test-workflow.md'), 'utf8'), 'old managed guide');
  assert.equal(existsSync(join(root, '.skills-backups')), false);
});

test('unrecognized custom skill directories stop activation without removing user content', async (t) => {
  const { root, stage } = fixture(t);
  mkdirSync(join(root, 'skills/user-custom'));
  await assert.rejects(activateSkills(root, stage, computeDirectoryDigestSync), /manual review/);
  assert.equal(existsSync(join(root, 'skills/user-custom')), true);
  assert.equal(existsSync(join(root, '.skills-backups')), false);
});

test('remote target cannot escape the named service directory', () => {
  assert.equal(validateRemoteRoot('/nfsdata/pvc-test/shenbi-api'), '/nfsdata/pvc-test/shenbi-api');
  for (const root of [
    '/',
    '/nfsdata/pvc/shenbi-api/..',
    '/nfsdata/pvc/shenbi-api;id',
    '/tmp/shenbi-api',
  ])
    assert.throws(() => validateRemoteRoot(root));
});

test('failed post-activation verification restores the original active tree', async (t) => {
  const { root, stage, old } = fixture(t);
  const digest = (path) =>
    path.startsWith(join(root, 'skills'))
      ? 'invalid-after-activation'
      : computeDirectoryDigestSync(path);
  await assert.rejects(activateSkills(root, stage, digest));
  assert.equal(readFileSync(join(old, 'saved-test-workflow.md'), 'utf8'), 'old managed guide');
  assert.equal(existsSync(join(stage, 'skills/locode/SKILL.md')), true);
});
