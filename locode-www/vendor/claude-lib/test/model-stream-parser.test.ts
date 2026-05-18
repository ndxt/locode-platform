import { describe, expect, it } from 'vitest'
import {
  createAggregatedModelOutput,
  extractToolCalls,
  formatAggregatedModelOutput,
  parseSse,
  summarizeChunk,
} from '../packages/core/src/adapters/modelStreamParser.js'

describe('model stream parser', () => {
  it('normalizes legacy function_call payloads', () => {
    expect(extractToolCalls({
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
    })).toEqual([
      {
        index: 0,
        id: undefined,
        name: 'Read',
        inputDelta: '{"file_path":"a.txt"}',
      },
    ])
  })

  it('summarizes usage-only chunks without content or tool calls', () => {
    const usage = { prompt_tokens: 3, completion_tokens: 0, total_tokens: 3 }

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
    })
  })

  it('parses SSE frames and preserves multi-line data payloads', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder()
        controller.enqueue(encoder.encode('event: message\ndata: {"a":1}\n'))
        controller.enqueue(encoder.encode('data: {"b":2}\n\n'))
        controller.enqueue(encoder.encode('data: [DONE]\n\n'))
        controller.close()
      },
    })

    const payloads: string[] = []
    for await (const payload of parseSse(body)) payloads.push(payload)

    expect(payloads).toEqual(['{"a":1}\n{"b":2}', '[DONE]'])
  })

  it('formats aggregated tool-call arguments for debug output', () => {
    const output = createAggregatedModelOutput('request_1')
    output.toolCalls.set('index:0', {
      index: 0,
      id: 'call_1',
      name: 'Read',
      arguments: '{"file_path":"a.txt"}',
    })

    expect(formatAggregatedModelOutput(output)).toMatchObject({
      requestId: 'request_1',
      toolCalls: [
        {
          id: 'call_1',
          name: 'Read',
          parsedArguments: { file_path: 'a.txt' },
        },
      ],
    })
  })
})
