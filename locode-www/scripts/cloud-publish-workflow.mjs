import {
  changelogCwdPath,
  changelogGitPath,
  packageJsonCwdPath,
  packageJsonGitPath,
} from './cloud-release-utils.mjs';

export const CLOUD_PUBLISH_COMMANDS = Object.freeze({
  checkSkills: Object.freeze(['run', 'skills:check']),
  build: Object.freeze(['run', 'build:cloud']),
  uploadApplications: Object.freeze(['run', 'publish:applications:upload']),
  uploadPreview: Object.freeze(['run', 'publish:preview:upload']),
});

export function createCloudPublishState() {
  return {
    versionWritten: false,
    releaseCommitCreated: false,
    tagCreated: false,
    publishCompleted: false,
  };
}

export function runCloudPublishWorkflow({ prefix, context, options, buildEnv, state, operations }) {
  operations.runPnpm(prefix, CLOUD_PUBLISH_COMMANDS.checkSkills, 'pnpm skills:check');

  if (options.dryRun) {
    operations.printReleaseDryRun(prefix, context);
    return;
  }

  operations.ensureCleanWorktree(prefix, 'publishing cloud');
  operations.ensureLocalTagMissing(context.tagName);
  operations.ensureRemoteTagMissing(context.tagName);

  // Mark the release as needing rollback before the first write so a partial
  // metadata write cannot leave the worktree dirty.
  state.versionWritten = true;
  operations.writeCloudReleaseFiles(context);

  operations.runPnpm(prefix, CLOUD_PUBLISH_COMMANDS.build, 'pnpm build:cloud', {
    env: buildEnv,
  });
  operations.ensureOnlyAllowedDirtyPaths(prefix, 'creating the cloud release commit', [
    packageJsonGitPath,
    changelogGitPath,
  ]);

  operations.runGit(
    prefix,
    ['add', packageJsonCwdPath, changelogCwdPath],
    'git add release metadata',
  );
  operations.runGit(
    prefix,
    ['commit', '-m', context.releaseCommitMessage],
    `git commit ${context.releaseCommitMessage}`,
  );
  state.releaseCommitCreated = true;

  operations.runGit(
    prefix,
    ['tag', '-a', context.tagName, '-m', context.tagName],
    `git tag -a ${context.tagName}`,
  );
  state.tagCreated = true;

  operations.runPnpm(
    prefix,
    CLOUD_PUBLISH_COMMANDS.uploadApplications,
    'pnpm publish:applications:upload',
    { env: buildEnv },
  );
  operations.runPnpm(prefix, CLOUD_PUBLISH_COMMANDS.uploadPreview, 'pnpm publish:preview:upload', {
    env: buildEnv,
  });
  state.publishCompleted = true;

  if (options.noGitPush) {
    operations.log(`[${prefix}] Skipping git push because --no-git-push was provided.`);
  } else {
    operations.runGit(prefix, ['push', 'origin', 'HEAD'], 'git push origin HEAD');
    operations.runGit(
      prefix,
      ['push', 'origin', context.tagName],
      `git push origin ${context.tagName}`,
    );
  }

  operations.log(`[${prefix}] Published cloud build and prepared ${context.tagName}.`);
}
