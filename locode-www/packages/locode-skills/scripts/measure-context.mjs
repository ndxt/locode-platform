import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSkillsBundle } from '../src/manifest.mjs';

// Read-only comparison of explicitly selected resources, not a prediction of model usage.
// Usage: node scripts/measure-context.mjs <baseline-commit> <scenario-json>
const [baseline, scenarioPath] = process.argv.slice(2);
if (!baseline || !scenarioPath) {
  throw new Error('Expected a baseline Git commit and a scenario JSON path.');
}
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const resolvedBaseline = execFileSync('git', ['rev-parse', '--verify', `${baseline}^{commit}`], {
  cwd: repoRoot,
  encoding: 'utf8',
}).trim();
const bundle = createSkillsBundle();
const currentFiles = new Map(
  [...bundle.filesBySkill].flatMap(([skill, files]) =>
    files.map((file) => [`${skill}/${file.relativePath}`, file.content.toString('utf8')]),
  ),
);
const scenarios = JSON.parse(readFileSync(resolve(scenarioPath), 'utf8'));

function measure(paths, revision) {
  if (!Array.isArray(paths) || paths.length === 0) throw new Error('Empty resource selection.');
  const resources = [...new Set(paths)].map((path) => {
    if (!currentFiles.has(path)) throw new Error(`Resource not in current bundle: ${path}`);
    const raw = revision
      ? execFileSync('git', ['show', `${revision}:locode-www/skills/${path}`], {
          cwd: repoRoot,
          encoding: 'utf8',
          maxBuffer: 10 * 1024 * 1024,
        })
      : currentFiles.get(path);
    let content = raw.replaceAll('\r\n', '\n');
    if (path.endsWith('/SKILL.md')) content = content.replace(/^---\n[\s\S]*?\n---\n/, '');
    content = content.trim();
    return { path, bytes: Buffer.byteLength(content, 'utf8'), codePoints: [...content].length };
  });
  return {
    bytes: resources.reduce((sum, resource) => sum + resource.bytes, 0),
    codePoints: resources.reduce((sum, resource) => sum + resource.codePoints, 0),
    resources,
  };
}

const results = scenarios.map(({ name, scope, before, after }) => {
  const oldLoad = measure(before, resolvedBaseline);
  const newLoad = measure(after);
  return {
    name,
    scope,
    before: oldLoad,
    after: newLoad,
    savedBytes: oldLoad.bytes - newLoad.bytes,
    reductionPercent: Number(((1 - newLoad.bytes / oldLoad.bytes) * 100).toFixed(2)),
  };
});
console.log(
  JSON.stringify(
    {
      baseline: resolvedBaseline,
      measurement: 'LF, SKILL frontmatter removed, trim, distinct resources once per scenario',
      limitation:
        'Selected-resource static bytes/code points only; excludes host wrappers, tools, history and model usage. Route quality must be reviewed separately.',
      bundleVersion: bundle.manifest.bundleVersion,
      skillDigests: Object.fromEntries(
        bundle.manifest.skills.map(({ name, digest }) => [name, digest]),
      ),
      results,
    },
    null,
    2,
  ),
);
