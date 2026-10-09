import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnthropicCompatibleModelAdapter } from '../packages/core/src/adapters/anthropicModel.js';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';

function project(messages: RuntimeMessage[]) {
  const adapter = createAnthropicCompatibleModelAdapter({ model: 'projection-test' });
  return adapter.contextProjection!({ system: 'Original goal', messages, tools: [] });
}

function call(id: string, name = 'Read') {
  return { id, name, input: { file_path: `private-${id}` } };
}

function result(id: string, content = `observed-${id}`): RuntimeMessage {
  return { id: `result-${id}`, role: 'tool', toolCallId: id, name: 'Read', content };
}

const unknownText =
  'Historical tool-call group has no complete contiguous observed result set. ' +
  'Outcome unknown/unobserved; do not replay these calls. ';

function unknownCalls(calls: ReturnType<typeof call>[]) {
  return unknownText + JSON.stringify(calls.map(({ id, name }) => ({ id, name })));
}

describe('Anthropic historical tool-call projection', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(['I intended to inspect.', ''])(
    'retains an unresolved group as unknown without inventing a result: %j',
    (content) => {
      const calls = [call('missing')];
      const messages: RuntimeMessage[] = [
        { id: 'orphan', role: 'assistant', content, toolCalls: calls },
      ];
      const original = structuredClone(messages);
      const projection = project(messages);

      expect(projection.messages).toEqual([
        {
          role: 'assistant',
          content: [
            ...(content ? [{ type: 'text', text: content }] : []),
            { type: 'text', text: unknownCalls(calls) },
          ],
        },
      ]);
      expect(JSON.stringify(projection.messages)).not.toContain('private-missing');
      expect(projection.messageSources).toEqual([{ source: 'history' }]);
      expect(messages).toEqual(original);
    },
  );

  it.each([
    { id: 'user', role: 'user' as const, content: 'Keep the original task.' },
    {
      id: 'skill',
      role: 'user' as const,
      content: 'Actual Skill body.',
      metadata: { runtime: 'skill', skill: 'locode' },
    },
  ])('does not reorder late results across a user or Skill boundary: $id', (boundary) => {
    const calls = [call('late')];
    const messages: RuntimeMessage[] = [
      { id: 'assistant', role: 'assistant', content: '', toolCalls: calls },
      boundary,
      result('late'),
    ];
    const original = structuredClone(messages);
    const projection = project(messages);

    expect(projection.messages).toEqual([
      { role: 'assistant', content: [{ type: 'text', text: unknownCalls(calls) }] },
      { role: 'user', content: [{ type: 'text', text: boundary.content }] },
    ]);
    expect(projection.messageSources).toEqual([
      { source: 'history' },
      { source: boundary.id === 'skill' ? 'skill_entry' : 'history' },
    ]);
    expect(messages).toEqual(original);
  });

  it('does not emit any executable part of a partially observed multi-call group', () => {
    const calls = [call('observed'), call('missing')];
    const messages: RuntimeMessage[] = [
      { id: 'partial', role: 'assistant', content: 'Two reads.', toolCalls: calls },
      result('observed'),
      { id: 'next', role: 'user', content: 'Continue the original goal.' },
    ];
    const original = structuredClone(messages);

    expect(project(messages).messages).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Two reads.' },
          { type: 'text', text: unknownCalls(calls) },
        ],
      },
      { role: 'user', content: [{ type: 'text', text: 'Continue the original goal.' }] },
    ]);
    expect(messages).toEqual(original);
  });

  it('preserves complete inputs and actual result order, including empty and error content', () => {
    const calls = [call('first'), call('second')];
    const observedError = '{"ok":false,"reason":"observed tool rejection"}';
    const messages: RuntimeMessage[] = [
      { id: 'complete', role: 'assistant', content: 'Read both.', toolCalls: calls },
      result('second', observedError),
      result('first', ''),
    ];
    const original = structuredClone(messages);
    const projection = project(messages);

    expect(projection.messages).toEqual([
      {
        role: 'assistant',
        content: [
          { type: 'text', text: 'Read both.' },
          ...calls.map(({ id, name, input }) => ({ type: 'tool_use', id, name, input })),
        ],
      },
      {
        role: 'user',
        content: [
          { type: 'tool_result', tool_use_id: 'second', content: observedError },
          { type: 'tool_result', tool_use_id: 'first', content: '' },
        ],
      },
    ]);
    expect(projection.messageSources).toEqual([
      { source: 'history' },
      { source: 'unattributed', contentSources: ['tool_result', 'tool_result'] },
    ]);
    expect(messages).toEqual(original);
  });

  it('keeps a complete sibling exchange while rejecting a duplicate partial group', () => {
    const sibling = call('sibling');
    const partial = [call('observed'), call('missing')];
    const messages: RuntimeMessage[] = [
      { id: 'sibling-call', role: 'assistant', content: '', toolCalls: [sibling] },
      result(sibling.id),
      { id: 'partial', role: 'assistant', content: '', toolCalls: partial },
      result('observed'),
      { ...result('observed'), id: 'duplicate' },
      result('missing'),
    ];
    const original = structuredClone(messages);
    const projection = project(messages);

    expect(projection.messages).toEqual([
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: sibling.id, name: sibling.name, input: sibling.input }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: sibling.id, content: 'observed-sibling' }],
      },
      { role: 'assistant', content: [{ type: 'text', text: unknownCalls(partial) }] },
    ]);
    expect(projection.messageSources).toEqual([
      { source: 'history' },
      { source: 'unattributed', contentSources: ['tool_result'] },
      { source: 'history' },
    ]);
    expect(messages).toEqual(original);
  });

  it('uses the same history admission in projection and the mocked outbound request', async () => {
    const orphan = call('orphan');
    const complete = call('complete');
    const messages: RuntimeMessage[] = [
      { id: 'orphan', role: 'assistant', content: 'Unobserved.', toolCalls: [orphan] },
      { id: 'user', role: 'user', content: 'Keep the goal.' },
      { id: 'complete', role: 'assistant', content: '', toolCalls: [complete] },
      result(complete.id),
    ];
    const original = structuredClone(messages);
    const responseFrames = [
      { type: 'message_start', message: { id: 'mock-message' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
      { type: 'message_stop' },
    ];
    const fetchMock = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(responseFrames.map((frame) => `data: ${JSON.stringify(frame)}\n\n`).join(''), {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const adapter = createAnthropicCompatibleModelAdapter({
      model: 'projection-test',
      baseURL: 'http://localhost:1',
      maxRetries: 0,
    });
    const request = { system: 'Original goal', messages, tools: [] };
    const projection = adapter.contextProjection!(request);
    const events = [];
    for await (const event of adapter.stream(request)) events.push(event);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1].body)).messages).toEqual(
      projection.messages,
    );
    expect(events.at(-1)).toMatchObject({ type: 'message_stop', stopReason: 'end_turn' });
    expect(messages).toEqual(original);
  });

  it('keeps a valid pair when a malformed raw candidate and its receipt are ignored', () => {
    const valid = call('valid');
    const messages: RuntimeMessage[] = [
      {
        id: 'mixed',
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'raw', name: 'Write', input: { _raw: 'malformed' } }, valid],
      },
      result('raw', 'Actual raw candidate rejection.'),
      result('valid'),
    ];
    const original = structuredClone(messages);

    expect(project(messages).messages).toEqual([
      {
        role: 'assistant',
        content: [{ type: 'tool_use', id: valid.id, name: valid.name, input: valid.input }],
      },
      {
        role: 'user',
        content: [{ type: 'tool_result', tool_use_id: 'valid', content: 'observed-valid' }],
      },
    ]);
    expect(messages).toEqual(original);
  });

  it('retains all recent complete Skill groups after unresolved historical calls', () => {
    const orphan = call('historical', 'Write');
    const messages: RuntimeMessage[] = [
      { id: 'old', role: 'assistant', content: '', toolCalls: [orphan] },
      { id: 'goal', role: 'user', content: 'Continue safely.' },
    ];
    for (let index = 0; index < 15; index += 1) {
      const current = call(`skill-${index}`, 'Skill');
      messages.push(
        { id: `assistant-${index}`, role: 'assistant', content: '', toolCalls: [current] },
        result(current.id, `Actual Skill receipt ${index}.`),
      );
    }
    const original = structuredClone(messages);
    const projection = project(messages);
    const blocks = (projection.messages as Array<{ content: Array<{ type: string }> }>).flatMap(
      (message) => message.content,
    );

    expect(blocks.filter(({ type }) => type === 'tool_use')).toHaveLength(15);
    expect(blocks.filter(({ type }) => type === 'tool_result')).toHaveLength(15);
    expect(JSON.stringify(projection.messages).match(/Outcome unknown\/unobserved/g)).toHaveLength(
      1,
    );
    expect(projection.messageSources).toHaveLength(projection.messages.length);
    expect(messages).toEqual(original);
  });
});
