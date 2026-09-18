import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PiAgentHarness } from '../src/upstream/agentHarness.js';
import type { ModelAdapter } from '@shenbi/agent-runtime';

test('new transcript messages retain their timestamps across persistence and restoration', () => {
  const adapter = {} as ModelAdapter;
  const harness = new PiAgentHarness(adapter, [{ id: 'legacy', role: 'user', content: 'old' }]);
  harness.appendMessages([{ id: 'new', role: 'user', content: 'hello' }]);
  const messages = harness.getMessages();
  assert.equal(messages[0]?.createdAt, undefined);
  assert.ok(messages[1]?.createdAt);
  const restored = new PiAgentHarness(adapter, JSON.parse(JSON.stringify(messages)));
  assert.equal(restored.getMessages()[1]?.createdAt, messages[1]?.createdAt);
  harness.appendMessages([
    { id: 'known', role: 'assistant', content: 'reply', createdAt: 1700000000000 },
  ]);
  assert.equal(harness.getMessages()[2]?.createdAt, 1700000000000);
});
