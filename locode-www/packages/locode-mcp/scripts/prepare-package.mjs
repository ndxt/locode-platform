import {
  BUNDLE_VERSION,
  createSkillsManifest,
  resolveCanonicalSkillsRoot,
  SKILL_NAMES,
} from '../../locode-skills/src/manifest.mjs';

const data = createSkillsManifest(resolveCanonicalSkillsRoot());
if (data.bundleVersion !== BUNDLE_VERSION || data.skills.length !== SKILL_NAMES.length) {
  throw new Error('The @locode2/skills manifest is incomplete or has an unsupported version.');
}
