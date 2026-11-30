import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import fsPromises, {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  computeDirectoryDigest,
  installSkills,
  loadManifest,
  removeSkills,
  resolveBundledSkillsRoot,
  SKILL_NAMES,
} from '../src/index.mjs';
import { createSkillsBundle, writeSkillsBundle } from '../src/manifest.mjs';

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

async function packagedFixture(t, { entryPointsOnly = false } = {}) {
  const paths = await fixture(t);
  const dist = join(paths.home, 'package', 'dist');
  await mkdir(dist, { recursive: true });
  await copyFile(
    fileURLToPath(new URL('../package.json', import.meta.url)),
    join(dirname(dist), 'package.json'),
  );
  for (const name of ['index.mjs', 'manifest.mjs'])
    await copyFile(fileURLToPath(new URL(`../src/${name}`, import.meta.url)), join(dist, name));
  const source = join(dist, 'skills');
  if (entryPointsOnly) {
    for (const name of SKILL_NAMES) {
      await mkdir(join(source, name), { recursive: true });
      await copyFile(
        join(resolveBundledSkillsRoot(), name, 'SKILL.md'),
        join(source, name, 'SKILL.md'),
      );
    }
  } else {
    writeSkillsBundle(createSkillsBundle(resolveBundledSkillsRoot()), source);
  }
  let revision = 0;
  return {
    ...paths,
    async revision(changes = {}) {
      for (const [name, content] of Object.entries(changes))
        await writeFile(join(source, name, 'SKILL.md'), content);
      const manifest = createSkillsBundle(source).manifest;
      await writeFile(join(dist, 'skills-manifest.json'), JSON.stringify(manifest));
      return import(`${pathToFileURL(join(dist, 'index.mjs')).href}?revision=${++revision}`);
    },
  };
}

function injectFailure(t, operation, matches) {
  const original = fsPromises[operation];
  const mocked = t.mock.method(fsPromises, operation, async (...args) => {
    if (matches(...args))
      throw Object.assign(new Error('injected installation failure'), { code: 'EPERM' });
    return original(...args);
  });
  syncBuiltinESMExports();
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    mocked.mock.restore();
    syncBuiltinESMExports();
  };
  t.after(restore);
  return restore;
}

async function managedDigests(state, target) {
  const saved = JSON.parse(await readFile(state, 'utf8'));
  return new Map(
    saved.installations
      .find((item) => item.target === target)
      .skills.map((skill) => [skill.name, skill.digest]),
  );
}

async function assertNoInstallRemnants(home, target) {
  assert.deepEqual(
    (await readdir(join(home, '.locode2', 'skills'))).filter((name) => name.startsWith('.stage-')),
    [],
  );
  assert.deepEqual(
    (await readdir(target)).filter((name) => name.includes('.locode2-old-')),
    [],
  );
}

test('multi-client installs recognize official peers and protect unverified discoveries', async (t) => {
  const bundle = await packagedFixture(t, { entryPointsOnly: true });
  const { home, state } = bundle;
  const installer = await bundle.revision();
  const cwd = join(home, 'project');
  await installer.installSkills({ client: 'all', home, cwd });
  const all = await installer.inspectInstallation({ client: 'all', home, cwd });
  assert.equal(all.ok, true);
  for (const client of all.results) {
    assert.equal(client.installed.filter((skill) => skill.current).length, SKILL_NAMES.length);
    assert.deepEqual(client.conflicts, []);
  }
  await installer.installSkills({ client: 'opencode', home, cwd, dryRun: true });

  const peer = join(home, '.claude', 'skills');
  const saved = JSON.parse(await readFile(state, 'utf8'));
  const registered = saved.installations.find((item) => item.target === peer);
  // A local edit, an excluded file, and an intact skill missing from the ledger.
  await writeFile(join(peer, 'locode', 'SKILL.md'), 'local change');
  await writeFile(join(peer, 'locode-api', 'user.log'), 'local note');
  registered.skills = registered.skills.filter((skill) => skill.name !== 'locode-menu');
  // A state digest alone cannot turn modified content into official content.
  await writeFile(join(peer, 'locode-flow', 'SKILL.md'), 'different content');
  registered.skills.find((skill) => skill.name === 'locode-flow').digest =
    await computeDirectoryDigest(join(peer, 'locode-flow'));
  // Even the current package bytes and a copied state entry cannot authorize a project directory.
  const foreign = join(cwd, '.opencode', 'skills');
  const foreignSkill = join(foreign, 'locode-mobile');
  await fsPromises.cp(join(peer, 'locode-mobile'), foreignSkill, { recursive: true });
  saved.installations.push({ ...registered, target: foreign });
  await saveState(state, saved.installations);

  const inspected = await installer.inspectInstallation({ client: 'opencode', home, cwd });
  assert.equal(inspected.ok, false);
  assert.deepEqual(
    inspected.conflicts.map((item) => item.path).sort(),
    [
      foreignSkill,
      ...['locode', 'locode-api', 'locode-flow', 'locode-menu'].map((name) => join(peer, name)),
    ].sort(),
  );
  await assert.rejects(
    installer.installSkills({ client: 'opencode', home, cwd }),
    /其他目录的同名/,
  );
  assert.equal(await readFile(join(peer, 'locode', 'SKILL.md'), 'utf8'), 'local change');
  assert.equal(await readFile(join(peer, 'locode-api', 'user.log'), 'utf8'), 'local note');
  assert.equal(await readFile(join(peer, 'locode-flow', 'SKILL.md'), 'utf8'), 'different content');
  assert.equal(
    await computeDirectoryDigest(foreignSkill),
    await computeDirectoryDigest(join(peer, 'locode-mobile')),
  );
});

