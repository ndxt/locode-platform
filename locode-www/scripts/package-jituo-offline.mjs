/* global console, process */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const platform = 'linux/amd64';
const sourceLabel = 'com.centit.locode.source-fingerprint';
const tagLabel = 'com.centit.locode.release-tag';
const ignoredSegments = new Set([
  '.git',
  'node_modules',
  'target',
  'dist',
  'release',
  '.cloud-release',
  '.agent-runtime',
  '.codex-logs',
  '.codex-remote-attachments',
  'test-results',
  'playwright-report',
  'coverage',
  'tmp',
  'artifacts',
  '.locode-work',
  '.locode-backups',
  '.turbo',
  '.claude',
  '.ai-debug',
]);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const relativeName = (value) => value.split(path.sep).join('/');

export function hashFile(file) {
  const hash = createHash('sha256');
  const descriptor = fs.openSync(file, 'r');
  const chunk = Buffer.alloc(8 * 1024 * 1024);
  try {
    let bytes;
    while ((bytes = fs.readSync(descriptor, chunk, 0, chunk.length, null))) {
      hash.update(chunk.subarray(0, bytes));
    }
  } finally {
    fs.closeSync(descriptor);
  }
  return hash.digest('hex');
}

export function parseArgs(args) {
  const options = { skipBuild: false, archive: true, plan: false };
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    if (argument === '--hide-brand-footer') options.hideBrandFooter = true;
    else if (argument === '--skip-build') options.skipBuild = true;
    else if (argument === '--no-archive') options.archive = false;
    else if (argument === '--plan') options.plan = true;
    else if (argument === '--help' || argument === '-h') options.help = true;
    else if (['--backend-jar', '--host-packages', '--output'].includes(argument)) {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${argument}`);
      const key = {
        '--backend-jar': 'backendJar',
        '--host-packages': 'hostPackages',
        '--output': 'output',
      }[argument];
      if (options[key]) throw new Error(`Duplicate argument: ${argument}`);
      options[key] = path.resolve(value);
    } else throw new Error(`Unknown argument: ${argument}`);
  }
  if (!options.help) {
    for (const key of ['backendJar', 'hostPackages', 'output']) {
      if (!options[key]) throw new Error(`Required argument: ${key}`);
    }
  }
  return options;
}

function runCommand(command, args, options = {}) {
  return execFileSync(command, args, {
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    stdio: options.inherit ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    ...options,
  });
}

function text(command, args, run, cwd) {
  return String(run(command, args, { cwd })).trim();
}

export function walkFiles(root) {
  const files = [];
  const visit = (directory) => {
    for (const item of fs
      .readdirSync(directory, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))) {
      if (/[\r\n\t]/.test(item.name))
        throw new Error('Package paths cannot contain line breaks or tabs.');
      const absolute = path.join(directory, item.name);
      if (item.isSymbolicLink())
        throw new Error(`Symlinks are not permitted in the delivery package: ${absolute}`);
      if (item.isDirectory()) visit(absolute);
      else if (item.isFile()) files.push(absolute);
      else throw new Error(`Unsupported package file: ${absolute}`);
    }
  };
  visit(root);
  return files;
}

function checkedRelative(root, relative) {
  if (
    !relative ||
    relative.includes('\\') ||
    path.isAbsolute(relative) ||
    /^[A-Za-z]:/.test(relative)
  ) {
    throw new Error(`Invalid manifest path: ${relative}`);
  }
  const target = path.resolve(root, relative);
  const result = path.relative(root, target);
  if (result === '..' || result.startsWith(`..${path.sep}`) || path.isAbsolute(result)) {
    throw new Error(`Manifest path escapes its directory: ${relative}`);
  }
  return target;
}

export function verifyHostPackages(directory) {
  const root = fs.realpathSync(directory);
  const files = walkFiles(root);
  const manifestPath = path.join(root, 'SHA256SUMS');
  const lines = fs.readFileSync(manifestPath, 'utf8').trim().split(/\r?\n/);
  const entries = new Map();
  for (const line of lines) {
    const match = /^([a-fA-F0-9]{64})\s+[* ]?(.+)$/.exec(line);
    if (!match) throw new Error('Invalid host package SHA256SUMS line.');
    const name = match[2].replace(/^\.\//, '');
    const file = checkedRelative(root, name);
    if (entries.has(name)) throw new Error(`Duplicate host package checksum: ${name}`);
    if (hashFile(file) !== match[1].toLowerCase())
      throw new Error(`Host package checksum mismatch: ${name}`);
    entries.set(name, match[1].toLowerCase());
  }
  for (const file of files) {
    const name = relativeName(path.relative(root, file));
    if (name !== 'SHA256SUMS' && !entries.has(name))
      throw new Error(`Host package is not checksummed: ${name}`);
  }
  if (!entries.has('packages.txt') || ![...entries.keys()].some((name) => name.endsWith('.deb'))) {
    throw new Error('Host packages must contain checksummed packages.txt and Ubuntu .deb files.');
  }
  return {
    manifestSHA256: hashFile(manifestPath),
    files: [...entries].map(([name, sha256]) => ({ name, sha256 })),
  };
}

function isSourceFile(relative, absolute, output) {
  const segments = relative.replaceAll('\\', '/').split('/');
  if (segments.some((segment) => ignoredSegments.has(segment) || /^\.tmp(?:-|$)/.test(segment)))
    return false;
  if (/\.(?:tar|tgz|gz|deb|jar|zip|log|sqlite|db|tsbuildinfo)$/i.test(relative)) return false;
  if (/^\.env(?:\.|$)/.test(path.basename(relative)) && !/\.example$/.test(relative)) return false;
  if (/\.env$/i.test(path.basename(relative))) return false;
  const fromOutput = path.relative(output, absolute);
  return (
    fromOutput === '..' || fromOutput.startsWith(`..${path.sep}`) || path.isAbsolute(fromOutput)
  );
}

export function captureSource(repoRoot, output, run = runCommand) {
  const gitRoot = text('git', ['rev-parse', '--show-toplevel'], run, repoRoot);
  const gitHead = text('git', ['rev-parse', 'HEAD'], run, repoRoot);
  if (!/^[a-f0-9]{40,64}$/.test(gitHead))
    throw new Error('Cannot identify the source Git revision.');
  const excludes = [...ignoredSegments].map((segment) => `:(exclude)**/${segment}/**`);
  const trackedDiff = run(
    'git',
    ['diff', 'HEAD', '--binary', '--no-ext-diff', '--', '.', ...excludes],
    { cwd: gitRoot },
  );
  const untracked = String(
    run('git', ['ls-files', '--others', '--exclude-standard', '-z'], { cwd: gitRoot }),
  )
    .split('\0')
    .filter(Boolean)
    .sort();
  const untrackedSourceHashes = [];
  for (const relative of untracked) {
    const absolute = path.resolve(gitRoot, relative);
    if (!isSourceFile(relative, absolute, output)) continue;
    if (fs.lstatSync(absolute).isSymbolicLink())
      throw new Error(`Untracked source must not be a symlink: ${relative}`);
    if (fs.statSync(absolute).isFile())
      untrackedSourceHashes.push({ path: relativeName(relative), sha256: hashFile(absolute) });
  }
  return { gitHead, trackedDiffSha256: digest(trackedDiff), untrackedSourceHashes };
}

export function inspectImage(reference, run = runCommand, optional = false) {
  let image;
  try {
    image = JSON.parse(text('docker', ['image', 'inspect', reference], run))[0];
  } catch (error) {
    if (optional && /No such image/i.test(String(error.stderr ?? error.message))) return undefined;
    throw error;
  }
  if (image.Os !== 'linux' || image.Architecture !== 'amd64')
    throw new Error(`Image must be ${platform}: ${reference}`);
  if (!/^sha256:[a-f0-9]{64}$/.test(image.Id)) throw new Error(`Invalid image ID: ${reference}`);
  return image;
}

function freezeImage(reference, run) {
  const image = inspectImage(reference, run);
  const repository = reference.replace(/:[^/:]+$/, '');
  const pinnedReference =
    image.RepoDigests?.find((value) => value.startsWith(`${repository}@sha256:`)) ??
    image.RepoDigests?.[0];
  if (!pinnedReference || !/@sha256:[a-f0-9]{64}$/.test(pinnedReference)) {
    throw new Error(
      `Pull ${reference} once before packaging; its immutable RepoDigest is required.`,
    );
  }
  return { reference, pinnedReference, imageId: image.Id, repoDigests: image.RepoDigests };
}

export function validateBuiltImage(image, expected) {
  const labels = image.Config?.Labels ?? {};
  if (
    image.Os !== 'linux' ||
    image.Architecture !== 'amd64' ||
    labels['org.opencontainers.image.revision'] !== expected.gitHead ||
    labels[sourceLabel] !== expected.fingerprint ||
    labels[tagLabel] !== expected.tag
  ) {
    throw new Error(
      `Existing image tag has a different source, build configuration, revision, or platform: ${expected.reference}`,
    );
  }
}

export function createPlan({
  version,
  source,
  bases,
  backendJarSHA256,
  backendRecipeSHA256,
  hideBrandFooter = false,
}) {
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error('Expected a plain release version in package.json.');
  const buildConfig = {
    platform,
    bases,
    backendJarSHA256,
    backendRecipeSHA256,
    frontendContextPolicy: 'git-tracked-and-captured-untracked-source-v1',
    web: {
      VITE_APPLICATIONS_DEFAULT_LOGIN_MODE: 'password',
      VITE_SHOW_BRAND_FOOTER: hideBrandFooter ? 'false' : 'true',
    },
  };
  const fingerprint = digest(JSON.stringify({ source, buildConfig }));
  const tag = `${version}-jituo-r1-g${source.gitHead.slice(0, 12)}-w${fingerprint.slice(0, 12)}`;
  return {
    tag,
    fingerprint,
    source,
    buildConfig,
    images: {
      backend: `locode-background-apis:${tag}`,
      web: `locode-web:${tag}`,
      agent: `locode-agent:${tag}`,
      mysql: `mysql:8.4-jituo-${bases.mysql.imageId.slice(7, 19)}`,
      redis: `redis:7.4-alpine-jituo-${bases.redis.imageId.slice(7, 19)}`,
    },
  };
}

function copyFile(source, target) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}

export function safeRemoveTemporary(directory) {
  const root = fs.realpathSync(os.tmpdir());
  const target = fs.realpathSync(directory);
  const relative = path.relative(root, target);
  if (
    !relative ||
    relative === '..' ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative) ||
    path.dirname(relative) !== '.' ||
    !/^locode-jituo-(?:build|frontend)-/.test(path.basename(target))
  ) {
    throw new Error('Refusing to clean a build context outside the temporary directory.');
  }
  fs.rmSync(target, { recursive: true, force: true });
}

export function createFrozenFrontendContext({ repoRoot, source, output }, run = runCommand) {
  const gitRoot = text('git', ['rev-parse', '--show-toplevel'], run, repoRoot);
  const tracked = String(run('git', ['ls-files', '--cached', '-z'], { cwd: gitRoot }))
    .split('\0')
    .filter(Boolean);
  const untracked = new Map(source.untrackedSourceHashes.map((file) => [file.path, file.sha256]));
  const candidates = [...new Set([...tracked, ...untracked.keys()])].sort();
  const context = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-jituo-frontend-'));
  const root = fs.realpathSync(repoRoot);
  let fileCount = 0;
  let bytes = 0;
  try {
    for (const name of candidates) {
      const absolute = checkedRelative(gitRoot, name);
      const relative = path.relative(repoRoot, absolute);
      if (
        !relative ||
        relative === '..' ||
        relative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relative)
      )
        continue;
      if (!isSourceFile(relative, absolute, output) || !fs.existsSync(absolute)) continue;
      const metadata = fs.lstatSync(absolute);
      if (metadata.isSymbolicLink()) throw new Error(`Build source must not be a symlink: ${name}`);
      if (!metadata.isFile()) continue;
      const realRelative = path.relative(root, fs.realpathSync(absolute));
      if (
        realRelative === '..' ||
        realRelative.startsWith(`..${path.sep}`) ||
        path.isAbsolute(realRelative)
      ) {
        throw new Error(`Build source resolves outside the frontend workspace: ${name}`);
      }
      const destination = path.join(context, relative);
      copyFile(absolute, destination);
      const expectedHash = untracked.get(relativeName(name));
      if (expectedHash && hashFile(destination) !== expectedHash) {
        throw new Error(`Source changed while freezing the frontend context: ${name}`);
      }
      fileCount++;
      bytes += metadata.size;
    }
    for (const required of [
      'package.json',
      'pnpm-workspace.yaml',
      'pnpm-lock.yaml',
      '.dockerignore',
      'docker/web/Dockerfile',
      'docker/agent/Dockerfile',
    ]) {
      if (!fs.existsSync(path.join(context, required)))
        throw new Error(`Frozen frontend source is missing ${required}`);
    }
    return { directory: context, fileCount, bytes };
  } catch (error) {
    safeRemoveTemporary(context);
    throw error;
  }
}

function buildImages(plan, options, repoRoot, run) {
  const expected = (reference) => ({
    reference,
    gitHead: plan.source.gitHead,
    fingerprint: plan.fingerprint,
    tag: plan.tag,
  });
  const existing = {};
  for (const service of ['backend', 'web', 'agent']) {
    existing[service] = inspectImage(plan.images[service], run, true);
    if (existing[service]) validateBuiltImage(existing[service], expected(plan.images[service]));
    else if (options.skipBuild)
      throw new Error(`--skip-build requires a matching local image: ${plan.images[service]}`);
  }
  const context = fs.mkdtempSync(path.join(os.tmpdir(), 'locode-jituo-build-'));
  let frontend;
  try {
    if (!existing.web || !existing.agent) {
      if (
        JSON.stringify(captureSource(repoRoot, options.output, run)) !== JSON.stringify(plan.source)
      ) {
        throw new Error('Source changed before freezing the frontend build context.');
      }
      frontend = createFrozenFrontendContext(
        { repoRoot, source: plan.source, output: options.output },
        run,
      );
      if (
        JSON.stringify(captureSource(repoRoot, options.output, run)) !== JSON.stringify(plan.source)
      ) {
        throw new Error('Source changed while freezing the frontend build context.');
      }
      console.log(
        `[jituo-offline] Frozen frontend build context: ${frontend.fileCount} files, ${frontend.bytes} bytes.`,
      );
    }
    copyFile(options.backendJar, path.join(context, 'locode.jar'));
    if (hashFile(path.join(context, 'locode.jar')) !== plan.buildConfig.backendJarSHA256) {
      throw new Error('Backend JAR changed while freezing its build context.');
    }
    copyFile(
      path.join(repoRoot, 'docker/jituo/Dockerfile.backend'),
      path.join(context, 'Dockerfile'),
    );
    for (const service of ['backend', 'web', 'agent']) {
      if (existing[service]) continue;
      const args = [
        'build',
        '--platform',
        platform,
        '--provenance=false',
        '--label',
        `${sourceLabel}=${plan.fingerprint}`,
        '--label',
        `${tagLabel}=${plan.tag}`,
        '--build-arg',
        `RELEASE_VERSION=${plan.tag}`,
        '--build-arg',
        `RELEASE_TAG=${plan.tag}`,
        '--build-arg',
        `RELEASE_COMMIT=${plan.source.gitHead}`,
        '--build-arg',
        `RELEASE_CREATED=${new Date().toISOString()}`,
      ];
      if (service === 'backend')
        args.push('--build-arg', `JAVA_IMAGE=${plan.buildConfig.bases.java.pinnedReference}`);
      else args.push('--build-arg', `NODE_IMAGE=${plan.buildConfig.bases.node.pinnedReference}`);
      if (service === 'web')
        args.push(
          '--build-arg',
          `NGINX_IMAGE=${plan.buildConfig.bases.nginx.pinnedReference}`,
          '--build-arg',
          'VITE_APPLICATIONS_DEFAULT_LOGIN_MODE=password',
          '--build-arg',
          `VITE_SHOW_BRAND_FOOTER=${plan.buildConfig.web.VITE_SHOW_BRAND_FOOTER}`,
        );
      const dockerfile =
        service === 'backend'
          ? path.join(context, 'Dockerfile')
          : path.join(frontend.directory, 'docker', service, 'Dockerfile');
      args.push(
        '-f',
        dockerfile,
        '-t',
        plan.images[service],
        service === 'backend' ? context : frontend.directory,
      );
      run('docker', args, { cwd: repoRoot, inherit: true });
      existing[service] = inspectImage(plan.images[service], run);
      validateBuiltImage(existing[service], expected(plan.images[service]));
    }
  } finally {
    if (frontend) safeRemoveTemporary(frontend.directory);
    safeRemoveTemporary(context);
  }
  for (const service of ['mysql', 'redis']) {
    const candidate = inspectImage(plan.images[service], run, true);
    const frozen = plan.buildConfig.bases[service];
    if (candidate && candidate.Id !== frozen.imageId)
      throw new Error(`Refusing to overwrite an unrelated image: ${plan.images[service]}`);
    if (!candidate) run('docker', ['tag', frozen.imageId, plan.images[service]]);
    existing[service] = inspectImage(plan.images[service], run);
    if (existing[service].Id !== frozen.imageId)
      throw new Error(`Database image changed: ${service}`);
  }
  return existing;
}

export function lockedPackages(lockfile) {
  let inPackages = false;
  const packages = [];
  for (const line of lockfile.split(/\r?\n/)) {
    if (line === 'packages:') {
      inPackages = true;
      continue;
    }
    if (inPackages && /^\S/.test(line)) break;
    if (!inPackages) continue;
    const match = /^  (.+):$/.exec(line);
    if (!match) continue;
    const key = match[1].replace(/^['"]|['"]$/g, '');
    const separator = key.lastIndexOf('@');
    if (separator > 0)
      packages.push({ name: key.slice(0, separator), version: key.slice(separator + 1) });
  }
  return packages;
}

function collectNodeLicenses(repoRoot, output) {
  const inventory = new Map();
  const store = path.join(repoRoot, 'node_modules/.pnpm');
  if (!fs.existsSync(store)) return inventory;
  for (const entry of fs.readdirSync(store, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'node_modules') continue;
    const modules = path.join(store, entry.name, 'node_modules');
    if (!fs.existsSync(modules)) continue;
    const candidates = [];
    for (const child of fs.readdirSync(modules, { withFileTypes: true })) {
      if (!child.isDirectory() || child.isSymbolicLink()) continue;
      if (child.name.startsWith('@')) {
        for (const scoped of fs.readdirSync(path.join(modules, child.name), {
          withFileTypes: true,
        })) {
          if (scoped.isDirectory() && !scoped.isSymbolicLink())
            candidates.push(path.join(modules, child.name, scoped.name));
        }
      } else candidates.push(path.join(modules, child.name));
    }
    for (const candidate of candidates) {
      const packageJson = path.join(candidate, 'package.json');
      if (!fs.existsSync(packageJson)) continue;
      const metadata = JSON.parse(fs.readFileSync(packageJson, 'utf8'));
      if (typeof metadata.name !== 'string' || typeof metadata.version !== 'string') continue;
      const key = `${metadata.name}@${metadata.version}`;
      if (inventory.has(key)) continue;
      const licenses = fs
        .readdirSync(candidate, { withFileTypes: true })
        .filter(
          (file) => file.isFile() && /^(?:licen[cs]e|notice|copying)(?:[.-]|$)/i.test(file.name),
        )
        .map((file) => file.name);
      const safeName = metadata.name.replaceAll('/', '__');
      for (const license of licenses) {
        copyFile(
          path.join(candidate, license),
          path.join(output, 'third-party/npm', safeName, metadata.version, license),
        );
      }
      inventory.set(key, {
        name: metadata.name,
        version: metadata.version,
        license: metadata.license ?? null,
        licenseFiles: licenses,
      });
    }
  }
  return inventory;
}

function collectAgentRuntime(reference, output, run) {
  // Only allowlisted package metadata/license text is read. No server is started
  // and no environment file or credentials are supplied to this isolated process.
  const script = `
    const fs = require('node:fs'); const path = require('node:path');
    const receipt = JSON.parse(fs.readFileSync('/app/runtime-dependencies.json', 'utf8'));
    const packages = receipt.packages.map(pkg => {
      if (!/^(@[a-z0-9._-]+\\/)?[a-z0-9._-]+$/i.test(pkg.name)) throw new Error('Invalid package name');
      const root = path.join('/app/node_modules', pkg.name);
      const metadata = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
      const licenseFiles = fs.readdirSync(root, {withFileTypes:true})
        .filter(file => file.isFile() && /^(licen[cs]e|notice|copying)([.-]|$)/i.test(file.name))
        .map(file => ({name:file.name, content:fs.readFileSync(path.join(root,file.name),'utf8')}));
      return {...pkg, license:metadata.license ?? null, licenseFiles};
    });
    console.log(JSON.stringify({receipt, packages}));
  `;
  const result = JSON.parse(
    text(
      'docker',
      [
        'run',
        '--rm',
        '--network',
        'none',
        '--read-only',
        '--entrypoint',
        'node',
        reference,
        '-e',
        script,
      ],
      run,
    ),
  );
  for (const item of result.packages) {
    for (const file of item.licenseFiles) {
      if (path.basename(file.name) !== file.name)
        throw new Error('Unsafe runtime license filename.');
      const destination = path.join(
        output,
        'third-party/agent-runtime',
        item.name.replaceAll('/', '__'),
        item.version,
        file.name,
      );
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      fs.writeFileSync(destination, file.content);
    }
  }
  fs.writeFileSync(
    path.join(output, 'third-party/agent-runtime.json'),
    `${JSON.stringify(result, null, 2)}\n`,
  );
  return result.receipt;
}

export function jarLibraries(file) {
  const descriptor = fs.openSync(file, 'r');
  try {
    const length = fs.fstatSync(descriptor).size;
    const tail = Buffer.alloc(Math.min(length, 65557));
    fs.readSync(descriptor, tail, 0, tail.length, length - tail.length);
    let end = tail.length - 22;
    while (end >= 0 && tail.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0) throw new Error('Backend JAR is not a ZIP/JAR archive.');
    const size = tail.readUInt32LE(end + 12);
    const offset = tail.readUInt32LE(end + 16);
    if (size > 64 * 1024 * 1024 || offset + size > length)
      throw new Error('Unsupported JAR directory size.');
    const central = Buffer.alloc(size);
    fs.readSync(descriptor, central, 0, size, offset);
    const libraries = [];
    let hasInstaller = false;
    let cursor = 0;
    while (cursor < central.length) {
      if (cursor + 46 > central.length) throw new Error('Truncated JAR central directory.');
      if (central.readUInt32LE(cursor) !== 0x02014b50)
        throw new Error('Invalid JAR central directory.');
      const nameLength = central.readUInt16LE(cursor + 28);
      const extraLength = central.readUInt16LE(cursor + 30);
      const commentLength = central.readUInt16LE(cursor + 32);
      if (cursor + 46 + nameLength + extraLength + commentLength > central.length)
        throw new Error('Truncated JAR entry.');
      const name = central.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
      if (name === 'BOOT-INF/classes/net/locode/installation/OfflineInstaller.class')
        hasInstaller = true;
      if (/^BOOT-INF\/lib\/[^/]+\.jar$/.test(name))
        libraries.push(name.slice('BOOT-INF/lib/'.length));
      cursor += 46 + nameLength + extraLength + commentLength;
    }
    if (!libraries.length)
      throw new Error(
        'Backend JAR must be an executable Spring Boot archive with BOOT-INF/lib dependencies.',
      );
    if (!hasInstaller)
      throw new Error(
        'Backend JAR is missing the offline installer; supply the final offline-distribution artifact.',
      );
    return libraries.sort();
  } finally {
    fs.closeSync(descriptor);
  }
}

// Docker Desktop's containerd store reports an OCI index/manifest as .Id, while
// classic Docker reports the config hash. Derive both identities from the actual
// saved bytes, rather than assuming that the host's inspect ID is portable.
export function exportedImageIdentities(archive, references) {
  const descriptor = fs.openSync(archive, 'r');
  const size = fs.fstatSync(descriptor).size;
  const entries = new Map();
  const read = (offset, length) => {
    const result = Buffer.alloc(length);
    if (fs.readSync(descriptor, result, 0, length, offset) !== length)
      throw new Error('Truncated image archive.');
    return result;
  };
  try {
    let cursor = 0;
    while (cursor + 512 <= size) {
      const header = read(cursor, 512);
      if (header.every((byte) => byte === 0)) break;
      const name = header.subarray(0, 100).toString('utf8').split('\0')[0];
      const prefix = header.subarray(345, 500).toString('utf8').split('\0')[0];
      const length = Number.parseInt(
        header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(),
        8,
      );
      if (!Number.isSafeInteger(length) || length < 0 || cursor + 512 + length > size)
        throw new Error('Invalid image archive entry size.');
      const type = header[156];
      if (type === 0 || type === 48)
        entries.set(prefix ? `${prefix}/${name}` : name, { offset: cursor + 512, length });
      cursor += 512 + Math.ceil(length / 512) * 512;
    }
    const jsonBytes = (name) => {
      const entry = entries.get(name);
      if (!entry || entry.length > 8 * 1024 * 1024)
        throw new Error(`Missing or oversized image metadata: ${name}`);
      return read(entry.offset, entry.length);
    };
    const manifest = JSON.parse(jsonBytes('manifest.json').toString('utf8'));
    const nodes = new Map();
    for (const name of entries.keys()) {
      const match = /^blobs\/sha256\/([a-f0-9]{64})$/.exec(name);
      if (!match || entries.get(name).length > 1024 * 1024) continue;
      const bytes = jsonBytes(name);
      let value;
      try {
        value = JSON.parse(bytes.toString('utf8'));
      } catch {
        continue;
      }
      if (digest(bytes) !== match[1])
        throw new Error(`Image metadata blob checksum mismatch: ${name}`);
      if (value.config?.digest || Array.isArray(value.manifests))
        nodes.set(`sha256:${match[1]}`, value);
    }
    const result = new Map();
    for (const reference of references) {
      const matches = manifest.filter((item) => item.RepoTags?.includes(reference));
      if (matches.length !== 1)
        throw new Error(`Expected exactly one saved image for ${reference}`);
      const bytes = jsonBytes(matches[0].Config);
      const imageId = `sha256:${digest(bytes)}`;
      const config = JSON.parse(bytes.toString('utf8'));
      if (config.os !== 'linux' || config.architecture !== 'amd64')
        throw new Error(`Saved image has the wrong platform: ${reference}`);
      const expectedDigest = /(?:^|\/)([a-f0-9]{64})(?:\.json)?$/.exec(matches[0].Config)?.[1];
      if (expectedDigest && expectedDigest !== imageId.slice(7))
        throw new Error(`Image config checksum mismatch: ${reference}`);
      const reachesConfig = (id, seen = new Set()) => {
        if (seen.has(id)) return false;
        seen.add(id);
        const node = nodes.get(id);
        if (!node) return false;
        if (node.config?.digest === imageId) return true;
        return (
          node.manifests?.some(
            (child) =>
              (!child.platform ||
                (child.platform.os === 'linux' && child.platform.architecture === 'amd64')) &&
              reachesConfig(child.digest, new Set(seen)),
          ) ?? false
        );
      };
      const descriptorIds = [
        ...new Set([imageId, ...[...nodes.keys()].filter((id) => reachesConfig(id))]),
      ].sort();
      result.set(reference, { imageId, descriptorIds, labels: config.config?.Labels ?? {} });
    }
    return result;
  } finally {
    fs.closeSync(descriptor);
  }
}

export function writeChecksums(output) {
  const entries = walkFiles(output)
    .filter((file) => path.relative(output, file) !== 'SHA256SUMS')
    .filter((file) => !/^(?:data|state)(?:[\\/]|$)/.test(path.relative(output, file)))
    .filter((file) => path.basename(file) !== '.env')
    .map((file) => `${hashFile(file)}  ${relativeName(path.relative(output, file))}`);
  fs.writeFileSync(path.join(output, 'SHA256SUMS'), `${entries.join('\n')}\n`);
  return entries.length;
}

export function packageOffline(options, operations = {}) {
  const repoRoot = options.repoRoot ?? defaultRoot;
  const run = operations.run ?? runCommand;
  if (
    fs.existsSync(options.output) &&
    (!fs.statSync(options.output).isDirectory() || fs.readdirSync(options.output).length)
  ) {
    throw new Error(
      'Output must be a new or empty directory; existing packages are never overwritten.',
    );
  }
  const inside = path.relative(repoRoot, options.output);
  if (
    inside &&
    inside !== '..' &&
    !inside.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(inside) &&
    inside.split(path.sep)[0] !== 'release'
  ) {
    throw new Error(
      'Inside the frontend workspace, put output under the Docker-ignored release directory.',
    );
  }
  const archive = `${options.output}.tar.gz`;
  if (options.archive && (fs.existsSync(archive) || fs.existsSync(`${archive}.sha256`)))
    throw new Error('Delivery archive already exists.');
  const hostPackages = verifyHostPackages(options.hostPackages);
  const backendJarSHA256 = hashFile(options.backendJar);
  const backendLibraries = jarLibraries(options.backendJar);
  const source = captureSource(repoRoot, options.output, run);
  const bases = {};
  for (const [name, reference] of Object.entries({
    java: 'eclipse-temurin:17-jre-jammy',
    node: 'node:22-bookworm-slim',
    nginx: 'nginx:1.27-alpine',
    mysql: 'mysql:8.4',
    redis: 'redis:7.4-alpine',
  })) {
    bases[name] = freezeImage(reference, run);
  }
  const version = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).version;
  const recipe = path.join(repoRoot, 'docker/jituo/Dockerfile.backend');
  const plan = createPlan({
    version,
    source,
    bases,
    backendJarSHA256,
    backendRecipeSHA256: hashFile(recipe),
    hideBrandFooter: options.hideBrandFooter,
  });
  if (options.plan) return plan;
  const images = buildImages(plan, options, repoRoot, run);
  if (
    JSON.stringify(captureSource(repoRoot, options.output, run)) !== JSON.stringify(source) ||
    hashFile(options.backendJar) !== backendJarSHA256
  ) {
    throw new Error(
      'Source or backend JAR changed during image construction. Freeze the inputs and prepare a new package.',
    );
  }
  fs.mkdirSync(options.output, { recursive: true });
  for (const name of ['compose.yml', 'install.sh', 'env.example', 'bin', 'lib', 'config']) {
    const input = path.join(repoRoot, 'docker/jituo', name);
    if (fs.statSync(input).isDirectory()) walkFiles(input);
    fs.cpSync(input, path.join(options.output, name), { recursive: true });
  }
  const manual = path.resolve(
    repoRoot,
    '../document/operations/Description/jituo-offline-installation.md',
  );
  copyFile(manual, path.join(options.output, 'docs/installation.md'));
  copyFile(manual, path.join(options.output, 'README.zh-CN.md'));
  fs.cpSync(options.hostPackages, path.join(options.output, 'host-packages'), { recursive: true });
  fs.mkdirSync(path.join(options.output, 'images'), { recursive: true });
  fs.mkdirSync(path.join(options.output, 'third-party'), { recursive: true });
  const imageArchive = path.join(options.output, 'images/all.tar');
  run(
    'docker',
    ['save', '--platform', platform, '-o', imageArchive, ...Object.values(plan.images)],
    { inherit: true },
  );
  const exported = exportedImageIdentities(imageArchive, Object.values(plan.images));
  for (const service of ['backend', 'web', 'agent']) {
    const reference = plan.images[service];
    validateBuiltImage(
      { Os: 'linux', Architecture: 'amd64', Config: { Labels: exported.get(reference).labels } },
      {
        reference,
        gitHead: source.gitHead,
        fingerprint: plan.fingerprint,
        tag: plan.tag,
      },
    );
  }
  const npmInventory = collectNodeLicenses(repoRoot, options.output);
  const packages = lockedPackages(fs.readFileSync(path.join(repoRoot, 'pnpm-lock.yaml'), 'utf8'));
  if (!packages.length) throw new Error('Cannot read the source lockfile package inventory.');
  const runtime = collectAgentRuntime(plan.images.agent, options.output, run);
  if (
    runtime.lockfileSHA256 !== hashFile(path.join(repoRoot, 'pnpm-lock.yaml')) ||
    runtime.platform !== 'linux' ||
    runtime.arch !== 'x64'
  ) {
    throw new Error(
      'The Agent runtime receipt does not match the current lockfile and Linux amd64 target.',
    );
  }
  const thirdParty = {
    note: 'Image digests and the Agent runtime receipt describe shipped binaries. npm source-build inventory includes development packages; absent license files are listed, not implied verified. Java entries are embedded JAR filenames, not a full legal review.',
    images: Object.entries(images).map(([service, image]) => ({
      service,
      reference: plan.images[service],
      imageId: exported.get(plan.images[service]).imageId,
      sourceImageId: image.Id,
      descriptorIds: exported.get(plan.images[service]).descriptorIds,
      repoDigests: image.RepoDigests ?? [],
      labels: image.Config?.Labels ?? {},
    })),
    bases,
    npmLockfilePackages: packages.map(
      (pkg) =>
        npmInventory.get(`${pkg.name}@${pkg.version}`) ?? {
          ...pkg,
          license: null,
          licenseFiles: [],
          metadataUnavailable: true,
        },
    ),
    javaEmbeddedLibraries: backendLibraries,
    agentRuntime: runtime,
  };
  fs.writeFileSync(
    path.join(options.output, 'third-party/versions.json'),
    `${JSON.stringify(thirdParty, null, 2)}\n`,
  );
  const release = {
    formatVersion: 1,
    customer: '济拓',
    tag: plan.tag,
    version,
    createdAt: new Date().toISOString(),
    platform,
    source: { ...source, fingerprint: plan.fingerprint },
    buildConfig: plan.buildConfig,
    backendJar: {
      name: path.basename(options.backendJar),
      sha256: backendJarSHA256,
      bytes: fs.statSync(options.backendJar).size,
    },
    hostPackages,
    images: thirdParty.images,
    sourceNotice:
      'Includes the recorded working-tree changes and untracked source files; this is not a clean-HEAD-only release.',
  };
  fs.writeFileSync(
    path.join(options.output, 'release.json'),
    `${JSON.stringify(release, null, 2)}\n`,
  );
  fs.writeFileSync(
    path.join(options.output, 'release.env'),
    [
      `RELEASE_TAG=${plan.tag}`,
      `RELEASE_SOURCE_FINGERPRINT=${plan.fingerprint}`,
      'TARGET_HOST_PROFILE=ubuntu24.04-offline',
      ...Object.entries(plan.images).map(
        ([service, reference]) => `${service.toUpperCase()}_IMAGE=${reference}`,
      ),
      '',
    ].join('\n'),
  );
  fs.writeFileSync(
    path.join(options.output, 'images.tsv'),
    `${Object.entries(images)
      .map(([service]) => `${plan.images[service]}\t${exported.get(plan.images[service]).imageId}`)
      .join('\n')}\n`,
  );
  fs.writeFileSync(
    path.join(options.output, 'image-descriptors.tsv'),
    `${Object.keys(images)
      .map(
        (service) =>
          `${plan.images[service]}\t${exported.get(plan.images[service]).descriptorIds.join(',')}`,
      )
      .join('\n')}\n`,
  );
  if (JSON.stringify(captureSource(repoRoot, options.output, run)) !== JSON.stringify(source)) {
    throw new Error(
      'Source changed while exporting the delivery; do not distribute this incomplete directory.',
    );
  }
  const checksumCount = writeChecksums(options.output);
  if (options.archive) {
    run(
      'tar',
      ['-czf', archive, '-C', path.dirname(options.output), path.basename(options.output)],
      { inherit: true },
    );
    fs.writeFileSync(`${archive}.sha256`, `${hashFile(archive)}  ${path.basename(archive)}\n`);
  }
  return {
    output: options.output,
    archive: options.archive ? archive : null,
    checksumCount,
    release,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help)
      console.log(
        'Usage: node scripts/package-jituo-offline.mjs --backend-jar <final.jar> --host-packages <checksummed-dir> --output <new-dir> [--skip-build] [--hide-brand-footer] [--plan] [--no-archive]\nBuilds/saves local images only. Never pushes images, tags Git, builds Java, or changes running services.',
      );
    else {
      const result = packageOffline(options);
      console.log(
        JSON.stringify(
          options.plan
            ? result
            : {
                output: result.output,
                archive: result.archive,
                checksumCount: result.checksumCount,
                tag: result.release.tag,
                sourceFingerprint: result.release.source.fingerprint,
                images: result.release.images.map(({ service, reference, imageId }) => ({
                  service,
                  reference,
                  imageId,
                })),
              },
          null,
          2,
        ),
      );
    }
  } catch (error) {
    console.error(`[jituo-offline] ${error.message}`);
    process.exitCode = 1;
  }
}
