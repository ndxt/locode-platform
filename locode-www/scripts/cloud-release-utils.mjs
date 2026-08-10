/* global console, process */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const packageJsonPath = path.join(repoRoot, 'package.json');
export const changelogPath = path.join(repoRoot, 'CHANGELOG.md');

export class CloudReleaseError extends Error {}

const NODE_MAX_OLD_SPACE_OPTION = '--max-old-space-size=8192';

export function log(prefix, message) {
  console.log(`[${prefix}] ${message}`);
}

export function fail(prefix, message, error) {
  console.error(`[${prefix}] ${message}`);
  if (error) {
    console.error(error);
  }
  process.exit(1);
}

function commandText(command, args) {
  return `${command} ${args.join(' ')}`;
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

export function resolvePnpmInvocation(args) {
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

export function runCapture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });

  if (result.error) {
    throw new CloudReleaseError(`Failed to run ${commandText(command, args)}: ${result.error}`);
  }

  const status = result.status ?? 1;
  if (!options.allowedStatuses?.includes(status) && status !== 0) {
    if (result.stdout) {
      process.stdout.write(result.stdout);
    }
    if (result.stderr) {
      process.stderr.write(result.stderr);
    }
    throw new CloudReleaseError(`Command failed: ${commandText(command, args)}`);
  }

  return result;
}

export function runStep(prefix, label, command, args, options = {}) {
  log(prefix, label);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: options.env ?? process.env,
    stdio: options.stdio ?? 'inherit',
    windowsHide: true,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.signal) {
    throw new CloudReleaseError(`${label} stopped by signal ${result.signal}.`);
  }
  if (result.status !== 0) {
    throw new CloudReleaseError(`${label} failed with exit code ${result.status}.`);
  }
}

export function runGit(prefix, args, label = `git ${args.join(' ')}`) {
  runStep(prefix, label, 'git', args);
}

export function mergeNodeOptions(existingOptions, requiredOption = NODE_MAX_OLD_SPACE_OPTION) {
  const existing = (existingOptions ?? '').trim();
  if (!existing) {
    return requiredOption;
  }
  if (/(^|\s)--max-old-space-size(?:=|\s|$)/.test(existing)) {
    return existing;
  }
  return `${existing} ${requiredOption}`;
}

export function createNodeMaxOldSpaceEnv(env = process.env) {
  return {
    ...env,
    NODE_OPTIONS: mergeNodeOptions(env.NODE_OPTIONS),
  };
}

export function runPnpm(prefix, args, label = `pnpm ${args.join(' ')}`, options = {}) {
  const invocation = resolvePnpmInvocation(args);
  runStep(prefix, label, invocation.command, invocation.args, options);
}

