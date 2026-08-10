import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  installSkills,
  loadManifest,
  removeSkills,
  resolveBundledSkillsRoot,
  SKILL_NAMES,
} from '../src/index.mjs';

test('manifest exposes the complete Locode skill catalog', () => {
  const manifest = loadManifest();
  assert.equal(manifest.bundleVersion, '1.0.0');
  assert.deepEqual(manifest.skills.map((skill) => skill.name), SKILL_NAMES);
  for (const skill of manifest.skills) {
    assert.equal(skill.entry, 'SKILL.md');
    assert.ok(existsSync(join(resolveBundledSkillsRoot(), skill.name, skill.entry)));
  }
});

test('install refuses unknown or modified copies and migrates known official copies', async () => {
  const home = await mkdtemp(join(tmpdir(), 'locode-skills-install-'));
  try {
    const targetSkill = join(home, '.agents', 'skills', 'locode');
    await mkdir(targetSkill, { recursive: true });
    await writeFile(join(targetSkill, 'SKILL.md'), 'user-modified skill\n');
    await assert.rejects(
      () => installSkills({ client: 'codex', home, cwd: home }),
      /拒绝覆盖/,
    );

    await rm(targetSkill, { recursive: true, force: true });
    await installSkills({ client: 'codex', home, cwd: home });
    await mkdir(join(home, '.codex', 'skills'), { recursive: true });
    await cp(
      join(home, '.agents', 'skills', 'locode'),
      join(home, '.codex', 'skills', 'locode'),
      { recursive: true },
    );
    await assert.rejects(
      () => installSkills({ client: 'codex', home, cwd: home }),
      /官方旧版 Locode Skill/,
    );
    await installSkills({ client: 'codex', home, cwd: home, migrateKnownLegacy: true });
    assert.equal(existsSync(join(home, '.codex', 'skills', 'locode', 'SKILL.md')), false);

    await removeSkills({ client: 'codex', home });
    assert.equal(existsSync(join(home, '.agents', 'skills', 'locode')), false);
    assert.equal(
      (await readFile(join(home, '.locode2', 'skills', 'state.json')).catch(() => '')),
      '',
    );
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
