import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createPlan,
  captureSource,
  createFrozenFrontendContext,
  exportedImageIdentities,
  hashFile,
  jarLibraries,
  lockedPackages,
  packageOffline,
  parseArgs,
  validateBuiltImage,
  verifyHostPackages,
  writeChecksums,
  safeRemoveTemporary,
} from './package-jituo-offline.mjs';

const sha = (value) => createHash('sha256').update(value).digest('hex');
const head = '69386b4f8'.padEnd(40, '0');
const sourceLabel = 'com.centit.locode.source-fingerprint';
const tagLabel = 'com.centit.locode.release-tag';

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'jituo-package-test-'));
  t.after(() => {
    const target = fs.realpathSync(directory);
    const root = fs.realpathSync(os.tmpdir());
    const relative = path.relative(root, target);
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
    fs.rmSync(target, { recursive: true, force: true });
  });
  return directory;
}

function write(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, contents);
}

function createJar(file) {
  const names = [
    'META-INF/MANIFEST.MF',
    'BOOT-INF/classes/net/locode/installation/OfflineInstaller.class',
    'BOOT-INF/lib/example-library-1.2.3.jar',
  ];
  const entries = names.map((name) => {
    const bytes = Buffer.from(name);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0);
    header.writeUInt16LE(bytes.length, 28);
    return Buffer.concat([header, bytes]);
  });
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(directory.length, 12);
  write(file, Buffer.concat([directory, end]));
}

function hostPackages(root) {
  write(path.join(root, 'debs/example_1.0_amd64.deb'), 'fixture deb');
  write(path.join(root, 'packages.txt'), 'example 1.0 amd64\n');
  const files = ['debs/example_1.0_amd64.deb', 'packages.txt'];
  write(
    path.join(root, 'SHA256SUMS'),
    `${files.map((name) => `${hashFile(path.join(root, name))}  ${name}`).join('\n')}\n`,
  );
}