export function readPackageJson() {
  try {
    return JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (error) {
    throw new CloudReleaseError(`Failed to read ${packageJsonPath}: ${error.message}`);
  }
}

export function readVersion(packageJson) {
  const version = packageJson.version;

  if (!version || typeof version !== 'string') {
    throw new CloudReleaseError('Root package.json must define a string version.');
  }

  return version;
}

export function bumpPatchVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (!match) {
    throw new CloudReleaseError(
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
    throw new CloudReleaseError(`Root package.json version contains an unsafe integer: ${version}`);
  }

  return `${major}.${minor}.${patch + 1}`;
}

export function writeVersion(packageJson, version) {
  fs.writeFileSync(packageJsonPath, `${JSON.stringify({ ...packageJson, version }, null, 2)}\n`);
}

export function toGitPath(filePath) {
  return filePath.split(path.sep).join('/');
}

export function readGitRoot() {
  return toGitPath(runCapture('git', ['rev-parse', '--show-toplevel']).stdout.trim());
}

export const gitRoot = readGitRoot();
export const repoRootGitPath = toGitPath(path.relative(gitRoot, repoRoot));
export const packageJsonGitPath = toGitPath(path.relative(gitRoot, packageJsonPath));
export const packageJsonCwdPath = toGitPath(path.relative(repoRoot, packageJsonPath));
export const changelogGitPath = toGitPath(path.relative(gitRoot, changelogPath));
export const changelogCwdPath = toGitPath(path.relative(repoRoot, changelogPath));

export function cwdPath(filePath) {
  return toGitPath(path.relative(repoRoot, filePath));
}

function parseNulSeparatedPaths(output) {
  return output.split('\0').filter(Boolean).map(toGitPath);
}

function readChangedPaths(args, options = {}) {
  const capture = options.runCapture ?? runCapture;
  return parseNulSeparatedPaths(capture('git', args, { cwd: options.cwd ?? gitRoot }).stdout);
}

export function getWorktreeChanges(options = {}) {
  const staged = readChangedPaths(
    ['diff', '--cached', '--name-only', '--no-renames', '-z'],
    options,
  );
  const unstaged = readChangedPaths(['diff', '--name-only', '--no-renames', '-z'], options);
  const untracked = readChangedPaths(
    ['ls-files', '--others', '--exclude-standard', '--full-name', '-z'],
    options,
  );

  return {
    staged,
    unstaged,
    untracked,
    paths: [...new Set([...staged, ...unstaged, ...untracked])],
  };
}

export function getWorktreeStatus(options = {}) {
  return formatWorktreeChanges(getWorktreeChanges(options));
}

function formatWorktreeChanges(changes) {
  const staged = new Set(changes.staged);
  const unstaged = new Set(changes.unstaged);
  const untracked = new Set(changes.untracked);

  return changes.paths
    .map((filePath) => {
      if (untracked.has(filePath)) {
        return `untracked       ${filePath}`;
      }
      const locations = [
        staged.has(filePath) ? 'index' : undefined,
        unstaged.has(filePath) ? 'worktree' : undefined,
      ].filter(Boolean);
      return `${locations.join('+').padEnd(15)} ${filePath}`;
    })
    .join('\n');
}

export function ensureCleanWorktree(prefix, context) {
  const changes = getWorktreeChanges();
  if (changes.paths.length > 0) {
    console.error(formatWorktreeChanges(changes));
    throw new CloudReleaseError(`Git worktree must be clean before ${context}.`);
  }
}

export function ensureOnlyAllowedDirtyPaths(prefix, context, allowedPaths) {
  const allowed = new Set(allowedPaths.map((filePath) => toGitPath(filePath)));
  const changes = getWorktreeChanges();
  const unexpectedPaths = changes.paths.filter((filePath) => !allowed.has(filePath));
  if (unexpectedPaths.length > 0) {
    console.error(formatWorktreeChanges(changes));
    throw new CloudReleaseError(`Only ${[...allowed].join(', ')} may change before ${context}.`);
  }
}

export function ensureLocalTagMissing(tagName) {
  const result = runCapture('git', ['rev-parse', '-q', '--verify', `refs/tags/${tagName}`], {
    allowedStatuses: [0, 1],
  });
  if (result.status === 0) {
    throw new CloudReleaseError(`Local tag already exists: ${tagName}`);
  }
}

export function ensureRemoteTagMissing(tagName) {
  const result = runCapture(
    'git',
    ['ls-remote', '--exit-code', '--tags', 'origin', `refs/tags/${tagName}`],
    { allowedStatuses: [0, 2] },
  );
  if (result.status === 0) {
    throw new CloudReleaseError(`Remote tag already exists on origin: ${tagName}`);
  }
}

export function deleteLocalTag(tagName, options = {}) {
  const result = spawnSync('git', ['tag', '-d', tagName], {
    cwd: options.cwd ?? repoRoot,
    stdio: 'inherit',
    windowsHide: true,
  });
  return !result.error && result.status === 0;
}

export function getCurrentHead() {
  return runCapture('git', ['rev-parse', 'HEAD']).stdout.trim();
}

export function readLatestCloudTag() {
  return (
    runCapture('git', ['tag', '--list', 'cloud-v*', '--sort=-v:refname'])
      .stdout.split(/\r?\n/)
      .map((tag) => tag.trim())
      .find(Boolean) ?? undefined
  );
}

export function readGitCommitsSince(tagName) {
  const args = ['log', '--pretty=format:%h%x09%s'];
  args.push(tagName ? `${tagName}..HEAD` : 'HEAD');
  return runCapture('git', args)
    .stdout.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash = '', ...subjectParts] = line.split('\t');
      return { hash, subject: subjectParts.join('\t') };
    });
}

