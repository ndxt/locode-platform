import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import { ChatTimeline } from '../packages/web-ui/src/chat/ChatTimeline.js';
import {
  reduceTimelineEvent,
  resolveTimelinePermission,
} from '../packages/web-ui/src/chat/timelineReducer.js';
import { toolDisplayStatus } from '../packages/web-ui/src/chat/toolPermissionStatus.js';
import type { TimelineItem, ToolTimelineItem } from '../packages/web-ui/src/chat/types.js';

const decisions: [PermissionDecision, string, string][] = [
  [{ behavior: 'allow' }, 'allow', '已授权'],
  [{ behavior: 'allow', scope: 'similar' }, 'allow_similar', '已授权类似'],
  [{ behavior: 'allow', scope: 'session' }, 'allow_all', '已授权所有'],
  [{ behavior: 'deny', message: 'Denied by user' }, 'deny', '已拒绝'],
];

function pendingItems(toolUseId = 'tool-1', requestId = 'permission-1'): TimelineItem[] {
  return reduceTimelineEvent(
    reduceTimelineEvent(
      [],
      {
        type: 'tool_use_start',
        toolUseId,
        toolName: 'mcp__db__create_draft_table',
        input: {},
      },
      1,
    ),
    {
      type: 'permission_request',
      requestId,
      toolUseId,
      toolName: 'mcp__db__create_draft_table',
      input: {},
      message: 'Create draft?',
    },
    2,
  );
}

function renderTimeline(items: TimelineItem[]): string {
  return renderToStaticMarkup(
    React.createElement(ChatTimeline, {
      items,
      running: true,
      pendingPermissions: [],
      onResolvePermission: vi.fn(),
      onRetryLastError: vi.fn(),
      onOpenFile: vi.fn(),
    }),
  );
}

beforeEach(async () => {
  await changeLanguage('zh-CN');
});

describe('tool permission status', () => {
  it.each(decisions)('synchronizes tool and permission cards for %j', (decision, status, label) => {
    for (const resolve of [
      (items: TimelineItem[]) => resolveTimelinePermission(items, 'permission-1', decision, 3),
      (items: TimelineItem[]) =>
        reduceTimelineEvent(
          items,
          {
            type: 'permission_resolved',
            requestId: 'permission-1',
            decision,
          },
          3,
        ),
    ]) {
      const items = resolve(pendingItems());
      const tool = items.find((item): item is ToolTimelineItem => item.type === 'tool')!;
      expect(tool.status).toBe(decision.behavior === 'deny' ? 'error' : 'running');
      expect(toolDisplayStatus(tool)).toBe(status);
      const html = renderTimeline(items);
      expect(html).not.toContain('等待授权');
      expect(html.split(label)).toHaveLength(3);
    }
  });

  it.each(decisions)(
    'repairs an already resolved older timeline for %j without a new event',
    (decision, _status, label) => {
      const items = pendingItems().map((item) =>
        item.type === 'permission' ? { ...item, status: decision.behavior, decision } : item,
      );
      const html = renderTimeline(items);
      expect(html).not.toContain('等待授权');
      expect(html.split(label)).toHaveLength(3);
      // Rendering must not mutate the stored timeline.
      expect(items[0]).toMatchObject({ status: 'waiting_permission' });
    },
  );

  it.each([false, true])(
    'preserves the actual tool result, error=%s, after authorization',
    (isError) => {
      let items = resolveTimelinePermission(pendingItems(), 'permission-1', {
        behavior: 'allow',
        scope: 'similar',
      });
      items = reduceTimelineEvent(items, {
        type: 'tool_result',
        toolUseId: 'tool-1',
        result: isError ? 'Request timeout' : 'Saved',
        isError,
      });
      // A duplicate/late resolved event must not turn a completed tool into a running tool.
      items = resolveTimelinePermission(items, 'permission-1', {
        behavior: 'allow',
        scope: 'similar',
      });
      const tool = items[0] as ToolTimelineItem;
      expect(toolDisplayStatus(tool)).toBe(isError ? 'error' : 'succeeded');
      expect(renderTimeline(items)).toContain('已授权类似');
      expect(renderTimeline(items)).not.toContain('等待授权');
    },
  );

  it('updates only the matching tool when multiple approvals are pending', () => {
    const items = resolveTimelinePermission(
      [...pendingItems(), ...pendingItems('tool-2', 'permission-2')],
      'permission-1',
      { behavior: 'allow', scope: 'session' },
    );
    expect(items.find((item) => item.type === 'tool' && item.toolUseId === 'tool-2')).toMatchObject(
      { status: 'waiting_permission' },
    );
  });
});
