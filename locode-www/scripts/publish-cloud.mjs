#!/usr/bin/env node
/* global console, process */
import {
  createCloudReleaseContext,
  ensureCleanWorktree,
  ensureLocalTagMissing,
  ensureOnlyAllowedDirtyPaths,
  ensureRemoteTagMissing,
  fail,
  getWorktreeChanges,
  parseCloudReleaseArgs,
  printReleaseDryRun,
  readReleaseNotes,
  repoRootGitPath,
  rollbackRelease,
  runGit,
  runPnpm,
  writeCloudReleaseFiles,
} from './cloud-release-utils.mjs';
import { createCloudBuildEnv } from './cloud-build-utils.mjs';
import { createCloudPublishState, runCloudPublishWorkflow } from './cloud-publish-workflow.mjs';
import { readLocodeDevEnv } from './locode-dev-config.mjs';

const prefix = 'publish:cloud';
const buildEnv = createCloudBuildEnv(readLocodeDevEnv());

let options;
let context;

try {
  options = parseCloudReleaseArgs(process.argv.slice(2));
  context = createCloudReleaseContext({
    prefix,
    notes: readReleaseNotes(options),
  });
} catch (error) {
  fail(prefix, error.message, error);
}

const state = createCloudPublishState();

function rollbackCurrentRelease() {
  let untrackedPaths = [];
  try {
    const releaseRootPrefix = repoRootGitPath ? `${repoRootGitPath}/` : undefined;
    untrackedPaths = getWorktreeChanges().untracked.filter(
      (filePath) => !releaseRootPrefix || filePath.startsWith(releaseRootPrefix),
    );
  } catch (error) {
    console.error(
      `[${prefix}] Unable to inspect release-created untracked files: ${error.message}`,
    );
  }
  let rollbackResult;
  try {
    rollbackResult = rollbackRelease({
      context,
      tagCreated: state.tagCreated,
      untrackedPaths,
    });
  } catch (error) {
    if (error.recoveryDirectory) {
      console.error(
        `[${prefix}] Partial untracked-file recovery is available at ${error.recoveryDirectory}.`,
      );
    }
    throw error;
  }
  if (rollbackResult.recoveryDirectory) {
    console.error(
      `[${prefix}] Preserved ${rollbackResult.recoveredPaths.length} untracked file(s) at ${rollbackResult.recoveryDirectory}. Move them back manually if they were user-created.`,
    );
  }
}

console.log(
  `[${prefix}] Preparing ${context.tagName} (${context.version} -> ${context.nextVersion})`,
);

try {
  runCloudPublishWorkflow({
    prefix,
    context,
    options,
    buildEnv,
    state,
    operations: {
      ensureCleanWorktree,
      ensureLocalTagMissing,
      ensureOnlyAllowedDirtyPaths,
      ensureRemoteTagMissing,
      log: console.log,
      printReleaseDryRun,
      runGit,
      runPnpm,
      writeCloudReleaseFiles,
    },
  });
} catch (error) {
  console.error(`[${prefix}] ${error.message}`);
  if (state.publishCompleted) {
    console.error(
      `[${prefix}] Publish completed. Keeping local release commit and tag ${context.tagName}; push them manually after fixing the error.`,
    );
  } else if (state.releaseCommitCreated || state.tagCreated) {
    console.error(`[${prefix}] Publish did not complete. Rolling back local release commit/tag.`);
    rollbackCurrentRelease();
  } else if (state.versionWritten) {
    console.error(`[${prefix}] Build did not complete. Rolling back local version changes.`);
    rollbackCurrentRelease();
  }
  process.exit(1);
}
