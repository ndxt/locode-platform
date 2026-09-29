/* @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { McpActivityUpdateV1 } from '@shenbi/locode-mcp-activity';
import { createMcpActivityController } from './controller';

const controllers: Array<ReturnType<typeof createMcpActivityController>> = [];

function createController(
  options: Partial<Parameters<typeof createMcpActivityController>[0]> = {},
) {
  const memory = new Map<string, string>();
  const controller = createMcpActivityController({
    applicationId: 'app-1',
    statusScope: 'scope-1',
    storage: {
      getItem: (key) => memory.get(key) ?? null,
      setItem: (key, value) => void memory.set(key, value),
      removeItem: (key) => void memory.delete(key),
    },
    canSmartFollow: () => true,
    isNavigationOwner: () => true,
    ...options,
  });
  controllers.push(controller);
  return controller;
}

function activity(
  sequence: number,
  overrides: Partial<McpActivityUpdateV1> = {},
): McpActivityUpdateV1 {
  return {
    type: 'mcp-activity',
    schemaVersion: 1,
    eventId: `event-${sequence}`,
    operationId: 'operation-1',
    phase: 'succeeded',
    applicationId: 'app-1',
    statusScope: 'scope-1',
    occurredAt: '2026-08-12T10:00:00.000Z',
    toolName: 'artifact_commit',
    targets: [
      {
        targetId: 'page-a',
        kind: 'file',
        fileId: 'page-a',
        surface: 'page',
        action: 'updated',
      },
    ],
    sequence,
    detectedAt: 10_000,
    expiresAt: 20_000,
    ...overrides,
  };
}

afterEach(() => {
  while (controllers.length) controllers.pop()?.dispose();
  vi.restoreAllMocks();
});

describe('MCP activity controller', () => {
  it('clears observed conflicts for recovered files while retaining skipped files and newer writes', async () => {
    const controller = createController({ now: () => 11_000 });
    controller.setRuntime({ navigateTarget: async () => ({ outcome: 'conflict' }) });
    await controller.ingest([
      activity(1),
      activity(2, { operationId: 'older-same-file' }),
      activity(3, {
        operationId: 'other-file',
        targets: [
          {
            targetId: 'page-b',
            kind: 'file',
            fileId: 'page-b',
            surface: 'page',
            action: 'updated',
          },
        ],
      }),
    ]);
    const observed = controller.getSnapshot();
    await controller.ingest([activity(4)]);
    controller.markFileConflictsResolved(['page-a'], observed);
    const outcomes = Object.fromEntries(
      controller
        .getSnapshot()
        .records.map((record) => [record.operationId, record.targets[0]?.outcome]),
    );
    expect(outcomes).toEqual({
      'operation-1': 'conflict',
      'older-same-file': 'background',
      'other-file': 'conflict',
    });
    expect(observed.records.every((record) => record.targets[0]?.outcome === 'conflict')).toBe(
      true,
    );
    controller.markFileConflictsResolved(['page-a'], controller.getSnapshot());
    expect(
      controller.getSnapshot().records.find((record) => record.operationId === 'operation-1')
        ?.status,
    ).toBe('succeeded');
  });

  it('does not acknowledge a new conflict arriving while an older resolution is pending', async () => {
    const controller = createController({ now: () => 11_000 });
    let finish!: (result: { outcome: 'opened' }) => void;
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'conflict' }),
      resolveConflict: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    await controller.ingest([activity(1)]);
    const pending = controller.resolveConflict('operation-1', 'page-a', 'accept-remote');
    await controller.ingest([activity(2)]);
    finish({ outcome: 'opened' });
    await pending;
    expect(controller.getSnapshot().records[0]).toMatchObject({
      eventId: 'event-2',
      status: 'conflict',
    });
  });

  it('keeps useSyncExternalStore snapshots referentially stable until state changes', () => {
    const controller = createController({ now: () => 11_000 });
    expect(controller.getSnapshot()).toBe(controller.getSnapshot());
    controller.setFollowMode('off');
    expect(controller.getSnapshot()).toBe(controller.getSnapshot());
    expect(controller.getSnapshot().followMode).toBe('off');
  });

  it('deduplicates event ids/sequences and ignores expired events', async () => {
    const controller = createController({ now: () => 11_000 });
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'opened' }),
    });
    expect(await controller.ingest([activity(1), activity(1)])).toBe(1);
    expect(await controller.ingest([activity(2, { expiresAt: 10_500 })])).toBe(0);
    expect(controller.getSnapshot().records).toHaveLength(1);
    expect(controller.getLastSequence()).toBe(1);
  });

  it('serializes overlapping WebSocket batches before navigating newer sequences', async () => {
    const controller = createController({ now: () => 11_000 });
    let releaseFirstSync!: () => void;
    const firstSync = new Promise<void>((resolve) => {
      releaseFirstSync = resolve;
    });
    const calls: string[] = [];
    controller.setRuntime({
      syncWorkspace: async (event) => {
        const sequence = (event as McpActivityUpdateV1).sequence;
        calls.push(`sync:${sequence}`);
        if (sequence === 1) await firstSync;
      },
      navigateTarget: async (_target, options) => {
        calls.push(`navigate:${(options.activity as McpActivityUpdateV1).sequence}`);
        return { outcome: 'opened' };
      },
    });

    const first = controller.ingest([activity(1)]);
    await vi.waitFor(() => expect(calls).toEqual(['sync:1']));
    const second = controller.ingest([
      activity(1),
      activity(2, { eventId: 'event-2', operationId: 'operation-2' }),
    ]);
    await Promise.resolve();
    expect(calls).toEqual(['sync:1']);

    releaseFirstSync();
    await expect(first).resolves.toBe(1);
    await expect(second).resolves.toBe(1);
    expect(calls).toEqual(['sync:1', 'navigate:1', 'sync:2', 'navigate:2']);
  });

  it('opens background targets first and activates only the primary target', async () => {
    const controller = createController({ now: () => 11_000 });
    const calls: Array<{ id: string; activate: boolean; intent: string }> = [];
    controller.setRuntime({
      navigateTarget: async (target, options) => {
        calls.push({ id: target.targetId, activate: options.activate, intent: options.intent });
        return { outcome: options.activate ? 'opened' : 'background' };
      },
    });
    await controller.ingest([
      activity(1, {
        targets: [
          {
            targetId: 'page-a',
            kind: 'file',
            fileId: 'page-a',
            surface: 'page',
            action: 'updated',
          },
          {
            targetId: 'api-b',
            kind: 'file',
            fileId: 'api-b',
            surface: 'api',
            action: 'updated',
          },
        ],
        primaryTargetId: 'page-a',
      }),
    ]);
    expect(calls).toEqual([
      { id: 'api-b', activate: false, intent: 'automatic' },
      { id: 'page-a', activate: true, intent: 'automatic' },
    ]);
  });

  it('reuses one automatic MCP preview slot across old multi-target activities', async () => {
    const controller = createController({ now: () => 11_000 });
    const calls: Array<{
      id: string;
      intent: string;
      replacePreviewFileId?: string | undefined;
    }> = [];
    controller.setRuntime({
      navigateTarget: async (target, options) => {
        calls.push({
          id: target.targetId,
          intent: options.intent,
          ...(options.replacePreviewFileId
            ? { replacePreviewFileId: options.replacePreviewFileId }
            : {}),
        });
        return {
          outcome: options.activate ? 'opened' : 'background',
          ...(target.kind === 'file' ? { previewFileId: target.fileId } : {}),
        };
      },
    });

    await controller.ingest([
      activity(1, {
        targets: [
          {
            targetId: 'page-a',
            kind: 'file',
            fileId: 'page-a',
            surface: 'page',
            action: 'updated',
          },
          {
            targetId: 'page-b',
            kind: 'file',
            fileId: 'page-b',
            surface: 'page',
            action: 'updated',
          },
          {
            targetId: 'page-c',
            kind: 'file',
            fileId: 'page-c',
            surface: 'page',
            action: 'updated',
          },
        ],
        primaryTargetId: 'page-c',
      }),
    ]);
    await controller.ingest([
      activity(2, {
        eventId: 'event-2',
        operationId: 'operation-2',
        targets: [
          {
            targetId: 'page-d',
            kind: 'file',
            fileId: 'page-d',
            surface: 'page',
            action: 'updated',
          },
        ],
        primaryTargetId: 'page-d',
      }),
    ]);

    expect(calls).toEqual([
      { id: 'page-a', intent: 'automatic' },
      { id: 'page-b', intent: 'automatic', replacePreviewFileId: 'page-a' },
      { id: 'page-c', intent: 'automatic', replacePreviewFileId: 'page-b' },
      { id: 'page-d', intent: 'automatic', replacePreviewFileId: 'page-c' },
    ]);
  });

  it('syncs mkdir and three independent file revisions before reusing the preview slot', async () => {
    const controller = createController({ now: () => 11_000 });
    const calls: string[] = [];
    const replacements: Array<string | undefined> = [];
    controller.setRuntime({
      syncWorkspace: async (event) => {
        calls.push(`sync:${event.workspace?.revision}`);
      },
      navigateTarget: async (target, options) => {
        calls.push(`navigate:${target.targetId}`);
        if (target.kind !== 'file') return { outcome: 'opened' };
        replacements.push(options.replacePreviewFileId);
        return { outcome: 'opened', previewFileId: target.fileId };
      },
    });
    const workspace = (revision: number) => ({
      changeId: `change-${revision}`,
      revision: String(revision),
      updatedAt: `2026-08-12T10:00:0${revision}.000Z`,
      reason: 'file-tree-manifest-updated' as const,
    });

    await controller.ingest([
      activity(1, {
        eventId: 'event-mkdir',
        operationId: 'operation-mkdir',
        workspace: workspace(1),
        targets: [
          {
            targetId: 'folder-new',
            kind: 'workspace-node',
            nodeId: 'folder-new',
            action: 'mkdir',
          },
        ],
      }),
      ...['page-a', 'page-b', 'page-c'].map((fileId, index) =>
        activity(index + 2, {
          eventId: `event-${fileId}`,
          operationId: `operation-${fileId}`,
          workspace: workspace(index + 2),
          targets: [
            {
              targetId: fileId,
              kind: 'file',
              fileId,
              surface: 'page',
              action: 'updated',
            },
          ],
          primaryTargetId: fileId,
        }),
      ),
    ]);

    expect(calls).toEqual([
      'sync:1',
      'navigate:folder-new',
      'sync:2',
      'navigate:page-a',
      'sync:3',
      'navigate:page-b',
      'sync:4',
      'navigate:page-c',
    ]);
    expect(replacements).toEqual([undefined, 'page-a', 'page-b']);
  });

  it('does not navigate or toast in a non-owner window', async () => {
    const controller = createController({ now: () => 11_000, isNavigationOwner: () => false });
    const navigateTarget = vi.fn(async () => ({ outcome: 'opened' as const }));
    const notify = vi.fn();
    const syncWorkspace = vi.fn(async () => undefined);
    controller.setRuntime({ navigateTarget, notify, syncWorkspace });
    await controller.ingest([activity(1)]);
    expect(syncWorkspace).toHaveBeenCalledOnce();
    expect(navigateTarget).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('prepares the primary target while every window is unfocused', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    const controller = createMcpActivityController({
      applicationId: 'app-1',
      statusScope: 'scope-1',
      now: () => 11_000,
      storage: undefined,
      windowId: 'window-a',
    });
    controllers.push(controller);
    const navigateTarget = vi.fn(async (_target, options: { activate: boolean }) => ({
      outcome: options.activate ? ('opened' as const) : ('background' as const),
    }));
    const notify = vi.fn();
    const syncWorkspace = vi.fn(async () => undefined);
    controller.setRuntime({ navigateTarget, notify, syncWorkspace });

    await controller.ingest([activity(1)]);
    expect(syncWorkspace).toHaveBeenCalledOnce();
    expect(navigateTarget).toHaveBeenCalledOnce();
    expect(navigateTarget.mock.calls[0]?.[1]).toMatchObject({ activate: true });
    expect(notify).toHaveBeenCalledWith('success', 'MCP 已更新 1 个资源');
    expect(controller.getSnapshot().unreadCount).toBe(1);
  });

  it('keeps the primary target in background when smart follow is blocked', async () => {
    const controller = createController({ now: () => 11_000, canSmartFollow: () => false });
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: 'background' };
      },
    });
    await controller.ingest([activity(1)]);
    expect(activateValues).toEqual([false]);
  });

  it('smart-follows while focus is on the page canvas iframe', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    frame.focus();
    expect(document.activeElement).toBe(frame);
    const controller = createMcpActivityController({
      applicationId: 'app-1',
      statusScope: 'scope-1',
      now: () => 15_000,
      storage: {
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => undefined,
      },
      windowId: 'window-a',
      isNavigationOwner: () => true,
    });
    controllers.push(controller);
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: 'background' };
      },
    });

    await controller.ingest([activity(1, { expiresAt: 20_000 })]);
    expect(activateValues).toEqual([true]);
    frame.remove();
  });

  it('does not smart-follow while a host input is focused', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    const controller = createController({
      now: () => 15_000,
      canSmartFollow: undefined,
    });
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: 'background' };
      },
    });

    await controller.ingest([activity(1, { expiresAt: 20_000 })]);
    expect(activateValues).toEqual([false]);
    input.remove();
  });

  it('does not smart-follow during a long pointer drag', async () => {
    let currentNow = 10_000;
    const controller = createController({
      now: () => currentNow,
      canSmartFollow: () => true,
      isNavigationOwner: () => true,
    });
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: 'background' };
      },
    });
    window.dispatchEvent(new Event('pointerdown'));
    currentNow += 5_000;

    await controller.ingest([activity(1, { expiresAt: 20_000 })]);
    expect(activateValues).toEqual([false]);
    window.dispatchEvent(new Event('pointerup'));
  });

  it('waits for the short idle guard after an interaction during an operation', async () => {
    let currentNow = 10_000;
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const controller = createController({
      now: () => currentNow,
      canSmartFollow: undefined,
    });
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: 'background' };
      },
    });
    await controller.ingest([
      activity(1, {
        phase: 'started',
        occurredAt: new Date(currentNow).toISOString(),
      }),
    ]);
    currentNow = 11_000;
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointerup'));
    await controller.ingest([
      activity(2, {
        eventId: 'event-success',
        occurredAt: new Date(currentNow).toISOString(),
      }),
    ]);
    expect(activateValues).toEqual([false]);
  });

  it('smart-follows after the idle guard even when the interaction happened after start', async () => {
    let currentNow = 10_000;
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const controller = createController({
      now: () => currentNow,
      canSmartFollow: undefined,
    });
    const activateValues: boolean[] = [];
    controller.setRuntime({
      navigateTarget: async (_target, options) => {
        activateValues.push(options.activate);
        return { outcome: options.activate ? 'opened' : 'background' };
      },
    });
    await controller.ingest([
      activity(1, {
        phase: 'started',
        occurredAt: new Date(currentNow).toISOString(),
      }),
    ]);
    currentNow = 11_000;
    window.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointerup'));
    currentNow = 14_000;

    await controller.ingest([
      activity(2, {
        eventId: 'event-success-after-idle',
        occurredAt: new Date(currentNow).toISOString(),
      }),
    ]);
    expect(activateValues).toEqual([true]);
  });

  it('stores dirty conflicts and supports Browser Agent ingestion through the same queue', async () => {
    const controller = createController({ now: () => 11_000 });
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'conflict', message: '本地未保存' }),
      navigateBrowserWorkspaceChange: async () => ({ outcome: 'opened' }),
    });
    await controller.ingest([activity(1)]);
    expect(controller.getSnapshot().records[0]).toMatchObject({
      status: 'conflict',
      targets: [{ outcome: 'conflict', message: '本地未保存' }],
    });
    await expect(
      controller.ingestBrowserWorkspaceChange({
        operation: 'write',
        path: '/pages/demo.page.json',
      }),
    ).resolves.toBe(true);
    expect(controller.getSnapshot().records[0]?.source).toBe('browser-agent');
  });

  it('exposes compare, keep-local, and accept-remote conflict actions', async () => {
    const controller = createController({ now: () => 11_000 });
    const resolveConflict = vi.fn(async (_target, resolution: 'keep-local' | 'accept-remote') => ({
      outcome: 'opened' as const,
      message: resolution,
    }));
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'conflict' }),
      readConflictComparison: async () => ({
        title: '页面冲突',
        language: 'json',
        local: '{"value":"local"}',
        remote: '{"value":"remote"}',
      }),
      resolveConflict,
    });
    await controller.ingest([activity(1)]);
    await expect(controller.compareConflict('operation-1', 'page-a')).resolves.toMatchObject({
      title: '页面冲突',
      language: 'json',
    });
    await expect(controller.resolveConflict('operation-1', 'page-a', 'keep-local')).resolves.toBe(
      true,
    );
    await expect(
      controller.resolveConflict('operation-1', 'page-a', 'accept-remote'),
    ).resolves.toBe(true);
    expect(resolveConflict).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().records[0]?.targets[0]?.outcome).toBe('opened');
  });

  it('refreshes the workspace before reopening a target from activity history', async () => {
    const controller = createController({ now: () => 11_000 });
    const calls: string[] = [];
    const navigationOptions: Array<{
      intent: string;
      replacePreviewFileId?: string | undefined;
    }> = [];
    controller.setRuntime({
      syncWorkspace: async () => void calls.push('sync'),
      navigateTarget: async (_target, options) => {
        calls.push('navigate');
        navigationOptions.push(options);
        return { outcome: 'opened', previewFileId: 'page-a' };
      },
    });
    await controller.ingest([activity(1)]);
    calls.length = 0;

    await expect(controller.openTarget('operation-1', 'page-a')).resolves.toBe(true);
    expect(calls).toEqual(['sync', 'navigate']);
    expect(navigationOptions).toEqual([
      expect.objectContaining({ intent: 'automatic' }),
      expect.objectContaining({ intent: 'manual' }),
    ]);
    expect(navigationOptions[1]).not.toHaveProperty('replacePreviewFileId');
  });

  it('records Browser Agent writes to design files as file activities', async () => {
    const controller = createController({ now: () => 11_000 });
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'opened' }),
      navigateBrowserWorkspaceChange: async () => ({ outcome: 'opened' }),
    });
    await controller.ingestBrowserWorkspaceChange({
      operation: 'write',
      path: '/pages/demo.page.json',
      fileId: 'page-demo',
    });
    expect(controller.getSnapshot().records[0]?.targets[0]?.target).toMatchObject({
      kind: 'file',
      fileId: 'page-demo',
      surface: 'page',
      action: 'updated',
    });
  });

  it('records Browser Agent changes without opening or falling back in a non-owner window', async () => {
    const controller = createController({ isNavigationOwner: () => false, now: () => 11_000 });
    const navigateBrowserWorkspaceChange = vi.fn(async () => ({ outcome: 'opened' as const }));
    controller.setRuntime({
      navigateTarget: async () => ({ outcome: 'opened' }),
      navigateBrowserWorkspaceChange,
    });

    await expect(
      controller.ingestBrowserWorkspaceChange({
        operation: 'write',
        path: '/pages/demo.page.json',
        fileId: 'page-demo',
      }),
    ).resolves.toBe(true);
    expect(navigateBrowserWorkspaceChange).not.toHaveBeenCalled();
    expect(controller.getSnapshot().records[0]).toMatchObject({
      source: 'browser-agent',
      unread: true,
      targets: [{ outcome: 'pending' }],
    });
  });

  it('keeps at most 100 records and drops records older than 24 hours on hydration', () => {
    let currentNow = 100 * 24 * 60 * 60 * 1_000;
    const memory = new Map<string, string>();
    const storage = {
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: (key: string, value: string) => void memory.set(key, value),
      removeItem: (key: string) => void memory.delete(key),
    };
    const controller = createController({ now: () => currentNow, storage });
    for (let index = 0; index < 110; index += 1) {
      controller.recordLocalActivity({
        operationId: `local-${index}`,
        toolName: 'Browser Agent',
      });
      currentNow += 1;
    }
    expect(controller.getSnapshot().records).toHaveLength(100);
    controller.dispose();
    controllers.splice(controllers.indexOf(controller), 1);
    currentNow += 24 * 60 * 60 * 1_000 + 1;
    const hydrated = createController({ now: () => currentNow, storage });
    expect(hydrated.getSnapshot().records).toHaveLength(0);
  });
});
