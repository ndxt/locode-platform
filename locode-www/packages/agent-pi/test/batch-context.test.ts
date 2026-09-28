import test from 'node:test';
import { createPiAgentRuntime } from '../src/index.ts';
import { verifyBatchContextRequests } from '../../../vendor/claude-lib/test/batch-context-scenario.ts';

test('Pi sends only summaries until explicitly inspecting one full checkpoint', async () => {
  await verifyBatchContextRequests(createPiAgentRuntime);
});
