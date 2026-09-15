import {
  computeDirectoryDigest,
  loadManifest,
  readSkillFile,
  resolveBundledSkillsRoot,
  SKILL_NAMES,
} from '@locode2/skills';
import { join } from 'node:path';

const bundledSkills = {
  loadManifest,
  readSkillFile,
  resolveBundledSkillsRoot,
  computeDirectoryDigest,
  SKILL_NAMES,
};

export async function isSkillsBundleReady(
  expectedVersion: string | undefined,
  bundle = bundledSkills,
): Promise<boolean> {
  try {
    const manifest = bundle.loadManifest();
    const names = manifest.skills.map((skill) => skill.name);
    if (
      manifest.schemaVersion !== 1 ||
      !expectedVersion ||
      manifest.bundleVersion !== expectedVersion ||
      names.length !== bundle.SKILL_NAMES.length ||
      new Set(names).size !== names.length ||
      !bundle.SKILL_NAMES.every((name) => names.includes(name))
    ) {
      return false;
    }
    const root = bundle.resolveBundledSkillsRoot();
    for (const skill of manifest.skills) {
      if (
        skill.entry !== 'SKILL.md' ||
        !bundle.readSkillFile(skill.name, skill.entry).trim() ||
        (await bundle.computeDirectoryDigest(join(root, skill.name))) !== skill.digest
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}
