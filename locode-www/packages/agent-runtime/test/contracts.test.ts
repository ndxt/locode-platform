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
import { createBuiltInAgentDefinitions } from '@local/claude-code-agent-runtime/browser';

test('publishes stable Claude and Pi engine descriptors', () => {
  assert.equal(DEFAULT_AGENT_ENGINE_ID, 'claude');
  assert.equal(CLAUDE_AGENT_DESCRIPTOR.label, 'ShenBi Max');
  assert.equal(PI_AGENT_DESCRIPTOR.label, 'ShenBi Mini');
  assert.equal(CLAUDE_AGENT_DESCRIPTOR.capabilities.mcp, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.mcp, false);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.skills, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.forkSkills, true);
  assert.equal(PI_AGENT_DESCRIPTOR.capabilities.subagents, true);
  assert.equal(descriptorForAgentEngine('pi'), PI_AGENT_DESCRIPTOR);
  assert.equal(isAgentEngineId('claude'), true);
  assert.equal(isAgentEngineId('other'), false);
});

test('loads the Claude factory through the engine registration boundary', async () => {
  const factory = await CLAUDE_AGENT_REGISTRATION.loadFactory();
  assert.equal(factory.descriptor, CLAUDE_AGENT_DESCRIPTOR);
  assert.equal(typeof factory.createRuntime, 'function');
});

test('built-in test agent does not claim execution without an exposed test tool', () => {
  const definition = createBuiltInAgentDefinitions().find((agent) => agent.name === 'test');
  assert.match(definition?.description ?? '', /Inspects focused tests/);
  assert.match(definition?.prompt ?? '', /never claim a command ran/);
  assert.match(definition?.prompt ?? '', /only when an actual read-only test tool is exposed/);
});
