import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUNDLE_VERSION,
  computeDirectoryDigestSync,
  createSkillsBundle,
  isBundledSkillPath,
  readSkillSourceFiles,
  resolveCanonicalSkillsRoot,
  SKILL_NAMES,
  writeSkillFiles,
} from './manifest.mjs';

export { BUNDLE_VERSION, SKILL_NAMES };

export const CLIENT_TARGETS = {
  codex: join(homedir(), '.agents', 'skills'),
  opencode: join(homedir(), '.agents', 'skills'),
  'claude-code': join(homedir(), '.claude', 'skills'),
};

const moduleDirectory = dirname(fileURLToPath(import.meta.url));
const isPackagedBuild = basename(moduleDirectory) === 'dist';
let cachedSourceBundle;
let cachedPackagedManifest;

export function resolveBundledSkillsRoot() {
  return isPackagedBuild ? join(moduleDirectory, 'skills') : resolveCanonicalSkillsRoot();
}

/** @returns {import('./index.d.ts').SkillManifest} */
export function loadManifest() {
  if (!isPackagedBuild) return cloneManifest(loadSourceBundle().manifest);
  cachedPackagedManifest ??= JSON.parse(
    readFileSync(join(moduleDirectory, 'skills-manifest.json'), 'utf8'),
  );
  return cloneManifest(cachedPackagedManifest);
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
  const relativePath = targetRelative.replaceAll('\\', '/');
  const files = isPackagedBuild
    ? readSkillSourceFiles(skillRoot)
    : loadSourceBundle().filesBySkill.get(skillName);
  const file = files?.find((candidate) => candidate.relativePath === relativePath);
  if (!file) throw new Error(`Skill file not found: ${skillName}/${requestedPath}`);
  return file.content.toString('utf8');
}

/** @returns {import('./index.d.ts').Skill[]} */
export function listSkills() {
  const manifest = loadManifest();
  return manifest.skills.map((skill) => ({ ...skill }));
}

export function getRouting() {
  return loadManifest().routing ?? {};
}

export async function computeDirectoryDigest(root) {
  return computeDirectoryDigestSync(root);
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
  const state = readInstallState(join(home, '.locode2', 'skills'));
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
    const owner = findManagedInstallation(state, path);
    const officialTarget =
      owner?.bundleVersion === manifest.bundleVersion &&
      Object.hasOwn(CLIENT_TARGETS, owner.client) &&
      resolve(targetForClient(owner.client, home)) === resolve(path);
    for (const { name, digest } of manifest.skills) {
      const skillPath = join(path, name);
      if (!existsSync(join(skillPath, 'SKILL.md'))) continue;
      const recorded =
        officialTarget &&
        owner.skills.some((skill) => skill.name === name && skill.digest === digest);
      if (recorded && matchesUnmodifiedBundle(skillPath, digest)) continue;
      conflicts.push({ name, path: skillPath });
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
  home = homedir(),
  cwd = process.cwd(),
  dryRun = false,
} = {}) {
  if (client === 'all') {
    const results = [];
    for (const name of ['codex', 'claude-code']) {
      results.push(await installSkills({ client: name, home, cwd, dryRun }));
    }
    return {
      client,
      results,
    };
  }
  const target = targetForClient(client, home);
  const manifest = loadManifest();
  const stateRoot = join(home, '.locode2', 'skills');
  const previousState = readInstallState(stateRoot);
  const managedInstallation = findManagedInstallation(previousState, target);
  const installedDigests = new Map();
  const conflicts = (await inspectInstallation({ client, home, cwd })).conflicts;
  if (conflicts.length > 0) {
    throw new Error(
      `发现其他目录的同名 Locode Skill，拒绝覆盖或迁移：${conflicts.map((item) => item.path).join(', ')}。请先手工处理重复副本。`,
    );
  }
  for (const name of SKILL_NAMES) {
    const path = join(target, name);
    if (!existsSync(path)) continue;
    // A partial or foreign directory is not an empty installation target.
    const currentDigest = manifest.skills.find((skill) => skill.name === name)?.digest;
    const managedDigest = managedInstallation?.skills.find((skill) => skill.name === name)?.digest;
    const digest = existsSync(join(path, 'SKILL.md'))
      ? await computeDirectoryDigest(path)
      : undefined;
    if (!digest || (digest !== currentDigest && digest !== managedDigest)) {
      throw new Error(`发现用户修改过或来源未知的 Locode Skill，拒绝覆盖：${path}。请先手工处理。`);
    }
    assertNoUnmanagedFiles(path);
    installedDigests.set(name, digest);
  }
  const sourceRoot = resolveBundledSkillsRoot();
  const sourceBundle = isPackagedBuild ? createSkillsBundle(sourceRoot) : loadSourceBundle();
  const stageSession = `.stage-${process.pid}-${Date.now()}`;
  const stageRoot = join(stateRoot, stageSession, client);
  const actions = [];
  let installState = previousState;
  let preserveStage = false;
  try {
    if (!dryRun) await mkdir(stageRoot, { recursive: true });
    for (const name of SKILL_NAMES) {
      const source = join(sourceRoot, name);
      const destination = join(target, name);
      actions.push({ name, source, destination });
      if (dryRun) continue;
      const files = sourceBundle.filesBySkill.get(name);
      if (!files) throw new Error(`Locode skill bundle is incomplete: ${name}`);
      writeSkillFiles(files, join(stageRoot, name));
    }
    if (!dryRun) {
      await mkdir(target, { recursive: true });
      for (const action of actions) {
        const digest = manifest.skills.find((skill) => skill.name === action.name).digest;
        const nextState = stateWithManagedSkill(installState, {
          client,
          target,
          bundleVersion: manifest.bundleVersion,
          name: action.name,
          digest,
        });
        // Register current content without moving a directory that may be in use.
        if (installedDigests.get(action.name) === digest) {
          await writeInstallState(stateRoot, stageRoot, nextState);
          installState = nextState;
          continue;
        }
        const staged = join(stageRoot, action.name);
        const previous = `${action.destination}.locode2-old-${process.pid}-${stageSession}`;
        let movedPrevious = false;
        let movedReplacement = false;
        try {
          if (existsSync(action.destination)) {
            await rename(action.destination, previous);
            movedPrevious = true;
          }
          await rename(staged, action.destination);
          movedReplacement = true;
          // Keep the old directory until its replacement's ownership is durable.
          await writeInstallState(stateRoot, stageRoot, nextState);
          installState = nextState;
        } catch (error) {
          try {
            if (movedReplacement) await rename(action.destination, staged);
            if (movedPrevious) await rename(previous, action.destination);
          } catch (rollbackError) {
            preserveStage = true;
            throw new AggregateError(
              [error, rollbackError],
              `Skill installation and rollback failed; retained recovery files: ${previous}, ${stageRoot}`,
            );
          }
          throw error;
        }
        if (movedPrevious) await rm(previous, { recursive: true, force: true });
      }
    }
  } finally {
    if (!dryRun && !preserveStage)
      await rm(join(stateRoot, stageSession), { recursive: true, force: true }).catch(
        () => undefined,
      );
  }
  return { client, target, bundleVersion: manifest.bundleVersion, actions, dryRun };
}

