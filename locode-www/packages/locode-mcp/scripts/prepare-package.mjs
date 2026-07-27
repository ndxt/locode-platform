import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const workspaceRoot = resolve(packageRoot, '../..');
const sourceRoot = resolve(workspaceRoot, 'skills');
const targetRoot = resolve(packageRoot, 'skills');

await rm(targetRoot, { recursive: true, force: true });
await mkdir(targetRoot, { recursive: true });

const skills = [];
for (const entry of await readdir(sourceRoot, { withFileTypes: true })) {
  if (!entry.isDirectory() || !entry.name.startsWith('locode')) continue;
  await cp(resolve(sourceRoot, entry.name), resolve(targetRoot, entry.name), {
    recursive: true,
    filter(source) {
      const normalized = source.replaceAll('\\', '/');
      const fileName = basename(source);
      return !(
        normalized.includes('/node_modules/') ||
        normalized.includes('/test/') ||
        normalized.endsWith('/AGENTS.md') ||
        fileName.startsWith('test-') ||
        fileName === 'validate-skill-content.mjs' ||
        (fileName.startsWith('generate-') && fileName.endsWith('-refs.mjs'))
      );
    },
  });
  const skillMarkdown = await readFile(resolve(sourceRoot, entry.name, 'SKILL.md'), 'utf8');
  skills.push({
    name: entry.name,
    description:
      /^description:\s*(.+)$/m.exec(skillMarkdown)?.[1]?.trim() ?? `Locode skill ${entry.name}`,
    resourceUri: `locode://skills/${entry.name}/SKILL.md`,
  });
}

await writeFile(
  resolve(packageRoot, 'skills-manifest.json'),
  `${JSON.stringify({ schemaVersion: 1, skills }, null, 2)}\n`,
  'utf8',
);
