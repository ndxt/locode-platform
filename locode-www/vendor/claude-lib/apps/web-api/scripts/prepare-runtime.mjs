import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = fileURLToPath(new URL('../', import.meta.url));
const workspaceRoot = path.resolve(appDir, '../../../..');
const target = path.resolve(process.argv[2] ?? path.join(appDir, 'dist/runtime'));
if (fs.existsSync(target) && fs.readdirSync(target).length) {
  throw new Error(`Runtime output must be a new or empty directory: ${target}`);
}
const external = JSON.parse(
  fs.readFileSync(path.join(appDir, 'dist/runtime-packages.json'), 'utf8'),
);
const selected = new Map();
const pending = external.packages.map((name) => ({ name, from: appDir, optional: false }));

// Resolve through the installed Linux dependency tree rather than reinstalling
// ranges. This preserves lockfile versions, PDF workers, and native optional deps.
function resolvePackage(name, from) {
  const require = createRequire(path.join(from, 'package.json'));
  let entry;
  try {
    entry = require.resolve(`${name}/package.json`);
  } catch (error) {
    if (error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error;
    entry = require.resolve(name);
  }
  for (let dir = path.dirname(fs.realpathSync(entry)); ; dir = path.dirname(dir)) {
    const manifest = path.join(dir, 'package.json');
    if (fs.existsSync(manifest)) {
      const metadata = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      if (metadata.name === name) return { dir, metadata };
    }
    if (dir === path.dirname(dir)) throw new Error(`Cannot find package root for ${name}`);
  }
}

while (pending.length) {
  const { name, from, optional } = pending.shift();
  let dependency;
  try {
    dependency = resolvePackage(name, from);
  } catch (error) {
    if (optional && error.code === 'MODULE_NOT_FOUND') continue;
    throw error;
  }
  const previous = selected.get(name);
  if (previous) {
    if (previous.dir !== dependency.dir) {
      throw new Error(
        `Conflicting external dependency ${name}; preserve its nested resolution before deploying.`,
      );
    }
    continue;
  }
  selected.set(name, dependency);
  const optionalDependencies = dependency.metadata.optionalDependencies ?? {};
  const dependencies = { ...dependency.metadata.dependencies, ...optionalDependencies };
  for (const child of Object.keys(dependencies)) {
    pending.push({ name: child, from: dependency.dir, optional: child in optionalDependencies });
  }
}

fs.mkdirSync(path.join(target, 'node_modules'), { recursive: true });
for (const [name, dependency] of selected) {
  fs.cpSync(dependency.dir, path.join(target, 'node_modules', name), {
    recursive: true,
    dereference: true,
    filter: (source) => path.basename(source) !== 'node_modules',
  });
}
const manifest = {
  platform: process.platform,
  arch: process.arch,
  node: process.version,
  lockfileSHA256: createHash('sha256')
    .update(fs.readFileSync(path.join(workspaceRoot, 'pnpm-lock.yaml')))
    .digest('hex'),
  packages: [...selected]
    .map(([name, dependency]) => ({ name, version: dependency.metadata.version }))
    .sort((a, b) => a.name.localeCompare(b.name)),
};
fs.writeFileSync(
  path.join(target, 'runtime-dependencies.json'),
  `${JSON.stringify(manifest, null, 2)}\n`,
);
console.log(
  `Prepared ${selected.size} locked runtime packages for ${process.platform}/${process.arch}.`,
);
