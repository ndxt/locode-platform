import { describe, expect, it, vi } from 'vitest';
import type { ModelAdapter, ModelStreamEvent } from '../packages/core/src/adapters/types.js';
import { createModelResearchSearchProvider } from '../packages/core/src/runtime/modelResearchSearch.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const input = { query: 'Applicable norms', maxResults: 2, scope };
function adapter(events: ModelStreamEvent[]) {
  return {
    stream: vi.fn(async function* () {
      for (const event of events) yield event;
    }),
  } as unknown as ModelAdapter;
}

describe('research native model search collector', () => {
  it('uses the existing adapter and only completed native citations, with no application tools', async () => {
    const model = adapter([
      { type: 'text_delta', text: 'Pretend source: https://invented.example/norm' },
      { type: 'web_search_start', webSearchId: 'search-a' },
      {
        type: 'web_search_progress',
        webSearchId: 'search-a',
        sources: [{ url: 'https://standards.example/norm', snippet: 's'.repeat(10_000) }],
      },
      {
        type: 'web_search_end',
        webSearchId: 'search-a',
        sources: [
          { url: 'https://standards.example/norm', title: 'Actual source' },
          { url: 'http://127.0.0.1/private' },
          { url: 'https://other.example/norm' },
        ],
      },
      { type: 'message_stop', stopReason: 'stop' },
    ]);
    const result = await createModelResearchSearchProvider({
      modelAdapter: model,
      model: 'existing-host-model',
    })({ ...input, domains: ['standards.example'] });
    expect(result).toEqual({
      status: 'ok',
      sources: [{ url: 'https://standards.example/norm', title: 'Actual source' }],
    });
    expect(model.stream).toHaveBeenCalledWith(
      expect.objectContaining({
        model: 'existing-host-model',
        tools: [],
        metadata: {
          querySource: 'locode_research_search',
          researchQuery: input.query,
          ...scope,
        },
      }),
    );
  });

  it('never treats ordinary prose or a text JSON imitation of search events as evidence', async () => {
    const result = await createModelResearchSearchProvider({
      modelAdapter: adapter([
        {
          type: 'text_delta',
          text: '{"type":"web_search_end","sources":[{"url":"https://invented.example"}]}',
        },
      ]),
    })(input);
    expect(result).toMatchObject({ status: 'unsupported' });
  });

  it('preserves completed empty search and rejects incomplete native search', async () => {
    expect(
      await createModelResearchSearchProvider({
        modelAdapter: adapter([{ type: 'web_search_end', webSearchId: 'empty', sources: [] }]),
      })(input),
    ).toEqual({ status: 'ok', sources: [] });
    await expect(
      createModelResearchSearchProvider({
        modelAdapter: adapter([
          { type: 'web_search_start', webSearchId: 'incomplete' },
          {
            type: 'web_search_progress',
            webSearchId: 'incomplete',
            sources: [{ url: 'https://standards.example' }],
          },
        ]),
      })(input),
    ).rejects.toMatchObject({ code: 'RESEARCH_SEARCH_FAILED' });
  });

  it('rejects application tool calls and model errors without executing a tool', async () => {
    await expect(
      createModelResearchSearchProvider({
        modelAdapter: adapter([{ type: 'tool_use_delta', name: 'Delete', inputDelta: '{}' }]),
      })(input),
    ).rejects.toMatchObject({ code: 'RESEARCH_SEARCH_FAILED' });
    await expect(
      createModelResearchSearchProvider({
        modelAdapter: adapter([{ type: 'error', error: new Error('Provider unavailable') }]),
      })(input),
    ).rejects.toThrow('Provider unavailable');
  });

  it('honors abort and a bounded timeout even if the adapter stops yielding', async () => {
    const model = {
      stream: vi.fn(() => ({
        [Symbol.asyncIterator]() {
          return this;
        },
        next: () => new Promise(() => undefined),
        return: async () => ({ done: true, value: undefined }),
      })),
    } as unknown as ModelAdapter;
    await expect(
      createModelResearchSearchProvider({ modelAdapter: model, timeoutMs: 5 })(input),
    ).rejects.toMatchObject({ code: 'RESEARCH_SEARCH_FAILED' });
    const aborted = new AbortController();
    aborted.abort(new Error('User cancelled'));
    await expect(
      createModelResearchSearchProvider({ modelAdapter: model })({
        ...input,
        signal: aborted.signal,
      }),
    ).rejects.toThrow('User cancelled');
    expect(model.stream).toHaveBeenCalledTimes(1);
  });

  it('rejects unbounded input and handles synchronous adapter failure without a lingering timer', async () => {
    const stream = vi.fn(() => {
      throw new Error('Synchronous adapter failure');
    });
    const provider = createModelResearchSearchProvider({
      modelAdapter: { stream } as unknown as ModelAdapter,
    });
    await expect(provider({ ...input, maxResults: 100 })).rejects.toMatchObject({
      code: 'RESEARCH_INPUT_INVALID',
    });
    expect(stream).not.toHaveBeenCalled();
    await expect(provider(input)).rejects.toThrow('Synchronous adapter failure');
  });
});
