import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  CLOUD_BUILD_TARGETS,
  CLOUD_PUBLISH_ENV,
  createCloudBuildEnv,
  createCloudBuildPnpmArgs,
} from './cloud-build-utils.mjs';
import { createCloudPublishState, runCloudPublishWorkflow } from './cloud-publish-workflow.mjs';

function createContext() {
  return {
    tagName: 'cloud-v1.2.4',
    releaseCommitMessage: 'chore: 发布 cloud-v1.2.4',
  };
}

function createRecordingOperations(events) {
  return {
    ensureCleanWorktree: () => events.push('ensure-clean'),
    ensureLocalTagMissing: () => events.push('ensure-local-tag-missing'),
    ensureOnlyAllowedDirtyPaths: () => events.push('ensure-release-files-only'),
    ensureRemoteTagMissing: () => events.push('ensure-remote-tag-missing'),
    log: (message) => events.push(`log:${message}`),
    printReleaseDryRun: () => events.push('dry-run'),
    runGit: (_prefix, args) => events.push(`git:${args.join(' ')}`),
    runPnpm: (_prefix, args) => events.push(`pnpm:${args.join(' ')}`),
    writeCloudReleaseFiles: () => events.push('write-release-files'),
  };
}

test('cloud build targets each deployment dependency closure exactly once', () => {
  assert.deepEqual(CLOUD_BUILD_TARGETS, [
    '@shenbi/applications',
    '@shenbi/preview',
    '@local/claude-code-agent-web-api',
  ]);

  assert.deepEqual(createCloudBuildPnpmArgs(), [
    '--filter',
    '@shenbi/applications...',
    '--filter',
    '@shenbi/preview...',
    '--filter',
    '@local/claude-code-agent-web-api...',
    'run',
    'build',
  ]);
});

test('standalone cloud builds use the release public paths and memory limit', () => {
  const env = createCloudBuildEnv({
    EXISTING: 'kept',
    NODE_OPTIONS: '--trace-warnings',
    VITE_PREVIEW_PUBLIC_BASE: '/wrong/',
  });

  assert.equal(env.EXISTING, 'kept');
  assert.match(env.NODE_OPTIONS, /--trace-warnings/);
  assert.match(env.NODE_OPTIONS, /--max-old-space-size=8192/);
  for (const [name, value] of Object.entries(CLOUD_PUBLISH_ENV)) {
    assert.equal(env[name], value);
  }
});

test('cloud publish checks skills, builds once, then runs upload-only commands', () => {
  const events = [];
  const state = createCloudPublishState();

  runCloudPublishWorkflow({
    prefix: 'publish:cloud',
    context: createContext(),
    options: { dryRun: false, noGitPush: false },
    buildEnv: { TEST_ENV: '1' },
    state,
    operations: createRecordingOperations(events),
  });

  assert.deepEqual(events.slice(0, 6), [
    'pnpm:run skills:check',
    'ensure-clean',
    'ensure-local-tag-missing',
    'ensure-remote-tag-missing',
    'write-release-files',
    'pnpm:run build:cloud',
  ]);
  assert.equal(events.filter((event) => event === 'pnpm:run build:cloud').length, 1);
  assert.deepEqual(
    events.filter((event) => event.startsWith('pnpm:run publish:')),
    ['pnpm:run publish:applications:upload', 'pnpm:run publish:preview:upload'],
  );
  assert.equal(
    events.some((event) => event.startsWith('pnpm:run publish:') && event.includes('build')),
    false,
  );
  assert.deepEqual(state, {
    versionWritten: true,
    releaseCommitCreated: true,
    tagCreated: true,
    publishCompleted: true,
  });
});

test('dry run performs the read-only skills check and no release mutation', () => {
  const events = [];
  const state = createCloudPublishState();

  runCloudPublishWorkflow({
    prefix: 'publish:cloud',
    context: createContext(),
    options: { dryRun: true, noGitPush: true },
    buildEnv: {},
    state,
    operations: createRecordingOperations(events),
  });

  assert.deepEqual(events, ['pnpm:run skills:check', 'dry-run']);
  assert.deepEqual(state, createCloudPublishState());
});

test('independent publish commands build dependency closures before upload-only steps', async () => {
  const packageJson = JSON.parse(
    await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  );

  assert.equal(
    packageJson.scripts['publish:applications'],
    'pnpm run build:applications && pnpm run publish:applications:upload',
  );
  assert.equal(
    packageJson.scripts['publish:preview'],
    'pnpm run build:preview && pnpm run publish:preview:upload',
  );
  assert.equal(
    packageJson.scripts['publish:agent-api'],
    'pnpm run build:agent-api && pnpm run publish:agent-api:upload',
  );
  assert.match(packageJson.scripts['build:agent-api'], /@local\/claude-code-agent-web-api\.\.\./);
});

test('packages in the cloud dependency closure only build themselves', async () => {
  const packagePaths = [
    '../packages/agent-runtime/package.json',
    '../packages/agent-pi/package.json',
    '../packages/editor-plugins/agent/package.json',
    '../vendor/claude-lib/packages/node/package.json',
    '../vendor/claude-lib/packages/web/package.json',
    '../vendor/claude-lib/packages/web-ui/package.json',
    '../vendor/claude-lib/packages/locode-bridge/package.json',
    '../vendor/claude-lib/apps/web-api/package.json',
  ];

  for (const packagePath of packagePaths) {
    const packageJson = JSON.parse(await readFile(new URL(packagePath, import.meta.url), 'utf8'));
    assert.doesNotMatch(
      packageJson.scripts.build,
      /pnpm\s+--filter/,
      `${packageJson.name} must leave dependency ordering to pnpm`,
    );
  }
});
