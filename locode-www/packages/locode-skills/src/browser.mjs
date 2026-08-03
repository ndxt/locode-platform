import manifest from '../skills-manifest.json';

const bundledSkills = Array.isArray(manifest.skills) ? manifest.skills : [];

export const BUNDLE_VERSION = manifest.bundleVersion;
export const SKILL_NAMES = bundledSkills.map((skill) => skill.name);

export function loadManifest() {
  return manifest;
}

export function listSkills() {
  return bundledSkills.map((skill) => ({ ...skill }));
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
