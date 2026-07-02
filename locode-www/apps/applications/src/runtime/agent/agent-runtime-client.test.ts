import { describe, expect, it, vi } from 'vitest';
import {
  createAgentRuntimeClient,
  parseAgentRuntimeSse,
  type AgentRuntimeStreamEvent,
} from './agent-runtime-client';

describe('agent runtime client', () => {
  it('parses runtime SSE events from the agent API', () => {
    const events = Array.from(
      parseAgentRuntimeSse(
        [
          'event: source',
          'data: {"id":"doc-1","title":"报销制度"}',
          '',
          'event: message_delta',
          'data: {"text":"可以"}',
          '',
          'event: message_done',
          'data: {"messageId":"message-1"}',
          '',
        ].join('\n'),
      ),
    );

    expect(events).toEqual<AgentRuntimeStreamEvent[]>([
      { type: 'source', source: { id: 'doc-1', title: '报销制度' } },
      { type: 'message_delta', text: '可以' },
      { type: 'message_done', messageId: 'message-1' },
    ]);
  });

  it('creates sessions, uploads attachments, and reads streamed messages', async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/sessions')) {
        return jsonResponse({ sessionId: 'session-1' });
      }
      if (url.endsWith('/sessions/session-1/attachments?name=invoice.txt&mimeType=text%2Fplain')) {
        return jsonResponse({ attachmentId: 'attachment-1', name: 'invoice.txt', extracted: true });
      }
      if (url.endsWith('/sessions/session-1/messages/stream')) {
        expect(JSON.parse(String(init?.body))).toEqual({
          message: '报销要求是什么？',
          attachmentIds: ['attachment-1'],
        });
        return new Response(
          [
            'event: message_delta',
            'data: {"text":"需要发票"}',
            '',
            'event: message_done',
            'data: {"messageId":"message-1"}',
            '',
          ].join('\n'),
          { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    }) as unknown as typeof fetch;
    const client = createAgentRuntimeClient({ fetcher });

    const session = await client.createSession({
      profileId: 'support-agent',
      applicationId: 'demo-app',
    });
    const attachment = await client.uploadAttachment(
      session.sessionId,
      new File(['x'], 'invoice.txt', {
        type: 'text/plain',
      }),
    );
    const events = await collect(
      client.streamMessage(session.sessionId, {
        message: '报销要求是什么？',
        attachmentIds: [attachment.attachmentId],
      }),
    );

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(events).toEqual([
      { type: 'message_delta', text: '需要发票' },
      { type: 'message_done', messageId: 'message-1' },
    ]);
  });
});

function jsonResponse(value: unknown): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'content-type': 'application/json' },
  });
}

async function collect<T>(input: AsyncIterable<T>): Promise<T[]> {
  const output: T[] = [];
  for await (const item of input) {
    output.push(item);
  }
  return output;
}
