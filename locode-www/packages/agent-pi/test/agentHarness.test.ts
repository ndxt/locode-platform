import assert from 'node:assert/strict';
import test from 'node:test';
import type { ModelStreamEvent } from '@shenbi/agent-runtime';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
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

test('missing and conflicting tool names fail with a stable malformed-call code', async () => {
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
    isPiToolStreamError('PI_MALFORMED_TOOL_CALL'),
  );
});

test('malformed JSON input is rejected without creating _raw, including truncated responses', async () => {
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

  await assert.rejects(
    completeTurn([...malformedEvents, { type: 'message_stop', stopReason: 'length' }]),
    isToolInputAdmissionError(MODEL_MALFORMED_TOOL_CALL_CODE),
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
