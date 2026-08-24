import { describe, expect, it } from 'vitest';
import {
  addModelOutputToolCall,
  createAggregatedModelOutput,
  extractToolCalls,
  formatAggregatedModelOutput,
  malformedToolCallDetails,
  parseModelStream,
  parseNdjson,
  parseSse,
  summarizeChunk,
} from '../packages/core/src/adapters/modelStreamParser.js';
import { toolCallDiagnosticHash } from '../packages/core/src/adapters/modelErrors.js';

describe('model stream parser', () => {
  it('normalizes legacy function_call payloads', () => {
    expect(
      extractToolCalls({
        choices: [
          {
            delta: {
              function_call: {
                name: 'Read',
                arguments: '{"file_path":"a.txt"}',
              },
            },
          },
        ],
      }),
    ).toEqual([
      {
        index: 0,
        id: undefined,
        name: 'Read',
        inputDelta: '{"file_path":"a.txt"}',
        inputMode: 'append',
        source: 'delta',
      },
    ]);
  });

  it('summarizes usage-only chunks without content or tool calls', () => {
    const usage = { prompt_tokens: 3, completion_tokens: 0, total_tokens: 3 };

    expect(summarizeChunk({ choices: [], usage })).toMatchObject({
      finishReason: undefined,
      hasContent: false,
      contentLength: 0,
      hasReasoning: false,
      hasMessageToolCalls: false,
      hasLegacyFunctionCall: false,
      toolCallCount: 0,
      toolCallNames: [],
      usage,
    });
  });

  it('parses SSE frames and preserves multi-line data payloads', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode('event: message\ndata: {"a":1}\n'));
        controller.enqueue(encoder.encode('data: {"b":2}\n\n'));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    const payloads: string[] = [];
    for await (const payload of parseSse(body)) payloads.push(payload);

    expect(payloads).toEqual(['{"a":1}\n{"b":2}', '[DONE]']);
  });

  it('parses CRLF frames and flushes a final SSE frame without a blank line', async () => {
    const body = streamBytes(['event: message\r\ndata: {"a":1}\r\n\r\n', 'data: {"tail":true}']);

    const payloads: string[] = [];
    for await (const payload of parseSse(body)) payloads.push(payload);

    expect(payloads).toEqual(['{"a":1}', '{"tail":true}']);
  });

  it('parses explicit NDJSON with CRLF and a final unterminated line', async () => {
    const body = streamBytes(['{"a":1}\r\n', '{"b":2}']);
    const payloads: string[] = [];
    for await (const payload of parseNdjson(body)) payloads.push(payload);

    expect(payloads).toEqual(['{"a":1}', '{"b":2}']);
  });

  it('selects NDJSON from content type and rejects unknown stream formats', async () => {
    const payloads: string[] = [];
    for await (const payload of parseModelStream(streamBytes(['{"ok":true}\n']), {
      contentType: 'application/x-ndjson; charset=utf-8',
    })) {
      payloads.push(payload);
    }
    expect(payloads).toEqual(['{"ok":true}']);

    const drain = async () => {
      for await (const payload of parseModelStream(streamBytes(['ignored']), {
        contentType: 'application/octet-stream',
      })) {
        void payload;
      }
    };
    await expect(drain()).rejects.toMatchObject({ code: 'UNSUPPORTED_STREAM_FORMAT' });
  });

  it('rejects a truncated UTF-8 code point at EOF', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([0x64, 0x61, 0x74, 0x61, 0x3a, 0x20, 0xe4, 0xb8]));
        controller.close();
      },
    });
    const drain = async () => {
      for await (const payload of parseSse(body)) {
        void payload;
      }
    };
    await expect(drain()).rejects.toMatchObject({ code: 'MODEL_STREAM_PARSE_ERROR' });
  });

  it('formats aggregated tool-call arguments for debug output', () => {
    const output = createAggregatedModelOutput('request_1');
    output.toolCalls.add({
      index: 0,
      id: 'call_1',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'message',
    });

    expect(formatAggregatedModelOutput(output)).toMatchObject({
      requestId: 'request_1',
      toolCalls: [
        {
          id: 'call_1',
          name: 'Read',
          parsedArguments: { file_path: 'a.txt' },
        },
      ],
    });
  });

  it('treats delta input as append and message/root input as snapshots', () => {
    const output = createAggregatedModelOutput('request_snapshot');
    const chunks = extractToolCalls({
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_snapshot',
                function: { name: 'Read', arguments: '{"file_' },
              },
            ],
          },
          message: {
            tool_calls: [
              {
                index: 0,
                id: 'call_snapshot',
                function: { name: 'Read', arguments: '{"file_path":"a.txt"}' },
              },
            ],
          },
        },
      ],
      tool_calls: [
        {
          index: 0,
          id: 'call_snapshot',
          function: { name: 'Read', arguments: '{"file_path":"a.txt"}' },
        },
      ],
    });
    for (const chunk of chunks) addModelOutputToolCall(output, chunk);

    expect(output.toolCalls.values()).toHaveLength(1);
    expect(output.toolCalls.values()[0]).toMatchObject({
      id: 'call_snapshot',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      deltaCount: 1,
      snapshotCount: 2,
      duplicateCount: 1,
      sourceCounts: { delta: 1, message: 1, root: 1 },
    });
    expect(malformedToolCallDetails(output)).toBeUndefined();
  });

  it('rejects unidentifiable repeated fragments instead of merging them at index zero', () => {
    const output = createAggregatedModelOutput('request_anonymous');
    output.toolCalls.add({
      name: 'Read',
      inputText: '{"file_path":',
      inputMode: 'append',
      source: 'delta',
    });
    output.toolCalls.add({
      inputText: '"secret.txt"}',
      inputMode: 'append',
      source: 'delta',
    });

    expect(output.toolCalls.values()).toHaveLength(2);
    const details = malformedToolCallDetails(output);
    expect(details).toMatchObject({
      conflictType: 'tool_call_identity_missing',
      argumentHash: toolCallDiagnosticHash('"secret.txt"}'),
      outputLimit: false,
    });
    expect(details).not.toHaveProperty('toolCallId');
    expect(JSON.stringify(details)).not.toContain('secret.txt');
    expect(() => output.toolCalls.assertConsistent()).toThrowError(
      expect.objectContaining({ code: 'MODEL_TOOL_CALL_ASSEMBLY_CONFLICT' }),
    );
  });

  it('deduplicates an exact anonymous snapshot when the terminal adds call identity', () => {
    const output = createAggregatedModelOutput('request_anonymous_snapshot_bridge');
    output.toolCalls.add({
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'message',
    });
    output.toolCalls.add({
      index: 0,
      id: 'call_identified_at_terminal',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'root',
    });

    expect(() => output.toolCalls.assertConsistent()).not.toThrow();
    expect(output.toolCalls.values()).toHaveLength(1);
    expect(output.toolCalls.values()[0]).toMatchObject({
      index: 0,
      id: 'call_identified_at_terminal',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      snapshotCount: 2,
      duplicateCount: 1,
    });
  });

  it('rejects an anonymous call followed by a different identified call', () => {
    const output = createAggregatedModelOutput('request_ambiguous_identity_bridge');
    output.toolCalls.add({
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'message',
    });
    output.toolCalls.add({
      index: 0,
      id: 'call_different_at_terminal',
      name: 'Read',
      inputText: '{"file_path":"b.txt"}',
      inputMode: 'snapshot',
      source: 'root',
    });

    expect(() => output.toolCalls.assertConsistent()).toThrowError(
      expect.objectContaining({ code: 'MODEL_TOOL_CALL_ASSEMBLY_CONFLICT' }),
    );
    expect(malformedToolCallDetails(output)).toMatchObject({
      conflictType: 'tool_call_identity_missing',
    });
  });

  it('uses call id as the canonical identity and stream index as an alias', () => {
    const output = createAggregatedModelOutput('request_identity_bridge');
    output.toolCalls.add({
      index: 0,
      name: 'Read',
      inputText: '{"file_',
      inputMode: 'append',
      source: 'delta',
    });
    output.toolCalls.add({
      id: 'call_bridge',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'message',
    });
    output.toolCalls.add({
      index: 0,
      id: 'call_bridge',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
      inputMode: 'snapshot',
      source: 'root',
    });

    expect(output.toolCalls.values()).toHaveLength(1);
    expect(output.toolCalls.values()[0]).toMatchObject({
      index: 0,
      id: 'call_bridge',
      name: 'Read',
      inputText: '{"file_path":"a.txt"}',
    });
    expect(malformedToolCallDetails(output)).toBeUndefined();
  });
});

function streamBytes(chunks: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}
