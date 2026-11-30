import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { workflowLayoutContract } from './workflow-layout-contract.mjs';
import { ontologyValidationContract } from './ontology-validation-contract.mjs';
import { checkContractReferences } from '../../../scripts/check-locode-skill-contract-drift.mjs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  resolveCanonicalSkillsRoot,
  serializeSkillsManifest,
  writeSkillsBundle,
} from '../src/manifest.mjs';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export async function prepareSkillsPackage({
  outputRoot = join(packageRoot, 'dist'),
  checkContracts = checkContractReferences,
} = {}) {
  // Fail before replacing a usable package; prepack and build share this gate.
  await checkContracts();
  await workflowLayoutContract();
  await ontologyValidationContract();
  const bundle = createSkillsBundle(resolveCanonicalSkillsRoot());

  await rm(outputRoot, { recursive: true, force: true });
  await mkdir(outputRoot, { recursive: true });
  writeSkillsBundle(bundle, join(outputRoot, 'skills'));

  for (const file of [
    'browser.mjs',
    'cli.mjs',
    'index.d.ts',
    'index.mjs',
    'manifest.mjs',
    'vite-plugin.d.mts',
    'vite-plugin.mjs',
  ]) {
    await cp(join(packageRoot, 'src', file), join(outputRoot, file));
  }

  await writeFile(
    join(outputRoot, 'skills-manifest.json'),
    serializeSkillsManifest(bundle.manifest),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await prepareSkillsPackage();
}
