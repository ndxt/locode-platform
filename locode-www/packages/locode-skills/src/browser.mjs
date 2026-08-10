import manifest from 'virtual:locode-skills-manifest';

const bundledSkills = Array.isArray(manifest.skills) ? manifest.skills : [];

export const BUNDLE_VERSION = manifest.bundleVersion;
export const SKILL_NAMES = bundledSkills.map((skill) => skill.name);
export const CLIENT_TARGETS = {};

export function loadManifest() {
  return manifest;
}

export function listSkills() {
  return bundledSkills.map((skill) => ({ ...skill }));
}

export function getRouting() {
  return Object.fromEntries(
    Object.entries(manifest.routing ?? {}).map(([key, names]) => [key, [...names]]),
  );
}

export async function inspectInstallation({ client = 'browser' } = {}) {
  return {
    client,
    target: '',
    bundleVersion: manifest.bundleVersion,
    installed: bundledSkills.map((skill) => ({
      name: skill.name,
      present: true,
      digest: skill.digest,
      current: true,
      path: '',
    })),
    conflicts: [],
    ok: true,
  };
}

export function resolveBundledSkillsRoot() {
  return '';
}

export function readSkillFile(skillName, requestedPath = 'SKILL.md') {
  throw new Error(`Skill files are not available in the browser: ${skillName}/${requestedPath}`);
}

export async function computeDirectoryDigest() {
  throw new Error('Skill directory digests are not available in the browser.');
}
