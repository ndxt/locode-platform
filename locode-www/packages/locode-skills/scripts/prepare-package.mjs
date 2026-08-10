import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = resolve(packageRoot, '../../skills');
const targetRoot = join(packageRoot, 'skills');
const distRoot = join(packageRoot, 'dist');
const skillNames = [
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
];

await rm(targetRoot, { recursive: true, force: true });
await rm(distRoot, { recursive: true, force: true });
await mkdir(targetRoot, { recursive: true });
await mkdir(distRoot, { recursive: true });
const skills = [];
for (const name of skillNames) {
  const source = join(sourceRoot, name);
  await cp(source, join(targetRoot, name), {
    recursive: true,
    filter: (path) =>
      !path.replaceAll('\\', '/').includes('/node_modules/') &&
      !path.endsWith('AGENTS.md') &&
      !basename(path).startsWith('test-') &&
      basename(path) !== 'validate-skill-content.mjs',
  });
  const content = await readFile(join(source, 'SKILL.md'), 'utf8');
  const digest = await digestDirectory(join(targetRoot, name));
  skills.push({
    name,
    entry: 'SKILL.md',
    description: /^description:\s*(.+)$/m.exec(content)?.[1]?.trim() ?? `Locode ${name} skill`,
    resourceUri: `locode://skills/${name}/SKILL.md`,
    digest,
  });
}
await cp(join(packageRoot, 'src/index.mjs'), join(distRoot, 'index.mjs'));
await cp(join(packageRoot, 'src/index.d.ts'), join(distRoot, 'index.d.ts'));
await cp(join(packageRoot, 'src/cli.mjs'), join(distRoot, 'cli.mjs'));
const routing = {
  locode: ['locode'],
  applicationMap: ['locode', 'locode-application-map'],
  page: ['locode', 'locode-page'],
  adminPage: ['locode-page-theme'],
  api: ['locode', 'locode-api'],
  db: ['locode', 'locode-db'],
  flow: ['locode', 'locode-flow'],
  menu: ['locode', 'locode-menu'],
  mobile: ['locode', 'locode-mobile'],
  reactPage: ['locode', 'locode-react-page'],
};
const manifest = { schemaVersion: 1, bundleVersion: '1.0.0', skills, routing };
const routingEntries = Object.entries(routing)
  .map(
    ([key, values]) =>
      `    ${JSON.stringify(key)}: [${values.map((value) => JSON.stringify(value)).join(', ')}]`,
  )
  .join(',\n');
const manifestText = JSON.stringify(manifest, null, 2).replace(
  /  "routing": \{[\s\S]*?\n  \}\n\}/,
  `  "routing": {\n${routingEntries}\n  }\n}`,
);
await writeFile(join(packageRoot, 'skills-manifest.json'), `${manifestText}\n`);

async function digestDirectory(root) {
  const files = [];
  await collect(root, root, files);
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file.relativePath);
    hash.update('\0');
    hash.update(normalizeLineEndings(await readFile(file.fullPath)));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function normalizeLineEndings(buffer) {
  const normalized = Buffer.allocUnsafe(buffer.length);
  let writeIndex = 0;

  for (let readIndex = 0; readIndex < buffer.length; readIndex += 1) {
    const byte = buffer[readIndex];
    if (byte === 0x0d) {
      normalized[writeIndex] = 0x0a;
      writeIndex += 1;
      if (buffer[readIndex + 1] === 0x0a) readIndex += 1;
      continue;
    }
    normalized[writeIndex] = byte;
    writeIndex += 1;
  }

  return normalized.subarray(0, writeIndex);
}
async function collect(root, current, result) {
  for (const entry of await readdir(current, { withFileTypes: true })) {
    const fullPath = join(current, entry.name);
    if (entry.isDirectory()) await collect(root, fullPath, result);
    else if (entry.isFile())
      result.push({ fullPath, relativePath: relative(root, fullPath).replaceAll('\\', '/') });
  }
}
