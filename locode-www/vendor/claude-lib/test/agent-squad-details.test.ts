// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { AgentSquadDetails } from '../packages/web-ui/src/chat/AgentSquadDetails.js';
import type {
  AgentSubagentRunView,
  AgentSubagentSquadSnapshot,
} from '../packages/web-ui/src/chat/chatPanelTypes.js';
import { useTailFollow } from '../packages/web-ui/src/chat/useTailFollow.js';
import { getNextTailFollowState } from '../packages/web-ui/src/chat/tailFollow.js';
import { getSubagentSquadCounts } from '../packages/web-ui/src/chat/subagentSquadCounts.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | undefined;

afterEach(async () => {
  if (mountedRoot) {
    await act(async () => mountedRoot?.unmount());
    mountedRoot = undefined;
  }
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('AgentSquadDetails', () => {
  it('shows three responsibility choices and retained conflicting models as data', async () => {
    await changeLanguage('en-US');
    const container = await renderSquad({
      enabled: true,
      expanded: true,
      snapshot: {
        runs: [],
        availableModels: ['main', 'old-review', 'old-test'],
        primaryModel: 'main',
        roleModels: {},
        previousRoleModels: { review: 'old-review', test: 'old-test' },
      },
      onClose: vi.fn(),
      onCancel: vi.fn(),
      onCancelAll: vi.fn(),
      onRoleModelChange: vi.fn(),
      onOpen: vi.fn(),
      onCloseThread: vi.fn(),
    });
    expect(container.querySelectorAll('.agent-role-models select')).toHaveLength(3);
    expect(container.querySelector('.agent-role-model-grid')?.textContent).toContain('Analyze');
    expect(container.querySelector('.agent-role-model-grid')?.textContent).toContain('Implement');
    expect(container.querySelector('.agent-role-model-grid')?.textContent).toContain('Verify');
    expect(container.textContent).toContain('review: old-review');
    expect(container.textContent).toContain('test: old-test');
  });

  it('shows child network retries while collapsed and cancels only that child once', async () => {
    vi.useFakeTimers();
    const start = Date.parse('2026-10-15T03:30:00Z');
    vi.setSystemTime(start);
    await changeLanguage('en-US');
    const waiting = run('network-child', 'Curie', 'queued', start, {
      retryReason: 'network',
      schedulerRequestId: 'child-request',
      attempt: 3,
      retryAt: new Date(start + 20_000).toISOString(),
    });
    const snapshot: AgentSubagentSquadSnapshot = {
      runs: [
        waiting,
        run('rate-child', 'Turing', 'waiting_rate_limit', start, {
          retryAt: new Date(start + 30_000).toISOString(),
          limitingDimension: 'requests_per_minute',
        }),
      ],
      availableModels: [],
      primaryModel: 'primary',
      roleModels: {},
    };
    const onCancel = vi.fn();
    const onCancelAll = vi.fn();
    const props = {
      enabled: true,
      expanded: false,
      snapshot,
      onClose: vi.fn(),
      onCancel,
      onCancelAll,
      onRoleModelChange: vi.fn(),
      onOpen: vi.fn(),
      onCloseThread: vi.fn(),
    };
    const container = await renderSquad(props);
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(container.querySelector('.retry-wait-notice')?.textContent).toContain('Sub-agent Curie');
    expect(container.textContent).toContain('Retrying in 20s (attempt 3)');
    vi.setSystemTime(start + 15_100);
    await act(() => document.dispatchEvent(new Event('visibilitychange')));
    expect(container.textContent).toContain('Retrying in 5s');
    const stop = container.querySelector<HTMLButtonElement>('.retry-wait-notice button')!;
    expect(stop.textContent).toBe("Stop this sub-agent's retries");
    await act(() => {
      stop.click();
      stop.click();
    });
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledWith('network-child');
    expect(onCancelAll).not.toHaveBeenCalled();
    props.expanded = true;
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelectorAll('.retry-wait-notice')).toHaveLength(1);
    expect(container.querySelector('.agent-squad-panel-body .retry-wait-notice')).not.toBeNull();
    expect(container.querySelector('.state-queued .agent-run-meta')?.textContent).toContain(
      'Network retry',
    );
    expect(
      container.querySelector('.state-waiting_rate_limit .agent-run-meta')?.textContent,
    ).toContain('Rate limited');
    snapshot.thread = {
      runId: waiting.runId,
      displayName: waiting.displayName,
      role: waiting.role,
      messages: [],
    };
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(container.querySelector('.agent-thread-body .retry-wait-notice')).not.toBeNull();
    snapshot.runs = [
      { ...waiting, state: 'running', retryReason: undefined, retryAt: undefined },
      snapshot.runs[1]!,
    ];
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelector('.retry-wait-notice')).toBeNull();
  });

  it('stays hidden while the project-level feature is disabled and has no run history', async () => {
    const container = await renderSquad({ enabled: false });
    expect(container.innerHTML).toBe('');
  });

  it('keeps details controlled and closes them without canceling child runs', async () => {
    await changeLanguage('en-US');
    const snapshot: AgentSubagentSquadSnapshot = {
      runs: [run('running-child', 'Curie', 'running', Date.now())],
      availableModels: [],
      primaryModel: 'primary',
      roleModels: {},
    };
    const props = {
      enabled: true,
      expanded: true,
      snapshot,
      onClose: vi.fn(),
      onOpen: vi.fn(),
      onCloseThread: vi.fn(),
      onCancel: vi.fn(),
      onCancelAll: vi.fn(),
      onRoleModelChange: vi.fn(),
    };
    const container = await renderSquad(props);
    expect(container.querySelector('.agent-squad-bar')).toBeNull();
    expect(container.querySelector('.agent-squad-panel[role="dialog"]')).not.toBeNull();
    expect(container.querySelector('.agent-squad-panel-header .agent-avatar')).not.toBeNull();
    const close = container.querySelector<HTMLButtonElement>('.agent-squad-close');
    expect(close?.getAttribute('aria-label')).toBeTruthy();
    await click(close);
    expect(props.onClose).toHaveBeenCalledOnce();
    expect(props.onCancel).not.toHaveBeenCalled();
    expect(props.onCancelAll).not.toHaveBeenCalled();
    expect(container.querySelector('.agent-squad-panel')).not.toBeNull();

    props.expanded = false;
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(container.querySelector('.agent-squad-summary')).toBeNull();
  });

  it('counts all nonterminal runs as in progress and keeps incomplete terminal runs separate', () => {
    const states: AgentSubagentRunView['state'][] = [
      'queued',
      'waiting_rate_limit',
      'waiting_writer',
      'starting',
      'running',
      'waiting_permission',
      'canceling',
      'completed',
      'incomplete',
      'failed',
      'conflicted',
      'canceled',
      'interrupted',
    ];
    expect(getSubagentSquadCounts(states.map((state) => ({ state })))).toEqual({
      active: 7,
      total: 13,
      failed: 2,
      completed: 1,
    });
    expect(
      getSubagentSquadCounts([
        { state: 'incomplete' },
        { state: 'interrupted' },
        { state: 'canceled' },
      ]),
    ).toEqual({ active: 0, total: 3, failed: 0, completed: 0 });
    expect(getSubagentSquadCounts([])).toEqual({ active: 0, total: 0, failed: 0, completed: 0 });
  });

  it('summarizes Chinese counts in the same in-progress, completed and error order', async () => {
    await changeLanguage('zh-CN');
    const now = Date.now();
    const states: AgentSubagentRunView['state'][] = [
      'running',
      'queued',
      'completed',
      'completed',
      'completed',
      'failed',
      'conflicted',
      'canceled',
      'interrupted',
      'incomplete',
    ];
    const container = await renderSquad({
      enabled: true,
      snapshot: {
        runs: states.map((state, index) => run(`child-${index}`, `Agent ${index}`, state, now)),
        availableModels: [],
        primaryModel: 'primary',
        roleModels: {},
      },
    });
    expect(container.querySelector('.agent-squad-counts')?.textContent).toBe(
      '进行中 2 / 已完成 3 / 错误 2',
    );
  });

  it('anchors details below the toolbar and above the composer as the panel resizes', async () => {
    let composerTop = 500;
    let onResize: (() => void) | undefined;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          onResize = callback;
        }
        observe = observe;
        disconnect = disconnect;
      },
    );
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const top = this.classList.contains('composer') ? composerTop : 100;
      return { top, bottom: top, left: 0, right: 400, width: 400, height: 0 } as DOMRect;
    });
    const container = document.createElement('div');
    container.innerHTML =
      '<aside class="chat-pane"><header class="chat-header"></header><div class="slot"></div><div class="composer"></div></aside>';
    document.body.append(container);
    mountedRoot = createRoot(container.querySelector('.slot')!);
    const props = {
      enabled: false,
      expanded: true,
      onClose: vi.fn(),
      onRoleModelChange: vi.fn(),
      onOpen: vi.fn(),
      onCloseThread: vi.fn(),
      onCancel: vi.fn(),
      onCancelAll: vi.fn(),
    };
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    props.enabled = true;
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    const panel = container.querySelector<HTMLElement>('.agent-squad-panel')!;
    expect(panel.style.top).toBe('8px');
    expect(panel.style.maxHeight).toBe('384px');
    expect(observe).toHaveBeenCalledWith(container.querySelector('.chat-header'));
    expect(observe).toHaveBeenCalledWith(container.querySelector('.composer'));

    composerTop = 300;
    await act(() => onResize?.());
    expect(panel.style.maxHeight).toBe('184px');
    props.expanded = false;
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(disconnect).toHaveBeenCalledOnce();
  });

  it('renders a Codex-style roster and addresses each run by its stable runId', async () => {
    const now = Date.now();
    const runs = [
      run('run-rate', 'Curie', 'waiting_rate_limit', now + 6_000, {
        retryAt: new Date(now + 30_000).toISOString(),
        limitingDimension: 'requests_per_minute',
        attempt: 2,
        queueWaitMs: 750,
      }),
      run('run-write', 'Turing', 'waiting_writer', now + 5_000, { access: 'write' }),
      run('run-3', 'Noether', 'completed', now + 4_000),
      run('run-4', 'Hopper', 'completed', now + 3_000),
      run('run-5', 'Shannon', 'completed', now + 2_000),
      run('run-6', 'Lovelace', 'completed', now + 1_000),
    ];
    const onOpen = vi.fn();
    const onCancel = vi.fn();
    const onCancelAll = vi.fn();
    const onCloseThread = vi.fn();
    const onRoleModelChange = vi.fn();
    const snapshot: AgentSubagentSquadSnapshot = {
      runs,
      availableModels: ['primary-model', 'small-model'],
      primaryModel: 'primary-model',
      roleModels: {},
    };
    const props = {
      enabled: true,
      expanded: true,
      snapshot,
      onClose: vi.fn(),
      onOpen,
      onCancel,
      onCancelAll,
      onCloseThread,
      onRoleModelChange,
    };
    const container = await renderSquad(props);

    expect(container.querySelectorAll('.agent-avatar-stack > .agent-avatar')).toHaveLength(6);
    expect(container.querySelector('.agent-avatar-more')?.textContent).toBe('+1');
    expect(
      [...container.querySelectorAll('.agent-squad-section-title')].some((title) =>
        /waiting|等待/i.test(title.textContent ?? ''),
      ),
    ).toBe(true);
    expect(container.querySelector('.agent-rate-limit-countdown')?.textContent).toMatch(/\d+/);
    expect(
      container.querySelector('.agent-run-row.state-waiting_rate_limit')?.textContent,
    ).toContain('requests_per_minute');
    expect(
      container.querySelector('.agent-run-row.state-waiting_rate_limit')?.textContent,
    ).toContain('750ms');

    const rateLimitActions = container.querySelectorAll<HTMLButtonElement>(
      '.agent-run-row.state-waiting_rate_limit .agent-run-actions button',
    );
    await click(rateLimitActions[1]);
    expect(onCancel).toHaveBeenCalledWith('run-rate');

    await click(container.querySelector<HTMLButtonElement>('.agent-squad-stop-all'));
    expect(onCancelAll).toHaveBeenCalledTimes(1);

    const exploreModel = container.querySelector<HTMLSelectElement>('.agent-role-models select');
    expect(exploreModel).toBeTruthy();
    await change(exploreModel, 'small-model');
    expect(onRoleModelChange).toHaveBeenCalledWith('analyze', 'small-model');

    await click(rateLimitActions[0]);
    expect(onOpen).toHaveBeenCalledWith('run-rate');
    snapshot.thread = {
      runId: 'run-rate',
      displayName: 'Curie',
      role: 'analyze',
      messages: [{ id: 'message-1', role: 'assistant', text: 'Found the relevant files.' }],
    };
    await act(() => mountedRoot?.render(createElement(AgentSquadDetails, props)));
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(container.querySelector('.agent-thread-body')?.textContent).toContain(
      'Found the relevant files.',
    );

    await click(container.querySelector<HTMLButtonElement>('.agent-thread-header .icon-button'));
    expect(onCloseThread).toHaveBeenCalledTimes(1);
  });

  it('keeps avatar order stable when different agents receive newer activity', async () => {
    const now = Date.now();
    const createdA = new Date(now).toISOString();
    const createdB = new Date(now + 1_000).toISOString();
    const snapshot = (updatedA: number, updatedB: number): AgentSubagentSquadSnapshot => ({
      runs: [
        run('run-a', 'Alpha', 'running', updatedA, { createdAt: createdA }),
        run('run-b', 'Beta', 'running', updatedB, { createdAt: createdB }),
      ],
      availableModels: [],
      primaryModel: 'primary-model',
      roleModels: {},
    });
    const container = await renderSquad({
      enabled: true,
      snapshot: snapshot(now + 5_000, now + 10_000),
    });
    expect(avatarNames(container)).toEqual(['Alpha', 'Beta']);

    await act(async () =>
      mountedRoot?.render(
        createElement(AgentSquadDetails, {
          enabled: true,
          expanded: true,
          snapshot: snapshot(now + 20_000, now + 10_000),
          onClose: vi.fn(),
          onRoleModelChange: vi.fn(),
          onOpen: vi.fn(),
          onCloseThread: vi.fn(),
          onCancel: vi.fn(),
          onCancelAll: vi.fn(),
        }),
      ),
    );
    expect(avatarNames(container)).toEqual(['Alpha', 'Beta']);
  });

  it('shows cumulative page-writer metrics in the completed run details', async () => {
    const now = Date.now();
    const container = await renderSquad({
      enabled: true,
      snapshot: {
        runs: [
          run('run-page', 'Curie', 'incomplete', now, {
            role: 'locode-page-writer',
            phase: 'validating',
            turns: 6,
            modelRequests: 5,
            modelDurationMs: 42_000,
            inputTokens: 30,
            inputCacheTokens: 10,
            outputTokens: 3,
            resourceReads: 9,
            uniqueResourceReads: 8,
            writeCalls: 1,
            editCalls: 1,
            validateCalls: 2,
            diffCalls: 1,
            errorCode: 'AGENT_STALLED_BEFORE_WRITE',
          }),
        ],
        availableModels: [],
        primaryModel: 'primary-model',
        roleModels: {},
      },
    });

    const metrics = container.querySelector('.agent-run-metrics')?.textContent ?? '';
    expect(metrics).toContain('30/10');
    expect(metrics).toContain('9');
    expect(metrics).toContain('8');
    expect(metrics).toContain('2');
  });

  it('cancels a pending auto-scroll as soon as the user wheels toward history', async () => {
    let nextFrameId = 1;
    const frames = new Map<number, FrameRequestCallback>();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      const id = nextFrameId++;
      frames.set(id, callback);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));

    const container = document.createElement('div');
    document.body.append(container);
    mountedRoot = createRoot(container);
    await act(async () =>
      mountedRoot?.render(createElement(TailFollowHarness, { autoFollowSignature: 'initial' })),
    );
    const timeline = container.querySelector<HTMLDivElement>('.tail-follow-harness')!;
    Object.defineProperties(timeline, {
      scrollHeight: { configurable: true, value: 1_000 },
      clientHeight: { configurable: true, value: 200 },
      scrollTop: { configurable: true, writable: true, value: 600 },
    });

    await act(async () =>
      timeline.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: -80 })),
    );
    for (const [id, callback] of [...frames]) {
      frames.delete(id);
      await act(async () => callback(0));
    }

    expect(timeline.scrollTop).toBe(600);
    expect(container.querySelector('.tail-follow-state')?.textContent).toBe('paused');
  });

  it('keeps tail following paused when an upward scroll remains near the bottom', () => {
    expect(
      getNextTailFollowState({
        followingTail: true,
        previousScrollTop: 600,
        scrollTop: 590,
        scrollHeight: 1_000,
        clientHeight: 400,
      }).followingTail,
    ).toBe(false);
  });
});

