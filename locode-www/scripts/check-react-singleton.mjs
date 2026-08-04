import { createRequire } from 'node:module';
import { dirname, join, resolve, sep } from 'node:path';
import { existsSync, readFileSync, realpathSync } from 'node:fs';

const workspaceRoot = resolve(import.meta.dirname, '..');
const expectedVersion = '19.2.7';
const packageRoots = [
  '.',
  'packages/editor-plugins/gateway',
  'packages/editor-ui',
  'packages/editor-plugins/setter',
  'packages/editor-plugins/react-page',
  'packages/i18n',
  'vendor/claude-lib',
  'vendor/claude-lib/apps/web',
  'vendor/claude-lib/packages/web-ui',
];

function readVersion(entryPath) {
  const packageJsonPath = join(dirname(entryPath), 'package.json');
  return JSON.parse(readFileSync(packageJsonPath, 'utf8')).version;
}

function resolveRuntime(packageRoot, packageName) {
  const packageJsonPath = join(workspaceRoot, packageRoot, 'package.json');
  if (!existsSync(packageJsonPath)) {
    throw new Error(`Missing package manifest: ${packageJsonPath}`);
  }

  const require = createRequire(packageJsonPath);
  const entryPath = require.resolve(packageName);
  const packagePath = realpathSync(dirname(entryPath));
  const pnpmStoreMarker = `${sep}node_modules${sep}.pnpm`;
  const markerIndex = packagePath.indexOf(pnpmStoreMarker);
  const installationRoot = markerIndex >= 0 ? packagePath.slice(0, markerIndex) : packagePath;

  return {
    packageRoot,
    packageName,
    entryPath: realpathSync(entryPath),
    packagePath,
    installationRoot,
    version: readVersion(entryPath),
  };
}

const runtimes = packageRoots.flatMap((packageRoot) => [
  resolveRuntime(packageRoot, 'react'),
  resolveRuntime(packageRoot, 'react-dom'),
]);
const errors = [];

for (const packageName of ['react', 'react-dom']) {
  const matches = runtimes.filter((runtime) => runtime.packageName === packageName);
  const versions = new Set(matches.map((runtime) => runtime.version));

  if (versions.size !== 1 || !versions.has(expectedVersion)) {
    errors.push(`${packageName} versions: ${[...versions].sort().join(', ') || '(none)'}`);
  }
  const byInstallationRoot = new Map();
  for (const runtime of matches) {
    const key = runtime.installationRoot.toLowerCase();
    const group = byInstallationRoot.get(key) ?? [];
    group.push(runtime);
    byInstallationRoot.set(key, group);
  }

  for (const group of byInstallationRoot.values()) {
    const paths = new Set(group.map((runtime) => runtime.packagePath));
    if (paths.size !== 1) {
      errors.push(
        `${packageName} resolves to multiple installations under ${group[0].installationRoot}:\n${[
          ...paths,
        ]
          .sort()
          .map((path) => `  ${path}`)
          .join('\n')}`,
      );
    }
  }
}

for (const runtime of runtimes) {
  console.log(
    `${runtime.packageRoot}\t${runtime.packageName}\t${runtime.version}\t${runtime.packagePath}`,
  );
}

if (errors.length > 0) {
  console.error('\nReact runtime check failed:');
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exitCode = 1;
} else {
  console.log(
    `\nReact and ReactDOM are singleton ${expectedVersion} runtimes in each pnpm workspace installation.`,
  );
}
