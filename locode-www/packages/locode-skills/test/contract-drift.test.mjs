import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { compareGeneratedReferences } from '../../../scripts/check-locode-skill-contract-drift.mjs';
import { prepareSkillsPackage } from '../scripts/prepare-package.mjs';

test('equal reference counts cannot conceal field/default/event drift or renamed files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'skill-reference-check-'));
  try {
    const expected = join(root, 'expected');
    const actual = join(root, 'actual');
    for (const dir of [expected, actual]) await mkdir(dir);
    await writeFile(
      join(expected, 'node.md'),
      'field: string; required; default=one\nevent: onSubmit\n',
    );
    await writeFile(join(actual, 'node.md'), 'field: number; default=two\nevent: onChange\n');
    await writeFile(join(expected, 'new.md'), 'new\n');
    await writeFile(join(actual, 'old.md'), 'old\n');
    const original = await readFile(join(actual, 'node.md'), 'utf8');
    assert.deepEqual(compareGeneratedReferences(expected, actual), {
      total: 2,
      differences: [
        { path: 'new.md', reason: 'missing' },
        { path: 'node.md', reason: 'content' },
        { path: 'old.md', reason: 'stale' },
      ],
    });
    assert.equal(await readFile(join(actual, 'node.md'), 'utf8'), original);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('reference checks accept CRLF transport but retain nested file and content boundaries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'skill-reference-check-'));
  try {
    for (const name of ['expected', 'actual'])
      await mkdir(join(root, name, 'group'), { recursive: true });
    await writeFile(join(root, 'expected', 'group', 'node.md'), 'node\nfield\n');
    await writeFile(join(root, 'actual', 'group', 'node.md'), 'node\r\nfield\r\n');
    assert.deepEqual(compareGeneratedReferences(join(root, 'expected'), join(root, 'actual')), {
      total: 1,
      differences: [],
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('package preparation rejects stale contracts before replacing the previous output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'skill-package-gate-'));
  try {
    const expected = join(root, 'expected');
    const actual = join(root, 'actual');
    const outputRoot = join(root, 'dist');
    for (const directory of [expected, actual, outputRoot]) await mkdir(directory);
    await writeFile(join(expected, 'define-data.md'), 'input:any\noutput:any\n');
    await writeFile(join(actual, 'define-data.md'), 'inputs:none\noutput:object\n');
    await writeFile(join(outputRoot, 'skills-manifest.json'), 'previous package\n');
    let checked = false;
    await assert.rejects(
      () =>
        prepareSkillsPackage({
          outputRoot,
          checkContracts: async () => {
            checked = true;
            const { differences } = compareGeneratedReferences(expected, actual);
            assert.deepEqual(differences, [{ path: 'define-data.md', reason: 'content' }]);
            throw new Error('Locode Skill generated-reference drift');
          },
        }),
      /generated-reference drift/,
    );
    assert.equal(checked, true);
    assert.equal(
      await readFile(join(outputRoot, 'skills-manifest.json'), 'utf8'),
      'previous package\n',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
