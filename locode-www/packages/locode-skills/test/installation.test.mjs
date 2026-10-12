import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import {
  computeDirectoryDigest,
  installSkills,
  loadManifest,
  removeSkills,
  SKILL_NAMES,
} from '../src/index.mjs';

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'locode-installation-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  return {
    home,
    target: join(home, '.agents', 'skills'),
    state: join(home, '.locode2', 'skills', 'state.json'),
  };
}

async function saveState(path, installations) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify({ schemaVersion: 1, installations }));
}

test('partial directories and ownership from a different target or skill cannot authorize replacement', async (t) => {
  const { home, target, state } = await fixture(t);
  const skill = join(target, 'locode');
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, 'notes.md'), 'personal notes');
  await assert.rejects(installSkills({ home, cwd: home }), /拒绝覆盖/);
  assert.equal(await readFile(join(skill, 'notes.md'), 'utf8'), 'personal notes');
  assert.equal(existsSync(join(skill, 'SKILL.md')), false);
  await writeFile(join(skill, 'SKILL.md'), 'previous managed content');
  const digest = await computeDirectoryDigest(skill);
  for (const installation of [
    { target: join(home, 'another-target'), skills: [{ name: 'locode', digest }] },
    { target, skills: [{ name: 'locode-api', digest }] },
  ]) {
    await saveState(state, [{ client: 'codex', ...installation }]);
    await assert.rejects(installSkills({ home, cwd: home }), /拒绝覆盖/);
    assert.equal(await readFile(join(skill, 'SKILL.md'), 'utf8'), 'previous managed content');
  }
});

test('current ownership updates once, protects later edits and excluded notes, and works across the shared client target', async (t) => {
  const { home, target, state } = await fixture(t);
  const skill = join(target, 'locode');
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, 'SKILL.md'), 'previous managed content');
  await saveState(state, [
    {
      client: 'codex',
      target,
      skills: [{ name: 'locode', digest: await computeDirectoryDigest(skill) }],
    },
  ]);
  const dry = await installSkills({ client: 'opencode', home, cwd: home, dryRun: true });
  assert.equal(dry.actions.length, SKILL_NAMES.length);
  assert.equal(await readFile(join(skill, 'SKILL.md'), 'utf8'), 'previous managed content');
  await installSkills({ client: 'opencode', home, cwd: home });
  assert.equal(await computeDirectoryDigest(skill), loadManifest().skills[0].digest);
  assert.equal(JSON.parse(await readFile(state, 'utf8')).installations.length, 1);

  const laterSkill = join(target, 'locode-react-page', 'SKILL.md');
  const original = await readFile(laterSkill, 'utf8');
  await writeFile(laterSkill, 'personal edit');
  await assert.rejects(installSkills({ home, cwd: home }), /拒绝覆盖/);
  await assert.rejects(removeSkills({ home }), /拒绝删除已被修改/);
  assert.ok(existsSync(join(skill, 'SKILL.md')), 'preflight must not remove earlier valid skills');
  await writeFile(laterSkill, original);
  const notes = join(skill, 'AGENTS.md');
  await writeFile(notes, 'user instructions excluded from package hashing');
  await assert.rejects(installSkills({ home, cwd: home }), /非包文件/);
  await assert.rejects(removeSkills({ home }), /非包文件/);
  assert.equal(await readFile(notes, 'utf8'), 'user instructions excluded from package hashing');
  await rm(notes);
  const result = await removeSkills({ client: 'codex', home });
  assert.equal(result.removed.length, SKILL_NAMES.length);
  assert.equal(existsSync(state), false);
});

test('flat state and unregistered path names cannot authorize deletion', async (t) => {
  const { home, target, state } = await fixture(t);
  const skill = join(target, 'locode');
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, 'SKILL.md'), 'managed content');
  await mkdir(dirname(state), { recursive: true });
  await writeFile(
    state,
    JSON.stringify({
      client: 'codex',
      target,
      skills: [{ name: 'locode', digest: await computeDirectoryDigest(skill) }],
    }),
  );
  await assert.rejects(removeSkills({ home }), /非本包管理/);
  await saveState(state, [
    { client: 'codex', target, skills: [{ name: '../outside', digest: 'invalid' }] },
  ]);
  await assert.rejects(removeSkills({ home }), /非本包管理/);
  assert.equal(await readFile(join(skill, 'SKILL.md'), 'utf8'), 'managed content');
});

test('remove all visits each physical target once', async (t) => {
  const { home, target, state } = await fixture(t);
  const installations = [];
  for (const [client, path] of [
    ['codex', target],
    ['claude-code', join(home, '.claude', 'skills')],
  ]) {
    const skill = join(path, 'locode');
    await mkdir(skill, { recursive: true });
    await writeFile(join(skill, 'SKILL.md'), 'managed content');
    installations.push({
      client,
      target: path,
      skills: [{ name: 'locode', digest: await computeDirectoryDigest(skill) }],
    });
  }
  await saveState(state, installations);
  const result = await removeSkills({ client: 'all', home });
  assert.equal(result.results.length, 2);
  assert.ok(result.results.every((item) => item.removed.length === 1));
  assert.equal(existsSync(state), false);
});

test('obsolete CLI flags fail before any installation work', () => {
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('../src/cli.mjs', import.meta.url)),
      'install',
      '--migrate-known-legacy',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown option/);
  assert.equal(result.stdout, '');
});
