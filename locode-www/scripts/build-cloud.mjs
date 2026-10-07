#!/usr/bin/env node
/* global process */
import { createCloudBuildEnv, createCloudBuildPnpmArgs } from './cloud-build-utils.mjs';
import { runPnpm } from './cloud-release-utils.mjs';
import { readLocodeDevEnv } from './locode-dev-config.mjs';

runPnpm('build:cloud', createCloudBuildPnpmArgs(), 'build cloud dependency closure', {
  env: createCloudBuildEnv(readLocodeDevEnv()),
});
