import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadManifest, resolveBundledSkillsRoot } from '@locode2/skills';

test('MCP consumes the complete independent skill catalog', () => {
  const manifest = loadManifest();

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.bundleVersion, '1.0.0');
  assert.deepEqual(
    manifest.skills.map((skill) => skill.name),
    [
      'locode',
      'locode-api',
      'locode-application-map',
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
    assert.equal(skill.entry, 'SKILL.md');
    assert.equal(skill.resourceUri, `locode://skills/${skill.name}/SKILL.md`);
    assert.equal(existsSync(join(resolveBundledSkillsRoot(), skill.name, 'SKILL.md')), true);
  }
});

test('package and Claude plugin versions stay aligned', () => {
  const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    version?: string;
  };
  const pluginJson = JSON.parse(
    readFileSync(join(process.cwd(), '.claude-plugin', 'plugin.json'), 'utf8'),
  ) as { version?: string };

  assert.equal(packageJson.version, '1.3.1');
  assert.equal(pluginJson.version, packageJson.version);
});
