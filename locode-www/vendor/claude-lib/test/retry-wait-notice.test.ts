// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { ChatPanel } from '../packages/web-ui/src/chat/ChatPanel.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';
import type { RuntimeEventRecord } from '../packages/web-ui/src/chat/types.js';
import { createWebUiEventBus, type WebUiEvent } from '../packages/web-ui/src/protocol.js';

vi.mock('../packages/web-ui/src/chat/ChatTimeline.js', () => ({ ChatTimeline: () => null }));
vi.mock('../packages/web-ui/src/chat/Composer.js', () => ({ Composer: () => null }));
vi.mock('../packages/web-ui/src/chat/AgentSquadDetails.js', () => ({
  AgentSquadDetails: () => null,
}));
vi.mock('../packages/web-ui/src/chat/ChatHeader.js', () => ({ ChatHeader: () => null }));
vi.mock('../packages/web-ui/src/chat/DebugEventDrawer.js', () => ({
  DebugEventDrawer: () => null,
}));

const START = Date.parse('2026-10-15T03:00:00.000Z');
let root: Root | undefined;
let container: HTMLDivElement;
let sequence = 0;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.setSystemTime(START);
  await changeLanguage('en-US');
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.useRealTimers();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

function retry(attempt = 1, delay = 5_000, requestId = 'model-request'): RuntimeEventRecord {
  return record({
    type: 'scheduler_status',
    phase: 'retrying',
    state: 'queued',
    retryReason: 'network',
    requestId,
    attempt,
    retryAt: new Date(Date.now() + delay).toISOString(),
    agentId: 'actual-root-agent',
  });
}

function record(event: RuntimeEventRecord['event']): RuntimeEventRecord {
  return { id: `record-${++sequence}`, event, createdAt: Date.now() };
}

function fixture(engineId: 'claude' | 'pi' = 'claude') {
  const bus = createWebUiEventBus();
  const events: WebUiEvent[] = [];
  bus.subscribe((event) => events.push(event));
  const snapshot = {
    items: [],
    rawEvents: [retry()],
    engineId,
    engineOptions: [],
    running: true,
    runStartedAt: START,
    currentSessionId: 'current-session',
    pendingPermissions: [],
  } as unknown as ChatSnapshot;
  return {
    snapshot,
    events,
    async render() {
      await act(() => root!.render(React.createElement(ChatPanel, { bus, snapshot })));
    },
  };
}

describe.each(['claude', 'pi'] as const)('network retry notice for %s', (engineId) => {
  it('counts down the absolute retryAt and sends only one stop event', async () => {
    const view = fixture(engineId);
    await view.render();
    expect(container.textContent).toContain('Retrying in 5s (attempt 1)');
    await act(() => vi.advanceTimersByTime(1_000));
    expect(container.textContent).toContain('Retrying in 4s');
    const stop = container.querySelector('button')!;
    await act(() => {
      stop.click();
      stop.click();
    });
    expect(stop.disabled).toBe(true);
    expect(container.textContent).toContain('Stopping retries');
    expect(view.events.filter((event) => event.type === 'chat.stop')).toHaveLength(1);
    expect(
      view.events.filter(
        (event) => event.type === 'chat.send' || event.type === 'chat.retryLastError',
      ),
    ).toEqual([]);
  });
});

it('shows 5s, 10s and repeated 20s waits from the actual events', async () => {
  const view = fixture();
  for (const [attempt, seconds] of [
    [1, 5],
    [2, 10],
    [3, 20],
    [4, 20],
  ]) {
    view.snapshot.rawEvents = [retry(attempt, seconds * 1_000)];
    await view.render();
    expect(container.textContent).toContain(`Retrying in ${seconds}s (attempt ${attempt})`);
  }
});

it('recomputes after a background clock jump without decrementing a stale counter', async () => {
  const view = fixture();
  view.snapshot.rawEvents = [retry(3, 20_000)];
  await view.render();
  vi.setSystemTime(START + 15_100);
  await act(() => document.dispatchEvent(new Event('visibilitychange')));
  expect(container.textContent).toContain('Retrying in 5s');
  vi.setSystemTime(START + 30_000);
  await act(() => window.dispatchEvent(new Event('focus')));
  expect(container.textContent).toContain('Retrying (attempt 3)');
  expect(container.textContent).not.toContain('Retrying in -');
});

it.each(['resumed', 'failed', 'released'] as const)('clears on matching %s', async (phase) => {
  const view = fixture();
  await view.render();
  view.snapshot.rawEvents = [
    ...view.snapshot.rawEvents,
    record({ type: 'scheduler_status', phase, state: 'running', requestId: 'model-request' }),
  ];
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
});

it('ignores child waits and unrelated request updates while retaining a root wait', async () => {
  const view = fixture();
  await view.render();
  const child = record({ type: 'subagent_event', agentId: 'child', event: retry(2).event });
  view.snapshot.rawEvents = [
    record({ type: 'scheduler_status', phase: 'released', state: 'running' }),
    record({ type: 'scheduler_status', phase: 'resumed', state: 'running', requestId: 'other' }),
    ...Array.from({ length: 300 }, () => ({ ...child, id: `child-${++sequence}` })),
  ];
  await view.render();
  expect(container.textContent).toContain('Retrying in 5s (attempt 1)');
  view.snapshot.running = false;
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
  view.snapshot.running = true;
  view.snapshot.rawEvents = [child];
  view.snapshot.runStartedAt = START + 1;
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
});

it('does not revive a previous run or treat rate limits as network retries', async () => {
  const view = fixture();
  view.snapshot.runStartedAt = START + 1;
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
  view.snapshot.rawEvents = [
    record({
      type: 'scheduler_status',
      phase: 'waiting_rate_limit',
      state: 'waiting_rate_limit',
      retryAt: new Date(START + 20_000).toISOString(),
      attempt: 1,
    }),
  ];
  view.snapshot.runStartedAt = START;
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
});

it('keeps the root prompt scope when the elapsed timer pauses and resumes for permissions', async () => {
  const view = fixture();
  view.snapshot.items = [
    {
      type: 'user',
      id: 'root-prompt',
      text: 'Current work',
      attachments: [],
      createdAt: START,
      updatedAt: START,
    },
  ];
  await view.render();
  view.snapshot.runStartedAt = undefined;
  await view.render();
  expect(container.textContent).toContain('Retrying in 5s');
  view.snapshot.runStartedAt = START + 1_000;
  await view.render();
  expect(container.textContent).toContain('Retrying in 5s');
  view.snapshot.items = [
    {
      type: 'user',
      id: 'next-prompt',
      text: 'New work',
      attachments: [],
      createdAt: START + 1_000,
      updatedAt: START + 1_000,
    },
  ];
  await view.render();
  expect(container.querySelector('.retry-wait-notice')).toBeNull();
});

it('uses the shared Chinese labels and cleans up its countdown timer', async () => {
  await changeLanguage('zh-CN');
  const view = fixture();
  await view.render();
  expect(container.textContent).toContain('5 秒后自动重试');
  expect(container.querySelector('button')?.textContent).toBe('停止重试');
  view.snapshot.running = false;
  await view.render();
  expect(vi.getTimerCount()).toBe(0);
});