export async function removeSkills({ client = 'codex', home = homedir() } = {}) {
  if (client === 'all') {
    const results = [];
    for (const name of ['codex', 'claude-code']) {
      results.push(await removeSkills({ client: name, home }));
    }
    return {
      client,
      results,
    };
  }
  const target = targetForClient(client, home);
  const statePath = join(home, '.locode2', 'skills', 'state.json');
  const state = readInstallState(dirname(statePath));
  const managedInstallation = findManagedInstallation(state, target);
  if (!managedInstallation) {
    throw new Error(`拒绝删除非本包管理的 Skill 目录：${target}`);
  }
  const removed = [];
  const managedSkills = managedInstallation.skills;
  for (const skill of managedSkills) {
    const path = join(target, skill.name);
    if (!existsSync(path)) continue;
    const digest = await computeDirectoryDigest(path);
    if (digest !== skill.digest) {
      throw new Error(`拒绝删除已被修改的 Skill：${path}`);
    }
    assertNoUnmanagedFiles(path);
    removed.push(skill.name);
  }
  // Validate the complete selection before deleting any managed directory.
  for (const name of removed) await rm(join(target, name), { recursive: true, force: true });
  const remainingInstallations = Array.isArray(state?.installations)
    ? state.installations.filter((item) => resolve(item.target) !== resolve(target))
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
    const state = JSON.parse(readFileSync(join(stateRoot, 'state.json'), 'utf8'));
    return state?.schemaVersion === 1 && Array.isArray(state.installations)
      ? {
          ...state,
          installations: state.installations.filter((item) => typeof item?.target === 'string'),
        }
      : {};
  } catch {
    return {};
  }
}

// Codex and OpenCode share a physical target; ownership belongs to that directory.
function findManagedInstallation(state, target) {
  if (state?.schemaVersion !== 1 || !Array.isArray(state.installations)) return undefined;
  return state.installations.find(
    (item) =>
      typeof item?.target === 'string' &&
      resolve(item.target) === resolve(target) &&
      Array.isArray(item.skills) &&
      item.skills.length > 0 &&
      item.skills.every(
        (skill) => SKILL_NAMES.includes(skill?.name) && typeof skill.digest === 'string',
      ),
  );
}

function stateWithManagedSkill(state, { client, target, bundleVersion, name, digest }) {
  const managed = findManagedInstallation(state, target);
  const skills = new Map(managed?.skills.map((skill) => [skill.name, skill.digest]));
  skills.set(name, digest);
  const installations = Array.isArray(state.installations)
    ? state.installations.filter((item) => item && resolve(item.target) !== resolve(target))
    : [];
  installations.push({
    client,
    target,
    bundleVersion,
    skills: SKILL_NAMES.filter((skillName) => skills.has(skillName)).map((skillName) => ({
      name: skillName,
      digest: skills.get(skillName),
    })),
  });
  return { schemaVersion: 1, installations };
}

async function writeInstallState(stateRoot, stageRoot, state) {
  const stagedState = join(stageRoot, 'state.json');
  await writeFile(stagedState, JSON.stringify(state, null, 2) + '\n', { flush: true });
  await rename(stagedState, join(stateRoot, 'state.json'));
}

function loadSourceBundle() {
  cachedSourceBundle ??= createSkillsBundle(resolveCanonicalSkillsRoot());
  return cachedSourceBundle;
}

function matchesUnmodifiedBundle(path, digest) {
  try {
    assertNoUnmanagedFiles(path);
    return computeDirectoryDigestSync(path) === digest;
  } catch {
    // If the discovered copy cannot be verified, keep it visible as a conflict.
    return false;
  }
}

// Source hashing excludes caches/notes; that exclusion never authorizes deleting them.
function assertNoUnmanagedFiles(root, directory = root) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const local = relative(root, path).replaceAll('\\', '/');
    if (!isBundledSkillPath(local, { directory: entry.isDirectory() })) {
      throw new Error(`拒绝覆盖或删除包含非包文件的 Skill：${path}。请先手工处理。`);
    }
    if (entry.isDirectory()) assertNoUnmanagedFiles(root, path);
  }
}

function cloneManifest(manifest) {
  return structuredClone(manifest);
}
