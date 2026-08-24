import assert from 'node:assert/strict';
import test from 'node:test';
import type { ModelStreamEvent } from '@shenbi/agent-runtime';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  StructuredModelError,
  ToolInputAdmissionError,
} from '@local/claude-code-agent-runtime/browser';
import {
  browserStreamEvents,
  ScriptedBrowserModel,
} from '../../../vendor/claude-lib/test/browserHarness.ts';
import {
  PiToolStreamError,
  streamAssistantTurn,
  type PiAssistantTurn,
} from '../src/upstream/agentHarness.ts';

test('OpenAI-compatible split tool chunks produce one complete tool call', async () => {
  const turn = await completeTurn([
    { type: 'message_start', messageId: 'split-glob' },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'glob-page-files',
      name: 'Glob',
    },
    { type: 'tool_use_delta', index: 0, inputDelta: '{"pattern":' },
    { type: 'tool_use_delta', index: 0, inputDelta: '"**/*.page' },
    { type: 'tool_use_delta', index: 0, inputDelta: '.json"}' },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);

  assert.deepEqual(turn.toolCalls, [
    {
      id: 'glob-page-files',
      name: 'Glob',
      input: { pattern: '**/*.page.json' },
    },
  ]);
});

test('interleaved parallel tool chunks remain isolated by stream index', async () => {
  const turn = await completeTurn([
    { type: 'message_start', messageId: 'parallel-tools' },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'glob-pages',
      name: 'Glob',
    },
    {
      type: 'tool_use_delta',
      index: 1,
      toolUseId: 'glob-gateways',
      name: 'Glob',
    },
    { type: 'tool_use_delta', index: 0, inputDelta: '{"pattern":"**/*.page' },
    { type: 'tool_use_delta', index: 1, inputDelta: '{"pattern":"**/*.gateway' },
    { type: 'tool_use_delta', index: 0, inputDelta: '.json"}' },
    { type: 'tool_use_delta', index: 1, inputDelta: '.json"}' },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);

  assert.deepEqual(turn.toolCalls, [
    {
      id: 'glob-pages',
      name: 'Glob',
      input: { pattern: '**/*.page.json' },
    },
    {
      id: 'glob-gateways',
      name: 'Glob',
      input: { pattern: '**/*.gateway.json' },
    },
  ]);
});

