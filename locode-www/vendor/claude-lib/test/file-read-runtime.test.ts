import { it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { verifyFileReadProjection } from './file-read-projection-scenario.js';
it('Max projects repeated file bodies while executing fresh reads and retaining the audit transcript', async () => {
  await verifyFileReadProjection((options) => new ClaudeCodeRuntime(options));
});