test('partial updates persist only completed skills and can retry after the source changes again', async (t) => {
  const bundle = await packagedFixture(t);
  const first = await bundle.revision();
  await first.installSkills({ home: bundle.home, cwd: bundle.home });
  const original = await managedDigests(bundle.state, bundle.target);
  const otherTarget = join(bundle.home, '.claude', 'skills');
  const otherInstallation = {
    client: 'claude-code',
    target: otherTarget,
    skills: [{ name: 'locode', digest: 'other-target-ownership' }],
  };
  const saved = JSON.parse(await readFile(bundle.state, 'utf8'));
  await saveState(bundle.state, [...saved.installations, otherInstallation]);
  const second = await bundle.revision({
    'locode-api': 'API version two',
    'locode-flow': 'Flow version two',
    'locode-mobile': 'Mobile version two',
    'locode-page': 'Page version two',
  });
  const restore = injectFailure(
    t,
    'rename',
    (source) => source === join(bundle.target, 'locode-mobile'),
  );
  try {
    await assert.rejects(second.installSkills({ home: bundle.home, cwd: bundle.home }), {
      code: 'EPERM',
    });
  } finally {
    restore();
  }
  const partial = await managedDigests(bundle.state, bundle.target);
  for (const name of ['locode-api', 'locode-flow']) {
    const expected = second.loadManifest().skills.find((skill) => skill.name === name).digest;
    assert.equal(partial.get(name), expected);
    assert.equal(await computeDirectoryDigest(join(bundle.target, name)), expected);
  }
  for (const name of ['locode-mobile', 'locode-page']) {
    assert.equal(
      partial.get(name),
      original.get(name),
      'untouched skills must keep their previous digest',
    );
    assert.equal(await computeDirectoryDigest(join(bundle.target, name)), original.get(name));
  }
  assert.deepEqual(
    JSON.parse(await readFile(bundle.state, 'utf8')).installations.find(
      (item) => item.target === otherTarget,
    ),
    otherInstallation,
  );
  await assertNoInstallRemnants(bundle.home, bundle.target);
  const third = await bundle.revision({ 'locode-api': 'API version three' });
  await third.installSkills({ home: bundle.home, cwd: bundle.home });
  const complete = await managedDigests(bundle.state, bundle.target);
  for (const skill of third.loadManifest().skills) {
    assert.equal(complete.get(skill.name), skill.digest);
    assert.equal(await computeDirectoryDigest(join(bundle.target, skill.name)), skill.digest);
  }
  await writeFile(join(bundle.target, 'locode-react-page', 'SKILL.md'), 'real user edit');
  const fourth = await bundle.revision({ 'locode-api': 'API version four' });
  await assert.rejects(fourth.installSkills({ home: bundle.home, cwd: bundle.home }), /拒绝覆盖/);
  assert.equal(
    await readFile(join(bundle.target, 'locode-api', 'SKILL.md'), 'utf8'),
    'API version three',
  );
  assert.equal(
    await readFile(join(bundle.target, 'locode-react-page', 'SKILL.md'), 'utf8'),
    'real user edit',
  );
});

test('a partial first installation records only successful directories', async (t) => {
  const { home, target, state } = await fixture(t);
  const restore = injectFailure(
    t,
    'rename',
    (_source, destination) => destination === join(target, 'locode-mobile'),
  );
  try {
    await assert.rejects(installSkills({ home, cwd: home }), { code: 'EPERM' });
  } finally {
    restore();
  }
  const partial = await managedDigests(state, target);
  assert.deepEqual([...partial.keys()], SKILL_NAMES.slice(0, SKILL_NAMES.indexOf('locode-mobile')));
  assert.equal(existsSync(join(target, 'locode-mobile')), false);
  assert.equal(existsSync(join(target, 'locode-page')), false);
  await assertNoInstallRemnants(home, target);
  await installSkills({ home, cwd: home });
  assert.equal((await managedDigests(state, target)).size, SKILL_NAMES.length);
});

