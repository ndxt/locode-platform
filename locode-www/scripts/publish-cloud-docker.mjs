#!/usr/bin/env node
/* global console, process */
import fs from 'node:fs';
import path from 'node:path';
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
  return {
    web: `shenbi-cloud-web:${tagName}`,
    agent: `shenbi-cloud-agent:${tagName}`,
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

function writeReleasePackage(context, metadata) {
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
    `docker build ${images.web}`,
    'docker',
    dockerBuildArgs({
      dockerfile: 'docker/cloud/Dockerfile.web',
      image: images.web,
      context,
      metadata,
    }),
  );
  runStep(
    prefix,
    `docker build ${images.agent}`,
    'docker',
    dockerBuildArgs({
      dockerfile: 'docker/cloud/Dockerfile.agent',
      image: images.agent,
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
    images.web,
    images.agent,
  ]);
}

function runBuildOnly(context, dryRun) {
  const images = imageTags(context.tagName);
  const metadata = createReleaseJson(context, images, 'local-build');

  if (dryRun) {
    printReleaseDryRun(prefix, context, [
      `Would build ${images.web}`,
      `Would build ${images.agent}`,
    ]);
    return;
  }

  try {
    writeTempReleaseJson(metadata);
    buildDockerImages(context, metadata, images);
    log(prefix, `Built ${images.web} and ${images.agent}.`);
  } finally {
    removeTempReleaseJson();
  }
}

let options;
let context;

try {
  options = parseCloudReleaseArgs(process.argv.slice(2), { allowBuildOnly: true });
  context = createCloudReleaseContext({
    prefix,
    notes: readReleaseNotes(options),
    bumpVersion: !options.buildOnly,
  });
} catch (error) {
  fail(prefix, error.message, error);
}

if (options.buildOnly) {
  runBuildOnly(context, options.dryRun);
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
    `Would build ${images.web}`,
    `Would build ${images.agent}`,
    `Would save release package under release/${context.tagName}/`,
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
  outputDir = writeReleasePackage(context, metadata);
  writeTempReleaseJson(metadata);

  buildDockerImages(context, metadata, images);
  saveDockerImages(context, outputDir, images);
  artifactCompleted = true;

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
