/* @vitest-environment jsdom */
import { act } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  McpActivityController,
  McpActivityControllerSnapshot,
  McpActivityOperationRecord,
} from './controller';
import { McpActivityIcon, McpActivityPanel } from './McpActivityPanel';

vi.mock('@shenbi/monaco-tools', () => ({ MonacoDiffContent: () => null }));

const record: McpActivityOperationRecord = {
  operationId: 'operation-1',
  eventId: 'event-1',
  phase: 'succeeded',
  status: 'succeeded',
  toolName: 'artifact_commit',
  occurredAt: '2026-08-13T00:00:00.000Z',
  updatedAt: 1,
  targets: [
    {
      target: {
        targetId: 'target-1',
        kind: 'file',
        fileId: 'page-1',
        surface: 'page',
        action: 'updated',
      },
      outcome: 'background',
    },
  ],
  unread: true,
  source: 'mcp',
};

function createController(snapshot: McpActivityControllerSnapshot) {
  return {
    subscribe: () => () => undefined,
    getSnapshot: () => snapshot,
    markAllRead: vi.fn(),
    setFollowMode: vi.fn(),
    clear: vi.fn(),
    openTarget: vi.fn(async () => true),
  } as unknown as McpActivityController;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('McpActivityPanel accessibility', () => {
  it('keeps activities unread while the document is hidden and marks them read on return', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const controller = createController({
      records: [record],
      unreadCount: 1,
      followMode: 'smart',
    });

    render(<McpActivityPanel controller={controller} />);
    expect(controller.markAllRead).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    hasFocus.mockReturnValue(true);
    act(() => document.dispatchEvent(new Event('visibilitychange')));

    expect(controller.markAllRead).toHaveBeenCalledTimes(1);
  });

  it('exposes switch help, activity status, and destructive controls by accessible name', () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const controller = createController({
      records: [record],
      unreadCount: 1,
      followMode: 'smart',
    });

    render(<McpActivityPanel controller={controller} />);

    expect(screen.getByRole('region', { name: 'MCP 活动' })).toBeTruthy();
    expect(screen.getByRole('log', { name: 'MCP 活动记录' })).toBeTruthy();
    const followSwitch = screen.getByRole('switch', { name: '智能跟随' });
    const descriptionId = followSwitch.getAttribute('aria-describedby');
    expect(descriptionId).toBeTruthy();
    expect(document.getElementById(descriptionId ?? '')?.textContent).toBe(
      '自动切换到 MCP 最新完成的资源，输入、弹窗或拖拽操作时暂缓',
    );
    fireEvent.click(followSwitch);
    expect(controller.setFollowMode).toHaveBeenCalledWith('off');
    expect(screen.getByText('成功')).toBeTruthy();
    expect((screen.getByRole('button', { name: '清空活动' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('announces unread activity counts independently of the visual badge', () => {
    const controller = createController({
      records: [record],
      unreadCount: 1,
      followMode: 'smart',
    });

    render(<McpActivityIcon controller={controller} />);

    expect(screen.getByText('MCP 活动有 1 条未读').getAttribute('aria-live')).toBe('polite');
    expect(document.querySelector('.activity-bar-badge')?.textContent).toBe('1');
  });
});
