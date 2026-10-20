import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { writeChecksums } from './package-jituo-offline.mjs';
import { verifyBase, createUbuntu22, refreshManifest, profile } from './package-jituo-ubuntu22.mjs';

function fixture(t) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jituo22-package-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const base = path.join(work, 'base');
  fs.mkdirSync(base);
  for (const dir of ['images', 'third-party', 'verification', 'bin', 'config', 'lib']) fs.mkdirSync(path.join(base, dir));
  for (const name of ['release.env', 'images/all.tar', 'images.tsv', 'image-descriptors.tsv', 'compose.yml', 'env.example', 'install.sh', 'config/application-jituo.yaml', 'lib/probe.mjs', 'bin/locode.sh']) fs.writeFileSync(path.join(base, name), name === 'release.env' ? 'TARGET_HOST_PROFILE=ubuntu26.04-existing-docker\nBACKEND_IMAGE=fixture/backend:v1\n' : `fixture ${name}\n`);
  fs.writeFileSync(path.join(base, 'release.json'), JSON.stringify({ platform: 'linux/amd64', version: 'fixture', images: new Array(5).fill({}), delivery: { profile: 'ubuntu26.04-existing-docker' }, sourceNotice: 'fixture' }));
  writeChecksums(base);
  return { work, base };
}

test('Ubuntu22 derivation rejects private paths, corruption and unchecksummed required files', t => {
  const { base } = fixture(t);
  assert.equal(verifyBase(base).platform, 'linux/amd64');
  fs.mkdirSync(path.join(base, 'state'));
  assert.throws(() => verifyBase(base), /private state/);
  fs.rmdirSync(path.join(base, 'state'));
  fs.appendFileSync(path.join(base, 'images/all.tar'), 'changed');
  assert.throws(() => verifyBase(base), /verification failed/);
  writeChecksums(base);
  fs.writeFileSync(path.join(base, 'SHA256SUMS'), fs.readFileSync(path.join(base, 'SHA256SUMS'), 'utf8').split('\n').filter(line => !line.endsWith('  images/all.tar')).join('\n'));
  assert.throws(() => verifyBase(base), /Unchecksummed required/);
});

test('Ubuntu22 derivation binds its own runtime profile, excludes host packages and preserves the source', t => {
  const { work, base } = fixture(t);
  const output = path.join(work, 'ubuntu22');
  createUbuntu22({ base, output });
  const r = JSON.parse(fs.readFileSync(path.join(output, 'release.json')));
  assert.equal(r.delivery.profile, profile);
  assert.equal(r.delivery.runtimeBaseline.dockerVersion, '28.3.2');
  assert.equal(r.delivery.runtimeBaseline.composeVersion, '2.24.7');
  assert.equal(r.delivery.imagesRebuilt, false);
  assert.match(fs.readFileSync(path.join(output, 'release.env'), 'utf8'), /TARGET_HOST_PROFILE=ubuntu22.04-existing-docker/);
  assert.equal(fs.existsSync(path.join(output, 'host-packages')), false);
  assert.deepEqual(fs.readFileSync(path.join(output, 'images/all.tar')), fs.readFileSync(path.join(base, 'images/all.tar')));
  assert.match(fs.readFileSync(path.join(output, 'bin/locode.sh'), 'utf8'), /validate_existing_versions/);
  assert.throws(() => createUbuntu22({ base, output }), /new output/);
  assert.equal(verifyBase(base).delivery.profile, 'ubuntu26.04-existing-docker');
});

test('Ubuntu22 finalization refuses mutated images and private runtime content', t => {
  const { work, base } = fixture(t);
  const output = path.join(work, 'ubuntu22');
  createUbuntu22({ base, output });
  fs.writeFileSync(path.join(output, '.env'), 'private');
  assert.throws(() => refreshManifest(output), /Private or forbidden/);
  fs.unlinkSync(path.join(output, '.env'));
  fs.appendFileSync(path.join(output, 'images/all.tar'), 'mutated');
  assert.throws(() => refreshManifest(output), /Image archive changed/);
});