function tarFile(file, entries) {
  const chunks = [];
  for (const [name, contents] of entries) {
    const bytes = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
    const header = Buffer.alloc(512);
    header.write(name);
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${bytes.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.fill(32, 148, 156);
    header[156] = 48;
    header.write('ustar\0', 257);
    header.write('00', 263);
    const checksum = header.reduce((sum, value) => sum + value, 0);
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
    chunks.push(header, bytes, Buffer.alloc((512 - (bytes.length % 512)) % 512));
  }
  chunks.push(Buffer.alloc(1024));
  write(file, Buffer.concat(chunks));
}

function savedImages(file, records) {
  const entries = new Map();
  const legacy = [];
  const identities = new Map();
  for (const [reference, image] of records) {
    const config = JSON.stringify({
      os: image.Os,
      architecture: image.Architecture,
      config: image.Config,
    });
    const configHash = sha(config);
    const configPath = `blobs/sha256/${configHash}`;
    entries.set(configPath, config);
    const manifest = JSON.stringify({
      schemaVersion: 2,
      config: { digest: `sha256:${configHash}` },
      layers: [],
    });
    const manifestHash = sha(manifest);
    entries.set(`blobs/sha256/${manifestHash}`, manifest);
    const index = JSON.stringify({
      schemaVersion: 2,
      manifests: [
        { digest: `sha256:${manifestHash}`, platform: { os: 'linux', architecture: 'amd64' } },
      ],
    });
    const indexHash = sha(index);
    entries.set(`blobs/sha256/${indexHash}`, index);
    legacy.push({ Config: configPath, RepoTags: [reference], Layers: [] });
    identities.set(reference, {
      imageId: `sha256:${configHash}`,
      manifestId: `sha256:${manifestHash}`,
      indexId: `sha256:${indexHash}`,
    });
  }
  entries.set('manifest.json', JSON.stringify(legacy));
  tarFile(file, entries);
  return { entries, identities };
}

function fixture(t) {
  const top = temporary(t);
  const repoRoot = path.join(top, 'locode-www');
  const backendJar = path.join(top, 'backend jar $(never-executed).jar');
  const host = path.join(top, 'host packages');
  const output = path.join(top, 'delivery package');
  write(path.join(repoRoot, 'package.json'), JSON.stringify({ version: '0.1.67' }));
  write(path.join(repoRoot, 'pnpm-workspace.yaml'), 'packages: []\n');
  write(path.join(repoRoot, '.dockerignore'), 'node_modules\nrelease\ntmp\n.env.local\n');
  write(path.join(repoRoot, 'docker/web/Dockerfile'), 'FROM scratch\n');
  write(path.join(repoRoot, 'docker/agent/Dockerfile'), 'FROM scratch\n');
  write(
    path.join(repoRoot, 'pnpm-lock.yaml'),
    "packages:\n  'pdf-parse@2.4.5':\n    resolution: {}\nsnapshots:\n  ignored@99.0.0: {}\n",
  );
  write(path.join(repoRoot, 'new-source.ts'), 'export const offline = true;\n');
  write(path.join(repoRoot, '.env.local'), 'PRIVATE_TEST_VALUE=not-copied\n');
  write(path.join(repoRoot, 'release/ignored.log'), 'not-source');
  write(
    path.join(repoRoot, 'docker/jituo/Dockerfile.backend'),
    'ARG JAVA_IMAGE\nFROM ${JAVA_IMAGE}\nCOPY locode.jar /locode.jar\n',
  );
  write(path.join(repoRoot, 'docker/jituo/compose.yml'), 'services: {}\n');
  write(path.join(repoRoot, 'docker/jituo/install.sh'), '#!/bin/bash\n');
  write(path.join(repoRoot, 'docker/jituo/env.example'), 'LOCODE_HTTP_PORT=8088\n');
  for (const name of ['bin/install.sh', 'lib/probe.mjs', 'config/application-jituo.yaml']) {
    write(path.join(repoRoot, 'docker/jituo', name), `fixture ${name}\n`);
  }
  write(
    path.join(top, 'document/operations/Description/jituo-offline-installation.md'),
    '# Installation\n',
  );
  createJar(backendJar);
  hostPackages(host);
  const options = {
    repoRoot,
    backendJar,
    hostPackages: host,
    output,
    archive: false,
    skipBuild: false,
    plan: false,
  };
  const images = new Map();
  const calls = [];
  const image = (reference) => ({
    Id: `sha256:${sha(reference)}`,
    Os: 'linux',
    Architecture: 'amd64',
    RepoDigests: [`${reference.replace(/:[^/:]+$/, '')}@sha256:${sha(`digest:${reference}`)}`],
    Config: { Labels: {} },
  });
  for (const reference of [
    'eclipse-temurin:17-jre-jammy',
    'node:22-bookworm-slim',
    'nginx:1.27-alpine',
    'mysql:8.4',
    'redis:7.4-alpine',
  ])
    images.set(reference, image(reference));
  const run = (command, args) => {
    calls.push({ command, args });
    if (command === 'git') {
      if (args[0] === 'rev-parse') return Buffer.from(args[1] === 'HEAD' ? head : top);
      if (args[0] === 'diff') return Buffer.from('fixture tracked working-tree patch\n');
      if (args[0] === 'ls-files' && args.includes('--cached'))
        return Buffer.from(
          [
            'locode-www/package.json',
            'locode-www/pnpm-workspace.yaml',
            'locode-www/pnpm-lock.yaml',
            'locode-www/.dockerignore',
            'locode-www/docker/web/Dockerfile',
            'locode-www/docker/agent/Dockerfile',
            'locode-www/deleted-source.ts',
            'document/operations/Description/jituo-offline-installation.md',
            'locode-www/.env.local',
            'locode-www/node_modules/developer-only.js',
            'locode-www/release/ignored.log',
          ].join('\0') + '\0',
        );
      if (args[0] === 'ls-files')
        return Buffer.from(
          'locode-www/new-source.ts\0locode-www/.env.local\0locode-www/release/ignored.log\0',
        );
    }
    assert.equal(command, 'docker', 'The test must not execute external build/publish tools.');
    if (args[0] === 'image' && args[1] === 'inspect') {
      const result = images.get(args[2]);
      if (!result) {
        const error = new Error(`No such image: ${args[2]}`);
        error.stderr = Buffer.from(error.message);
        throw error;
      }
      return Buffer.from(JSON.stringify([result]));
    }
    if (args[0] === 'build') {
      assert.equal(args[args.indexOf('--platform') + 1], 'linux/amd64');
      assert.ok(args.includes('--provenance=false'));
      const reference = args[args.indexOf('-t') + 1];
      const context = args.at(-1);
      assert.notEqual(context, repoRoot, 'Live workspace must never be the Docker build context.');
      assert.ok(fs.existsSync(context));
      const dockerfile = args[args.indexOf('-f') + 1];
      assert.ok(!path.relative(context, dockerfile).startsWith('..'));
      if (reference.startsWith('locode-web:') || reference.startsWith('locode-agent:')) {
        assert.match(path.basename(context), /^locode-jituo-frontend-/);
        assert.equal(fs.existsSync(path.join(context, '.env.local')), false);
        assert.equal(fs.existsSync(path.join(context, 'release')), false);
        assert.equal(fs.existsSync(path.join(context, 'node_modules')), false);
        assert.equal(
          fs.readFileSync(path.join(context, 'new-source.ts'), 'utf8'),
          'export const offline = true;\n',
        );
      }
      const result = image(reference);
      for (let index = 0; index < args.length; index++) {
        if (args[index] === '--label') {
          const [key, ...value] = args[++index].split('=');
          result.Config.Labels[key] = value.join('=');
        }
        if (args[index] === '--build-arg' && args[index + 1].startsWith('RELEASE_COMMIT=')) {
          result.Config.Labels['org.opencontainers.image.revision'] = args[index + 1].slice(
            'RELEASE_COMMIT='.length,
          );
        }
      }
      images.set(reference, result);
      return Buffer.alloc(0);
    }
    if (args[0] === 'tag') {
      images.set(
        args[2],
        [...images.values()].find((item) => item.Id === args[1]),
      );
      return Buffer.alloc(0);
    }
    if (args[0] === 'save') {
      const outputIndex = args.indexOf('-o');
      savedImages(
        args[outputIndex + 1],
        args.slice(outputIndex + 2).map((reference) => [reference, images.get(reference)]),
      );
      return Buffer.alloc(0);
    }
    if (args[0] === 'run') {
      assert.ok(args.includes('--read-only'));
      assert.deepEqual(args.slice(args.indexOf('--network'), args.indexOf('--network') + 2), [
        '--network',
        'none',
      ]);
      return Buffer.from(
        JSON.stringify({
          receipt: {
            platform: 'linux',
            arch: 'x64',
            lockfileSHA256: hashFile(path.join(repoRoot, 'pnpm-lock.yaml')),
            packages: [],
          },
          packages: [],
        }),
      );
    }
    throw new Error(`Unexpected command in package builder test: ${command} ${args[0]}`);
  };
  return { top, repoRoot, options, images, calls, run };
}

test('CLI requires explicit inputs, preserves literal paths, and rejects unknown switches', () => {
  const args = [
    '--backend-jar',
    'jar $(no shell).jar',
    '--host-packages',
    'debs',
    '--output',
    'output',
    '--skip-build',
    '--plan',
    '--no-archive',
  ];
  const parsed = parseArgs(args);
  assert.equal(path.basename(parsed.backendJar), 'jar $(no shell).jar');
  assert.equal(parsed.skipBuild, true);
  assert.equal(parsed.plan, true);
  assert.equal(parsed.archive, false);
  assert.throws(() => parseArgs(['--output', 'somewhere']), /Required argument/);
  assert.throws(() => parseArgs(['--push']), /Unknown argument/);
  assert.throws(() => parseArgs(['--backend-jar']), /Missing value/);
});

test('host package integrity rejects corruption, missing metadata checksums and traversal', (t) => {
  const root = temporary(t);
  hostPackages(root);
  assert.equal(verifyHostPackages(root).files.length, 2);
  fs.appendFileSync(path.join(root, 'debs/example_1.0_amd64.deb'), 'corrupt');
  assert.throws(() => verifyHostPackages(root), /checksum mismatch/);
  hostPackages(root);
  write(path.join(root, 'extra.txt'), 'unlisted');
  assert.throws(() => verifyHostPackages(root), /not checksummed/);
  write(path.join(root, 'SHA256SUMS'), `${sha('outside')}  ../outside\n`);
  assert.throws(() => verifyHostPackages(root), /escapes/);
});

test('fingerprint binds tracked changes, untracked sources, backend binary and frozen build configuration', () => {
  const input = {
    version: '0.1.67',
    source: {
      gitHead: head,
      trackedDiffSha256: sha('patch'),
      untrackedSourceHashes: [{ path: 'new.ts', sha256: sha('new') }],
    },
    bases: {
      mysql: { imageId: `sha256:${sha('mysql')}` },
      redis: { imageId: `sha256:${sha('redis')}` },
    },
    backendJarSHA256: sha('jar'),
    backendRecipeSHA256: sha('recipe'),
  };
  const plan = createPlan(input);
  assert.equal(createPlan(structuredClone(input)).fingerprint, plan.fingerprint);
  assert.match(plan.tag, /^0\.1\.67-jituo-r1-g[0-9a-f]{12}-w[0-9a-f]{12}$/);
  for (const change of [
    (value) => {
      value.source.trackedDiffSha256 = sha('other patch');
    },
    (value) => {
      value.source.untrackedSourceHashes[0].sha256 = sha('other new file');
    },
    (value) => {
      value.backendJarSHA256 = sha('other jar');
    },
    (value) => {
      value.bases.mysql.imageId = `sha256:${sha('other mysql')}`;
    },
  ]) {
    const changed = structuredClone(input);
    change(changed);
    assert.notEqual(createPlan(changed).tag, plan.tag);
  }
});

test('image reuse rejects revision, source fingerprint, release tag and architecture mismatches', () => {
  const expected = {
    gitHead: head,
    fingerprint: sha('workspace'),
    tag: 'delivery',
    reference: 'locode-agent:delivery',
  };
  const image = {
    Os: 'linux',
    Architecture: 'amd64',
    Config: {
      Labels: {
        'org.opencontainers.image.revision': head,
        [sourceLabel]: expected.fingerprint,
        [tagLabel]: expected.tag,
      },
    },
  };
  validateBuiltImage(image, expected);
  for (const mutate of [
    (value) => {
      value.Architecture = 'arm64';
    },
    (value) => {
      value.Config.Labels[sourceLabel] = 'other';
    },
    (value) => {
      value.Config.Labels[tagLabel] = 'other';
    },
    (value) => {
      value.Config.Labels['org.opencontainers.image.revision'] = 'other';
    },
  ]) {
    const changed = structuredClone(image);
    mutate(changed);
    assert.throws(() => validateBuiltImage(changed, expected), /different source/);
  }
});

test('package and JAR inventories preserve scoped names and ignore lock snapshots', (t) => {
  const root = temporary(t);
  const jar = path.join(root, 'app.jar');
  createJar(jar);
  assert.deepEqual(jarLibraries(jar), ['example-library-1.2.3.jar']);
  write(path.join(root, 'bad.jar'), 'not an archive');
  assert.throws(() => jarLibraries(path.join(root, 'bad.jar')), /not a ZIP/);
  assert.deepEqual(
    lockedPackages(
      "lockfileVersion: '9.0'\npackages:\n  '@scope/pkg@1.2.3':\n    resolution: {}\n  unscoped@4.5.6:\n    resolution: {}\nsnapshots:\n  unrelated@9.9.9:\n",
    ),
    [
      { name: '@scope/pkg', version: '1.2.3' },
      { name: 'unscoped', version: '4.5.6' },
    ],
  );
});

test('default package workflow builds three local images, saves five, freezes source and never publishes or copies secrets', (t) => {
  const f = fixture(t);
  const result = packageOffline(f.options, { run: f.run });
  assert.equal(
    f.calls.filter((call) => call.command === 'docker' && call.args[0] === 'build').length,
    3,
  );
  const frontendBuilds = f.calls.filter(
    (call) =>
      (call.command === 'docker' &&
        call.args[0] === 'build' &&
        call.args[call.args.indexOf('-t') + 1].startsWith('locode-agent:')) ||
      (call.command === 'docker' &&
        call.args[0] === 'build' &&
        call.args[call.args.indexOf('-t') + 1].startsWith('locode-web:')),
  );
  assert.equal(frontendBuilds.length, 2);
  assert.equal(frontendBuilds[0].args.at(-1), frontendBuilds[1].args.at(-1));
  assert.equal(
    fs.existsSync(frontendBuilds[0].args.at(-1)),
    false,
    'Frozen context must be removed after the builds.',
  );
  assert.equal(
    f.calls.filter((call) => call.command === 'docker' && call.args[0] === 'save')[0].args.length,
    10,
  );
  assert.ok(!f.calls.some((call) => ['push', 'login'].includes(call.args[0])));
  assert.ok(
    !f.calls.some(
      (call) => call.command === 'git' && ['tag', 'commit', 'push'].includes(call.args[0]),
    ),
  );
  assert.equal(result.release.source.gitHead, head);
  assert.equal(result.release.source.untrackedSourceHashes.length, 1);
  assert.match(result.release.sourceNotice, /not a clean-HEAD/);
  assert.equal(fs.existsSync(path.join(f.options.output, '.env.local')), false);
  const env = fs.readFileSync(path.join(f.options.output, 'release.env'), 'utf8');
  assert.equal(env.split('\n').filter((line) => /_IMAGE=/.test(line)).length, 5);
  assert.ok(!env.includes('PRIVATE_TEST_VALUE'));
  const imageRows = fs
    .readFileSync(path.join(f.options.output, 'images.tsv'), 'utf8')
    .trim()
    .split('\n');
  assert.equal(imageRows.length, 5);
  assert.ok(imageRows.every((row) => row.split('\t').length === 2));
  const descriptorRows = fs
    .readFileSync(path.join(f.options.output, 'image-descriptors.tsv'), 'utf8')
    .trim()
    .split('\n');
  assert.equal(descriptorRows.length, 5);
  for (let index = 0; index < imageRows.length; index++) {
    const [reference, configId] = imageRows[index].split('\t');
    const [descriptorReference, ids] = descriptorRows[index].split('\t');
    assert.equal(reference, descriptorReference);
    assert.ok(ids.split(',').includes(configId));
    assert.ok(ids.split(',').length >= 3);
  }
  const checksums = fs.readFileSync(path.join(f.options.output, 'SHA256SUMS'), 'utf8');
  assert.ok(checksums.includes('images/all.tar'));
  assert.ok(checksums.includes('third-party/versions.json'));
  assert.ok(checksums.includes('docs/installation.md'));
  const checks = checksums.trim().split('\n');
  for (const line of checks) {
    const [hash, name] = line.split('  ');
    assert.equal(hashFile(path.join(f.options.output, name)), hash);
  }
});

test('plan is read-only and skip-build rejects missing or mismatched images before creating output', (t) => {
  const f = fixture(t);
  const plan = packageOffline({ ...f.options, plan: true }, { run: f.run });
  assert.ok(plan.tag);
  assert.equal(fs.existsSync(f.options.output), false);
  assert.ok(!f.calls.some((call) => call.command === 'docker' && call.args[0] !== 'image'));
  assert.throws(
    () => packageOffline({ ...f.options, skipBuild: true }, { run: f.run }),
    /matching local image/,
  );
  f.images.set(plan.images.backend, {
    Os: 'linux',
    Architecture: 'amd64',
    Id: `sha256:${sha('wrong')}`,
    Config: { Labels: {} },
  });
  assert.throws(
    () => packageOffline({ ...f.options, skipBuild: true }, { run: f.run }),
    /different source/,
  );
  assert.equal(fs.existsSync(f.options.output), false);
});

test('changes during construction and nonempty output fail without replacing existing files', (t) => {
  const f = fixture(t);
  let mutated = false;
  const run = (command, args) => {
    const result = f.run(command, args);
    if (!mutated && command === 'docker' && args[0] === 'build') {
      mutated = true;
      fs.appendFileSync(path.join(f.repoRoot, 'new-source.ts'), '// edited during build\n');
    }
    return result;
  };
  assert.throws(() => packageOffline(f.options, { run }), /changed during/);
  assert.equal(fs.existsSync(f.options.output), false);
  write(path.join(f.options.output, 'keep.txt'), 'preserve');
  assert.throws(() => packageOffline(f.options, { run: f.run }), /never overwritten/);
  assert.equal(fs.readFileSync(path.join(f.options.output, 'keep.txt'), 'utf8'), 'preserve');
});

test('package checksums exclude mutable .env, data and state while covering immutable configuration', (t) => {
  const output = temporary(t);
  for (const name of [
    '.env',
    'state/credentials.json',
    'data/mysql/data.bin',
    'config/application-jituo.yaml',
  ])
    write(path.join(output, name), 'fixture');
  assert.equal(writeChecksums(output), 1);
  const manifest = fs.readFileSync(path.join(output, 'SHA256SUMS'), 'utf8');
  assert.ok(manifest.includes('config/application-jituo.yaml'));
  assert.ok(
    !manifest.includes('credentials') &&
      !manifest.includes('data.bin') &&
      !manifest.includes('.env'),
  );
});

test('export identities come from saved config bytes and only archived indexes linked to the same Linux amd64 image', (t) => {
  const root = temporary(t);
  const archive = path.join(root, 'images.tar');
  const reference = 'locode-agent:fixture';
  const saved = savedImages(archive, [
    [reference, { Os: 'linux', Architecture: 'amd64', Config: { Labels: {} } }],
  ]);
  const expected = saved.identities.get(reference);
  const unrelated = JSON.stringify({
    manifests: [{ digest: expected.manifestId, platform: { os: 'linux', architecture: 'arm64' } }],
  });
  const unrelatedHash = sha(unrelated);
  saved.entries.set(`blobs/sha256/${unrelatedHash}`, unrelated);
  tarFile(archive, saved.entries);
  const actual = exportedImageIdentities(archive, [reference]).get(reference);
  assert.equal(actual.imageId, expected.imageId);
  assert.ok(actual.descriptorIds.includes(expected.manifestId));
  assert.ok(actual.descriptorIds.includes(expected.indexId));
  assert.ok(!actual.descriptorIds.includes(`sha256:${unrelatedHash}`));
  assert.throws(() => exportedImageIdentities(archive, ['other:ref']), /exactly one/);
  saved.entries.set(`blobs/sha256/${expected.manifestId.slice(7)}`, '{}');
  tarFile(archive, saved.entries);
  assert.throws(() => exportedImageIdentities(archive, [reference]), /blob checksum mismatch/);
});

test('frozen frontend context uses tracked files and captured untracked allowlist, excluding live runtime and secrets', (t) => {
  const f = fixture(t);
  const source = captureSource(f.repoRoot, f.options.output, f.run);
  for (const name of [
    'not-captured.ts',
    'tmp/large.bin',
    'node_modules/developer-only.js',
    'dist/generated.js',
    'target/generated.jar',
    'artifacts/report.json',
  ]) {
    write(path.join(f.repoRoot, name), 'must not enter context');
  }
  const context = createFrozenFrontendContext(
    { repoRoot: f.repoRoot, source, output: f.options.output },
    f.run,
  );
  try {
    assert.equal(context.fileCount, 7);
    assert.ok(context.bytes > 0);
    assert.equal(
      fs.readFileSync(path.join(context.directory, '.dockerignore'), 'utf8'),
      fs.readFileSync(path.join(f.repoRoot, '.dockerignore'), 'utf8'),
    );
    assert.equal(fs.existsSync(path.join(context.directory, 'new-source.ts')), true);
    for (const name of [
      'not-captured.ts',
      '.env.local',
      'tmp',
      'node_modules',
      'dist',
      'target',
      'release',
      'artifacts',
      'document',
    ]) {
      assert.equal(fs.existsSync(path.join(context.directory, name)), false, name);
    }
    fs.appendFileSync(path.join(f.repoRoot, 'new-source.ts'), '// later edit');
    assert.equal(
      fs.readFileSync(path.join(context.directory, 'new-source.ts'), 'utf8'),
      'export const offline = true;\n',
    );
    assert.throws(
      () =>
        createFrozenFrontendContext(
          { repoRoot: f.repoRoot, source, output: f.options.output },
          f.run,
        ),
      /changed while freezing/,
    );
  } finally {
    safeRemoveTemporary(context.directory);
  }
  assert.throws(() => safeRemoveTemporary(f.top), /Refusing to clean/);
  assert.equal(fs.existsSync(f.top), true);
});

test('brand footer is opt-in hidden and changes the planned image identity and Docker arguments', (t) => {
  const shownFixture = fixture(t);
  const shown = packageOffline(shownFixture.options, { run: shownFixture.run });
  const hiddenFixture = fixture(t);
  hiddenFixture.options.hideBrandFooter = true;
  const hidden = packageOffline(hiddenFixture.options, { run: hiddenFixture.run });
  assert.equal(shown.release.buildConfig.web.VITE_SHOW_BRAND_FOOTER, 'true');
  assert.equal(hidden.release.buildConfig.web.VITE_SHOW_BRAND_FOOTER, 'false');
  assert.notEqual(shown.release.source.fingerprint, hidden.release.source.fingerprint);
  for (const [value, item] of [
    ['true', shownFixture],
    ['false', hiddenFixture],
  ]) {
    const build = item.calls.find(
      (call) =>
        call.command === 'docker' &&
        call.args[0] === 'build' &&
        call.args.some((arg) => arg.startsWith('locode-web:')),
    );
    assert.ok(build.args.includes(`VITE_SHOW_BRAND_FOOTER=${value}`));
  }
});
