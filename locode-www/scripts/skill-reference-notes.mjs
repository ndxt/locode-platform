import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';

// Authored guidance stays outside generated directories and is read only for selected contracts.
export function appendUsageLink(lines, skillRoot, contractPath) {
  if (!existsSync(join(skillRoot, 'references', 'usage', contractPath))) return;
  const link = `skill://${basename(skillRoot)}/references/usage/${contractPath}`;
  lines.push('', `Before generating with this contract, read [Usage rules](${link}).`);
}
