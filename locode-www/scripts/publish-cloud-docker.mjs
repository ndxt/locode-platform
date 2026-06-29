#!/usr/bin/env node
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import {
  buildCloudReleaseMetadata,
  changelogCwdPath,
  changelogGitPath,
  createCloudReleaseContext,
  ensureCleanWorktree,
  ensureLocalTagMissing,
  ensureOnlyAllowedDirtyPaths,
  ensureRemoteTagMissing,
  fail,
  getCurrentHead,
  log,
  packageJsonCwdPath,
  packageJsonGitPath,
  parseCloudReleaseArgs,
  printReleaseDryRun,
  readReleaseNotes,
  repoRoot,
  rollbackRelease,
  runGit,
  runStep,
  writeCloudReleaseFiles,
} from './cloud-release-utils.mjs';

const prefix = 'publish:cloud:docker';
const dockerDir = path.join(repoRoot, 'docker', 'cloud');
const releaseRoot = path.join(repoRoot, 'release');
const tempReleaseDir = path.join(repoRoot, '.cloud-release');
const tempReleaseJsonPath = path.join(tempReleaseDir, 'release.json');

function imageTags(tagName) {
  const harborRegistry = options?.harborRegistry ?? 'hub.centit.com';
  const harborProject = options?.harborProject ?? 'locode';
  return {
    local: `shenbi-cloud:${tagName}`,
    harbor: `${harborRegistry}/${harborProject}/shenbi-cloud:${tagName}`,
  };
}

function releaseDirFor(tagName) {
  return path.join(releaseRoot, tagName);
}

