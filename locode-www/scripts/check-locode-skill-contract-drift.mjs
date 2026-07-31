import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = execFileSync(
  process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
  [
    '--dir',
    'vendor/claude-lib',
    'exec',
    'tsx',
    resolve(root, 'scripts/read-locode-contract-counts.ts'),
  ],
  { encoding: 'utf8', ...(process.platform === 'win32' ? { shell: true } : {}) },
);
const counts = JSON.parse(output.trim().split(/\r?\n/).at(-1));
const generated = [
  ['page', 'skills/locode-page/references/components/index.md', /Total components: (\d+)/],
  ['gateway', 'skills/locode-api/references/nodes/index.md', /Total node contracts: (\d+)/],
  ['flow', 'skills/locode-flow/references/nodes/index.md', /Total action contracts: (\d+)/],
];
for (const [name, file, pattern] of generated) {
  const match = pattern.exec(readFileSync(resolve(root, file), 'utf8'));
  const generatedCount = Number(match?.[1]);
  if (generatedCount !== counts[name]) {
    throw new Error(
      `Locode Skill contract drift: ${name} source=${counts[name]} generated=${generatedCount}`,
    );
  }
}
console.log(
  `Locode Skill contract counts match: page=${counts.page}, gateway=${counts.gateway}, flow=${counts.flow}`,
);
