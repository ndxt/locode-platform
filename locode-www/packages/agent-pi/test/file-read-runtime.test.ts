import test from 'node:test';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyFileReadProjection } from '../../../vendor/claude-lib/test/file-read-projection-scenario.ts';
test('Pi projects repeated file bodies while executing fresh reads and retaining the audit transcript', async () => {
  await verifyFileReadProjection((options) => createPiAgentRuntime(options));
});