function createReleaseJson(context, images, releaseType) {
  return buildCloudReleaseMetadata(context, {
    commit: getCurrentHead(),
    images,
    releaseType,
  });
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

function writeTempReleaseJson(metadata) {
  fs.rmSync(tempReleaseDir, { recursive: true, force: true });
  writeJson(tempReleaseJsonPath, metadata);
}

function removeTempReleaseJson() {
  fs.rmSync(tempReleaseDir, { recursive: true, force: true });
}

function renderTemplate(templatePath, replacements) {
  let text = fs.readFileSync(templatePath, 'utf8');
  for (const [key, value] of Object.entries(replacements)) {
    text = text.replaceAll(`__${key}__`, value);
  }
  return text;
}

function writeReleasePackage(context, metadata, images) {
  const outputDir = releaseDirFor(context.tagName);
  fs.rmSync(outputDir, { recursive: true, force: true });
  fs.mkdirSync(outputDir, { recursive: true });

  writeJson(path.join(outputDir, 'release.json'), metadata);
  fs.copyFileSync(
    path.join(dockerDir, 'docker-compose.cloud.yml'),
    path.join(outputDir, 'docker-compose.yml'),
  );
  fs.writeFileSync(
    path.join(outputDir, '.env.example'),
    renderTemplate(path.join(dockerDir, 'env.example'), {
      RELEASE_TAG: context.tagName,
      RELEASE_IMAGE: options.pushHarbor ? images.harbor : images.local,
    }),
  );

  return outputDir;
}

function dockerBuildArgs({ dockerfile, image, context, metadata }) {
  return [
    'build',
    '-f',
    dockerfile,
    '--build-arg',
    `RELEASE_VERSION=${context.nextVersion}`,
    '--build-arg',
    `RELEASE_TAG=${context.tagName}`,
    '--build-arg',
    `RELEASE_COMMIT=${metadata.commit}`,
    '--build-arg',
    `RELEASE_CREATED=${context.createdAt}`,
    '-t',
    image,
    '.',
  ];
}

function buildDockerImages(context, metadata, images) {
  runStep(
    prefix,
    `docker build ${images.local}`,
    'docker',
    dockerBuildArgs({
      dockerfile: 'docker/cloud/Dockerfile',
      image: images.local,
      context,
      metadata,
    }),
  );
}

function saveDockerImages(context, outputDir, images) {
  const tarPath = path.join(outputDir, `shenbi-${context.tagName}.tar`);
  runStep(prefix, `docker save ${path.basename(tarPath)}`, 'docker', [
    'save',
    '-o',
    tarPath,
    images.local,
  ]);
}

function promptLine(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question) {
  if (!process.stdin.isTTY) {
    return promptLine(question);
  }

  return new Promise((resolve) => {
    const stdin = process.stdin;
    const stdout = process.stdout;
    let value = '';

    function finish() {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      stdout.write('\n');
      resolve(value);
    }

    function onData(buffer) {
      const input = buffer.toString('utf8');
      if (input === '\u0003') {
        stdout.write('\n');
        process.exit(130);
      }
      if (input === '\r' || input === '\n' || input === '\r\n') {
        finish();
        return;
      }
      if (input === '\u007f' || input === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
        return;
      }
      value += input;
      stdout.write('*'.repeat([...input].length));
    }

    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on('data', onData);
  });
}

async function readHarborCredentials() {
  const username = process.env.HARBOR_USERNAME || (await promptLine('Harbor username: '));
  const password =
    process.env.HARBOR_PASSWORD || (await promptHidden(`Harbor password for ${username}: `));

  if (!username || !password) {
    throw new Error('Harbor username and password are required.');
  }

  return { username, password };
}

function runDockerLogin({ registry, username, password }) {
  log(prefix, `docker login ${registry}`);
  const result = spawnSync('docker', ['login', registry, '-u', username, '--password-stdin'], {
    cwd: repoRoot,
    input: `${password}\n`,
    stdio: ['pipe', 'inherit', 'inherit'],
    windowsHide: true,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`docker login ${registry} failed with exit code ${result.status}.`);
  }
}

function ensureHarborTagAvailable(image, overwrite) {
  const result = spawnSync('docker', ['manifest', 'inspect', image], {
    cwd: repoRoot,
    stdio: 'ignore',
    windowsHide: true,
  });

  if (result.error) {
    throw result.error;
  }
  if (result.status === 0 && !overwrite) {
    throw new Error(
      `Harbor image tag already exists: ${image}. Use --harbor-overwrite to push anyway.`,
    );
  }
}

async function pushHarborImage(images) {
  const credentials = await readHarborCredentials();
  runDockerLogin({
    registry: options.harborRegistry,
    username: credentials.username,
    password: credentials.password,
  });
  ensureHarborTagAvailable(images.harbor, options.harborOverwrite);
  runStep(prefix, `docker tag ${images.harbor}`, 'docker', ['tag', images.local, images.harbor]);
  runStep(prefix, `docker push ${images.harbor}`, 'docker', ['push', images.harbor]);
}

async function runBuildOnly(context, dryRun) {
  const images = imageTags(context.tagName);
  const metadata = createReleaseJson(context, images, 'local-build');

  if (dryRun) {
    printReleaseDryRun(prefix, context, [
      `Would build ${images.local}`,
      ...(options.pushHarbor ? [`Would push ${images.harbor}`] : []),
    ]);
    return;
  }

  try {
    writeTempReleaseJson(metadata);
    buildDockerImages(context, metadata, images);
    if (options.pushHarbor) {
      await pushHarborImage(images);
    }
    log(prefix, `Built ${images.local}.`);
  } finally {
    removeTempReleaseJson();
  }
}

let options;
let context;

try {
  options = parseCloudReleaseArgs(process.argv.slice(2), {
    allowBuildOnly: true,
    allowHarborPush: true,
  });
  context = createCloudReleaseContext({
    prefix,
    notes: readReleaseNotes(options),
    bumpVersion: !options.buildOnly,
  });
} catch (error) {
  fail(prefix, error.message, error);
}

if (options.buildOnly) {
  await runBuildOnly(context, options.dryRun);
  process.exit(0);
}

const images = imageTags(context.tagName);
let versionWritten = false;
let releaseCommitCreated = false;
let tagCreated = false;
let artifactCompleted = false;
let outputDir;

console.log(
  `[${prefix}] Preparing ${context.tagName} (${context.version} -> ${context.nextVersion})`,
);

if (options.dryRun) {
  printReleaseDryRun(prefix, context, [
    `Would build ${images.local}`,
    `Would save release package under release/${context.tagName}/`,
    ...(options.pushHarbor ? [`Would push ${images.harbor}`] : []),
  ]);
  process.exit(0);
}

try {
  ensureCleanWorktree(prefix, 'publishing cloud Docker images');
  ensureLocalTagMissing(context.tagName);
  ensureRemoteTagMissing(context.tagName);

  writeCloudReleaseFiles(context);
  versionWritten = true;
  ensureOnlyAllowedDirtyPaths(prefix, 'creating the cloud Docker release commit', [
    packageJsonGitPath,
    changelogGitPath,
  ]);

  runGit(prefix, ['add', packageJsonCwdPath, changelogCwdPath], 'git add release metadata');
  runGit(
    prefix,
    ['commit', '-m', context.releaseCommitMessage],
    `git commit ${context.releaseCommitMessage}`,
  );
  releaseCommitCreated = true;

  runGit(
    prefix,
    ['tag', '-a', context.tagName, '-m', context.tagName],
    `git tag -a ${context.tagName}`,
  );
  tagCreated = true;

  const metadata = createReleaseJson(context, images, 'docker');
  outputDir = writeReleasePackage(context, metadata, images);
  writeTempReleaseJson(metadata);

  buildDockerImages(context, metadata, images);
  saveDockerImages(context, outputDir, images);
  artifactCompleted = true;

  if (options.pushHarbor) {
    await pushHarborImage(images);
  }

  if (options.noGitPush) {
    console.log(`[${prefix}] Skipping git push because --no-git-push was provided.`);
  } else {
    runGit(prefix, ['push', 'origin', 'HEAD'], 'git push origin HEAD');
    runGit(prefix, ['push', 'origin', context.tagName], `git push origin ${context.tagName}`);
  }

  console.log(`[${prefix}] Wrote Docker release package to ${path.relative(repoRoot, outputDir)}.`);
} catch (error) {
  console.error(`[${prefix}] ${error.message}`);
  if (artifactCompleted) {
    console.error(
      `[${prefix}] Docker package completed. Keeping local release commit, tag ${context.tagName}, and artifacts; push them manually after fixing the error.`,
    );
  } else {
    if (outputDir) {
      fs.rmSync(outputDir, { recursive: true, force: true });
    }
    if (releaseCommitCreated || tagCreated || versionWritten) {
      console.error(`[${prefix}] Docker publish did not complete. Rolling back release metadata.`);
      rollbackRelease({ context, tagCreated });
    }
  }
  process.exit(1);
} finally {
  removeTempReleaseJson();
}
