import test from 'node:test';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyBatchBoundary } from '../../../vendor/claude-lib/test/batch-boundary-scenario.ts';

test('Pi honors a checkpoint across queued tools and runtime reconstruction, retaining all denominators', async () => {
  await verifyBatchBoundary((options) => createPiAgentRuntime(options));
});
