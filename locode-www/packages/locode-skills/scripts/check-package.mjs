import { existsSync } from 'node:fs';
import { workflowLayoutContract } from './workflow-layout-contract.mjs';
import { ontologyValidationContract } from './ontology-validation-contract.mjs';
import { documentValidationContract } from './document-validation-contract.mjs';

await workflowLayoutContract();
await ontologyValidationContract();
await documentValidationContract();
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  digestSkillFiles,
  resolveCanonicalSkillsRoot,
  serializeSkillsManifest,
  SKILL_NAMES,
} from '../src/manifest.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sourceRoot = resolveCanonicalSkillsRoot();
const first = createSkillsBundle(sourceRoot);
const second = createSkillsBundle(sourceRoot);

if (serializeSkillsManifest(first.manifest) !== serializeSkillsManifest(second.manifest)) {
  throw new Error('Locode skills manifest is not deterministic.');
}

for (const skill of first.manifest.skills) {
  const files = first.filesBySkill.get(skill.name);
  if (!files || skill.digest !== digestSkillFiles(files)) {
    throw new Error(`Locode skill digest is inconsistent: ${skill.name}`);
  }
}

if (first.manifest.skills.length !== SKILL_NAMES.length) {
  throw new Error('Locode skills manifest is incomplete.');
}

for (const legacyPath of [join(packageRoot, 'skills'), join(packageRoot, 'skills-manifest.json')]) {
  if (existsSync(legacyPath)) {
    throw new Error(`Legacy generated skill artifact must be removed: ${legacyPath}`);
  }
}

process.stdout.write(
  `Locode skills check passed (${first.manifest.skills.length} skills, bundle ${first.manifest.bundleVersion}).\n`,
);
