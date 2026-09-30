import { it } from 'vitest';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { verifyBatchBoundary } from './batch-boundary-scenario.js';

it('Max honors a checkpoint across queued tools and runtime reconstruction, retaining all denominators', async () => {
  await verifyBatchBoundary((options) => new ClaudeCodeRuntime(options));
});