function TailFollowHarness({ autoFollowSignature }: { autoFollowSignature: string }) {
  const {
    scrollRef,
    followingTail,
    handleTimelineScroll,
    handleTimelineWheel,
    handleTimelineTouchStart,
    handleTimelineTouchMove,
  } = useTailFollow({ rowCount: 1, autoFollowSignature });
  return createElement(
    'div',
    {
      className: 'tail-follow-harness',
      ref: scrollRef,
      onScroll: handleTimelineScroll,
      onWheel: handleTimelineWheel,
      onTouchStart: handleTimelineTouchStart,
      onTouchMove: handleTimelineTouchMove,
    },
    createElement(
      'span',
      { className: 'tail-follow-state' },
      followingTail ? 'following' : 'paused',
    ),
  );
}

function avatarNames(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>('.agent-avatar-stack > .agent-avatar')].map(
    (avatar) => avatar.title,
  );
}

async function renderSquad(
  input: Partial<Parameters<typeof AgentSquadDetails>[0]> & { enabled: boolean },
): Promise<HTMLDivElement> {
  const container = document.createElement('div');
  document.body.append(container);
  mountedRoot = createRoot(container);
  const props: Parameters<typeof AgentSquadDetails>[0] = {
    enabled: input.enabled,
    expanded: input.expanded ?? true,
    snapshot: input.snapshot,
    onClose: input.onClose ?? vi.fn(),
    onRoleModelChange: input.onRoleModelChange ?? vi.fn(),
    onOpen: input.onOpen ?? vi.fn(),
    onCloseThread: input.onCloseThread ?? vi.fn(),
    onCancel: input.onCancel ?? vi.fn(),
    onCancelAll: input.onCancelAll ?? vi.fn(),
  };
  await act(async () => mountedRoot?.render(createElement(AgentSquadDetails, props)));
  return container;
}

async function click(element: HTMLButtonElement | undefined | null): Promise<void> {
  if (!element) throw new Error('Expected button was not rendered.');
  await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

async function change(element: HTMLSelectElement | undefined | null, value: string): Promise<void> {
  if (!element) throw new Error('Expected select was not rendered.');
  element.value = value;
  await act(async () => element.dispatchEvent(new Event('change', { bubbles: true })));
}

function run(
  runId: string,
  displayName: string,
  state: AgentSubagentRunView['state'],
  updatedAt: number,
  overrides: Partial<AgentSubagentRunView> = {},
): AgentSubagentRunView {
  const timestamp = new Date(updatedAt).toISOString();
  return {
    runId,
    rootRunId: 'root-run',
    traceId: 'trace-1',
    agentId: `agent-${runId}`,
    displayName,
    colorIndex: Math.abs(runId.length) % 10,
    role: state === 'waiting_writer' ? 'implement' : 'analyze',
    description: `Task for ${displayName}`,
    access: 'read',
    writeScopes: [],
    state,
    background: true,
    model: 'small-model',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}
