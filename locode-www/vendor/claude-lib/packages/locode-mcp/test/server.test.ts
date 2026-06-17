import test from 'node:test';
import assert from 'node:assert/strict';
import { recordMcpToolListActivity } from '../src/server.js';

test('recordMcpToolListActivity records tool-list activity heartbeat', async () => {
  const calls: Array<{ source?: string; lastToolName?: string }> = [];
  const service = {
    recordMcpHeartbeat: async (input: { source?: string; lastToolName?: string }) => {
      calls.push(input);
    },
  };

  await recordMcpToolListActivity(service as never);

  assert.deepEqual(calls, [
    {
      source: 'stdio',
      lastToolName: 'mcp__locode_tools__list',
    },
  ]);
});
