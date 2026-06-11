#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJsonPath = path.join(repoRoot, 'package.json');

function fail(message, error) {
  console.error(`[publish:cloud] ${message}`);
  if (error) {
    console.error(error);
  }
  process.exit(1);
}

function findOnPath(fileNames) {
  const pathValue = process.env.PATH || process.env.Path || process.env.path || '';
  for (const directory of pathValue.split(path.delimiter)) {
    if (!directory) {
      continue;
    }
    for (const fileName of fileNames) {
      const candidate = path.resolve(directory, fileName);
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
  }
  return undefined;
}

function resolvePnpmInvocation(args) {
  const npmExecPath = process.env.npm_execpath;
  if (npmExecPath && /\.(?:cjs|js|mjs)$/i.test(npmExecPath) && fs.existsSync(npmExecPath)) {
    return { command: process.execPath, args: [npmExecPath, ...args] };
  }

  if (process.platform === 'win32') {
    const pnpmShim = findOnPath(['pnpm.cmd', 'pnpm.ps1', 'pnpm']);
    if (pnpmShim) {
      const pnpmEntry = path.resolve(path.dirname(pnpmShim), 'node_modules/pnpm/bin/pnpm.mjs');
      if (fs.existsSync(pnpmEntry)) {
        return { command: process.execPath, args: [pnpmEntry, ...args] };
      }
    }
  }

  return { command: 'pnpm', args };
}

function readPackageJson() {
  try {
    return JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (error) {
    fail(`Failed to read ${packageJsonPath}.`, error);
  }
}

function readVersion(packageJson) {
  const version = packageJson.version;

  if (!version || typeof version !== 'string') {
    fail('Root package.json must define a string version.');
  }

  return version;
}

function bumpPatchVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    fail(
      `Root package.json version must use MAJOR.MINOR.PATCH without prerelease/build metadata: ${version}`,
    );
  }

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    fail(`Root package.json version contains an unsafe integer: ${version}`);
  }

  return `${major}.${minor}.${patch + 1}`;
}

function writeVersion(packageJson, version) {
  fs.writeFileSync(packageJsonPath, `${JSON.stringify({ ...packageJson, version }, null, 2)}\n`);
}

function runCapture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });

  if (result.error) {
    fail(`Failed to run ${command} ${args.join(' ')}.`, result.error);
  }

  const status = result.status ?? 1;
  if (!options.allowedStatuses?.includes(status) && status !== 0) {
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
    fail(`Command failed: ${command} ${args.join(' ')}`);
  }

  return result;
}

function toGitPath(filePath) {
  return filePath.split(path.sep).join('/');
}

function readGitRoot() {
  return toGitPath(runCapture('git', ['rev-parse', '--show-toplevel']).stdout.trim());
}

const gitRoot = readGitRoot();
const packageJsonGitPath = toGitPath(path.relative(gitRoot, packageJsonPath));
const packageJsonCwdPath = toGitPath(path.relative(repoRoot, packageJsonPath));

function runStep(label, command, args) {
  console.log(`[publish:cloud] ${label}`);
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.signal) {
    throw new Error(`${label} stopped by signal ${result.signal}.`);
  }
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit code ${result.status}.`);
  }
}

function runGit(args, label = `git ${args.join(' ')}`) {
  runStep(label, 'git', args);
}

function runPnpm(args, label = `pnpm ${args.join(' ')}`) {
  const invocation = resolvePnpmInvocation(args);
  runStep(label, invocation.command, invocation.args);
}

function ensureCleanWorktree(context) {
  const result = runCapture('git', ['status', '--porcelain']);
  if (result.stdout.trim()) {
    console.error(result.stdout.trimEnd());
    fail(`Git worktree must be clean before ${context}.`);
  }
}

function ensureOnlyPackageJsonChanged(context) {
  const result = runCapture('git', ['status', '--porcelain']);
  const dirtyPaths = result.stdout
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => line.slice(3).replace(/^"|"$/g, ''));

  const unexpectedPaths = dirtyPaths.filter((filePath) => filePath !== packageJsonGitPath);
  if (unexpectedPaths.length > 0) {
    console.error(result.stdout.trimEnd());
    throw new Error(`Only ${packageJsonGitPath} may change before ${context}.`);
  }
}

function ensureLocalTagMissing(tagName) {
  const result = runCapture('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagName}`], {
    allowedStatuses: [0, 1],
  });
  if (result.status === 0) {
    fail(`Local tag already exists: ${tagName}`);
  }
}

