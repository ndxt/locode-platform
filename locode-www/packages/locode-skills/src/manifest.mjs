import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageMetadata = JSON.parse(
  readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
);

export const BUNDLE_VERSION = packageMetadata.version;

export const SKILL_NAMES = Object.freeze([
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
]);

export const SKILL_ROUTING = Object.freeze({
  locode: Object.freeze(['locode']),
  ontology: Object.freeze(['locode', 'locode-ontology']),
  applicationMap: Object.freeze(['locode', 'locode-application-map']),
  page: Object.freeze(['locode', 'locode-page']),
  adminPage: Object.freeze(['locode-page-theme']),
  api: Object.freeze(['locode', 'locode-api']),
  db: Object.freeze(['locode', 'locode-db']),
  flow: Object.freeze(['locode', 'locode-flow']),
  menu: Object.freeze(['locode', 'locode-menu']),
  mobile: Object.freeze(['locode', 'locode-mobile']),
  reactPage: Object.freeze(['locode', 'locode-react-page']),
});

const EXCLUDED_DIRECTORY_NAMES = new Set([
  '.cache',
  '.git',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
  '.turbo',
  '__pycache__',
  'coverage',
  'dist',
  'node_modules',
  'temp',
  'tmp',
]);

const EXCLUDED_FILE_NAMES = new Set([
  '.DS_Store',
  'AGENTS.md',
  'Thumbs.db',
  'desktop.ini',
  'validate-skill-content.mjs',
]);

const EXCLUDED_FILE_SUFFIXES = ['.bak', '.log', '.swo', '.swp', '.temp', '.tmp'];

export function resolveCanonicalSkillsRoot() {
  const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  return resolve(packageRoot, '..', '..', 'skills');
}

/**
 * Return whether a POSIX-style path relative to one skill directory is bundle source.
 * This predicate is the only inclusion policy used by hashing, packaging, and dev manifests.
 */
export function isBundledSkillPath(relativePath, { directory = false } = {}) {
  const segments = relativePath.replaceAll('\\', '/').split('/').filter(Boolean);
  if (segments.length === 0) return true;
  if (segments.some((segment) => EXCLUDED_DIRECTORY_NAMES.has(segment))) return false;
  if (directory) return true;

  const name = segments.at(-1);
  if (EXCLUDED_FILE_NAMES.has(name) || name.startsWith('test-')) return false;
  return !EXCLUDED_FILE_SUFFIXES.some((suffix) => name.toLowerCase().endsWith(suffix));
}

/** Read one skill with deterministic paths/order and normalized LF content. */
export function readSkillSourceFiles(skillRoot) {
  assertDirectoryIsNotSymlink(skillRoot);
  const files = [];
  collectSourceFiles(skillRoot, skillRoot, files);
  files.sort((left, right) => compareUtf8(left.relativePath, right.relativePath));
  return files;
}

export function normalizeLineEndings(buffer) {
  const input = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const normalized = Buffer.allocUnsafe(input.length);
  let writeIndex = 0;

  for (let readIndex = 0; readIndex < input.length; readIndex += 1) {
    const byte = input[readIndex];
    if (byte === 0x0d) {
      normalized[writeIndex] = 0x0a;
      writeIndex += 1;
      if (input[readIndex + 1] === 0x0a) readIndex += 1;
      continue;
    }
    normalized[writeIndex] = byte;
    writeIndex += 1;
  }

  return normalized.subarray(0, writeIndex);
}

export function digestSkillFiles(files) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file.relativePath);
    hash.update('\0');
    hash.update(file.content);
    hash.update('\0');
  }
  return hash.digest('hex');
}

export function computeDirectoryDigestSync(root) {
  return digestSkillFiles(readSkillSourceFiles(root));
}

/**
 * Compatibility digest for bundles installed before paths switched from localeCompare to
 * byte-order sorting. Never use this value in a newly generated manifest.
 */
export function computeLegacyDirectoryDigestSync(root) {
  assertDirectoryIsNotSymlink(root);
  const files = [];
  collectLegacyDigestFiles(root, root, files);
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  return digestSkillFiles(files);
}

/**
 * Load all canonical content once so the manifest digest and copied files cannot diverge.
 */
