import { describe, expect, it } from 'vitest';
import type { AgentStreamEvent } from '@local/claude-code-agent-runtime/browser';
import {
  appendRuntimeEvents,
  reduceTimelineEvent,
} from '../packages/web-ui/src/chat/timelineReducer.js';

describe('bounded raw runtime event history', () => {
  const page: AgentStreamEvent = {
    type: 'tool_result',
    toolUseId: 'page-1',
    toolName: 'mcp__locode_file__problems',
    result: { reportVersion: 'report-1', offset: 0, nextOffset: 1, hasMore: true },
  };

  it.each([false, true])('retains complete results through streaming, child=%s', (child) => {
    const wrap = (event: AgentStreamEvent): AgentStreamEvent =>
      child ? { type: 'subagent_event', agentId: 'verify-1', event } : event;
    const original = wrap(page);
    let records = appendRuntimeEvents([], [original]);
    for (let i = 0; i < 500; i++) {
      records = appendRuntimeEvents(records, [
        wrap({ type: 'assistant_text_delta', messageId: 'answer', text: 'x' }),
        wrap({ type: 'thinking_delta', messageId: 'thought', text: 'y' }),
        wrap({
          type: 'file_write_stream',
          toolUseId: 'write-1',
          filePath: '/workspace/output.md',
          content: 'z',
          complete: false,
        }),
      ]);
    }
    const complete = wrap({
      type: 'assistant_message',
      messageId: 'answer',
      text: 'done',
      content: [],
    });
    records = appendRuntimeEvents(records, [complete]);
    expect(records.map((record) => record.event)).toEqual([original, complete]);
    expect(records[0]?.event).toBe(original);
  });

  it('keeps the existing 300 complete event bound and both report pages', () => {
    const events: AgentStreamEvent[] = Array.from({ length: 301 }, (_, i) => ({
      type: 'tool_result',
      toolUseId: `call-${i}`,
      result: i,
    }));
    const second: AgentStreamEvent = {
      ...page,
      toolUseId: 'page-2',
      result: { reportVersion: 'report-1', offset: 1, hasMore: false },
    };
    const completeWrite: AgentStreamEvent = {
      type: 'file_write_stream',
      toolUseId: 'write-1',
      filePath: '/workspace/output.md',
      content: 'done',
      complete: true,
    };
    const records = appendRuntimeEvents([], [...events, page, second, completeWrite]);
    expect(records).toHaveLength(300);
    expect(records[0]?.event).toEqual(events[4]);
    expect(records.slice(-3).map((record) => record.event)).toEqual([page, second, completeWrite]);
  });

  it('does not suppress transcript streaming', () => {
    const items = reduceTimelineEvent([], {
      type: 'assistant_text_delta',
      messageId: 'answer',
      text: 'visible text',
    });
    expect(items[0]).toMatchObject({ type: 'assistant', text: 'visible text' });
  });
});
