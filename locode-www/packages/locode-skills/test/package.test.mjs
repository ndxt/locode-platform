import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  computeDirectoryDigest,
  installSkills,
  loadManifest,
  readSkillFile,
  removeSkills,
  resolveBundledSkillsRoot,
  SKILL_NAMES,
} from '../src/index.mjs';
import {
  computeLegacyDirectoryDigestSync,
  createSkillsBundle,
  createSkillsManifest,
  readSkillSourceFiles,
  resolveCanonicalSkillsRoot,
  writeSkillFiles,
} from '../src/manifest.mjs';
import {
  LOCODE_SKILLS_MANIFEST_VIRTUAL_ID,
  locodeSkillsManifestPlugin,
} from '../src/vite-plugin.mjs';
import { packageSkills } from '../../../scripts/package-skills.mjs';
import { syncLocodeSkills } from '../../../scripts/sync-locode-skills.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const locodeWwwRoot = resolve(packageRoot, '..', '..');
const repositoryRoot = resolve(locodeWwwRoot, '..');

test('manifest exposes all registered Locode skills', async () => {
  const manifest = loadManifest();
  const packageMetadata = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  assert.equal(manifest.bundleVersion, packageMetadata.version);
  assert.deepEqual(
    manifest.skills.map((skill) => skill.name),
    SKILL_NAMES,
  );
  for (const skill of manifest.skills) {
    assert.equal(skill.entry, 'SKILL.md');
    assert.ok(existsSync(join(resolveBundledSkillsRoot(), skill.name, skill.entry)));
    assert.equal(
      skill.digest,
      await computeDirectoryDigest(join(resolveBundledSkillsRoot(), skill.name)),
    );
  }
  assert.match(readSkillFile('locode'), /^---\nname: locode\n/);
  assert.ok(manifest.skills.some((skill) => skill.name === 'locode-ontology'));
  assert.equal(
    manifest.skills.some((skill) => skill.name === 'locode-application-map'),
    false,
  );
  assert.deepEqual(manifest.routing.ontology, ['locode', 'locode-ontology']);
  for (const route of ['api', 'db', 'page', 'flow']) {
    assert.ok(!manifest.routing[route].includes('locode-ontology'), 'ontology remains optional');
  }
  for (const reference of ['objects-actions', 'context-generation', 'validation-security']) {
    assert.ok(readSkillFile('locode-ontology', `references/${reference}.md`).length > 0);
  }
  assert.throws(
    () => readSkillFile('locode', 'scripts/validate-skill-content.mjs'),
    /Skill file not found/,
  );
});

