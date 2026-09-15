import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createSkillsManifest,
  resolveCanonicalSkillsRoot,
} from '../../locode-skills/src/manifest.mjs';

test('MCP validates the canonical skill catalog without a built skills package', () => {
  const skillsRoot = resolveCanonicalSkillsRoot();
  const manifest = createSkillsManifest(skillsRoot);

  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.bundleVersion, '1.3.0');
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
      'locode-ontology',
      'locode-page',
      'locode-page-theme',
      'locode-react-page',
    ],
  );
  for (const skill of manifest.skills) {
    assert.equal(skill.entry, 'SKILL.md');
    assert.equal(skill.resourceUri, `locode://skills/${skill.name}/SKILL.md`);
    assert.equal(existsSync(join(skillsRoot, skill.name, 'SKILL.md')), true);
  }
});

test('package and Claude plugin versions stay aligned', () => {
  const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    version?: string;
    dependencies?: Record<string, string>;
  };
  const pluginJson = JSON.parse(
    readFileSync(join(process.cwd(), '.claude-plugin', 'plugin.json'), 'utf8'),
  ) as { version?: string };

  assert.equal(packageJson.version, '1.7.0');
  assert.equal(pluginJson.version, packageJson.version);
  assert.equal(packageJson.dependencies?.['@locode2/skills']?.replace(/^workspace:/, ''), '1.3.0');
  const release = JSON.parse(readFileSync(join(process.cwd(), 'release.json'), 'utf8'));
  assert.ok(['candidate', 'published'].includes(release.status));
  assert.equal(release.mcpVersion, packageJson.version);
  assert.equal(
    release.skillsVersion,
    packageJson.dependencies?.['@locode2/skills']?.replace(/^workspace:/, ''),
  );
});

test('packaged MCP configuration forwards optional status and local artifact settings', () => {
  const config = JSON.parse(readFileSync(join(process.cwd(), '.mcp.json'), 'utf8')) as {
    mcpServers?: { locode?: { env?: Record<string, string> } };
  };
  assert.equal(
    config.mcpServers?.locode?.env?.LOCODE_MCP_STATUS_TOKEN,
    '${LOCODE_MCP_STATUS_TOKEN}',
  );
  assert.equal(
    config.mcpServers?.locode?.env?.LOCODE_MCP_LOCAL_ARTIFACT_ROOT,
    '${LOCODE_MCP_LOCAL_ARTIFACT_ROOT}',
  );
});
