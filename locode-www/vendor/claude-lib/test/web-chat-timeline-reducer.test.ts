import { describe, expect, it } from 'vitest';
import type {
  AgentStreamEvent,
  PermissionDecision,
  RuntimeMessage,
  SubagentRun,
} from '@local/claude-code-agent-runtime/browser';
import {
  appendUserTimelineItem,
  reduceBackgroundSubagentRunUpdate,
  reduceTimelineEvent,
  resolveTimelinePermission,
  transcriptToTimelineItems,
  type TimelineItem,
} from '../packages/web-ui/src/index.js';

describe('web chat timeline reducer', () => {
  it('completes one background compact item from session snapshots without duplication', () => {
    let items: TimelineItem[] = reduceTimelineEvent(
      [],
      {
        type: 'subagent_start',
        agentId: 'agent-curie',
        agentType: 'analyze',
        description: 'Inspect the workspace',
        async: true,
        runId: 'run-curie',
        rootRunId: 'root-run',
        traceId: 'trace-1',
        displayName: 'Curie',
        state: 'running',
        background: true,
      },
      1_000,
    );
    items = reduceBackgroundSubagentRunUpdate(
      items,
      backgroundRun({ state: 'running', currentActivity: 'Reading source files' }),
      undefined,
      1_100,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: 'subagent',
      runId: 'run-curie',
      displayName: 'Curie',
      status: 'running',
      latestActivity: 'Reading source files',
    });

    items = reduceBackgroundSubagentRunUpdate(
      items,
      backgroundRun({
        state: 'completed',
        completedAt: '2026-08-11T12:00:03.000Z',
        result: {
          status: 'completed',
          summary: 'Located the runtime entry points.',
          traceId: 'trace-1',
          runId: 'run-curie',
        },
      }),
      undefined,
      3_000,
    );
    const completed = items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: 'subagent',
      status: 'succeeded',
      runState: 'completed',
      latestActivity: 'Located the runtime entry points.',
      result: { summary: 'Located the runtime entry points.' },
    });
    expect(
      reduceBackgroundSubagentRunUpdate(
        items,
        backgroundRun({
          state: 'completed',
          completedAt: '2026-08-11T12:00:03.000Z',
          result: {
            status: 'completed',
            summary: 'Located the runtime entry points.',
            traceId: 'trace-1',
            runId: 'run-curie',
          },
        }),
        undefined,
        3_100,
      ),
    ).toBe(completed);
  });

  it('marks a background compact item failed with its stable error and summary', () => {
    let items = reduceBackgroundSubagentRunUpdate(
      [],
      backgroundRun({ state: 'starting', currentActivity: 'Starting review' }),
      undefined,
      1_000,
    );
    items = reduceBackgroundSubagentRunUpdate(
      items,
      backgroundRun({
        state: 'failed',
        completedAt: '2026-08-11T12:00:02.000Z',
        result: {
          status: 'failed',
          summary: 'Provider rejected the request.',
          traceId: 'trace-1',
          runId: 'run-curie',
          errorCode: 'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED',
        },
      }),
      undefined,
      2_000,
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      type: 'subagent',
      status: 'error',
      runState: 'failed',
      errorCode: 'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED',
      latestActivity: 'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED: Provider rejected the request.',
    });
  });

  it('leaves foreground stream-owned compact items untouched', () => {
    const items = reduceTimelineEvent([], {
      type: 'subagent_start',
      agentId: 'agent-curie',
      agentType: 'analyze',
      description: 'Inspect the workspace',
      async: false,
      runId: 'run-curie',
      rootRunId: 'root-run',
      traceId: 'trace-1',
      displayName: 'Curie',
      state: 'running',
      background: false,
    });

    expect(reduceBackgroundSubagentRunUpdate(items, backgroundRun({ background: false }))).toBe(
      items,
    );
    expect(items).toHaveLength(1);
  });

  it('keeps subagent identity on independent permission requests', () => {
    let items: TimelineItem[] = [];
    items = reduceTimelineEvent(items, {
      type: 'permission_request',
      requestId: 'permission-curie',
      toolName: 'Write',
      input: { file_path: 'src/a.ts' },
      message: 'Allow write?',
      agentId: 'agent-curie',
      runId: 'run-curie',
      displayName: 'Curie',
    });
    items = reduceTimelineEvent(items, {
      type: 'permission_request',
      requestId: 'permission-turing',
      toolName: 'Read',
      input: { file_path: 'src/b.ts' },
      message: 'Allow read?',
      agentId: 'agent-turing',
      runId: 'run-turing',
      displayName: 'Turing',
    });

    expect(items.filter((item) => item.type === 'permission')).toEqual([
      expect.objectContaining({
        requestId: 'permission-curie',
        runId: 'run-curie',
        displayName: 'Curie',
      }),
      expect.objectContaining({
        requestId: 'permission-turing',
        runId: 'run-turing',
        displayName: 'Turing',
      }),
    ]);

    items = resolveTimelinePermission(items, 'permission-curie', { behavior: 'allow' });
    expect(
      items.find((item) => item.type === 'permission' && item.requestId === 'permission-curie'),
    ).toMatchObject({ status: 'allow' });
    expect(
      items.find((item) => item.type === 'permission' && item.requestId === 'permission-turing'),
    ).toMatchObject({ status: 'pending', displayName: 'Turing' });
  });

  it('merges assistant text deltas and final message', () => {
    let items: TimelineItem[] = appendUserTimelineItem([], 'hello', [], 1);
    items = reduceTimelineEvent(
      items,
      { type: 'assistant_text_delta', messageId: 'm1', text: 'he' },
      2,
    );
    items = reduceTimelineEvent(
      items,
      { type: 'assistant_text_delta', messageId: 'm1', text: 'llo' },
      3,
    );
    items = reduceTimelineEvent(
      items,
      { type: 'assistant_message', messageId: 'm1', text: 'hello', content: [] },
      4,
    );

    const assistant = items.find((item) => item.type === 'assistant');
    expect(assistant).toMatchObject({ text: 'hello', streaming: false });
  });

  it('tracks thinking, tool lifecycle, permission, file operations, and result', () => {
    let items: TimelineItem[] = [];
    const events: AgentStreamEvent[] = [
      { type: 'thinking_delta', messageId: 't1', text: 'checking' },
      {
        type: 'tool_use_start',
        toolUseId: 'tool1',
        toolName: 'Edit',
        input: { file_path: 'src/a.ts' },
      },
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
        structuredPatch: [
          { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] },
        ],
      },
      {
        type: 'file_delete_applied',
        toolUseId: 'tool_delete',
        filePath: '/workspace/src/old.ts',
        recursive: false,
        isDirectory: false,
      },
      {
        type: 'file_move_applied',
        toolUseId: 'tool_move',
        sourcePath: '/workspace/src/name.ts',
        destinationPath: '/workspace/src/renamed.ts',
        sourceIsDirectory: false,
      },
      { type: 'tool_result', toolUseId: 'tool1', toolName: 'Edit', result: 'ok' },
      { type: 'result', sessionId: 's1', text: 'done', isError: false, durationMs: 291000 },
    ];

    for (const event of events) items = reduceTimelineEvent(items, event, 10);
    items = resolveTimelinePermission(
      items,
      'p1',
      { behavior: 'allow' } satisfies PermissionDecision,
      11,
    );

    expect(items.find((item) => item.type === 'thinking')).toMatchObject({ text: 'checking' });
    expect(items.find((item) => item.type === 'tool')).toMatchObject({
      status: 'succeeded',
      result: 'ok',
    });
    expect(items.find((item) => item.type === 'permission')).toMatchObject({ status: 'allow' });
    expect(items.find((item) => item.type === 'file_change')).toMatchObject({
      mode: 'edit_preview',
      filePath: '/workspace/src/a.ts',
    });
    expect(
      items.find((item) => item.type === 'file_change' && item.filePath.endsWith('old.ts')),
    ).toMatchObject({ mode: 'delete_file' });
    expect(
      items.find((item) => item.type === 'file_change' && item.filePath.endsWith('renamed.ts')),
    ).toMatchObject({
      mode: 'move_file',
      sourcePath: '/workspace/src/name.ts',
      destinationPath: '/workspace/src/renamed.ts',
    });
    expect(items.find((item) => item.type === 'result')).toMatchObject({
      text: 'done',
      isError: false,
      durationMs: 291000,
    });
  });

  it('tracks provider-native WebSearch as a tool lifecycle', () => {
    let items: TimelineItem[] = [];
    const events: AgentStreamEvent[] = [
      {
        type: 'tool_use_start',
        toolUseId: 'websearch_1',
        toolName: 'WebSearch',
        input: { query: 'latest qwen docs' },
      },
      {
        type: 'tool_progress',
        toolUseId: 'websearch_1',
        toolName: 'WebSearch',
        progress: {
          type: 'search_results_received',
          query: 'latest qwen docs',
          resultCount: 1,
          sources: [{ title: 'Qwen docs', url: 'https://example.test/qwen' }],
        },
      },
      {
        type: 'tool_result',
        toolUseId: 'websearch_1',
        toolName: 'WebSearch',
        result: {
          query: 'latest qwen docs',
          resultCount: 1,
          sources: [{ title: 'Qwen docs', url: 'https://example.test/qwen' }],
        },
      },
    ];

    for (const event of events) items = reduceTimelineEvent(items, event, 10);

    expect(items.find((item) => item.type === 'tool')).toMatchObject({
      toolName: 'WebSearch',
      status: 'succeeded',
      result: expect.objectContaining({ resultCount: 1 }),
    });
  });

  it('upserts file reads, subagents, and task updates', () => {
    let items: TimelineItem[] = [];
    items = reduceTimelineEvent(
      items,
      {
        type: 'file_read',
        toolUseId: 'read1',
        filePath: '/workspace/README.md',
        startLine: 1,
        numLines: 10,
        totalLines: 20,
      },
      1,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_start',
        agentId: 'a1',
        agentType: 'reviewer',
        description: 'Review changes',
        async: false,
      },
      2,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_event',
        agentId: 'a1',
        event: { type: 'assistant_text_delta', messageId: 'm1', text: 'ok' },
      },
      3,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_result',
        agentId: 'a1',
        result: 'done',
      },
      4,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'task_update',
        taskId: 'task1',
        status: 'running',
        summary: 'Working',
      },
      5,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'task_update',
        taskId: 'task1',
        status: 'completed',
        summary: 'Finished',
      },
      6,
    );

    expect(items.filter((item) => item.type === 'file_read')).toHaveLength(1);
    expect(items.find((item) => item.type === 'subagent')).toMatchObject({
      status: 'succeeded',
      eventCount: 1,
      latestActivity: 'Completed',
      startedAt: 2,
      completedAt: 4,
      durationMs: 2,
    });
    expect(items.find((item) => item.type === 'task')).toMatchObject({
      status: 'completed',
      summary: 'Finished',
    });
  });

  it('keeps parallel subagents as separate running cards', () => {
    let items: TimelineItem[] = [];
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_start',
        agentId: 'agent_a',
        agentType: 'page-worker',
        description: 'Generate page',
        async: false,
      },
      10,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_start',
        agentId: 'agent_b',
        agentType: 'api-worker',
        description: 'Generate API',
        async: false,
      },
      11,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_event',
        agentId: 'agent_a',
        event: { type: 'tool_use_start', toolUseId: 'read_a', toolName: 'Read', input: {} },
      },
      12,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_event',
        agentId: 'agent_b',
        event: { type: 'tool_result', toolUseId: 'write_b', toolName: 'Write', result: 'ok' },
      },
      13,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_result',
        agentId: 'agent_a',
        result: 'page done',
      },
      20,
    );

    const subagents = items.filter((item) => item.type === 'subagent');
    expect(subagents).toHaveLength(2);
    expect(subagents.find((item) => item.agentId === 'agent_a')).toMatchObject({
      status: 'succeeded',
      latestActivity: 'Completed',
      eventCount: 1,
      durationMs: 10,
    });
    expect(subagents.find((item) => item.agentId === 'agent_b')).toMatchObject({
      status: 'running',
      latestActivity: 'Write completed',
      eventCount: 1,
    });
  });

  it('tracks directory creation cards and keeps meaningful subagent activity', () => {
    let items: TimelineItem[] = [];
    items = reduceTimelineEvent(
      items,
      {
        type: 'directory_create_applied',
        toolUseId: 'mkdir_1',
        path: '/workspace/empty',
        recursive: true,
      },
      10,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_start',
        agentId: 'agent_dir',
        agentType: 'analyze',
        description: 'Create directories',
        async: false,
        parentToolUseId: 'agent_parent',
      },
      11,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_event',
        agentId: 'agent_dir',
        event: {
          type: 'directory_create_applied',
          toolUseId: 'mkdir_child',
          path: '/workspace/child',
          recursive: true,
        },
      },
      12,
    );
    items = reduceTimelineEvent(
      items,
      {
        type: 'subagent_event',
        agentId: 'agent_dir',
        event: {
          type: 'context_usage',
          sessionId: 's1',
          messageCount: 1,
          bodyChars: 10,
          toolResultChars: 0,
          inputTokensEstimate: 10,
          status: 'ok',
          mode: 'observe',
        },
      },
      13,
    );

    expect(items.find((item) => item.type === 'file_change')).toMatchObject({
      mode: 'create_directory',
      filePath: '/workspace/empty',
    });
    expect(items.find((item) => item.type === 'subagent')).toMatchObject({
      parentToolUseId: 'agent_parent',
      latestActivity: 'Created directory /workspace/child',
      eventCount: 2,
    });
  });

  it('restores user and assistant messages from transcript history', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'u1',
        role: 'user',
        content: 'hello\n\n<attachments>\nlarge extracted text\n</attachments>',
        metadata: {
          attachments: [
            {
              id: 'att1',
              type: 'file',
              name: 'notes.txt',
              mimeType: 'text/plain',
            },
          ],
        },
      },
      { id: 'a1', role: 'assistant', content: 'hi there' },
    ]);

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      type: 'user',
      text: 'hello',
      attachments: [expect.objectContaining({ name: 'notes.txt' })],
    });
    expect(items[1]).toMatchObject({ type: 'assistant', text: 'hi there', streaming: false });
  });

  it('hides internal recovery prompts without altering ordinary user text or raw history', () => {
    const messages: RuntimeMessage[] = [
      {
        id: 'output-recovery',
        role: 'user',
        content: 'retry after output limit',
        metadata: { runtime: 'max_output_tokens_recovery' },
      },
      {
        id: 'tool-rejected',
        role: 'user',
        content: 'retry with corrected tool input',
        metadata: { runtime: 'tool_input_rejected' },
      },
      { id: 'visible', role: 'user', content: 'tool_input_rejected is ordinary user text' },
    ];
    const before = structuredClone(messages);
    expect(transcriptToTimelineItems(messages)).toEqual([
      expect.objectContaining({ type: 'user', text: 'tool_input_rejected is ordinary user text' }),
    ]);
    expect(messages).toEqual(before);
  });

  it('restores compact summaries and honors clear boundaries', () => {
    const messages: RuntimeMessage[] = [
      { id: 'u1', role: 'user', content: 'before clear' },
      {
        id: 'compact1',
        role: 'user',
        content: 'Compacted summary',
        metadata: { runtime: 'compact_summary', summarizedMessages: 3 },
      },
      { id: 'u2', role: 'user', content: 'after clear' },
      { id: 'a2', role: 'assistant', content: 'visible answer' },
    ];

    const allItems = transcriptToTimelineItems(messages);
    expect(allItems.find((item) => item.type === 'compact')).toMatchObject({
      metadata: expect.objectContaining({ summary: 'Compacted summary' }),
    });

    const visibleItems = transcriptToTimelineItems(messages, { clearAfterMessageId: 'compact1' });
    expect(visibleItems.map((item) => item.type)).toEqual(['user', 'assistant']);
    expect(visibleItems[0]).toMatchObject({ text: 'after clear' });
  });

  it('restores an incomplete answer marker and trace identity from transcript metadata', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'partial-a1',
        role: 'assistant',
        content: 'partial response',
        metadata: {
          incomplete: true,
          errorCode: 'MODEL_STREAM_INCOMPLETE',
          traceId: 'trace-1',
          runId: 'run-1',
          modelRequestId: 'model-1',
        },
      },
    ]);

    expect(items[0]).toMatchObject({
      type: 'assistant',
      text: 'partial response',
      streaming: false,
    });
    expect(items[1]).toMatchObject({
      type: 'result',
      text: 'partial response',
      isError: true,
      stopReason: 'incomplete',
      errors: ['MODEL_STREAM_INCOMPLETE'],
      traceId: 'trace-1',
      runId: 'run-1',
      modelRequestId: 'model-1',
    });
  });

  it('restores a provider failure marker without relabeling it as incomplete', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'partial-network-a1',
        role: 'assistant',
        content: 'partial before reset',
        metadata: {
          incomplete: false,
          partialResponseStatus: 'error',
          errorCode: 'MODEL_PROVIDER_FAILED',
          traceId: 'trace-network',
          runId: 'run-network',
          modelRequestId: 'model-network',
        },
      },
    ]);

    expect(items[1]).toMatchObject({
      type: 'result',
      text: 'partial before reset',
      isError: true,
      stopReason: 'error',
      errors: ['MODEL_PROVIDER_FAILED'],
      traceId: 'trace-network',
    });
  });

  it('restores tool summaries and file operation cards from transcript history', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'a1',
        role: 'assistant',
        content: 'I will inspect and edit.',
        toolCalls: [
          { id: 'read1', name: 'Read', input: { file_path: '/workspace/a.ts' } },
          { id: 'edit1', name: 'Edit', input: { file_path: '/workspace/a.ts' } },
          {
            id: 'move1',
            name: 'Move',
            input: { source_path: '/workspace/a.ts', destination_path: '/workspace/b.ts' },
          },
        ],
      },
      {
        id: 't1',
        role: 'tool',
        name: 'Read',
        toolCallId: 'read1',
        content: '1: const a = 1',
        metadata: {
          data: {
            filePath: '/workspace/a.ts',
            startLine: 1,
            numLines: 1,
            totalLines: 1,
          },
        },
      },
      {
        id: 't2',
        role: 'tool',
        name: 'Edit',
        toolCallId: 'edit1',
        content: 'updated',
        metadata: {
          data: {
            filePath: '/workspace/a.ts',
            structuredPatch: [
              { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ['-a', '+b'] },
            ],
            userModified: false,
          },
        },
      },
      {
        id: 't3',
        role: 'tool',
        name: 'Move',
        toolCallId: 'move1',
        content: 'moved',
        metadata: {
          data: {
            sourcePath: '/workspace/a.ts',
            destinationPath: '/workspace/b.ts',
            sourceIsDirectory: false,
          },
        },
      },
    ]);

    expect(items.filter((item) => item.type === 'tool')).toHaveLength(3);
    expect(items.find((item) => item.type === 'file_read')).toMatchObject({
      filePath: '/workspace/a.ts',
      startLine: 1,
    });
    expect(items.find((item) => item.type === 'file_change')).toMatchObject({
      filePath: '/workspace/a.ts',
      mode: 'edit_applied',
    });
    expect(
      items.find((item) => item.type === 'file_change' && item.filePath === '/workspace/b.ts'),
    ).toMatchObject({
      mode: 'move_file',
      sourcePath: '/workspace/a.ts',
      destinationPath: '/workspace/b.ts',
    });
  });

  it('restores WebSearch cards from assistant metadata', () => {
    const items = transcriptToTimelineItems([
      {
        id: 'a1',
        role: 'assistant',
        content: 'answer with sources',
        metadata: {
          webSearches: [
            {
              id: 'websearch_1',
              query: 'latest qwen docs',
              resultCount: 1,
              sources: [{ title: 'Qwen docs', url: 'https://example.test/qwen' }],
            },
          ],
        },
      },
    ]);

    expect(items[0]).toMatchObject({
      type: 'tool',
      toolName: 'WebSearch',
      status: 'succeeded',
      result: expect.objectContaining({ resultCount: 1 }),
    });
    expect(items[1]).toMatchObject({ type: 'assistant', text: 'answer with sources' });
  });
});

function backgroundRun(overrides: Partial<SubagentRun>): SubagentRun {
  return {
    runId: 'run-curie',
    rootRunId: 'root-run',
    traceId: 'trace-1',
    agentId: 'agent-curie',
    agentType: 'analyze',
    displayName: 'Curie',
    description: 'Inspect the workspace',
    access: 'read',
    writeScopes: [],
    state: 'running',
    background: true,
    depth: 1,
    createdAt: '2026-08-11T12:00:00.000Z',
    startedAt: '2026-08-11T12:00:00.000Z',
    ...overrides,
  };
}
