import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

export async function activateSkills(root, stage, digest) {
  assert.equal(resolve(root), realpathSync(root));
  assert.equal(dirname(resolve(stage)), root);
  assert.match(basename(stage), /^\.skills-sync-[0-9]+-[0-9]+$/);
  const manifest = JSON.parse(readFileSync(join(stage, 'manifest.json'), 'utf8'));
  assert.ok(manifest.skills.length > 0);
  const expected = manifest.skills.map((skill) => skill.name).sort();
  assert.deepEqual(
    manifest.rootFiles.map((file) => file.name),
    ['AGENTS.md'],
  );
  const expectedEntries = [...expected, 'AGENTS.md'].sort();
  const incoming = join(stage, 'skills');
  const verify = (directory) => {
    assert.equal(lstatSync(directory).isSymbolicLink(), false);
    assert.deepEqual(readdirSync(directory).sort(), expectedEntries);
    for (const file of manifest.rootFiles)
      assert.equal(
        createHash('sha256')
          .update(readFileSync(join(directory, file.name)))
          .digest('hex'),
        file.sha256,
      );
    for (const skill of manifest.skills)
      assert.equal(digest(join(directory, skill.name)), skill.digest);
  };
  verify(incoming);
  const active = join(root, 'skills');
  const previous = existsSync(active) ? readdirSync(active) : [];
  const legacyArchiveNames = [...expected, 'locode-application-map'].map((name) => `${name}.zip`);
  assert.ok(
    previous.every(
      (name) =>
        expectedEntries.includes(name) ||
        name === 'locode-application-map' ||
        (legacyArchiveNames.includes(name) && lstatSync(join(active, name)).isFile()),
    ),
    'Unexpected directories require manual review; refusing to remove custom skills.',
  );
  if (existsSync(active)) assert.equal(lstatSync(active).isSymbolicLink(), false);
  const backups = join(root, '.skills-backups');
  mkdirSync(backups, { recursive: true });
  assert.equal(lstatSync(backups).isSymbolicLink(), false);
  const backup = join(backups, basename(stage));
  assert.equal(existsSync(backup), false);
  if (existsSync(active)) renameSync(active, backup);
  let activated = false;
  try {
    renameSync(incoming, active);
    activated = true;
    verify(active);
  } catch (error) {
    if (activated) renameSync(active, incoming);
    if (!existsSync(active) && existsSync(backup)) renameSync(backup, active);
    throw error;
  }
  const receipt = {
    status: 'synchronized',
    bundleVersion: manifest.bundleVersion,
    skillCount: expected.length,
    backup,
    archivedLegacyEntries: previous.filter((name) => !expectedEntries.includes(name)),
  };
  writeFileSync(join(stage, 'receipt.json'), JSON.stringify(receipt, null, 2));
  return receipt;
}

if (process.argv[1]?.endsWith('/run.mjs')) {
  const [root, stage] = process.argv.slice(2);
  // Keep the package metadata location expected by the shared digest module.
  mkdirSync(join(stage, 'runtime'));
  renameSync(join(stage, 'manifest.mjs'), join(stage, 'runtime/manifest.mjs'));
  const { computeDirectoryDigestSync } = await import(`file://${stage}/runtime/manifest.mjs`);
  process.stdout.write(
    JSON.stringify(await activateSkills(root, stage, computeDirectoryDigestSync)) + '\n',
  );
}
