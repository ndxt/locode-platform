import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { documentValidationContract } from '../packages/locode-skills/scripts/document-validation-contract.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const generatedSets = [
  ['locode-page', 'generate-page-component-refs.mjs', 'components'],
  ['locode-api', 'generate-api-node-refs.mjs', 'nodes'],
  ['locode-flow', 'generate-flow-node-refs.mjs', 'nodes'],
  ['locode-mobile', 'generate-mobile-component-refs.mjs', 'components'],
];

function readMarkdownTree(directory, prefix = '') {
  const files = new Map();
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const name = prefix + entry.name;
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symbolic link: ${path}`);
    if (entry.isDirectory()) {
      for (const [key, value] of readMarkdownTree(path, `${name}/`)) files.set(key, value);
    } else if (entry.isFile() && name.endsWith('.md')) {
      files.set(name, readFileSync(path, 'utf8').replaceAll('\r\n', '\n'));
    }
  }
  return files;
}

/** Read-only comparison: equal counts do not hide changed fields or renamed references. */
export function compareGeneratedReferences(expectedRoot, actualRoot) {
  const expected = readMarkdownTree(expectedRoot);
  const actual = readMarkdownTree(actualRoot);
  const differences = [];
  for (const [path, content] of expected) {
    if (!actual.has(path)) differences.push({ path, reason: 'missing' });
    else if (actual.get(path) !== content) differences.push({ path, reason: 'content' });
  }
  for (const path of actual.keys()) {
    if (!expected.has(path)) differences.push({ path, reason: 'stale' });
  }
  return {
    total: expected.size,
    differences: differences.sort((a, b) => a.path.localeCompare(b.path)),
  };
}

export async function checkContractReferences() {
  await documentValidationContract();
  const tempRoot = mkdtempSync(join(tmpdir(), 'locode-skill-drift-'));
  try {
    const results = generatedSets.map(([skill, script, directory]) => {
      const output = join(tempRoot, skill);
      execFileSync(
        process.execPath,
        [join(root, 'skills', skill, 'scripts', script), '--output-dir', output],
        { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
      return {
        skill,
        ...compareGeneratedReferences(output, join(root, 'skills', skill, 'references', directory)),
      };
    });
    const differences = results.flatMap((result) =>
      result.differences.map((diff) => `${result.skill}/${diff.path}: ${diff.reason}`),
    );
    if (differences.length)
      throw new Error(
        `Locode Skill generated-reference drift (${differences.length}):\n${differences.join('\n')}`,
      );
    return results.map(({ skill, total }) => ({ skill, total }));
  } finally {
    // Only remove the unique directory created above; never the checked-in references.
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    console.log(
      `Locode Skill reference content matches: ${JSON.stringify(await checkContractReferences())}`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
