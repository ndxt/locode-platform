import { describe, expect, it } from 'vitest'
import type { AgentStreamEvent, PermissionDecision } from '@local/claude-code-agent-runtime/browser'
import {
  appendUserTimelineItem,
  reduceTimelineEvent,
  resolveTimelinePermission,
} from '../apps/web/src/chat/timelineReducer.js'
import type { TimelineItem } from '../apps/web/src/chat/types.js'

describe('web chat timeline reducer', () => {
  it('merges assistant text deltas and final message', () => {
    let items: TimelineItem[] = appendUserTimelineItem([], 'hello', [], 1)
    items = reduceTimelineEvent(items, { type: 'assistant_text_delta', messageId: 'm1', text: 'he' }, 2)
    items = reduceTimelineEvent(items, { type: 'assistant_text_delta', messageId: 'm1', text: 'llo' }, 3)
    items = reduceTimelineEvent(items, { type: 'assistant_message', messageId: 'm1', text: 'hello', content: [] }, 4)

    const assistant = items.find(item => item.type === 'assistant')
    expect(assistant).toMatchObject({ text: 'hello', streaming: false })
  })

  it('tracks thinking, tool lifecycle, permission, file operations, and result', () => {
    let items: TimelineItem[] = []
    const events: AgentStreamEvent[] = [
      { type: 'thinking_delta', messageId: 't1', text: 'checking' },
      { type: 'tool_use_start', toolUseId: 'tool1', toolName: 'Edit', input: { file_path: 'src/a.ts' } },
      { type: 'tool_progress', toolUseId: 'tool1', progress: { phase: 'prepare' } },
      {
        type: 'permission_request',
        requestId: 'p1',
        toolUseId: 'tool1',
        toolName: 'Edit',
        input: { file_path: 'src/a.ts' },
        message: 'Allow edit?',
      },
      {
        type: 'file_edit_preview',
        toolUseId: 'tool1',
        filePath: '/workspace/src/a.ts',
        oldString: 'a',
        newString: 'b',
        replaceAll: false,
        structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] }],
      },
      { type: 'tool_result', toolUseId: 'tool1', toolName: 'Edit', result: 'ok' },
      { type: 'result', sessionId: 's1', text: 'done', isError: false },
    ]

    for (const event of events) items = reduceTimelineEvent(items, event, 10)
    items = resolveTimelinePermission(items, 'p1', { behavior: 'allow' } satisfies PermissionDecision, 11)

    expect(items.find(item => item.type === 'thinking')).toMatchObject({ text: 'checking' })
    expect(items.find(item => item.type === 'tool')).toMatchObject({ status: 'succeeded', result: 'ok' })
    expect(items.find(item => item.type === 'permission')).toMatchObject({ status: 'allow' })
    expect(items.find(item => item.type === 'file_change')).toMatchObject({ mode: 'edit_preview', filePath: '/workspace/src/a.ts' })
    expect(items.find(item => item.type === 'result')).toMatchObject({ text: 'done', isError: false })
  })

  it('upserts file reads, subagents, and task updates', () => {
    let items: TimelineItem[] = []
    items = reduceTimelineEvent(items, {
      type: 'file_read',
      toolUseId: 'read1',
      filePath: '/workspace/README.md',
      startLine: 1,
      numLines: 10,
      totalLines: 20,
    }, 1)
    items = reduceTimelineEvent(items, {
      type: 'subagent_start',
      agentId: 'a1',
      agentType: 'reviewer',
      description: 'Review changes',
      async: false,
    }, 2)
    items = reduceTimelineEvent(items, {
      type: 'subagent_event',
      agentId: 'a1',
      event: { type: 'assistant_text_delta', messageId: 'm1', text: 'ok' },
    }, 3)
    items = reduceTimelineEvent(items, {
      type: 'subagent_result',
      agentId: 'a1',
      result: 'done',
    }, 4)
    items = reduceTimelineEvent(items, {
      type: 'task_update',
      taskId: 'task1',
      status: 'running',
      summary: 'Working',
    }, 5)
    items = reduceTimelineEvent(items, {
      type: 'task_update',
      taskId: 'task1',
      status: 'completed',
      summary: 'Finished',
    }, 6)

    expect(items.filter(item => item.type === 'file_read')).toHaveLength(1)
    expect(items.find(item => item.type === 'subagent')).toMatchObject({ status: 'succeeded', eventCount: 1 })
    expect(items.find(item => item.type === 'task')).toMatchObject({ status: 'completed', summary: 'Finished' })
  })
})