export function createSkillsBundle(sourceRoot = resolveCanonicalSkillsRoot()) {
  assertDirectoryIsNotSymlink(sourceRoot);
  const filesBySkill = new Map();
  const skills = SKILL_NAMES.map((name) => {
    const skillRoot = join(sourceRoot, name);
    const files = readSkillSourceFiles(skillRoot);
    const entry = files.find((file) => file.relativePath === 'SKILL.md');
    if (!entry) throw new Error(`Locode skill is missing SKILL.md: ${skillRoot}`);
    filesBySkill.set(name, files);
    const content = entry.content.toString('utf8');
    return {
      name,
      entry: 'SKILL.md',
      description: /^description:\s*(.+)$/m.exec(content)?.[1]?.trim() ?? `Locode ${name} skill`,
      resourceUri: `locode://skills/${name}/SKILL.md`,
      digest: digestSkillFiles(files),
    };
  });

  return {
    manifest: {
      schemaVersion: 1,
      bundleVersion: BUNDLE_VERSION,
      skills,
      routing: Object.fromEntries(
        Object.entries(SKILL_ROUTING).map(([key, names]) => [key, [...names]]),
      ),
    },
    filesBySkill,
  };
}

export function createSkillsManifest(sourceRoot = resolveCanonicalSkillsRoot()) {
  return createSkillsBundle(sourceRoot).manifest;
}

export function serializeSkillsManifest(manifest) {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** Write a previously loaded bundle; no second scan or alternate filter is involved. */
export function writeSkillsBundle(bundle, targetRoot) {
  rmSync(targetRoot, { recursive: true, force: true });
  mkdirSync(targetRoot, { recursive: true });
  for (const name of SKILL_NAMES) {
    const files = bundle.filesBySkill.get(name);
    if (!files) throw new Error(`Locode skill bundle is incomplete: ${name}`);
    writeSkillFiles(files, join(targetRoot, name));
  }
}

/** Copy one selected skill using the exact normalized file set that was hashed. */
export function writeSkillFiles(files, targetRoot) {
  rmSync(targetRoot, { recursive: true, force: true });
  mkdirSync(targetRoot, { recursive: true });
  for (const file of files) {
    const target = join(targetRoot, ...file.relativePath.split('/'));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.content);
  }
}

function collectSourceFiles(root, current, result) {
  const entries = readdirSync(current, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(current, entry.name);
    const relativePath = relative(root, fullPath).replaceAll('\\', '/');
    if (entry.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed in Locode skills: ${fullPath}`);
    }
    if (entry.isDirectory()) {
      if (isBundledSkillPath(relativePath, { directory: true })) {
        collectSourceFiles(root, fullPath, result);
      }
      continue;
    }
    if (!entry.isFile()) throw new Error(`Unsupported Locode skill entry: ${fullPath}`);
    if (!isBundledSkillPath(relativePath)) continue;
    result.push({
      fullPath,
      relativePath,
      content: normalizeLineEndings(readFileSync(fullPath)),
    });
  }
}

function collectLegacyDigestFiles(root, current, result) {
  const entries = readdirSync(current, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = join(current, entry.name);
    const relativePath = relative(root, fullPath).replaceAll('\\', '/');
    if (entry.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed in Locode skills: ${fullPath}`);
    }
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') collectLegacyDigestFiles(root, fullPath, result);
      continue;
    }
    if (!entry.isFile()) throw new Error(`Unsupported Locode skill entry: ${fullPath}`);
    if (entry.name === '.DS_Store') continue;
    result.push({
      fullPath,
      relativePath,
      content: normalizeLineEndings(readFileSync(fullPath)),
    });
  }
}

function assertDirectoryIsNotSymlink(path) {
  const stats = lstatSync(path);
  if (stats.isSymbolicLink()) {
    throw new Error(`Symbolic links are not allowed in Locode skills: ${path}`);
  }
  if (!stats.isDirectory()) throw new Error(`Locode skill path is not a directory: ${path}`);
}

function compareUtf8(left, right) {
  return Buffer.compare(Buffer.from(left, 'utf8'), Buffer.from(right, 'utf8'));
}
