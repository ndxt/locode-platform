import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLAUDE_AGENT_DESCRIPTOR,
  CLAUDE_AGENT_REGISTRATION,
  DEFAULT_AGENT_ENGINE_ID,
  PI_AGENT_DESCRIPTOR,
  descriptorForAgentEngine,
  isAgentEngineId,
} from '../src/index.js';

test('publishes stable Claude and Pi engine descriptors', () => {
  assert.equal(DEFAULT_AGENT_ENGINE_ID, 'claude');
  assert.equal(CLAUDE_AGENT_DESCRIPTOR.capabilities.mcp, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.mcp, false);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.skills, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.forkSkills, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.subagents, false);
  assert.equal(descriptorForAgentEngine('pi'), PI_AGENT_DESCRIPTOR);
  assert.equal(isAgentEngineId('claude'), true);
  assert.equal(isAgentEngineId('other'), false);
});

test('loads the Claude factory through the engine registration boundary', async () => {
  const factory = await CLAUDE_AGENT_REGISTRATION.loadFactory();
  assert.equal(factory.descriptor, CLAUDE_AGENT_DESCRIPTOR);
  assert.equal(typeof factory.createRuntime, 'function');
});
