import { describe, expect, it } from 'vitest';
import type { RuntimeMessage } from '../packages/core/src/protocol/events.js';
import { projectResourceMessages } from '../packages/core/src/runtime/resourceProjection.js';

const source = 'COMPLETE_SOURCE_WITH_REQUIRED_FIELDS '.repeat(1100);
function read(id: string, body = source, version: string | undefined = 'v1'): RuntimeMessage[] {
  return [
    {
      id: `a-${id}`,
      role: 'assistant',
      content: '',
      toolCalls: [{ id, name: 'Read', input: { file_path: '/plan.md' } }],
    },
    {
      id: `t-${id}`,
      role: 'tool',
      toolCallId: id,
      name: 'Read',
      content: body,
      metadata: {
        data: { filePath: '/plan.md', startLine: 1, numLines: 1, totalLines: 1, version },
      },
    },
  ];
}
const bodies = (messages: RuntimeMessage[]) =>
  messages.filter((m) => m.role === 'tool').map((m) => m.content);
describe('ranked repeated file reads', () => {
  it('keeps full audit sources and the current envelope while omitting duplicate outbound body', () => {
    const messages = [...read('one'), ...read('two')],
      saved = structuredClone(messages);
    const projected = projectResourceMessages(messages);
    expect(projected[1]!.content).toBe(source);
    const second = JSON.parse(projected[3]!.content);
    expect(second.duplicateBodyOf).toBe('one');
    expect(second.read.version).toBe('v1');
    expect(second.read.totalLines).toBe(1);
    expect(second.observation).toContain('not its old verification');
    expect(JSON.stringify(projected).length).toBeLessThan(JSON.stringify(messages).length * 0.55);
    expect(messages).toEqual(saved);
    expect(projectResourceMessages(messages.slice(2))[1]!.content).toBe(source);
  });
  it('retains changed versions and A-B-A even if bytes later match', () => {
    for (const messages of [
      [...read('a'), ...read('b', source, 'v2')],
      [...read('a'), ...read('b', source + 'CHANGED'), ...read('c')],
    ])
      expect(projectResourceMessages(messages)).toBe(messages);
  });
  it('never compresses a read after an unknown or failed mutation attempt', () => {
    for (const name of ['Write', 'Edit', 'Publish', 'Unknown']) {
      const mutation: RuntimeMessage[] = [
        {
          id: 'a-write',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'write', name, input: {} }],
        },
        {
          id: 't-write',
          role: 'tool',
          name,
          toolCallId: 'write',
          content: 'Response lost',
          metadata: { isError: true },
        },
      ];
      const messages = [...read('a'), ...mutation, ...read('b')];
      expect(bodies(projectResourceMessages(messages)).filter((c) => c === source)).toHaveLength(2);
    }
  });
  it.each(['partial', 'truncated', 'error', 'clipped', 'continuation', 'unknown'] as const)(
    'does not use %s as a full source',
    (kind) => {
      const middle = read('b');
      const metadata = middle[1]!.metadata!;
      if (kind === 'partial') (metadata.data as Record<string, unknown>).numLines = 0;
      if (kind === 'truncated') (metadata.data as Record<string, unknown>).truncated = true;
      if (kind === 'error') metadata.isError = true;
      if (kind === 'clipped') metadata.modelVisibleContent = 'clipped';
      if (kind === 'continuation') (metadata.data as Record<string, unknown>).continuation = 'next';
      if (kind === 'unknown') delete metadata.data;
      const messages = [...read('a'), ...middle, ...read('c')];
      expect(projectResourceMessages(messages)).toBe(messages);
    },
  );
  it('compares complete MCP envelopes and retains version, counts and unknown states exactly', () => {
    const group = (id: string, revision = '1'): RuntimeMessage[] => {
      const data = {
        ref: { fileId: 'original', docType: 'requirement', raw: { contentRevision: revision } },
        source,
        count: 15,
        acceptance: 'unverified',
      };
      return [
        {
          id: `a-${id}`,
          role: 'assistant',
          content: '',
          toolCalls: [
            {
              id,
              name: 'mcp__locode_file__read',
              input: { fileId: 'original', docType: 'requirement' },
            },
          ],
        },
        {
          id: `t-${id}`,
          role: 'tool',
          name: 'mcp__locode_file__read',
          toolCallId: id,
          content: JSON.stringify(data),
          metadata: { data },
        },
      ];
    };
    const messages = [...group('a'), ...group('b')];
    const p = projectResourceMessages(messages);
    expect(JSON.parse(p[3]!.content).read.ref.raw.contentRevision).toBe('1');
    expect(JSON.parse(p[3]!.content).read.count).toBe(15);
    expect(JSON.parse(p[3]!.content).read.acceptance).toBe('unverified');
    expect(JSON.parse(p[3]!.content).read.sourceChars).toBe(source.length);
    expect(p[3]!.metadata).toBe(messages[3]!.metadata);
    const changed = [...group('a'), ...group('b', '2')];
    expect(projectResourceMessages(changed)).toBe(changed);
  });
  it('requires complete provider-admitted groups and does not grow short results', () => {
    const incomplete = read('a');
    incomplete[0]!.toolCalls!.push({ id: 'missing', name: 'Write', input: {} });
    const messages = [...incomplete, ...read('b')];
    expect(projectResourceMessages(messages)).toBe(messages);
    const short = [...read('a', 'small'), ...read('b', 'small')];
    expect(projectResourceMessages(short)).toBe(short);
  });
});
