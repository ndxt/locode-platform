#!/usr/bin/env node
/* global console, process */
import {
  changelogCwdPath,
  changelogGitPath,
  createNodeMaxOldSpaceEnv,
  createCloudReleaseContext,
  ensureCleanWorktree,
  ensureLocalTagMissing,
  ensureOnlyAllowedDirtyPaths,
  ensureRemoteTagMissing,
  fail,
  packageJsonCwdPath,
  packageJsonGitPath,
  parseCloudReleaseArgs,
  printReleaseDryRun,
  readReleaseNotes,
  rollbackRelease,
  runGit,
  runPnpm,
  writeCloudReleaseFiles,
} from './cloud-release-utils.mjs';

const prefix = 'publish:cloud';
const CLOUD_PUBLISH_ENV = {
  VITE_PREVIEW_PUBLIC_BASE: '/locode/shenbi/',
  VITE_APPLICATIONS_PUBLIC_BASE: '/locode/v2/applications/',
  VITE_LOCODE_API_PREFIX: '/locode/v2/api',
  VITE_LOCODE_AGENT_PREFIX: '/locode/shenbi/api/agent',
  VITE_DOCUMENTS_URL: 'https://cloud.centit.com/locode/shenbi/documents/',
};
const buildEnv = createNodeMaxOldSpaceEnv({
  ...process.env,
  ...CLOUD_PUBLISH_ENV,
});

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

let versionWritten = false;
let releaseCommitCreated = false;
let tagCreated = false;
let publishCompleted = false;

console.log(
  `[${prefix}] Preparing ${context.tagName} (${context.version} -> ${context.nextVersion})`,
);

if (options.dryRun) {
  printReleaseDryRun(prefix, context);
  process.exit(0);
}

try {
  ensureCleanWorktree(prefix, 'publishing cloud');
  ensureLocalTagMissing(context.tagName);
  ensureRemoteTagMissing(context.tagName);

  writeCloudReleaseFiles(context);
  versionWritten = true;

  runPnpm(prefix, ['run', 'build'], 'pnpm build', { env: buildEnv });
  ensureOnlyAllowedDirtyPaths(prefix, 'creating the cloud release commit', [
    packageJsonGitPath,
    changelogGitPath,
  ]);

  runGit(prefix, ['add', packageJsonCwdPath, changelogCwdPath], `git add release metadata`);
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

  runPnpm(prefix, ['run', 'publish:applications'], 'pnpm publish:applications', { env: buildEnv });
  runPnpm(prefix, ['run', 'publish:preview'], 'pnpm publish:preview', { env: buildEnv });
  publishCompleted = true;

  if (options.noGitPush) {
    console.log(`[${prefix}] Skipping git push because --no-git-push was provided.`);
  } else {
    runGit(prefix, ['push', 'origin', 'HEAD'], 'git push origin HEAD');
    runGit(prefix, ['push', 'origin', context.tagName], `git push origin ${context.tagName}`);
  }

  console.log(`[${prefix}] Published cloud build and prepared ${context.tagName}.`);
} catch (error) {
  console.error(`[${prefix}] ${error.message}`);
  if (publishCompleted) {
    console.error(
      `[${prefix}] Publish completed. Keeping local release commit and tag ${context.tagName}; push them manually after fixing the error.`,
    );
  } else if (releaseCommitCreated || tagCreated) {
    console.error(`[${prefix}] Publish did not complete. Rolling back local release commit/tag.`);
    rollbackRelease({ context, tagCreated });
  } else if (versionWritten) {
    console.error(`[${prefix}] Build did not complete. Rolling back local version changes.`);
    rollbackRelease({ context, tagCreated });
  }
  process.exit(1);
}
