import test from 'node:test';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyContinuousToolLoop } from '../../../vendor/claude-lib/test/continuous-tool-loop-scenario.ts';

for (const mode of [
  'alternating',
  'research',
  'unknown-write',
  'queued-input',
  'artifact-churn',
  'artifact-content-change',
  'file-problems-churn',
  'file-problems-change',
] as const)
  test(`Mini continuous loop: ${mode}`, async () =>
    verifyContinuousToolLoop(createPiAgentRuntime, mode));
