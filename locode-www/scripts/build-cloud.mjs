#!/usr/bin/env node
/* global process */
import { createCloudBuildEnv, createCloudBuildPnpmArgs } from './cloud-build-utils.mjs';
import { runPnpm } from './cloud-release-utils.mjs';

runPnpm('build:cloud', createCloudBuildPnpmArgs(), 'build cloud dependency closure', {
  env: createCloudBuildEnv(process.env),
});
