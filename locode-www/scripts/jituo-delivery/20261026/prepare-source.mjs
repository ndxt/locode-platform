import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { captureSource } from '../../package-jituo-offline.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--workspace') {
  throw new Error(
    'Usage: node prepare-source.mjs --workspace <new clean worktree at recorded baseCommit>',
  );
}
const workspace = fs.realpathSync(args[1]);
const receipt = JSON.parse(fs.readFileSync(path.join(directory, 'source-receipt.json'), 'utf8'));
const git = (...arguments_) =>
  execFileSync('git', ['-C', workspace, ...arguments_], { encoding: 'utf8', windowsHide: true });
assert.equal(git('rev-parse', 'HEAD').trim(), receipt.source.gitHead, 'Incorrect source baseline');
assert.equal(git('status', '--porcelain').trim(), '', 'Source worktree must be clean');
git('apply', '--binary', path.join(directory, 'frontend.patch'));
for (const row of JSON.parse(
  fs.readFileSync(path.join(directory, 'untracked-sources.json'), 'utf8'),
)) {
  const destination = path.resolve(workspace, row.path);
  assert.ok(destination.startsWith(workspace + path.sep), 'Source path escapes workspace');
  const bytes = Buffer.from(row.contentBase64, 'base64');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), row.sha256);
  fs.writeFileSync(destination, bytes);
}
assert.deepEqual(captureSource(path.join(workspace, 'locode-www'), directory), receipt.source);
console.log('EXACT_FRONTEND_SOURCE_REPLAY_OK');
