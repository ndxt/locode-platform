import test from 'node:test';
import { createPiAgentRuntime } from '../src/index.ts';
import { recoveryCases } from '../../../vendor/claude-lib/test/recovery-matrix-scenario.ts';
for (const [name, verify] of Object.entries(recoveryCases)) {
  test(`Pi ${name}`, () => verify((options) => createPiAgentRuntime(options)));
}