export function parseCloudReleaseArgs(argv, options = {}) {
  const parsed = {
    dryRun: false,
    noGitPush: false,
    buildOnly: false,
    pushHarbor: false,
    harborRegistry: 'hub.centit.com',
    harborProject: 'locode',
    harborOverwrite: false,
    notes: [],
    notesFile: undefined,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--dry-run') {
      parsed.dryRun = true;
    } else if (arg === '--no-git-push') {
      parsed.noGitPush = true;
    } else if (arg === '--build-only') {
      if (!options.allowBuildOnly) {
        throw new CloudReleaseError('--build-only is not supported by this script.');
      }
      parsed.buildOnly = true;
    } else if (arg === '--push-harbor') {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--push-harbor is not supported by this script.');
      }
      parsed.pushHarbor = true;
    } else if (arg === '--harbor-overwrite') {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--harbor-overwrite is not supported by this script.');
      }
      parsed.harborOverwrite = true;
    } else if (arg === '--harbor-registry') {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--harbor-registry is not supported by this script.');
      }
      const value = argv[index + 1];
      if (!value) {
        throw new CloudReleaseError('--harbor-registry requires a value.');
      }
      parsed.harborRegistry = value.replace(/\/+$/, '');
      index += 1;
    } else if (arg.startsWith('--harbor-registry=')) {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--harbor-registry is not supported by this script.');
      }
      parsed.harborRegistry = arg.slice('--harbor-registry='.length).replace(/\/+$/, '');
    } else if (arg === '--harbor-project') {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--harbor-project is not supported by this script.');
      }
      const value = argv[index + 1];
      if (!value) {
        throw new CloudReleaseError('--harbor-project requires a value.');
      }
      parsed.harborProject = value.replace(/^\/+|\/+$/g, '');
      index += 1;
    } else if (arg.startsWith('--harbor-project=')) {
      if (!options.allowHarborPush) {
        throw new CloudReleaseError('--harbor-project is not supported by this script.');
      }
      parsed.harborProject = arg.slice('--harbor-project='.length).replace(/^\/+|\/+$/g, '');
    } else if (arg === '--notes') {
      const value = argv[index + 1];
      if (!value) {
        throw new CloudReleaseError('--notes requires a value.');
      }
      parsed.notes.push(value);
      index += 1;
    } else if (arg.startsWith('--notes=')) {
      parsed.notes.push(arg.slice('--notes='.length));
    } else if (arg === '--notes-file') {
      const value = argv[index + 1];
      if (!value) {
        throw new CloudReleaseError('--notes-file requires a value.');
      }
      parsed.notesFile = value;
      index += 1;
    } else if (arg.startsWith('--notes-file=')) {
      parsed.notesFile = arg.slice('--notes-file='.length);
    } else {
      throw new CloudReleaseError(`Unknown option: ${arg}`);
    }
  }

  return parsed;
}

export function readReleaseNotes(options) {
  const notes = [...options.notes];
  if (options.notesFile) {
    const notesPath = path.resolve(repoRoot, options.notesFile);
    notes.push(fs.readFileSync(notesPath, 'utf8'));
  }

  return notes
    .flatMap((note) => note.split(/\r?\n/))
    .map((line) => line.trim())
    .filter(Boolean);
}

function readOptionalText(filePath) {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : undefined;
}