test('current skills regain ownership without renaming their directories', async (t) => {
  const { home, target, state } = await fixture(t);
  await installSkills({ home, cwd: home });
  await rm(state);
  const restore = injectFailure(t, 'rename', (source) => dirname(source) === target);
  try {
    await installSkills({ home, cwd: home });
  } finally {
    restore();
  }
  assert.equal((await managedDigests(state, target)).size, SKILL_NAMES.length);
  await assertNoInstallRemnants(home, target);
});

for (const operation of ['writeFile', 'rename']) {
  test(`a state ${operation} failure restores the replacement and preserves ownership for retry`, async (t) => {
    const bundle = await packagedFixture(t);
    const first = await bundle.revision();
    await first.installSkills({ home: bundle.home, cwd: bundle.home });
    const original = await managedDigests(bundle.state, bundle.target);
    const second = await bundle.revision({ 'locode-api': 'API version two' });
    const changedDigest = second
      .loadManifest()
      .skills.find((skill) => skill.name === 'locode-api').digest;
    const restore = injectFailure(t, operation, (path, content) => {
      if (operation === 'writeFile')
        return (
          path.endsWith('state.json') &&
          JSON.parse(content).installations.some((item) =>
            item.skills.some(
              (skill) => skill.name === 'locode-api' && skill.digest === changedDigest,
            ),
          )
        );
      return (
        content === bundle.state &&
        JSON.parse(readFileSync(path, 'utf8')).installations.some((item) =>
          item.skills.some(
            (skill) => skill.name === 'locode-api' && skill.digest === changedDigest,
          ),
        )
      );
    });
    try {
      await assert.rejects(second.installSkills({ home: bundle.home, cwd: bundle.home }), {
        code: 'EPERM',
      });
    } finally {
      restore();
    }
    assert.equal(
      await computeDirectoryDigest(join(bundle.target, 'locode-api')),
      original.get('locode-api'),
    );
    assert.equal(
      (await managedDigests(bundle.state, bundle.target)).get('locode-api'),
      original.get('locode-api'),
    );
    await assertNoInstallRemnants(bundle.home, bundle.target);
    const third = await bundle.revision({ 'locode-api': 'API version three' });
    await third.installSkills({ home: bundle.home, cwd: bundle.home });
    assert.equal(
      await readFile(join(bundle.target, 'locode-api', 'SKILL.md'), 'utf8'),
      'API version three',
    );
  });
}

test('a failed rollback retains the exact old ownership and recovery files', async (t) => {
  const bundle = await packagedFixture(t);
  const first = await bundle.revision();
  await first.installSkills({ home: bundle.home, cwd: bundle.home });
  const original = await managedDigests(bundle.state, bundle.target);
  const second = await bundle.revision({ 'locode-api': 'API version two' });
  const changedDigest = second
    .loadManifest()
    .skills.find((skill) => skill.name === 'locode-api').digest;
  const api = join(bundle.target, 'locode-api');
  const restoreWrite = injectFailure(
    t,
    'writeFile',
    (path, content) =>
      path.endsWith('state.json') &&
      JSON.parse(content).installations.some((item) =>
        item.skills.some((skill) => skill.name === 'locode-api' && skill.digest === changedDigest),
      ),
  );
  const restoreRename = injectFailure(
    t,
    'rename',
    (source, destination) => source === api && destination.startsWith(dirname(bundle.state)),
  );
  try {
    await assert.rejects(second.installSkills({ home: bundle.home, cwd: bundle.home }), (error) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.errors.length, 2);
      assert.ok(error.errors.every((cause) => cause.code === 'EPERM'));
      assert.match(error.message, /retained recovery files/);
      return true;
    });
  } finally {
    restoreRename();
    restoreWrite();
  }
  const backups = (await readdir(bundle.target)).filter((name) =>
    name.startsWith('locode-api.locode2-old-'),
  );
  assert.equal(backups.length, 1);
  const previous = join(bundle.target, backups[0]);
  assert.equal(await computeDirectoryDigest(previous), original.get('locode-api'));
  assert.equal(
    (await managedDigests(bundle.state, bundle.target)).get('locode-api'),
    original.get('locode-api'),
  );
  assert.equal(await computeDirectoryDigest(api), changedDigest);
  assert.equal(
    (await readdir(dirname(bundle.state))).filter((name) => name.startsWith('.stage-')).length,
    1,
  );
  // Recovery restores the proven original directory; it never adopts a different digest.
  await fsPromises.rename(api, join(bundle.home, 'retained-api-replacement'));
  await fsPromises.rename(previous, api);
  const third = await bundle.revision({ 'locode-api': 'API version three' });
  await third.installSkills({ home: bundle.home, cwd: bundle.home });
  assert.equal(await readFile(join(api, 'SKILL.md'), 'utf8'), 'API version three');
});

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
