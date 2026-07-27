import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';
import { resolve } from 'node:path';

const packageRoot = resolve(process.cwd());

test('portable package contains the complete skill catalog without maintenance scripts', async () => {
  const manifest = JSON.parse(
    await readFile(resolve(packageRoot, 'skills-manifest.json'), 'utf8'),
  ) as {
    schemaVersion: number;
    skills: Array<{ name: string; resourceUri: string }>;
  };

  assert.equal(manifest.schemaVersion, 1);
  assert.deepEqual(
    manifest.skills.map((skill) => skill.name),
    [
      'locode',
      'locode-api',
      'locode-db',
      'locode-flow',
      'locode-menu',
      'locode-mobile',
      'locode-page',
      'locode-page-theme',
      'locode-react-page',
    ],
  );
  for (const skill of manifest.skills) {
    assert.equal(skill.resourceUri, `locode://skills/${skill.name}/SKILL.md`);
    assert.equal(
      (await stat(resolve(packageRoot, 'skills', skill.name, 'SKILL.md'))).isFile(),
      true,
    );
  }
  await assert.rejects(
    stat(resolve(packageRoot, 'skills', 'locode-page', 'scripts', 'test-crud-generation.mjs')),
  );
});
