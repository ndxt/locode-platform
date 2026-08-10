import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUNDLE_VERSION = '1.0.0';
export const SKILL_NAMES = [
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

export const CLIENT_TARGETS = {
  codex: join(homedir(), '.agents', 'skills'),
  opencode: join(homedir(), '.agents', 'skills'),
  'claude-code': join(homedir(), '.claude', 'skills'),
};

export function resolveBundledSkillsRoot() {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const packaged = join(packageRoot, 'skills');
  if (existsSync(packaged)) return packaged;
  return resolve(packageRoot, '..', '..', 'skills');
}

export function loadManifest() {
  const manifestPath = join(resolveBundledSkillsRoot(), '..', 'skills-manifest.json');
  return JSON.parse(readFileSync(manifestPath, 'utf8'));
}

export function readSkillFile(skillName, requestedPath = 'SKILL.md') {
  if (!SKILL_NAMES.includes(skillName)) throw new Error(`Unknown Locode skill: ${skillName}`);
  const root = resolveBundledSkillsRoot();
  const skillRoot = resolve(root, skillName);
  const target = resolve(skillRoot, requestedPath.replaceAll('\\', '/'));
  const targetRelative = relative(skillRoot, target);
  if (
    targetRelative.startsWith('..') ||
    targetRelative.includes(`..${process.platform === 'win32' ? '\\' : '/'}`)
  ) {
    throw new Error('Skill path must stay inside the selected skill directory.');
  }
  if (!existsSync(target)) throw new Error(`Skill file not found: ${skillName}/${requestedPath}`);
  return readFileSync(target, 'utf8');
}

export function listSkills() {
  const manifest = loadManifest();
  return manifest.skills.map((skill) => ({ ...skill }));
}

export function getRouting() {
  return loadManifest().routing ?? {};
}

export async function computeDirectoryDigest(root) {
  const hash = createHash('sha256');
  const files = [];
  await collectFiles(root, root, files);
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  for (const file of files) {
    hash.update(file.relativePath.replaceAll('\\', '/'));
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

export async function inspectInstallation({
  client = 'codex',
  home = homedir(),
  cwd = process.cwd(),
} = {}) {
  if (client === 'all') {
    const results = await Promise.all(
      ['codex', 'opencode', 'claude-code'].map((name) =>
        inspectInstallation({ client: name, home, cwd }),
      ),
    );
    return { client, results, ok: results.every((result) => result.ok) };
  }
  const target = targetForClient(client, home);
  const manifest = loadManifest();
  const installed = [];
  const conflicts = [];
  for (const name of SKILL_NAMES) {
    const path = join(target, name);
    const present = existsSync(join(path, 'SKILL.md'));
    const digest = present ? await computeDirectoryDigest(path) : undefined;
    installed.push({
      name,
      present,
      digest,
      current: present && digest === manifest.skills.find((skill) => skill.name === name)?.digest,
      path,
    });
  }
  for (const path of discoveryRoots(client, home, cwd)) {
    if (resolve(path) === resolve(target)) continue;
    for (const name of SKILL_NAMES) {
      if (existsSync(join(path, name, 'SKILL.md')))
        conflicts.push({ name, path: join(path, name) });
    }
  }
  return {
    client,
    target,
    bundleVersion: manifest.bundleVersion,
    installed,
    conflicts,
    ok: installed.every((skill) => skill.current) && conflicts.length === 0,
  };
}

export async function installSkills({
  client = 'codex',
  migrateKnownLegacy = false,
  home = homedir(),
  cwd = process.cwd(),
  dryRun = false,
} = {}) {
  if (client === 'all') {
    const results = [];
    for (const name of ['codex', 'opencode', 'claude-code']) {
      results.push(
        await installSkills({ client: name, migrateKnownLegacy, home, cwd, dryRun }),
      );
    }
    return {
      client,
      results,
    };
  }
  const target = targetForClient(client, home);
  const manifest = loadManifest();
  const stateRoot = join(home, '.locode2', 'skills');
  const backupRoot = join(stateRoot, 'backups', new Date().toISOString().replaceAll(':', '-'));
  const previousState = readInstallState(stateRoot);
  const knownOfficialDigests = collectKnownOfficialDigests(previousState, manifest);
  const conflicts = (await inspectInstallation({ client, home, cwd })).conflicts;
  const legacyConflicts = await knownUserConflicts(client, home, cwd, target);
  const legacyDetails = [];
  for (const conflict of legacyConflicts) {
    legacyDetails.push({
      ...conflict,
      digest: await computeDirectoryDigest(conflict.path),
    });
  }
  const unmanagedLegacy = legacyDetails.filter((conflict) => !knownOfficialDigests.has(conflict.digest));
  const managedLegacy = legacyDetails.filter((conflict) => knownOfficialDigests.has(conflict.digest));
  const projectConflicts = conflicts.filter(
    (conflict) =>
      !legacyConflicts.some((legacy) => resolve(legacy.path) === resolve(conflict.path)),
  );
  const targetEntries = [];
  for (const name of SKILL_NAMES) {
    const path = join(target, name);
    if (!existsSync(join(path, 'SKILL.md'))) continue;
    const digest = await computeDirectoryDigest(path);
    const currentDigest = manifest.skills.find((skill) => skill.name === name)?.digest;
    targetEntries.push({ name, path, digest, current: digest === currentDigest });
  }
  const unmanagedTarget = targetEntries.filter(
    (entry) => !entry.current && !knownOfficialDigests.has(entry.digest),
  );
  const managedTarget = targetEntries.filter(
    (entry) => !entry.current && knownOfficialDigests.has(entry.digest),
  ).map((entry) => ({
    ...entry,
    rootName: target.replaceAll(':', '').replaceAll('\\', '_').replaceAll('/', '_'),
  }));
  if (projectConflicts.length > 0) {
    throw new Error(
      `发现项目级同名 Locode Skill，拒绝覆盖：${projectConflicts.map((item) => item.path).join(', ')}。请先手工处理项目副本。`,
    );
  }
  if (unmanagedLegacy.length > 0 || unmanagedTarget.length > 0) {
    throw new Error(
      `发现用户修改过或来源未知的 Locode Skill，拒绝覆盖：${[
        ...unmanagedLegacy.map((item) => item.path),
        ...unmanagedTarget.map((item) => item.path),
      ].join(', ')}。请先手工处理，或删除后重试。`,
    );
  }
  if ((managedLegacy.length > 0 || managedTarget.length > 0) && !migrateKnownLegacy) {
    throw new Error(
      `发现官方旧版 Locode Skill，需使用 --migrate-known-legacy 自动备份迁移：${[
        ...managedLegacy.map((item) => item.path),
        ...managedTarget.map((item) => item.path),
      ].join(', ')}`,
    );
  }
  const sourceRoot = resolveBundledSkillsRoot();
  const stageSession = `.stage-${process.pid}-${Date.now()}`;
  const stageRoot = join(stateRoot, stageSession, client);
  if (!dryRun) await mkdir(stageRoot, { recursive: true });
  const actions = [];
  for (const name of SKILL_NAMES) {
    const source = join(sourceRoot, name);
    const destination = join(target, name);
    actions.push({ name, source, destination });
    if (dryRun) continue;
    await cp(source, join(stageRoot, name), { recursive: true });
  }
  if (!dryRun) {
    await mkdir(target, { recursive: true });
    if (migrateKnownLegacy) {
      for (const conflict of [...managedLegacy, ...managedTarget]) {
        const backup = join(backupRoot, conflict.rootName, conflict.name);
        await mkdir(dirname(backup), { recursive: true });
        await rename(conflict.path, backup);
      }
    }
    for (const action of actions) {
      const staged = join(stageRoot, action.name);
      const previous = `${action.destination}.locode2-old-${process.pid}-${stageSession}`;
      let movedPrevious = false;
      try {
        if (existsSync(action.destination)) {
          await rename(action.destination, previous);
          movedPrevious = true;
        }
        await rename(staged, action.destination);
        if (movedPrevious) await rm(previous, { recursive: true, force: true });
      } catch (error) {
        if (existsSync(action.destination))
          await rm(action.destination, { recursive: true, force: true }).catch(() => undefined);
        if (movedPrevious && existsSync(previous))
          await rename(previous, action.destination).catch(() => undefined);
        throw error;
      }
    }
    const installations = Array.isArray(previousState.installations)
      ? previousState.installations.filter((item) => item && item.client !== client)
      : [];
    installations.push({
      client,
      target,
      bundleVersion: manifest.bundleVersion,
      skills: manifest.skills.map((skill) => ({ name: skill.name, digest: skill.digest })),
    });
    await writeFile(
      join(stateRoot, 'state.json'),
      JSON.stringify({ schemaVersion: 1, installations }, null, 2) + '\n',
    );
    await rm(join(stateRoot, stageSession), { recursive: true, force: true }).catch(
      () => undefined,
    );
  }
  return { client, target, bundleVersion: manifest.bundleVersion, actions, dryRun };
}

export async function removeSkills({ client = 'codex', home = homedir() } = {}) {
  if (client === 'all') {
    const results = [];
    for (const name of ['codex', 'opencode', 'claude-code']) {
      results.push(await removeSkills({ client: name, home }));
    }
    return {
      client,
      results,
    };
  }
  const target = targetForClient(client, home);
  const statePath = join(home, '.locode2', 'skills', 'state.json');
  let state;
  try {
    state = JSON.parse(readFileSync(statePath, 'utf8'));
  } catch {
    state = undefined;
  }
  const managedInstallation = Array.isArray(state?.installations)
    ? state.installations.find(
        (item) => item?.client === client && resolve(item.target) === resolve(target),
      )
    : state?.client === client && resolve(state.target) === resolve(target)
      ? state
      : undefined;
  if (!managedInstallation) {
    throw new Error(`拒绝删除非本包管理的 Skill 目录：${target}`);
  }
  const removed = [];
  const managedSkills = Array.isArray(managedInstallation.skills)
    ? managedInstallation.skills
    : loadManifest().skills;
  for (const skill of managedSkills) {
    const path = join(target, skill.name);
    if (!existsSync(path)) continue;
    const digest = await computeDirectoryDigest(path);
    if (digest !== skill.digest) throw new Error(`拒绝删除已被修改的 Skill：${path}`);
    await rm(path, { recursive: true, force: true });
    removed.push(skill.name);
  }
  const remainingInstallations = Array.isArray(state?.installations)
    ? state.installations.filter((item) => item?.client !== client)
    : [];
  if (remainingInstallations.length > 0) {
    await writeFile(
      statePath,
      JSON.stringify({ schemaVersion: 1, installations: remainingInstallations }, null, 2) + '\n',
    );
  } else await rm(statePath, { force: true }).catch(() => undefined);
  return { client, target, removed };
}

export function targetForClient(client, home = homedir()) {
  if (!Object.hasOwn(CLIENT_TARGETS, client))
    throw new Error(`Unsupported Skill client: ${client}`);
  return client === 'claude-code'
    ? join(home, '.claude', 'skills')
    : join(home, '.agents', 'skills');
}

function discoveryRoots(client, home, cwd) {
  const roots = [
    targetForClient(client, home),
    join(cwd, '.agents', 'skills'),
    join(cwd, '.claude', 'skills'),
    join(cwd, '.opencode', 'skills'),
  ];
  if (client === 'codex') roots.push(join(home, '.codex', 'skills'));
  if (client === 'opencode')
    roots.push(join(home, '.opencode', 'skills'), join(home, '.claude', 'skills'));
  return Array.from(new Set(roots));
}

function readInstallState(stateRoot) {
  try {
    return JSON.parse(readFileSync(join(stateRoot, 'state.json'), 'utf8')) ?? {};
  } catch {
    return {};
  }
}

function collectKnownOfficialDigests(state, manifest) {
  const digests = new Set(manifest.skills.map((skill) => skill.digest).filter(Boolean));
  for (const installation of Array.isArray(state?.installations) ? state.installations : []) {
    for (const skill of Array.isArray(installation?.skills) ? installation.skills : []) {
      if (skill?.digest) digests.add(skill.digest);
    }
  }
  return digests;
}

async function knownUserConflicts(client, home, cwd, target) {
  const homeRoot = resolve(home);
  const legacyRoots = new Set(
    [
      join(home, '.codex', 'skills'),
      join(home, '.opencode', 'skills'),
      join(home, '.claude', 'skills'),
      join(home, '.agents', 'skills'),
    ].map((root) => resolve(root)),
  );
  const roots = discoveryRoots(client, home, cwd).filter(
    (root) =>
      resolve(root) !== resolve(target) &&
      resolve(root).startsWith(homeRoot) &&
      legacyRoots.has(resolve(root)),
  );
  const result = [];
  for (const root of roots) {
    for (const name of SKILL_NAMES) {
      const path = join(root, name);
      if (existsSync(join(path, 'SKILL.md')))
        result.push({
          path,
          name,
          rootName: root.replaceAll(':', '').replaceAll('\\', '_').replaceAll('/', '_'),
        });
    }
  }
  return result;
}

async function collectFiles(root, current, result) {
  const entries = await readdir(current, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.DS_Store') continue;
    const fullPath = join(current, entry.name);
    if (entry.isDirectory()) await collectFiles(root, fullPath, result);
    else if (entry.isFile()) result.push({ fullPath, relativePath: relative(root, fullPath) });
  }
}
