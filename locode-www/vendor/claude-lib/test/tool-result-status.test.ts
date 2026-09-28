import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { toolResultMetadata } from '../packages/core/src/vendor/claude-code-core/toolExecution.js';
import { reduceTimelineEvent } from '../packages/web-ui/src/chat/timelineReducer.js';
import { transcriptToTimelineItems } from '../packages/web-ui/src/chat/transcriptTimeline.js';
import { ToolCallCard, ToolGroupCard } from '../packages/web-ui/src/chat/ToolCards.js';
import { applyToolPermissionDecision } from '../packages/web-ui/src/chat/toolPermissionStatus.js';
import type { ToolTimelineItem } from '../packages/web-ui/src/chat/types.js';

describe('tool execution evidence in the timeline', () => {
  it.each([
    [false, undefined, 'succeeded'],
    [true, 'HTTP_ERROR', 'error'],
    [true, 'TOOL_READ_BACKOFF', 'deferred'],
    [true, 'TOOL_RETRY_BACKOFF', 'deferred'],
    [false, 'TOOL_READ_BACKOFF', 'succeeded'],
  ] as const)('preserves live and restored results: %s / %s', (isError, errorCode, status) => {
    const result = { content: 'Result text mentioning TOOL_READ_BACKOFF', isError, errorCode };
    const live = reduceTimelineEvent([], {
      type: 'tool_result',
      toolUseId: 'read-1',
      toolName: 'Read',
      result: result.content,
      isError,
      errorCode,
    });
    const toolMessage = {
      id: 'result-1',
      role: 'tool' as const,
      toolCallId: 'read-1',
      name: 'Read',
      content: result.content,
      metadata: toolResultMetadata(result),
    };
    for (const restored of [
      transcriptToTimelineItems([toolMessage]),
      transcriptToTimelineItems([
        {
          id: 'call-1',
          role: 'assistant',
          content: '',
          toolCalls: [{ id: 'read-1', name: 'Read', input: { path: '/sample.ts' } }],
        },
        toolMessage,
      ]),
    ]) {
      for (const items of [live, restored]) {
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({ status, isError, result: result.content });
        expect(
          applyToolPermissionDecision(
            items[0] as ToolTimelineItem,
            { behavior: 'allow', scope: 'session' },
            3,
          ).status,
        ).toBe(status);
      }
    }
  });

  it('does not claim a persisted tool call without a result succeeded', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'call-1',
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'write-1', name: 'Write', input: { path: '/sample.ts' } }],
      },
    ]);
    expect(items[0]).toMatchObject({ status: 'incomplete' });
    expect((items[0] as ToolTimelineItem).result).toBeUndefined();
    expect(
      applyToolPermissionDecision(
        items[0] as ToolTimelineItem,
        { behavior: 'allow', scope: 'session' },
        3,
      ).status,
    ).toBe('incomplete');
  });

  it.each([
    { filePath: '/sample.ts', startLine: 1, numLines: 1, totalLines: 1 },
    { sourcePath: '/a', destinationPath: '/b' },
    { filePath: '/sample.ts', structuredPatch: [] },
  ])('does not turn failed result metadata into file-operation evidence', (data) => {
    const items = transcriptToTimelineItems([
      {
        id: 'result-1',
        role: 'tool',
        toolCallId: 'read-1',
        name: 'Read',
        content: 'failed',
        metadata: { isError: true, data },
      },
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ status: 'error', isError: true });
  });

  it.each([
    ['zh-CN', 'deferred', '退避中，未执行'],
    ['en-US', 'deferred', 'Deferred, not executed'],
    ['zh-CN', 'incomplete', '结果未确认'],
    ['en-US', 'incomplete', 'Result unconfirmed'],
  ] as const)(
    'shows %s %s without successful execution badges',
    async (language, status, label) => {
      await changeLanguage(language);
      const item = {
        id: 'tool-1',
        type: 'tool',
        toolUseId: 'tool-1',
        toolName: 'Read',
        input: {},
        status,
        isError: status === 'deferred',
        progress: [],
        createdAt: 1,
        updatedAt: 2,
        result: status === 'deferred' ? 'No tool executed. Retry later.' : undefined,
      } as ToolTimelineItem;
      for (const element of [
        React.createElement(ToolCallCard, { item }),
        React.createElement(ToolCallCard, { item: { ...item, toolName: 'WebSearch' } }),
        React.createElement(ToolGroupCard, { items: [item] }),
      ]) {
        const html = renderToStaticMarkup(element);
        expect(html).toContain(label);
        expect(html).not.toContain('lucide-circle-check');
        expect(html).not.toContain('status-pill success');
        expect(html).not.toContain('webSearchCompleted');
        if (status === 'deferred') expect(html).toContain('No tool executed. Retry later.');
      }
    },
  );
});