test('id-only tool chunks remain compatible when no stream index is provided', async () => {
  const turn = await completeTurn([
    { type: 'message_start', messageId: 'id-only' },
    {
      type: 'tool_use_delta',
      toolUseId: 'glob-id-only',
      name: 'Glob',
    },
    {
      type: 'tool_use_delta',
      toolUseId: 'glob-id-only',
      inputDelta: '{"pattern":"**/*.page.json"}',
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);

  assert.deepEqual(turn.toolCalls, [
    {
      id: 'glob-id-only',
      name: 'Glob',
      input: { pattern: '**/*.page.json' },
    },
  ]);
});

test('missing names and conflicting assembled identities fail with stable codes', async () => {
  await assert.rejects(
    completeTurn([
      { type: 'message_start', messageId: 'missing-name' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'missing-name-call',
        inputDelta: '{"pattern":"**/*.page.json"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
    isPiToolStreamError('PI_MALFORMED_TOOL_CALL'),
  );

  await assert.rejects(
    completeTurn([
      { type: 'message_start', messageId: 'conflicting-name' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'conflicting-name-call',
        name: 'Glob',
      },
      { type: 'tool_use_delta', index: 0, name: 'Read' },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
    isStructuredModelError(MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE),
  );
});

test('malformed JSON input is rejected without creating _raw', async () => {
  const malformedEvents: ModelStreamEvent[] = [
    { type: 'message_start', messageId: 'malformed-input' },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'malformed-input-call',
      name: 'Glob',
    },
    { type: 'tool_use_delta', index: 0, inputDelta: '{"pattern":' },
  ];

  await assert.rejects(
    completeTurn([...malformedEvents, { type: 'message_stop', stopReason: 'tool_calls' }]),
    isToolInputAdmissionError(MODEL_MALFORMED_TOOL_CALL_CODE),
  );
});

for (const stopReason of ['length', 'max_tokens', 'max_output_tokens'] as const) {
  test(`output limit ${stopReason} bypasses partial tool JSON parsing and execution`, async () => {
    const turn = await completeTurn([
      { type: 'message_start', messageId: `truncated-${stopReason}` },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: `truncated-${stopReason}-call`,
        name: 'Glob',
        inputDelta: '{"pattern":',
      },
      { type: 'message_stop', stopReason },
    ]);
    assert.equal(turn.stopReason, stopReason);
    assert.deepEqual(turn.toolCalls, []);
  });
}

test('delta fragments plus a terminal snapshot execute as one logical call', async () => {
  const turn = await completeTurn([
    { type: 'message_start', messageId: 'delta-snapshot' },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'delta-snapshot-call',
      name: 'Glob',
      inputDelta: '{"pattern":',
      inputMode: 'append',
      source: 'delta',
    },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'delta-snapshot-call',
      name: 'Glob',
      inputDelta: '{"pattern":"**/*.page.json"}',
      inputMode: 'snapshot',
      source: 'message',
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);
  assert.deepEqual(turn.toolCalls, [
    {
      id: 'delta-snapshot-call',
      name: 'Glob',
      input: { pattern: '**/*.page.json' },
    },
  ]);
});

test('an exact anonymous snapshot plus terminal identity produces one Pi tool call', async () => {
  const turn = await completeTurn([
    { type: 'message_start', messageId: 'anonymous-terminal-identity' },
    {
      type: 'tool_use_delta',
      name: 'Glob',
      inputDelta: '{"pattern":"**/*.page.json"}',
      inputMode: 'snapshot',
      source: 'message',
    },
    {
      type: 'tool_use_delta',
      index: 0,
      toolUseId: 'terminal-identified-call',
      name: 'Glob',
      inputDelta: '{"pattern":"**/*.page.json"}',
      inputMode: 'snapshot',
      source: 'root',
    },
    { type: 'message_stop', stopReason: 'tool_calls' },
  ]);

  assert.deepEqual(turn.toolCalls, [
    {
      id: 'terminal-identified-call',
      name: 'Glob',
      input: { pattern: '**/*.page.json' },
    },
  ]);
});

test('two fragments without call id or stream index fail instead of merging at index zero', async () => {
  await assert.rejects(
    completeTurn([
      { type: 'message_start', messageId: 'anonymous-fragments' },
      {
        type: 'tool_use_delta',
        name: 'Glob',
        inputDelta: '{"pattern":',
      },
      {
        type: 'tool_use_delta',
        name: 'Glob',
        inputDelta: '"**/*.page.json"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ]),
    isStructuredModelError(MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE),
  );
});

async function completeTurn(events: ModelStreamEvent[]): Promise<PiAssistantTurn> {
  const model = new ScriptedBrowserModel(async () => browserStreamEvents(events));
  const stream = streamAssistantTurn(model, {
    system: 'Test Pi tool stream aggregation.',
    messages: [],
    tools: [],
    signal: new AbortController().signal,
  });
  while (true) {
    const step = await stream.next();
    if (step.done) return step.value;
  }
}

function isPiToolStreamError(code: PiToolStreamError['code']): (error: unknown) => boolean {
  return (error) =>
    error instanceof PiToolStreamError && error.code === code && error.diagnostics.inputLength >= 0;
}

function isToolInputAdmissionError(code: string): (error: unknown) => boolean {
  return (error) => error instanceof ToolInputAdmissionError && error.code === code;
}

function isStructuredModelError(code: string): (error: unknown) => boolean {
  return (error) => error instanceof StructuredModelError && error.code === code;
}