export function createCloudReleaseContext({ prefix, notes = [], bumpVersion = true } = {}) {
  const packageJson = readPackageJson();
  const version = readVersion(packageJson);
  const nextVersion = bumpVersion ? bumpPatchVersion(version) : version;
  const tagName = `cloud-v${nextVersion}`;
  const previousTag = readLatestCloudTag();

  return {
    prefix,
    packageJson,
    version,
    nextVersion,
    tagName,
    releaseCommitMessage: `chore: 发布 ${tagName}`,
    previousTag,
    changes: readGitCommitsSince(previousTag),
    notes,
    createdAt: new Date().toISOString(),
    initialHead: getCurrentHead(),
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ensureChangelogBase(text) {
  if (!text?.trim()) {
    return '# CHANGELOG\n\n';
  }
  if (!text.startsWith('# CHANGELOG')) {
    return `# CHANGELOG\n\n${text.trimEnd()}\n\n`;
  }
  return text.endsWith('\n') ? text : `${text}\n`;
}

export function buildChangelogEntry(context) {
  const date = context.createdAt.slice(0, 10);
  const lines = [
    `## ${context.tagName} - ${date}`,
    '',
    `- Version: ${context.nextVersion}`,
    `- Previous tag: ${context.previousTag ?? 'none'}`,
    `- Source commit: ${context.initialHead}`,
  ];

  if (context.notes.length > 0) {
    lines.push('', '### Notes', '');
    context.notes.forEach((note) => lines.push(`- ${note}`));
  }

  lines.push('', '### Changes', '');
  if (context.changes.length > 0) {
    context.changes.forEach((change) => lines.push(`- ${change.hash} ${change.subject}`));
  } else {
    lines.push('- No committed changes since the previous cloud release tag.');
  }

  return `${lines.join('\n')}\n`;
}

export function writeChangelogEntry(context) {
  const current = ensureChangelogBase(readOptionalText(changelogPath));
  const entry = buildChangelogEntry(context);
  const existingEntryPattern = new RegExp(
    `(^|\\n)## ${escapeRegExp(context.tagName)}[\\s\\S]*?(?=\\n## |$)`,
  );

  if (existingEntryPattern.test(current)) {
    fs.writeFileSync(
      changelogPath,
      current.replace(existingEntryPattern, (_, prefix) => `${prefix}${entry}`),
    );
    return;
  }

  const firstHeadingEnd = current.indexOf('\n');
  if (firstHeadingEnd === -1) {
    fs.writeFileSync(changelogPath, `${current.trimEnd()}\n\n${entry}`);
    return;
  }

  const header = current.slice(0, firstHeadingEnd + 1);
  const rest = current.slice(firstHeadingEnd + 1).replace(/^\n*/, '');
  fs.writeFileSync(changelogPath, `${header}\n${entry}\n${rest}`.replace(/\n{3,}/, '\n\n'));
}

export function writeCloudReleaseFiles(context) {
  writeVersion(context.packageJson, context.nextVersion);
  writeChangelogEntry(context);
}

function isPathInsideRoot(rootPath, candidatePath) {
  const relativePath = path.relative(rootPath, candidatePath);
  return (
    relativePath !== '' &&
    relativePath !== '..' &&
    !relativePath.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relativePath)
  );
}

function isPathAtOrInsideRoot(rootPath, candidatePath) {
  return (
    path.resolve(rootPath) === path.resolve(candidatePath) ||
    isPathInsideRoot(rootPath, candidatePath)
  );
}

function assertSafeDirectoryPath(rootPath, directoryPath, label) {
  const absoluteRoot = path.resolve(rootPath);
  const absoluteDirectory = path.resolve(directoryPath);
  if (!isPathAtOrInsideRoot(absoluteRoot, absoluteDirectory)) {
    throw new CloudReleaseError(`${label} must be inside its trusted root: ${absoluteDirectory}`);
  }

  const realRoot = fs.realpathSync.native(absoluteRoot);
  const relativeDirectory = path.relative(absoluteRoot, absoluteDirectory);
  let currentPath = absoluteRoot;
  for (const segment of relativeDirectory.split(path.sep).filter(Boolean)) {
    currentPath = path.join(currentPath, segment);
    let stats;
    try {
      stats = fs.lstatSync(currentPath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        break;
      }
      throw error;
    }
    if (stats.isSymbolicLink()) {
      throw new CloudReleaseError(
        `${label} must not contain a symbolic link or junction: ${currentPath}`,
      );
    }
    if (!stats.isDirectory()) {
      throw new CloudReleaseError(
        `${label} contains a non-directory path component: ${currentPath}`,
      );
    }
    const realCurrentPath = fs.realpathSync.native(currentPath);
    if (!isPathAtOrInsideRoot(realRoot, realCurrentPath)) {
      throw new CloudReleaseError(`${label} resolves outside its trusted root: ${currentPath}`);
    }
  }

  if (fs.existsSync(absoluteDirectory)) {
    const realDirectory = fs.realpathSync.native(absoluteDirectory);
    if (!isPathAtOrInsideRoot(realRoot, realDirectory)) {
      throw new CloudReleaseError(
        `${label} resolves outside its trusted root: ${absoluteDirectory}`,
      );
    }
  }
}

function resolveReleaseUntrackedFiles(cwd, untrackedPaths) {
  const rollbackGitRoot = path.resolve(
    runCapture('git', ['rev-parse', '--show-toplevel'], { cwd }).stdout.trim(),
  );
  const realGitRoot = fs.realpathSync.native(rollbackGitRoot);

  return [...new Set(untrackedPaths)]
    .map((gitPath) => {
      const candidatePath = path.resolve(rollbackGitRoot, ...gitPath.split('/'));
      if (!isPathInsideRoot(rollbackGitRoot, candidatePath)) {
        throw new CloudReleaseError(
          `Refusing to recover untracked path outside Git root: ${gitPath}`,
        );
      }

      let stats;
      try {
        stats = fs.lstatSync(candidatePath);
      } catch (error) {
        if (error.code === 'ENOENT') {
          return undefined;
        }
        throw error;
      }

      if (stats.isDirectory()) {
        throw new CloudReleaseError(
          `Refusing to recursively recover untracked directory: ${gitPath}`,
        );
      }

      const realCandidatePath = fs.realpathSync.native(candidatePath);
      if (!isPathInsideRoot(realGitRoot, realCandidatePath)) {
        throw new CloudReleaseError(
          `Refusing to recover untracked path whose real path is outside Git root: ${gitPath}`,
        );
      }

      return { candidatePath, gitPath, rollbackGitRoot };
    })
    .filter(Boolean);
}

function moveUntrackedFilesToRecovery(cwd, context, files) {
  if (files.length === 0) {
    return { recoveredPaths: [], recoveryDirectory: undefined };
  }

  const rollbackGitRoot = files[0].rollbackGitRoot;
  const recoveryRoot = path.resolve(cwd, '.cloud-release', 'recovery');
  if (!isPathInsideRoot(rollbackGitRoot, recoveryRoot)) {
    throw new CloudReleaseError(
      `Release recovery directory must be inside Git root: ${recoveryRoot}`,
    );
  }
  const recoveryGitPath = toGitPath(path.relative(rollbackGitRoot, recoveryRoot));
  const ignoreCheck = runCapture('git', ['check-ignore', '-q', '--', recoveryGitPath], {
    allowedStatuses: [0, 1],
    cwd: rollbackGitRoot,
  });
  if (ignoreCheck.status !== 0) {
    throw new CloudReleaseError(
      `Release recovery directory must be ignored by Git: ${recoveryRoot}`,
    );
  }
  assertSafeDirectoryPath(rollbackGitRoot, recoveryRoot, 'Release recovery directory');
  fs.mkdirSync(recoveryRoot, { recursive: true });
  assertSafeDirectoryPath(rollbackGitRoot, recoveryRoot, 'Release recovery directory');
  const safeTagName = context.tagName.replace(/[^a-zA-Z0-9._-]/g, '-');
  const recoveryDirectory = fs.mkdtempSync(path.join(recoveryRoot, `${safeTagName}-`));
  assertSafeDirectoryPath(rollbackGitRoot, recoveryDirectory, 'Release recovery directory');
  const recoveredPaths = [];

  try {
    files.forEach(({ candidatePath, gitPath }) => {
      const recoveryPath = path.resolve(recoveryDirectory, ...gitPath.split('/'));
      if (!isPathInsideRoot(recoveryDirectory, recoveryPath)) {
        throw new CloudReleaseError(`Invalid recovery path for untracked file: ${gitPath}`);
      }
      const recoveryParent = path.dirname(recoveryPath);
      fs.mkdirSync(recoveryParent, { recursive: true });
      assertSafeDirectoryPath(recoveryDirectory, recoveryParent, 'Recovered file parent directory');
      fs.renameSync(candidatePath, recoveryPath);
      recoveredPaths.push({ gitPath, recoveryPath });
    });
  } catch (error) {
    error.recoveryDirectory = recoveryDirectory;
    throw error;
  }

  return { recoveredPaths, recoveryDirectory };
}

export function rollbackRelease({ context, tagCreated, cwd = repoRoot, untrackedPaths = [] }) {
  let filesToRecover = [];
  let cleanupValidationError;
  try {
    filesToRecover = resolveReleaseUntrackedFiles(cwd, untrackedPaths);
  } catch (error) {
    cleanupValidationError = error;
  }
  if (tagCreated) {
    deleteLocalTag(context.tagName, { cwd });
  }
  runCapture('git', ['reset', '--hard', context.initialHead], { cwd });
  if (cleanupValidationError) {
    throw cleanupValidationError;
  }
  return moveUntrackedFilesToRecovery(cwd, context, filesToRecover);
}

export function buildCloudReleaseMetadata(context, options = {}) {
  return {
    name: options.name ?? 'shenbi-cloud',
    version: context.nextVersion,
    tag: context.tagName,
    previousTag: context.previousTag ?? null,
    commit: options.commit ?? getCurrentHead(),
    sourceCommit: context.initialHead,
    createdAt: context.createdAt,
    releaseType: options.releaseType ?? 'cloud',
    artifacts: options.artifacts ?? ['applications', 'preview', 'agent-api'],
    images: options.images ?? {},
    notes: context.notes,
    changes: context.changes,
  };
}

export function printReleaseDryRun(prefix, context, extraLines = []) {
  const status = getWorktreeStatus().trim();
  log(prefix, `Dry run for ${context.tagName} (${context.version} -> ${context.nextVersion})`);
  if (status) {
    log(prefix, 'Worktree is dirty; a real release would fail before making changes.');
    console.log(status);
  }
  console.log('');
  console.log(buildChangelogEntry(context).trimEnd());
  extraLines.forEach((line) => log(prefix, line));
}
