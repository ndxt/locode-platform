import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { computeDirectoryDigest, loadManifest } from '@locode2/skills';
import { isSkillsBundleReady } from '../src/bundle-health.js';

test('bundle health verifies the registered skill set, entries and actual file digests', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'locode-bundle-health-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const names = ['locode', 'locode-application-map', 'locode-ontology'];
  const manifest: ReturnType<typeof loadManifest> = {
    schemaVersion: 1,
    bundleVersion: '1.3.0',
    skills: [],
  };
  for (const name of names) {
    const directory = join(root, name);
    await mkdir(directory);
    await writeFile(join(directory, 'SKILL.md'), `# ${name}\n`);
    manifest.skills.push({
      name,
      entry: 'SKILL.md',
      description: name,
      resourceUri: `locode://skills/${name}/SKILL.md`,
      digest: await computeDirectoryDigest(directory),
    });
  }
  const source = {
    SKILL_NAMES: names,
    loadManifest: () => manifest,
    resolveBundledSkillsRoot: () => root,
    readSkillFile: (name: string, entry = 'SKILL.md') =>
      readFileSync(join(root, name, entry), 'utf8'),
    computeDirectoryDigest,
  };
  assert.equal(await isSkillsBundleReady('1.3.0', source), true);
  assert.equal(await isSkillsBundleReady('1.2.1', source), false);
  assert.equal(await isSkillsBundleReady(undefined, source), false);

  const originalSkills = [...manifest.skills];
  for (const missing of ['locode-application-map', 'locode-ontology']) {
    manifest.skills = originalSkills.filter((skill) => skill.name !== missing);
    assert.equal(await isSkillsBundleReady('1.3.0', source), false);
  }
  manifest.skills = [originalSkills[0]!, originalSkills[0]!, originalSkills[2]!];
  assert.equal(await isSkillsBundleReady('1.3.0', source), false);
  manifest.skills = originalSkills;

  await rm(join(root, 'locode-ontology', 'SKILL.md'));
  assert.equal(await isSkillsBundleReady('1.3.0', source), false);
  await writeFile(join(root, 'locode-ontology', 'SKILL.md'), '# changed after packaging\n');
  assert.equal(await isSkillsBundleReady('1.3.0', source), false);
});