test('ontology skill validates files with the canonical schema and rejects unknown fields', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'locode-ontology-validator-'));
  const validator = join(
    resolveCanonicalSkillsRoot(),
    'locode-ontology',
    'scripts',
    'validate-ontology-json.mjs',
  );
  const schema = join(
    repositoryRoot,
    'locode-platform-core',
    'src',
    'main',
    'resources',
    'ontology',
    'ontology-schema-v1.json',
  );
  const valid = join(
    repositoryRoot,
    'document',
    'model-design',
    'process',
    'm0',
    'approval-pilot.ontology.json',
  );
  const invalid = join(tempRoot, 'invalid.ontology.json');
  try {
    const invalidDocument = JSON.parse(await readFile(valid, 'utf8'));
    invalidDocument.unknownField = true;
    await writeFile(invalid, JSON.stringify(invalidDocument));
    const accepted = spawnSync(process.execPath, [validator, valid, '--schema', schema], {
      encoding: 'utf8',
    });
    assert.equal(accepted.status, 0, accepted.stderr);
    const rejected = spawnSync(process.execPath, [validator, invalid, '--schema', schema], {
      encoding: 'utf8',
    });
    assert.equal(rejected.status, 1);
    assert.match(rejected.stderr, /unknownField: additional property is not allowed/);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('digest normalizes CRLF and ignores non-source garbage', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'locode-skills-digest-'));
  const lfRoot = join(tempRoot, 'lf');
  const crlfRoot = join(tempRoot, 'crlf');
  try {
    for (const root of [lfRoot, crlfRoot])
      await mkdir(join(root, 'references'), { recursive: true });
    await writeFile(join(lfRoot, 'SKILL.md'), 'name: fixture\ndescription: fixture\n');
    await writeFile(join(lfRoot, 'references', 'guide.md'), 'first\nsecond\n');
    await writeFile(join(crlfRoot, 'SKILL.md'), 'name: fixture\r\ndescription: fixture\r\n');
    await writeFile(join(crlfRoot, 'references', 'guide.md'), 'first\r\nsecond\r\n');

    await mkdir(join(crlfRoot, '.cache'), { recursive: true });
    await mkdir(join(crlfRoot, 'node_modules'), { recursive: true });
    await writeFile(join(crlfRoot, '.DS_Store'), 'ignored');
    await writeFile(join(crlfRoot, 'debug.log'), 'ignored');
    await writeFile(join(crlfRoot, 'test-fixture.mjs'), 'ignored');
    await writeFile(join(crlfRoot, 'validate-skill-content.mjs'), 'ignored');
    await writeFile(join(crlfRoot, '.cache', 'state.json'), 'ignored');
    await writeFile(join(crlfRoot, 'node_modules', 'dependency.js'), 'ignored');

    assert.equal(await computeDirectoryDigest(lfRoot), await computeDirectoryDigest(crlfRoot));
    assert.equal(
      await computeDirectoryDigest(lfRoot),
      'f50b3cc1760988cc6b37af852deea387b878cdca24715b9b582691782951f57b',
    );
    assert.deepEqual(
      readSkillSourceFiles(crlfRoot).map((file) => file.relativePath),
      ['SKILL.md', 'references/guide.md'],
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('legacy locale-sorted digests allow official migration/removal but reject edits', async () => {
  const sourceRoot = resolveCanonicalSkillsRoot();
  const bundle = createSkillsBundle(sourceRoot);
  const locodeFiles = bundle.filesBySkill.get('locode');
  assert.ok(locodeFiles);

  const migrationHome = await mkdtemp(join(tmpdir(), 'locode-skills-legacy-migrate-'));
  const removalHome = await mkdtemp(join(tmpdir(), 'locode-skills-legacy-remove-'));
  const modifiedHome = await mkdtemp(join(tmpdir(), 'locode-skills-legacy-modified-'));
  try {
    const legacyPath = join(migrationHome, '.codex', 'skills', 'locode');
    await writeLegacyFixture(locodeFiles, legacyPath);
    const legacyDigest = computeLegacyDirectoryDigestSync(legacyPath);
    const byteOrderedLegacyContentDigest = await computeDirectoryDigest(legacyPath);
    assert.notEqual(
      byteOrderedLegacyContentDigest,
      bundle.manifest.skills.find((skill) => skill.name === 'locode').digest,
    );
    assert.notEqual(legacyDigest, byteOrderedLegacyContentDigest);
    await writeLegacyState(migrationHome, legacyDigest, 'historical', '');
    await assert.rejects(
      () => installSkills({ client: 'codex', home: migrationHome, cwd: migrationHome }),
      /官方旧版 Locode Skill/,
    );
    await installSkills({
      client: 'codex',
      home: migrationHome,
      cwd: migrationHome,
      migrateKnownLegacy: true,
    });
    assert.equal(existsSync(legacyPath), false);

    const removalTarget = join(removalHome, '.agents', 'skills');
    await writeLegacyFixture(locodeFiles, join(removalTarget, 'locode'));
    await writeLegacyState(removalHome, legacyDigest, 'codex', removalTarget);
    await removeSkills({ client: 'codex', home: removalHome });
    assert.equal(existsSync(join(removalTarget, 'locode')), false);

    const modifiedTarget = join(modifiedHome, '.agents', 'skills');
    const modifiedSkill = join(modifiedTarget, 'locode');
    await writeLegacyFixture(locodeFiles, modifiedSkill);
    await writeFile(join(modifiedSkill, 'SKILL.md'), 'user-modified\n');
    await writeLegacyState(modifiedHome, legacyDigest, 'codex', modifiedTarget);
    await assert.rejects(
      () => removeSkills({ client: 'codex', home: modifiedHome }),
      /拒绝删除已被修改的 Skill/,
    );
  } finally {
    await rm(migrationHome, { recursive: true, force: true });
    await rm(removalHome, { recursive: true, force: true });
    await rm(modifiedHome, { recursive: true, force: true });
  }
});

test('digest rejects symbolic links', async (context) => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'locode-skills-symlink-'));
  const skillRoot = join(tempRoot, 'skill');
  const targetRoot = join(tempRoot, 'target');
  try {
    await mkdir(skillRoot, { recursive: true });
    await mkdir(targetRoot, { recursive: true });
    await writeFile(join(skillRoot, 'SKILL.md'), 'name: fixture\n');
    await writeFile(join(targetRoot, 'linked.md'), 'linked\n');
    try {
      await symlink(
        targetRoot,
        join(skillRoot, 'linked'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'EPERM') {
        context.skip('Creating symlinks is not permitted on this host.');
        return;
      }
      throw error;
    }
    await assert.rejects(() => computeDirectoryDigest(skillRoot), /Symbolic links are not allowed/);
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('build emits the complete package only under dist', async () => {
  assert.equal(existsSync(join(packageRoot, 'skills')), false);
  assert.equal(existsSync(join(packageRoot, 'skills-manifest.json')), false);
  for (const file of [
    'browser.mjs',
    'cli.mjs',
    'index.d.ts',
    'index.mjs',
    'manifest.mjs',
    'skills-manifest.json',
    'vite-plugin.d.mts',
    'vite-plugin.mjs',
  ]) {
    assert.equal(existsSync(join(packageRoot, 'dist', file)), true, `missing dist/${file}`);
  }

  const sourceManifest = createSkillsManifest(resolveCanonicalSkillsRoot());
  const packagedManifest = JSON.parse(
    await readFile(join(packageRoot, 'dist', 'skills-manifest.json'), 'utf8'),
  );
  assert.deepEqual(packagedManifest, sourceManifest);

  const packagedRuntime = await import(
    `${pathToFileURL(join(packageRoot, 'dist', 'index.mjs')).href}?test=${Date.now()}`
  );
  assert.equal(packagedRuntime.resolveBundledSkillsRoot(), join(packageRoot, 'dist', 'skills'));
  assert.deepEqual(packagedRuntime.loadManifest(), sourceManifest);
  for (const skill of packagedManifest.skills) {
    assert.equal(
      await packagedRuntime.computeDirectoryDigest(
        join(packagedRuntime.resolveBundledSkillsRoot(), skill.name),
      ),
      skill.digest,
    );
  }

  const packagedVitePlugin = await import(
    `${pathToFileURL(join(packageRoot, 'dist', 'vite-plugin.mjs')).href}?test=${Date.now()}`
  );
  const plugin = packagedVitePlugin.locodeSkillsManifestPlugin();
  const resolvedId = plugin.resolveId(packagedVitePlugin.LOCODE_SKILLS_MANIFEST_VIRTUAL_ID);
  const watched = [];
  const moduleSource = plugin.load.call({ addWatchFile: (path) => watched.push(path) }, resolvedId);
  const loadedManifest = await import(
    `data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`
  );
  assert.deepEqual(loadedManifest.default, packagedManifest);
  assert.ok(watched.every((path) => path.startsWith(join(packageRoot, 'dist', 'skills'))));

  const packageJson = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  assert.deepEqual(packageJson.files, ['dist', 'README.md', 'RELEASE_NOTES.md', 'LICENSE']);
  assert.equal(packageJson.exports['./manifest'].import, './dist/skills-manifest.json');
});

test('Vite plugin injects only manifest JSON and watches selected canonical files', async () => {
  const plugin = locodeSkillsManifestPlugin();
  const resolvedId = plugin.resolveId(LOCODE_SKILLS_MANIFEST_VIRTUAL_ID);
  const watched = [];
  const moduleSource = plugin.load.call({ addWatchFile: (path) => watched.push(path) }, resolvedId);
  const loaded = await import(
    `data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`
  );

  assert.deepEqual(loaded.default, createSkillsManifest(resolveCanonicalSkillsRoot()));
  assert.equal(
    watched.length,
    SKILL_NAMES.reduce(
      (count, name) =>
        count + readSkillSourceFiles(join(resolveCanonicalSkillsRoot(), name)).length,
      0,
    ),
  );
  assert.equal(moduleSource.includes('# Locode'), false);
  assert.ok(moduleSource.length < 10_000);
});

test('ZIP packaging, local sync, and npm dist use the identical selected file set', async () => {
  const tempRoot = await mkdtemp(join(tmpdir(), 'locode-skills-distribution-'));
  const sourceRoot = resolveCanonicalSkillsRoot();
  const bundle = createSkillsBundle(sourceRoot);
  const zipRoot = join(tempRoot, 'zips');
  const syncRoot = join(tempRoot, 'synced');
  try {
    const outputs = packageSkills({ sourceRoot, outputRoot: zipRoot });
    await syncLocodeSkills({ source: sourceRoot, dest: syncRoot });
    assert.equal(outputs.length, SKILL_NAMES.length);

    for (const name of SKILL_NAMES) {
      const expected = bundle.filesBySkill.get(name).map((file) => file.relativePath);
      const archive = outputs.find((output) => output.skillName === name);
      assert.ok(archive);
      assert.deepEqual(
        archive.entries.map((entry) => entry.relativePath),
        expected,
      );
      assert.equal(existsSync(archive.outputPath), true);
      assert.deepEqual(await listAllRelativeFiles(join(syncRoot, name)), expected);
      assert.deepEqual(
        await listAllRelativeFiles(join(packageRoot, 'dist', 'skills', name)),
        expected,
      );
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
});

test('install refuses unknown or modified copies and migrates known official copies', async () => {
  const home = await mkdtemp(join(tmpdir(), 'locode-skills-install-'));
  try {
    const targetSkill = join(home, '.agents', 'skills', 'locode');
    await mkdir(targetSkill, { recursive: true });
    await writeFile(join(targetSkill, 'SKILL.md'), 'user-modified skill\n');
    await assert.rejects(() => installSkills({ client: 'codex', home, cwd: home }), /拒绝覆盖/);

    await rm(targetSkill, { recursive: true, force: true });
    await installSkills({ client: 'codex', home, cwd: home });
    assert.equal(
      existsSync(
        join(home, '.agents', 'skills', 'locode', 'scripts', 'validate-skill-content.mjs'),
      ),
      false,
    );
    assert.equal(
      existsSync(
        join(home, '.agents', 'skills', 'locode-page', 'scripts', 'test-crud-generation.mjs'),
      ),
      false,
    );
    await mkdir(join(home, '.codex', 'skills'), { recursive: true });
    await cp(join(home, '.agents', 'skills', 'locode'), join(home, '.codex', 'skills', 'locode'), {
      recursive: true,
    });
    await assert.rejects(
      () => installSkills({ client: 'codex', home, cwd: home }),
      /官方旧版 Locode Skill/,
    );
    await installSkills({ client: 'codex', home, cwd: home, migrateKnownLegacy: true });
    assert.equal(existsSync(join(home, '.codex', 'skills', 'locode', 'SKILL.md')), false);

    await removeSkills({ client: 'codex', home });
    assert.equal(existsSync(join(home, '.agents', 'skills', 'locode')), false);
    assert.equal(
      await readFile(join(home, '.locode2', 'skills', 'state.json')).catch(() => ''),
      '',
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});

async function writeLegacyState(home, digest, client, target) {
  const stateRoot = join(home, '.locode2', 'skills');
  await mkdir(stateRoot, { recursive: true });
  await writeFile(
    join(stateRoot, 'state.json'),
    `${JSON.stringify(
      {
        schemaVersion: 1,
        installations: [
          {
            client,
            target,
            bundleVersion: '1.0.0',
            skills: [{ name: 'locode', digest }],
          },
        ],
      },
      null,
      2,
    )}\n`,
  );
}

async function writeLegacyFixture(files, target) {
  writeSkillFiles(files, target);
  const skillPath = join(target, 'SKILL.md');
  const content = await readFile(skillPath, 'utf8');
  await writeFile(skillPath, `${content}\n<!-- legacy official fixture -->\n`);
}

async function listAllRelativeFiles(root, current = root) {
  const files = [];
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const fullPath = join(current, entry.name);
    if (entry.isDirectory()) files.push(...(await listAllRelativeFiles(root, fullPath)));
    else if (entry.isFile()) files.push(fullPath.slice(root.length + 1).replaceAll('\\', '/'));
  }
  return files.sort((left, right) => Buffer.compare(Buffer.from(left), Buffer.from(right)));
}
