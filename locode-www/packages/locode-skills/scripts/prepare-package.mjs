import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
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
  resolveCanonicalSkillsRoot,
  serializeSkillsManifest,
  writeSkillsBundle,
} from '../src/manifest.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distRoot = join(packageRoot, 'dist');
const bundle = createSkillsBundle(resolveCanonicalSkillsRoot());

await rm(distRoot, { recursive: true, force: true });
await mkdir(distRoot, { recursive: true });
writeSkillsBundle(bundle, join(distRoot, 'skills'));

for (const file of [
  'browser.mjs',
  'cli.mjs',
  'index.d.ts',
  'index.mjs',
  'manifest.mjs',
  'vite-plugin.d.mts',
  'vite-plugin.mjs',
]) {
  await cp(join(packageRoot, 'src', file), join(distRoot, file));
}

await writeFile(join(distRoot, 'skills-manifest.json'), serializeSkillsManifest(bundle.manifest));