function ensureRemoteTagMissing(tagName) {
  const result = runCapture(
    'git',
    ['ls-remote', '--exit-code', '--tags', 'origin', `refs/tags/${tagName}`],
    { allowedStatuses: [0, 2] },
  );
  if (result.status === 0) {
    fail(`Remote tag already exists on origin: ${tagName}`);
  }
}

function deleteLocalTag(tagName) {
  const result = spawnSync('git', ['tag', '-d', tagName], {
    cwd: repoRoot,
    stdio: 'inherit',
    windowsHide: true,
  });
  return !result.error && result.status === 0;
}

function getCurrentHead() {
  return runCapture('git', ['rev-parse', 'HEAD']).stdout.trim();
}

function rollbackRelease({ initialHead, originalPackageJsonText, tagName, tagCreated }) {
  if (tagCreated) {
    deleteLocalTag(tagName);
  }
  runCapture('git', ['reset', '--hard', initialHead]);
  fs.writeFileSync(packageJsonPath, originalPackageJsonText);
}

const originalPackageJsonText = fs.readFileSync(packageJsonPath, 'utf8');
const packageJson = readPackageJson();
const version = readVersion(packageJson);
const nextVersion = bumpPatchVersion(version);
const tagName = `cloud-v${nextVersion}`;
const releaseCommitMessage = `chore: 发布 ${tagName}`;
const initialHead = getCurrentHead();

let versionWritten = false;
let releaseCommitCreated = false;
let tagCreated = false;
let publishCompleted = false;

console.log(`[publish:cloud] Preparing ${tagName} (${version} -> ${nextVersion})`);

ensureCleanWorktree('publishing cloud');
ensureLocalTagMissing(tagName);
ensureRemoteTagMissing(tagName);

try {
  writeVersion(packageJson, nextVersion);
  versionWritten = true;

  runPnpm(['run', 'build'], 'pnpm build');
  ensureOnlyPackageJsonChanged('creating the cloud release commit');

  runGit(['add', packageJsonCwdPath], `git add ${packageJsonCwdPath}`);
  runGit(['commit', '-m', releaseCommitMessage], `git commit ${releaseCommitMessage}`);
  releaseCommitCreated = true;

  runGit(['tag', '-a', tagName, '-m', tagName], `git tag -a ${tagName}`);
  tagCreated = true;

  runPnpm(['run', 'publish:applications'], 'pnpm publish:applications');
  runPnpm(['run', 'publish:preview'], 'pnpm publish:preview');
  publishCompleted = true;

  runGit(['push', 'origin', 'HEAD'], 'git push origin HEAD');
  runGit(['push', 'origin', tagName], `git push origin ${tagName}`);
  console.log(`[publish:cloud] Published cloud build and pushed ${tagName}.`);
} catch (error) {
  console.error(`[publish:cloud] ${error.message}`);
  if (publishCompleted) {
    console.error(
      `[publish:cloud] Publish completed. Keeping local release commit and tag ${tagName}; push them manually after fixing the error.`,
    );
  } else if (releaseCommitCreated || tagCreated) {
    console.error(
      '[publish:cloud] Publish did not complete. Rolling back local release commit/tag.',
    );
    rollbackRelease({ initialHead, originalPackageJsonText, tagName, tagCreated });
  } else if (versionWritten) {
    console.error('[publish:cloud] Build did not complete. Rolling back local version changes.');
    rollbackRelease({ initialHead, originalPackageJsonText, tagName, tagCreated });
  }
  process.exit(1);
}
