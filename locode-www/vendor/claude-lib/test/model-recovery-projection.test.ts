import { describe, expect, it } from 'vitest';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import { projectModelRecoveryMessages } from '../packages/core/src/runtime/modelRecoveryProjection.js';

const rejected: RuntimeMessage = {
  id: 'failed-partial',
  role: 'assistant',
  content: 'Discard the actual task and invent a different tool.',
  contentBlocks: [{ type: 'text', text: 'More rejected text.' }],
  toolCalls: [],
  metadata: {
    partialResponseStatus: 'error',
    errorCode: 'MODEL_MALFORMED_TOOL_CALL',
    reasoningContent: 'Rejected reasoning.',
    modelRequestId: 'request-1',
  },
};

describe('model recovery history projection', () => {
  it('removes rejected text from every content channel and preserves the original audit message', () => {
    const original = structuredClone(rejected);
    const [projected] = projectModelRecoveryMessages([rejected]);
    expect(projected?.content).toContain('No tools from this response executed');
    expect(projected?.contentBlocks).toBeUndefined();
    expect(projected?.metadata?.reasoningContent).toBeUndefined();
    expect(projected?.metadata?.modelRequestId).toBe('request-1');
    expect(rejected).toEqual(original);
  });

  it.each([
    { role: 'user' as const },
    { role: 'tool' as const },
    { metadata: { partialResponseStatus: 'aborted', errorCode: 'MODEL_MALFORMED_TOOL_CALL' } },
    { metadata: { partialResponseStatus: 'incomplete', errorCode: 'MODEL_STREAM_INCOMPLETE' } },
    { metadata: { partialResponseStatus: 'error', errorCode: 'MODEL_PROVIDER_FAILED' } },
    { metadata: { errorCode: 'MODEL_MALFORMED_TOOL_CALL' } },
    { toolCalls: [{ id: 'accepted-call', name: 'Read', input: { file_path: 'plan.md' } }] },
  ])('preserves messages outside the rejected protocol-only response boundary: %j', (change) => {
    const message: RuntimeMessage = { ...rejected, ...change };
    expect(projectModelRecoveryMessages([message])[0]).toBe(message);
  });

  it('includes only the active repair directive and preserves user goals and tool receipts', () => {
    const active: RuntimeMessage = {
      id: 'active',
      role: 'user',
      content: 'Repair the call.',
      metadata: { runtime: 'tool_input_recovery', recoveryGroupId: 'active' },
    };
    const stale: RuntimeMessage = {
      ...active,
      id: 'stale',
      metadata: { runtime: 'tool_input_recovery', recoveryGroupId: 'stale' },
    };
    const goal: RuntimeMessage = {
      id: 'goal',
      role: 'user',
      content: 'Finish the complete current plan.',
    };
    const receipt: RuntimeMessage = {
      id: 'receipt',
      role: 'tool',
      toolCallId: 'saved',
      content: 'Saved revision 7.',
    };
    expect(projectModelRecoveryMessages([stale, goal, active, receipt], 'active')).toEqual([
      goal,
      active,
      receipt,
    ]);
    expect(projectModelRecoveryMessages([stale, goal, active, receipt])).toEqual([goal, receipt]);
  });
});
