import { it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { recoveryCases } from './recovery-matrix-scenario.js';
for (const [name, verify] of Object.entries(recoveryCases)) {
  it(`Max ${name}`, () => verify((options) => new ClaudeCodeRuntime(options)));
}
