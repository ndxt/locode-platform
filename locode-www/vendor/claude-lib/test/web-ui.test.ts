import React from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import {
  ChatTimeline,
  ChatPanel,
  buildCommandSuggestions,
  Composer,
  collectAncestorDirectoryPathsForFile,
  collectAncestorDirectoryPathsForPath,
  collectDefaultExpandedDirectoryPaths,
  createTimelineState,
  createWebUiEventBus,
  FileSidebar,
  flattenFileTree,
  InstructionsSidebar,
  reduceTimelineStateEvent,
  SkillSidebar,
  timelineItemsFromState,
  WorkbenchLayout,
  type FileNode,
  type PermissionRequestEvent,
  type TimelineItem,
  type WebUiEvent,
} from '../packages/web-ui/src/index.js';
import { SessionTitleEditor } from '../packages/web-ui/src/chat/SessionTitleEditor.js';
import {
  buildTimelineAutoFollowSignature,
  formatResultSummary,
  getRunningElapsedMs,
  getNextTailFollowState,
  isNearBottom,
} from '../packages/web-ui/src/chat/ChatTimeline.js';

beforeEach(async () => {
  await changeLanguage('en-US');
});

function timelineProps(
  overrides: Partial<React.ComponentProps<typeof ChatTimeline>>,
): React.ComponentProps<typeof ChatTimeline> {
  return {
    items: [],
    running: false,
    pendingPermissions: [],
    onResolvePermission: vi.fn(),
    onRetryLastError: vi.fn(),
    onOpenFile: vi.fn(),
    ...overrides,
  };
}

describe('web-ui event bus', () => {
  it('publishes and unsubscribes events', () => {
    const bus = createWebUiEventBus();
    const listener = vi.fn();
    const unsubscribe = bus.subscribe(listener);

    bus.publish({ type: 'chat.send' });
    bus.publish({ type: 'activity.select', activity: 'skills' });
    bus.publish({ type: 'instructions.change', value: 'Always use a workspace Skill.' });
    bus.publish({
      type: 'file.open',
      path: '/workspace/src/app.ts',
      options: { revealInFileTree: true },
    });
    unsubscribe();
    bus.publish({ type: 'chat.stop' });

    expect(listener).toHaveBeenCalledTimes(4);
    expect(listener).toHaveBeenCalledWith({ type: 'chat.send' } satisfies WebUiEvent);
    expect(listener).toHaveBeenCalledWith({
      type: 'activity.select',
      activity: 'skills',
    } satisfies WebUiEvent);
    expect(listener).toHaveBeenCalledWith({
      type: 'instructions.change',
      value: 'Always use a workspace Skill.',
    } satisfies WebUiEvent);
    expect(listener).toHaveBeenCalledWith({
      type: 'file.open',
      path: '/workspace/src/app.ts',
      options: { revealInFileTree: true },
    } satisfies WebUiEvent);
  });

  it('publishes the subagents toggle event', () => {
    const bus = createWebUiEventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    bus.publish({ type: 'chat.subagents.toggle', enabled: true });

    expect(listener).toHaveBeenCalledWith({
      type: 'chat.subagents.toggle',
      enabled: true,
    } satisfies WebUiEvent);
  });

  it('publishes thinking control events', () => {
    const bus = createWebUiEventBus();
    const listener = vi.fn();
    bus.subscribe(listener);

    bus.publish({ type: 'chat.thinking.toggle', enabled: false });
    bus.publish({ type: 'chat.thinkingEffort.select', effort: 'high' });

    expect(listener).toHaveBeenCalledWith({
      type: 'chat.thinking.toggle',
      enabled: false,
    } satisfies WebUiEvent);
    expect(listener).toHaveBeenCalledWith({
      type: 'chat.thinkingEffort.select',
      effort: 'high',
    } satisfies WebUiEvent);
  });
});

describe('web-ui timeline state helpers', () => {
  it('keeps a normalized state API for timeline updates', () => {
    let state = createTimelineState();
    state = reduceTimelineStateEvent(
      state,
      { type: 'assistant_text_delta', messageId: 'm1', text: 'hel' },
      1,
    );
    state = reduceTimelineStateEvent(
      state,
      { type: 'assistant_text_delta', messageId: 'm1', text: 'lo' },
      2,
    );

    expect(state.order).toEqual(['assistant_m1']);
    expect(state.byId.assistant_m1).toMatchObject({ type: 'assistant', text: 'hello' });
    expect(timelineItemsFromState(state)).toHaveLength(1);
  });
});

