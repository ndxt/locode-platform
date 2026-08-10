/* global process */
import { createNodeMaxOldSpaceEnv } from './cloud-release-utils.mjs';

export const CLOUD_PUBLISH_ENV = Object.freeze({
  VITE_PREVIEW_PUBLIC_BASE: '/locode/shenbi/',
  VITE_APPLICATIONS_PUBLIC_BASE: '/locode/v2/applications/',
  VITE_LOCODE_API_PREFIX: '/locode/v2/api',
  VITE_LOCODE_AGENT_PREFIX: '/locode/shenbi/api/agent',
  VITE_DOCUMENTS_URL: 'https://cloud.centit.com/locode/shenbi/documents/',
});

export const CLOUD_BUILD_TARGETS = Object.freeze([
  '@shenbi/applications',
  '@shenbi/preview',
  '@local/claude-code-agent-web-api',
]);

export function createCloudBuildEnv(env = process.env) {
  return createNodeMaxOldSpaceEnv({
    ...env,
    ...CLOUD_PUBLISH_ENV,
  });
}

export function createCloudBuildPnpmArgs(targets = CLOUD_BUILD_TARGETS) {
  const uniqueTargets = [...new Set(targets)];
  return [...uniqueTargets.flatMap((target) => ['--filter', `${target}...`]), 'run', 'build'];
}
