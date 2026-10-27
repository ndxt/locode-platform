import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  captureSource,
  createFrozenFrontendContext,
  hashFile,
} from '../../package-jituo-offline.mjs';

const directory = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const required = ['--source-root', '--baseline-release', '--output', '--tag'];
assert.equal(
  args.length,
  required.length * 2,
  'Usage: node build-web.mjs --source-root <prepared locode-www> --baseline-release <20261021 release.json> --output <new evidence directory> --tag <new unique tag>',
);
const values = {};
for (let i = 0; i < args.length; i += 2) {
  assert.ok(
    required.includes(args[i]) && !values[args[i]] && args[i + 1],
    'Invalid or duplicate argument',
  );
  values[args[i]] = args[i + 1];
}
const sourceRoot = fs.realpathSync(values['--source-root']);
const output = path.resolve(values['--output']);
assert.ok(!fs.existsSync(output), 'Output must be a new directory');
const tag = values['--tag'];
assert.match(tag, /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/);
const expected = JSON.parse(fs.readFileSync(path.join(directory, 'source-receipt.json'), 'utf8'));
assert.notEqual(tag, expected.tag, 'A rebuild must use a new tag and receive new acceptance');
assert.equal(hashFile(values['--baseline-release']), expected.baselineReleaseSHA256);
const baseline = JSON.parse(fs.readFileSync(values['--baseline-release'], 'utf8'));
const source = captureSource(sourceRoot, output);
assert.deepEqual(source, expected.source, 'Source differs from the reviewed historical patch');
execFileSync('docker', ['info'], { stdio: 'ignore', windowsHide: true });
let exists = false;
try {
  execFileSync('docker', ['image', 'inspect', `locode-web:${tag}`], {
    stdio: 'ignore',
    windowsHide: true,
  });
  exists = true;
} catch {
  /* A new tag is required. */
}
assert.equal(exists, false, 'Image tag already exists');
fs.mkdirSync(output);
const context = createFrozenFrontendContext({ repoRoot: sourceRoot, source, output });
const argsBuild = [
  'build',
  '--platform',
  'linux/amd64',
  '--provenance=false',
  '--label',
  `com.centit.locode.release-tag=${tag}`,
  '--label',
  `com.centit.locode.source-fingerprint=${expected.fingerprint}`,
  '--build-arg',
  `NODE_IMAGE=${baseline.buildConfig.bases.node.pinnedReference}`,
  '--build-arg',
  `NGINX_IMAGE=${baseline.buildConfig.bases.nginx.pinnedReference}`,
  '--build-arg',
  `RELEASE_VERSION=${tag}`,
  '--build-arg',
  `RELEASE_TAG=${tag}`,
  '--build-arg',
  `RELEASE_COMMIT=${source.gitHead}`,
  '--build-arg',
  `RELEASE_CREATED=${new Date().toISOString()}`,
  '--build-arg',
  'VITE_APPLICATIONS_DEFAULT_LOGIN_MODE=password',
  '--build-arg',
  'VITE_SHOW_BRAND_FOOTER=false',
  '-f',
  path.join(context.directory, 'docker/web/Dockerfile'),
  '-t',
  `locode-web:${tag}`,
  context.directory,
];
fs.writeFileSync(
  path.join(output, 'build-inputs.json'),
  JSON.stringify({ source, originalRelease: expected.tag, tag, argsBuild }, null, 2) + '\n',
);
execFileSync('docker', argsBuild, { stdio: 'inherit', windowsHide: true });
const inspected = JSON.parse(
  execFileSync('docker', ['image', 'inspect', `locode-web:${tag}`], {
    encoding: 'utf8',
    windowsHide: true,
  }),
)[0];
assert.equal(inspected.Os + '/' + inspected.Architecture, 'linux/amd64');
fs.writeFileSync(path.join(output, 'built-image.json'), JSON.stringify(inspected, null, 2) + '\n');
console.log(
  'WEB_REBUILD_OK: new image; rerun installation and browser acceptance before delivery.',
);
