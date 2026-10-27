import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSkillsBundle,
  normalizeLineEndings,
  writeSkillsBundle,
} from '../packages/locode-skills/src/manifest.mjs';
import { readLocodeDevEnv } from './locode-dev-config.mjs';

const defaults = {
  host: '192.168.128.71',
  user: 'front',
  root: '/nfsdata/pvc-27cefccb-6a40-42a8-ac16-811e20e301af/shenbi-api',
};

export function createSyncPayload(directory) {
  const bundle = createSkillsBundle();
  writeSkillsBundle(bundle, join(directory, 'skills'));
  const instructions = normalizeLineEndings(
    readFileSync(new URL('../skills/AGENTS.md', import.meta.url)),
  );
  writeFileSync(join(directory, 'skills/AGENTS.md'), instructions);
  const manifest = {
    ...bundle.manifest,
    rootFiles: [
      { name: 'AGENTS.md', sha256: createHash('sha256').update(instructions).digest('hex') },
    ],
  };
  writeFileSync(join(directory, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(
    join(directory, 'package.json'),
    JSON.stringify({ version: bundle.manifest.bundleVersion }),
  );
  cpSync(
    new URL('../packages/locode-skills/src/manifest.mjs', import.meta.url),
    join(directory, 'manifest.mjs'),
  );
  // manifest.mjs expects its package metadata one level above its module directory.
  cpSync(
    new URL('./sync-cloud-agent-skills-remote.mjs', import.meta.url),
    join(directory, 'run.mjs'),
  );
  return manifest;
}

export function validateRemoteRoot(root) {
  assert.match(root, /^\/nfsdata\/[a-zA-Z0-9_-]+\/shenbi-api$/);
  return root;
}

async function main() {
  assert.ok(
    process.argv.slice(2).every((arg) => ['--dry-run', '--preflight'].includes(arg)),
    'Unknown synchronization option.',
  );
  const env = readLocodeDevEnv();
  const root = validateRemoteRoot(env.LOCODE_CLOUD_AGENT_ROOT || defaults.root);
  const host = env.LOCODE_CLOUD_SSH_HOST || defaults.host;
  const user = env.LOCODE_CLOUD_SSH_USER || defaults.user;
  assert.match(host, /^[a-zA-Z0-9.-]+$/);
  assert.match(user, /^[a-zA-Z0-9_-]+$/);
  const payload = mkdtempSync(join(tmpdir(), 'locode-cloud-skills-'));
  const manifest = createSyncPayload(payload);
  const id = `${Date.now()}-${process.pid}`;
  const stage = `${root}/.skills-sync-${id}`;
  if (process.argv.includes('--dry-run')) {
    process.stdout.write(
      JSON.stringify({
        status: 'dry-run',
        version: manifest.bundleVersion,
        skills: manifest.skills.length,
        root,
        payload,
      }) + '\n',
    );
    return;
  }
  const password = env.LOCODE_CLOUD_SSH_PASSWORD;
  assert.ok(
    password,
    'Set LOCODE_CLOUD_SSH_PASSWORD in the private .env.local or process environment.',
  );
  if (process.argv.includes('--preflight')) {
    process.stdout.write(
      JSON.stringify({
        status: 'ready',
        version: manifest.bundleVersion,
        skills: manifest.skills.length,
        root,
      }) + '\n',
    );
    return;
  }
  const archive = join(payload, 'payload.tgz');
  execFileSync(
    'tar',
    [
      '-czf',
      archive,
      '-C',
      payload,
      'skills',
      'manifest.json',
      'manifest.mjs',
      'package.json',
      'run.mjs',
    ],
    { stdio: 'pipe' },
  );
  const ssh = (command) =>
    execFileSync('plink', ['-batch', '-ssh', '-pw', password, `${user}@${host}`, command], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  process.stdout.write(
    JSON.stringify({ status: 'preparing', version: manifest.bundleVersion, stage }) + '\n',
  );
  ssh(`test "$(readlink -f '${root}')" = '${root}' && mkdir -m 700 '${stage}'`);
  execFileSync(
    'pscp',
    ['-batch', '-pw', password, archive, `${user}@${host}:${stage}/payload.tgz`],
    { stdio: 'pipe' },
  );
  const result = ssh(
    `tar -xzf '${stage}/payload.tgz' -C '${stage}' && node '${stage}/run.mjs' '${root}' '${stage}'`,
  );
  process.stdout.write(result);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    // Child-process errors contain the complete command, including its credential.
    process.stderr.write(
      `Cloud Skills synchronization failed (${error.code || error.name}); inspect the retained staging directory before retrying.\n`,
    );
    const credential = readLocodeDevEnv().LOCODE_CLOUD_SSH_PASSWORD;
    const details = error.stderr?.toString();
    if (details)
      process.stderr.write(credential ? details.replaceAll(credential, '[redacted]') : details);
    else if (error.code === 'ERR_ASSERTION') process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
