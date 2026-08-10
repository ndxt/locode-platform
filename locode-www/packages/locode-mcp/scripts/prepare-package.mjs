import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = resolve(packageRoot, '../locode-skills/skills-manifest.json');
if (!existsSync(manifest)) {
  throw new Error('Missing @locode2/skills build. Run pnpm --filter @locode2/skills build first.');
}
const data = JSON.parse(readFileSync(manifest, 'utf8'));
const skillNames = new Set(data.skills?.map((skill) => skill.name));
if (
  data.bundleVersion !== '1.0.0' ||
  !skillNames.has('locode-application-map') ||
  data.routing?.applicationMap?.includes('locode-application-map') !== true
) {
  throw new Error('The @locode2/skills manifest is incomplete or has an unsupported version.');
}