describe('web-ui chat timeline', () => {
  it('detects whether the scroll viewport is near the bottom', () => {
    expect(isNearBottom(1000, 552, 400)).toBe(true);
    expect(isNearBottom(1000, 500, 400)).toBe(false);
  });

  it('keeps following tail when content grows without user scrolling upward', () => {
    expect(
      getNextTailFollowState({
        followingTail: true,
        previousScrollTop: 500,
        scrollTop: 500,
        scrollHeight: 1200,
        clientHeight: 400,
      }).followingTail,
    ).toBe(true);
  });

  it('stops following tail after a user scrolls upward beyond the threshold', () => {
    expect(
      getNextTailFollowState({
        followingTail: true,
        previousScrollTop: 600,
        scrollTop: 597,
        scrollHeight: 1200,
        clientHeight: 400,
      }).followingTail,
    ).toBe(false);
  });

  it('does not immediately resume following when an upward scroll remains near the bottom', () => {
    expect(
      getNextTailFollowState({
        followingTail: true,
        previousScrollTop: 600,
        scrollTop: 590,
        scrollHeight: 1000,
        clientHeight: 400,
      }).followingTail,
    ).toBe(false);
  });

  it('restores following tail when the viewport returns to the bottom', () => {
    expect(
      getNextTailFollowState({
        followingTail: false,
        previousScrollTop: 500,
        scrollTop: 552,
        scrollHeight: 1000,
        clientHeight: 400,
      }).followingTail,
    ).toBe(true);
  });

  it.each([
    { name: 'idle', running: false, trailingAssistant: false, waitingPermission: false },
    { name: 'active tail', running: true, trailingAssistant: false, waitingPermission: false },
    { name: 'non-tail', running: true, trailingAssistant: true, waitingPermission: false },
    { name: 'permission wait', running: true, trailingAssistant: false, waitingPermission: true },
  ])(
    'aligns thinking visibility and auto-follow for $name',
    ({ running, trailingAssistant, waitingPermission }) => {
      const base: TimelineItem[] = [
        {
          type: 'thinking',
          id: 'thinking_1',
          messageId: 'm1',
          text: 'first chunk',
          redacted: false,
          createdAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ];
      if (trailingAssistant) {
        base.push({
          type: 'assistant',
          id: 'assistant_1',
          messageId: 'm2',
          text: 'The model is answering.',
          streaming: true,
          createdAt: 1700000000001,
          updatedAt: 1700000000001,
        });
      }
      const updated = base.map((item) =>
        item.type === 'thinking' ? { ...item, text: 'first chunk plus more thinking text' } : item,
      );
      const pendingPermissions: PermissionRequestEvent[] = waitingPermission
        ? [
            {
              type: 'permission_request',
              requestId: 'permission_1',
              toolName: 'Read',
              input: {},
              message: 'Allow reading the file?',
            },
          ]
        : [];
      const working = running && pendingPermissions.length === 0;

      const render = (items: TimelineItem[]) =>
        renderToString(
          React.createElement(ChatTimeline, timelineProps({ items, running, pendingPermissions })),
        );
      const before = render(base);
      const after = render(updated);
      if (working && !trailingAssistant) {
        expect(before).toContain('first chunk');
        expect(after).toContain('first chunk plus more thinking text');
        expect(buildTimelineAutoFollowSignature(updated, working)).not.toBe(
          buildTimelineAutoFollowSignature(base, working),
        );
      } else {
        expect(before).not.toContain('first chunk');
        expect(after).not.toContain('first chunk');
        expect(after).toBe(before);
        expect(buildTimelineAutoFollowSignature(updated, working)).toBe(
          buildTimelineAutoFollowSignature(base, working),
        );
      }
    },
  );

  it('changes auto-follow when visible assistant text grows', () => {
    const base = [
      {
        type: 'assistant',
        id: 'assistant_1',
        messageId: 'm1',
        text: 'hello',
        streaming: true,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const updated = [{ ...base[0], text: 'hello world' }] satisfies TimelineItem[];

    expect(buildTimelineAutoFollowSignature(updated, true)).not.toBe(
      buildTimelineAutoFollowSignature(base, true),
    );
  });

  it('renders the timeline list for a non-empty running timeline', () => {
    const items = [
      {
        type: 'assistant',
        id: 'assistant_1',
        messageId: 'm1',
        text: '正在处理文件。',
        streaming: false,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: true,
          runStartedAt: 1700000000000,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('chat-timeline');
    expect(timeline).toContain('chat-timeline-list');
  });

  it('distinguishes output limits, assembly conflicts, malformed JSON, and schema errors', () => {
    const codes = [
      ['MODEL_OUTPUT_LIMIT', 'The model reached its output limit'],
      ['MODEL_TOOL_CALL_ASSEMBLY_CONFLICT', 'Tool argument stream assembly conflicted'],
      ['MODEL_MALFORMED_TOOL_CALL', 'Tool arguments were not valid JSON'],
      ['TOOL_INPUT_SCHEMA_INVALID', 'Tool arguments did not match the tool contract'],
    ] as const;
    const items: TimelineItem[] = codes.map(([code], index) => ({
      type: 'runtime_error' as const,
      id: `runtime_error_${index}`,
      message: `provider fallback ${index}`,
      code,
      createdAt: 1700000000000 + index,
      updatedAt: 1700000000000 + index,
    }));
    items.push({
      type: 'runtime_error',
      id: 'runtime_error_recovery_exhausted',
      message: 'directed retry failed',
      code: 'TOOL_INPUT_RECOVERY_EXHAUSTED',
      error: {
        details: { primaryErrorCode: 'MODEL_TOOL_CALL_ASSEMBLY_CONFLICT' },
      },
      createdAt: 1700000000100,
      updatedAt: 1700000000100,
    });
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          pendingPermissions: [],
          onResolvePermission: vi.fn(),
          onRetryLastError: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    for (const [, label] of codes) expect(timeline).toContain(label);
    expect(timeline.match(/Tool argument stream assembly conflicted/g)).toHaveLength(2);
  });

  it('renders WebSearch status and source links', () => {
    const items = [
      {
        type: 'tool',
        id: 'tool_websearch',
        toolUseId: 'websearch_1',
        toolName: 'WebSearch',
        input: { query: 'latest qwen docs' },
        status: 'succeeded',
        progress: [],
        result: {
          query: 'latest qwen docs',
          resultCount: 1,
          sources: [{ title: 'Qwen docs', url: 'https://example.test/qwen' }],
        },
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('WebSearch');
    expect(timeline).toContain('Found 1 result');
    expect(timeline).toContain('Qwen docs');
    expect(timeline).toContain('href="https://example.test/qwen"');
  });

  it('renders AskUserQuestion permission UI without generic allow controls', () => {
    const input = {
      questions: [
        {
          question: 'Which API surface should be added?',
          header: 'API',
          options: [
            {
              label: 'Core contract (Recommended)',
              description: 'Add a browser-safe protocol and reuse it in apps.',
            },
            {
              label: 'UI-only',
              description: 'Handle the question only inside the web app.',
            },
          ],
        },
      ],
    };
    const items = [
      {
        type: 'permission',
        id: 'permission_ask',
        requestId: 'ask_1',
        toolName: 'AskUserQuestion',
        input,
        message: 'Answer questions?',
        status: 'pending',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const pendingPermission = {
      type: 'permission_request',
      requestId: 'ask_1',
      toolName: 'AskUserQuestion',
      input,
      message: 'Answer questions?',
    } satisfies PermissionRequestEvent;
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          pendingPermissions: [pendingPermission],
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('Which API surface should be added?');
    expect(timeline).toContain('Core contract (Recommended)');
    expect(timeline).toContain('Other');
    expect(timeline).toContain('Submit answers');
    expect(timeline).not.toContain('Allow all');
  });

  it('shows a split allow button with similar and all in a closed dropdown', () => {
    const renderPermission = (toolName: 'Write' | 'Delete') => {
      const items = [
        {
          type: 'permission',
          id: `permission_${toolName}`,
          requestId: `permission_${toolName}`,
          toolName,
          input: { filePath: '/workspace/example.txt' },
          message: `${toolName} file?`,
          status: 'pending',
          createdAt: 1700000000000,
          updatedAt: 1700000000000,
        },
      ] satisfies TimelineItem[];
      const pendingPermission = {
        type: 'permission_request',
        requestId: `permission_${toolName}`,
        toolName,
        input: { filePath: '/workspace/example.txt' },
        message: `${toolName} file?`,
      } satisfies PermissionRequestEvent;
      return renderToString(
        React.createElement(
          ChatTimeline,
          timelineProps({
            items,
            running: false,
            pendingPermissions: [pendingPermission],
            onResolvePermission: vi.fn(),
            onOpenFile: vi.fn(),
          }),
        ),
      );
    };

    const writeTimeline = renderPermission('Write');
    expect(writeTimeline).toContain('Allow similar');
    expect(writeTimeline).toContain('Allow all');
    expect(writeTimeline).toContain('permission-allow-split');
    expect(writeTimeline).toContain('<details class="permission-allow-menu">');
    expect(writeTimeline).not.toContain('<details class="permission-allow-menu" open');
    expect(writeTimeline).not.toContain('Allow all deletes');
    expect(writeTimeline).not.toContain('permission-card danger');
    expect(writeTimeline).not.toContain('danger-primary-button');

    const deleteTimeline = renderPermission('Delete');
    expect(deleteTimeline).toContain('Allow similar');
    expect(deleteTimeline).toContain('Allow all');
    expect(deleteTimeline).not.toContain('Allow all creates/edits');
    expect(deleteTimeline).toContain('permission-card danger active');
    expect(deleteTimeline).toContain('primary-button danger-primary-button permission-allow-main');
  });

  it('hides the running timer while a permission request is waiting', () => {
    const input = {
      questions: [
        {
          question: 'Which option?',
          header: 'Choice',
          options: [
            { label: 'A', description: 'First option.' },
            { label: 'B', description: 'Second option.' },
          ],
        },
      ],
    };
    const items = [
      {
        type: 'permission',
        id: 'permission_waiting',
        requestId: 'permission_waiting',
        toolName: 'AskUserQuestion',
        input,
        message: 'Answer questions?',
        status: 'pending',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const pendingPermission = {
      type: 'permission_request',
      requestId: 'permission_waiting',
      toolName: 'AskUserQuestion',
      input,
      message: 'Answer questions?',
    } satisfies PermissionRequestEvent;
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: true,
          runStartedAt: 1700000000000,
          pendingPermissions: [pendingPermission],
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('Which option?');
    expect(timeline).not.toContain('Agent is working');
  });

  it('adds resumed run time to the elapsed timer offset', () => {
    expect(getRunningElapsedMs(1_000, 3_500, 4_000)).toBe(6_500);
    expect(getRunningElapsedMs(undefined, 3_500, 4_000)).toBe(4_000);
  });

  it('renders file read timeline items without opening controls', () => {
    const items = [
      {
        type: 'file_read',
        id: 'file_read_1',
        toolUseId: 'read_1',
        filePath: '/workspace/src/example.ts',
        startLine: 1,
        numLines: 20,
        totalLines: 20,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('Read file');
    expect(timeline).toContain('/workspace/src/example.ts');
    expect(timeline).not.toContain('<button');
  });

  it('shows compact workspace operation error details', () => {
    const items = [
      {
        type: 'tool',
        id: 'tool_read_error',
        toolUseId: 'read_error',
        toolName: 'Read',
        input: { file_path: '/workspace/missing.md' },
        status: 'error',
        progress: [],
        result: new Error('File does not exist.'),
        isError: true,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
      {
        type: 'tool',
        id: 'tool_glob_ok',
        toolUseId: 'glob_ok',
        toolName: 'Glob',
        input: { pattern: '**/*.md', path: '/workspace' },
        status: 'succeeded',
        progress: [],
        result: ['README.md'],
        createdAt: 1700000000001,
        updatedAt: 1700000000001,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('status-pill error');
    expect(timeline).toContain('errors');
    expect(timeline).toContain('/workspace/missing.md');
    expect(timeline).toContain('File does not exist.');
    expect(timeline).not.toContain('>{}</pre>');
  });

  it('keeps workspace operation groups collapsed by default', () => {
    const items = [
      {
        type: 'tool',
        id: 'tool_read_running',
        toolUseId: 'read_running',
        toolName: 'Read',
        input: { file_path: '/workspace/a.md' },
        status: 'running',
        progress: [],
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
      {
        type: 'tool',
        id: 'tool_glob_ok',
        toolUseId: 'glob_ok',
        toolName: 'Glob',
        input: { pattern: '**/*.md' },
        status: 'succeeded',
        progress: [],
        result: ['README.md'],
        createdAt: 1700000000001,
        updatedAt: 1700000000001,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: true,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('workspace operations');
    expect(timeline).toContain('tool-group-card');
    expect(timeline).not.toContain('open=""');
  });

  it('renders subagent cards with activity and elapsed summaries', () => {
    const items = [
      {
        type: 'subagent',
        id: 'subagent_page',
        agentId: 'agent_page',
        agentType: 'page-worker',
        description: 'Generate page',
        async: false,
        status: 'running',
        eventCount: 2,
        latestEventType: 'tool_use_start',
        latestActivity: 'Running Read',
        startedAt: 1700000000000,
        createdAt: 1700000000000,
        updatedAt: 1700000000100,
      },
      {
        type: 'subagent',
        id: 'subagent_api',
        agentId: 'agent_api',
        agentType: 'api-worker',
        description: 'Generate API',
        async: false,
        status: 'succeeded',
        eventCount: 3,
        latestEventType: 'result',
        latestActivity: 'Completed',
        startedAt: 1700000000000,
        completedAt: 1700000042000,
        durationMs: 42000,
        result: 'api done',
        createdAt: 1700000000000,
        updatedAt: 1700000042000,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('page-worker');
    expect(timeline).toContain('Subagent');
    expect(timeline).toContain('subagent-card');
    expect(timeline).toContain('Generate page');
    expect(timeline).toContain('Running Read');
    expect(timeline).toContain('api-worker');
    expect(timeline).toContain('42s');
    expect(timeline).toContain('api done');
  });

  it('omits collapsed thinking body text during SSR', () => {
    const items = [
      {
        type: 'thinking',
        id: 'thinking_1',
        messageId: 'm1',
        text: 'hidden thinking stream',
        redacted: false,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('chat-timeline-list');
    expect(timeline).not.toContain('hidden thinking stream');
  });

  it('renders main chat timeline labels in Chinese and keeps unknown tool names raw', async () => {
    await changeLanguage('zh-CN');
    const items = [
      {
        type: 'file_change',
        id: 'file_change_create',
        mode: 'write_create',
        filePath: '/workspace/菜单.menu.json',
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      },
      {
        type: 'tool',
        id: 'tool_custom',
        toolUseId: 'custom_1',
        toolName: 'CustomTool',
        input: { path: '/workspace/example.json' },
        status: 'succeeded',
        progress: [],
        result: 'ok',
        createdAt: 1700000000001,
        updatedAt: 1700000000001,
      },
      {
        type: 'tool',
        id: 'tool_read',
        toolUseId: 'read_1',
        toolName: 'Read',
        input: { file_path: '/workspace/example.json' },
        status: 'succeeded',
        progress: [],
        result: 'ok',
        createdAt: 1700000000002,
        updatedAt: 1700000000002,
      },
      {
        type: 'tool',
        id: 'tool_attachment',
        toolUseId: 'attachment_1',
        toolName: 'ReadAttachment',
        input: { id: 'att_1' },
        status: 'succeeded',
        progress: [],
        result: 'ok',
        createdAt: 1700000000003,
        updatedAt: 1700000000003,
      },
      {
        type: 'tool',
        id: 'tool_skill_generated',
        toolUseId: 'skill_tool_1',
        toolName: 'skill_locode_generate_locode_id',
        input: { count: 1 },
        status: 'succeeded',
        progress: [],
        result: 'ok',
        createdAt: 1700000000004,
        updatedAt: 1700000000004,
      },
    ] satisfies TimelineItem[];
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items,
          running: false,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('文件已创建');
    // Only the adjacent Read and ReadAttachment entries form a compact group.
    expect(timeline).toContain('2 个工作区操作');
    expect(timeline).toContain('读取');
    expect(timeline).toContain('读取附件');
    expect(timeline).toContain('技能工具');
    expect(timeline).toContain('skill_locode_generate_locode_id');
    expect(timeline).toContain('CustomTool');
  });

  it('renders session and running labels in Chinese', async () => {
    await changeLanguage('zh-CN');
    const state = reduceTimelineStateEvent(
      createTimelineState(),
      {
        type: 'session_init',
        sessionId: 'session_1',
        tools: ['Read', 'Write'],
        agents: ['worker'],
        skills: ['locode'],
      },
      1700000000000,
    );
    const timeline = renderToString(
      React.createElement(
        ChatTimeline,
        timelineProps({
          items: timelineItemsFromState(state),
          running: true,
          runStartedAt: 1700000000000,
          onResolvePermission: vi.fn(),
          onOpenFile: vi.fn(),
        }),
      ),
    );

    expect(timeline).toContain('会话就绪');
    expect(timeline).toContain('2 个工具 · 1 个子代理 · 1 个技能');
    expect(timeline).toContain('助手正在工作');
    expect(timeline).not.toContain('Session ready');
    expect(timeline).not.toContain('Agent 正在工作');
  });

  it('renders the composer placeholder in Chinese', async () => {
    await changeLanguage('zh-CN');
    const composer = renderToString(
      React.createElement(Composer, {
        engineLabel: 'ShenBi Max',
        chatMode: 'assistant',
        prompt: '',
        attachments: [],
        atSuggestions: [],
        commandSuggestions: [],
        statusItems: [],
        running: false,
        canSend: false,
        onChatModeChange: vi.fn(),
        onPromptChange: vi.fn(),
        onAtQueryChange: vi.fn(),
        onSelectAtSuggestion: vi.fn(),
        onCommandQueryChange: vi.fn(),
        onSelectCommandSuggestion: vi.fn(),
        onCompleteCommand: vi.fn(),
        onAttachFiles: vi.fn(),
        onClearAttachment: vi.fn(),
        onSend: vi.fn(),
        onStop: vi.fn(),
      }),
    );

    expect(composer).toContain('消息 ShenBi Max...');
  });

  it('renders the running composer and slash command menu in Chinese', async () => {
    await changeLanguage('zh-CN');
    const composer = renderToString(
      React.createElement(Composer, {
        prompt: '/',
        engineLabel: 'ShenBi Max',
        chatMode: 'assistant',
        attachments: [],
        atSuggestions: [],
        commandQuery: '',
        commandSuggestions: buildCommandSuggestions('', true),
        statusItems: [],
        running: true,
        canSend: false,
        onChatModeChange: vi.fn(),
        onPromptChange: vi.fn(),
        onAtQueryChange: vi.fn(),
        onSelectAtSuggestion: vi.fn(),
        onCommandQueryChange: vi.fn(),
        onSelectCommandSuggestion: vi.fn(),
        onCompleteCommand: vi.fn(),
        onAttachFiles: vi.fn(),
        onClearAttachment: vi.fn(),
        onSend: vi.fn(),
        onStop: vi.fn(),
      }),
    );

    expect(composer).toContain('ShenBi Max 正在运行；可使用 /context');
    expect(composer).toContain('/help');
    expect(composer).toContain('显示可用的 Web 聊天命令。');
    expect(composer).toContain('助手运行时不可用');
    expect(composer).not.toContain('Agent 正在运行');
    expect(composer).not.toContain('Unavailable while the agent is running');
  });

  it('keeps empty session title layout space but renders no title text', () => {
    const emptyTitle = renderToString(
      React.createElement(SessionTitleEditor, {
        currentSessionId: 's1',
        currentSessionTitle: '',
        canManageSessions: true,
        onRenameSession: vi.fn(),
      }),
    );
    const titled = renderToString(
      React.createElement(SessionTitleEditor, {
        currentSessionId: 's1',
        currentSessionTitle: '库存管理接口',
        canManageSessions: true,
        onRenameSession: vi.fn(),
      }),
    );

    expect(emptyTitle).toContain('chat-session-title empty');
    expect(emptyTitle).not.toContain('<strong');
    expect(titled).toContain('chat-session-title');
    expect(titled).toContain('库存管理接口');
  });
});

describe('web-ui file tree flattening', () => {
  const tree: FileNode[] = [
    {
      name: 'src',
      path: '/workspace/src',
      isFile: false,
      isDirectory: true,
      children: [
        { name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false },
        { name: 'README.md', path: '/workspace/src/README.md', isFile: true, isDirectory: false },
      ],
    },
    { name: 'package.json', path: '/workspace/package.json', isFile: true, isDirectory: false },
  ];

  it('flattens expanded and filtered rows', () => {
    expect(
      flattenFileTree(tree, new Set(['/workspace/src']), '').map((row) => row.node.path),
    ).toEqual([
      '/workspace/src',
      '/workspace/src/app.ts',
      '/workspace/src/README.md',
      '/workspace/package.json',
    ]);
    expect(flattenFileTree(tree, new Set(), 'read').map((row) => row.node.path)).toEqual([
      '/workspace/src',
      '/workspace/src/README.md',
    ]);
  });

  it('defaults to expanding only top-level directories', () => {
    const deepTree: FileNode[] = [
      {
        name: 'src',
        path: '/workspace/src',
        isFile: false,
        isDirectory: true,
        children: [
          {
            name: 'components',
            path: '/workspace/src/components',
            isFile: false,
            isDirectory: true,
            children: [],
          },
        ],
      },
      {
        name: '.claude',
        path: '/workspace/.claude',
        isFile: false,
        isDirectory: true,
        children: [
          {
            name: 'skills',
            path: '/workspace/.claude/skills',
            isFile: false,
            isDirectory: true,
            children: [],
          },
        ],
      },
    ];

    expect([...collectDefaultExpandedDirectoryPaths(deepTree)]).toEqual(['/workspace/src']);
  });

  it('collects ancestor directories for a selected file', () => {
    const deepTree: FileNode[] = [
      {
        name: 'src',
        path: '/workspace/src',
        isFile: false,
        isDirectory: true,
        children: [
          {
            name: 'components',
            path: '/workspace/src/components',
            isFile: false,
            isDirectory: true,
            children: [
              {
                name: 'Button.tsx',
                path: '/workspace/src/components/Button.tsx',
                isFile: true,
                isDirectory: false,
              },
            ],
          },
        ],
      },
      { name: 'README.md', path: '/workspace/README.md', isFile: true, isDirectory: false },
    ];

    expect(
      collectAncestorDirectoryPathsForFile(deepTree, '/workspace/src/components/Button.tsx'),
    ).toEqual(['/workspace/src', '/workspace/src/components']);
    expect(collectAncestorDirectoryPathsForPath(deepTree, '/workspace/src/components')).toEqual([
      '/workspace/src',
    ]);
    expect(collectAncestorDirectoryPathsForFile(deepTree, '/workspace/README.md')).toEqual([]);
    expect(collectAncestorDirectoryPathsForFile(deepTree, '/workspace/missing.ts')).toEqual([]);
  });
});

describe('web-ui components', () => {
  it.each([
    { subagentsEnabled: false, hasRun: false },
    { subagentsEnabled: true, hasRun: false },
    { subagentsEnabled: false, hasRun: true },
  ])(
    'renders public components with subagents enabled=$subagentsEnabled and run=$hasRun',
    ({ subagentsEnabled, hasRun }) => {
      const bus = createWebUiEventBus();
      const chat = renderToString(
        React.createElement(ChatPanel, {
          bus,
          snapshot: {
            engineId: 'claude',
            engineOptions: [{ id: 'claude', label: 'ShenBi Max' }],
            capabilities: {
              mcp: true,
              skills: true,
              forkSkills: true,
              subagents: true,
              planMode: true,
              designMode: true,
              thinking: true,
              attachments: true,
              permissions: true,
              compaction: true,
              lsp: true,
              webFetch: true,
            },
            items: [],
            rawEvents: [],
            running: false,
            hostStatus: 'ready',
            modelOptions: {
              defaultProvider: 'openai',
              defaultModel: 'gpt-test',
              providers: [{ provider: 'openai', models: ['gpt-test'], defaultModel: 'gpt-test' }],
            },
            modelSelection: { provider: 'openai', model: 'gpt-test' },
            modelSelectorFocusToken: 0,
            chatMode: 'assistant',
            subagentsEnabled,
            subagentSquad: hasRun
              ? {
                  availableModels: [],
                  primaryModel: 'gpt-test',
                  roleModels: {},
                  runs: [
                    {
                      runId: 'review_1',
                      rootRunId: 'main_1',
                      traceId: 'trace_1',
                      agentId: 'reviewer',
                      displayName: 'UI reviewer',
                      colorIndex: 0,
                      role: 'reviewer',
                      description: 'Review the page',
                      access: 'read',
                      writeScopes: [],
                      state: 'completed',
                      background: false,
                      createdAt: '2026-01-01T00:00:00.000Z',
                      updatedAt: '2026-01-01T00:01:00.000Z',
                    },
                  ],
                }
              : undefined,
            thinkingEnabled: true,
            thinkingEffort: 'medium',
            prompt: '',
            attachments: [],
            atSuggestions: [],
            commandSuggestions: [],
            statusItems: [],
            contextUsage: {
              status: 'ok',
              messageCount: 2,
              inputTokensEstimate: 1234,
              maxInputTokens: 40000,
              compactAt: 36000,
              blockAt: 39000,
              mode: 'compact',
            },
            canSend: false,
            canClearSessionHistory: true,
            currentSessionId: 's1',
            currentSessionTitle: 'Workspace setup',
            sessions: [
              {
                sessionId: 's1',
                title: 'Workspace setup',
                updatedAt: '2026-01-01T00:00:00.000Z',
                messageCount: 2,
                active: true,
              },
            ],
            canManageSessions: true,
          },
        }),
      );
      const files = renderToString(
        React.createElement(FileSidebar, {
          bus,
          snapshot: {
            tree: [],
            filter: '',
            loading: false,
            canClear: false,
          },
        }),
      );
      const skills = renderToString(
        React.createElement(SkillSidebar, {
          bus,
          snapshot: {
            skills: [
              {
                name: 'reviewer',
                description: 'Review workspace files',
                relativePath: '.claude/skills/reviewer/SKILL.md',
                skillFilePath: '/workspace/.claude/skills/reviewer/SKILL.md',
                deletePath: '/workspace/.claude/skills/reviewer',
                deleteIsDirectory: true,
                hidden: true,
                userInvocable: false,
                paths: ['src/**'],
                frontmatterErrors: ['Invalid frontmatter line 1: nope'],
              },
            ],
            filter: '',
            loading: false,
            importing: false,
          },
        }),
      );
      const instructions = renderToString(
        React.createElement(InstructionsSidebar, {
          bus,
          snapshot: {
            content: 'Always use the locode Skill for lowcode definitions.',
            status: 'dirty',
          },
        }),
      );
      const layout = renderToString(
        React.createElement(WorkbenchLayout, {
          layoutRef: React.createRef<HTMLElement>(),
          layoutStyle: {},
          activeActivity: 'instructions',
          bus,
          fileSidebar: React.createElement('aside', null, 'Files pane'),
          skillSidebar: React.createElement('aside', null, 'Skills pane'),
          instructionsSidebar: React.createElement('aside', null, 'Instructions pane'),
          editorPane: React.createElement('section', null, 'Editor'),
          chatPanel: React.createElement('section', null, 'Chat'),
        }),
      );

      expect(chat).toContain('Workspace setup');
      expect(chat).toContain('New session');
      expect(chat).toContain('Session history');
      expect(chat).toContain('openai/gpt-test');
      expect(chat).toContain('role="switch"');
      expect(chat).toContain(`aria-checked="${subagentsEnabled}"`);
      expect(chat).toContain('Subagents');
      expect(chat).toContain('Think');
      expect(chat).toContain('aria-pressed="true"');
      expect(chat).toContain('context-ring');
      expect(chat).toContain('Auto-compact at: 36,000');
      const headerIndex = chat.indexOf('class="chat-header"');
      const squadIndex = chat.indexOf('class="agent-squad');
      const timelineIndex = chat.indexOf('class="chat-timeline-shell"');
      const composerIndex = chat.indexOf('class="composer');
      expect(headerIndex).toBeGreaterThanOrEqual(0);
      if (subagentsEnabled || hasRun) {
        expect(squadIndex).toBeGreaterThan(headerIndex);
        expect(timelineIndex).toBeGreaterThan(squadIndex);
        if (hasRun) {
          expect(chat).toContain('0 in progress / 1 completed / 0 errors');
          expect(chat).not.toContain('UI reviewer');
        }
      } else {
        expect(squadIndex).toBe(-1);
        expect(timelineIndex).toBeGreaterThan(headerIndex);
      }
      expect(composerIndex).toBeGreaterThan(timelineIndex);
      expect(files).toContain('Files');
      expect(skills).toContain('reviewer');
      expect(skills).toContain('frontmatter error');
      expect(instructions).toContain('AGENTS.md');
      expect(instructions).toContain('/workspace/.claude/AGENTS.md');
      expect(instructions).toContain('unsaved');
      expect(layout).toContain('Instructions pane');
      expect(layout).toContain('aria-pressed="true"');
    },
  );

  it('formats result duration next to the stop reason', () => {
    expect(
      formatResultSummary({
        type: 'result',
        id: 'result_1',
        text: '',
        isError: false,
        stopReason: 'stop',
        durationMs: 291000,
        createdAt: 1700000000000,
        updatedAt: 1700000000000,
      }),
    ).toBe('Stop: stop · Elapsed: 4m 51s');
  });
});
