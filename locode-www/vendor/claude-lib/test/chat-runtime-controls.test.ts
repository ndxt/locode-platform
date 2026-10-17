// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { RuntimeControls } from '../packages/web-ui/src/chat/RuntimeControls.js';
import { ChatPanel } from '../packages/web-ui/src/chat/ChatPanel.js';
import type {
  AgentSubagentRunView,
  ChatSnapshot,
} from '../packages/web-ui/src/chat/chatPanelTypes.js';
import {
  createWebUiEventBus,
  type ThinkingEffortOption,
  type WebUiEvent,
} from '../packages/web-ui/src/protocol.js';

vi.mock('../packages/web-ui/src/chat/ChatTimeline.js', () => ({ ChatTimeline: () => null }));
vi.mock('../packages/web-ui/src/chat/Composer.js', () => ({
  Composer: () => createElement('div', { className: 'composer' }),
}));
vi.mock('../packages/web-ui/src/chat/RetryWaitNotice.js', () => ({ RetryWaitNotice: () => null }));
vi.mock('../packages/web-ui/src/chat/DebugEventDrawer.js', () => ({
  DebugEventDrawer: () => null,
}));

let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await changeLanguage('en-US');
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
});

describe('RuntimeControls', () => {
  it('presents four exclusive thinking modes and turns thinking off without replacing its effort', async () => {
    const props = runtimeProps();
    const render = () => act(() => root.render(createElement(RuntimeControls, props)));
    await render();
    expect(thinkingButtons().map((button) => button.textContent)).toEqual([
      'High',
      'Medium',
      'Low',
      'Off',
    ]);
    expect(container.querySelectorAll('[role="switch"]')).toHaveLength(1);
    expect(selectedMode()).toBe('Medium');

    await click(thinkingButtons()[3]);
    expect(props.onThinkingEnabledChange).toHaveBeenCalledOnce();
    expect(props.onThinkingEnabledChange).toHaveBeenCalledWith(false);
    expect(props.onThinkingEffortChange).not.toHaveBeenCalled();
    props.thinkingEnabled = false;
    await render();
    expect(selectedMode()).toBe('Off');
    expect(
      container.querySelectorAll('.thinking-effort-control [aria-pressed="true"]'),
    ).toHaveLength(1);
  });

  it.each(['high', 'medium', 'low'] as const)(
    'selects and enables %s thinking from the off state',
    async (effort) => {
      const props = runtimeProps({ thinkingEnabled: false, thinkingEffort: 'medium' });
      await act(() => root.render(createElement(RuntimeControls, props)));
      expect(selectedMode()).toBe('Off');
      await click(thinkingButtons()[['high', 'medium', 'low'].indexOf(effort)]);
      expect(props.onThinkingEffortChange).toHaveBeenCalledOnce();
      expect(props.onThinkingEffortChange).toHaveBeenCalledWith(effort);
      expect(props.onThinkingEnabledChange).toHaveBeenCalledOnce();
      expect(props.onThinkingEnabledChange).toHaveBeenCalledWith(true);
      expect(props.onThinkingEffortChange.mock.invocationCallOrder[0]).toBeLessThan(
        props.onThinkingEnabledChange.mock.invocationCallOrder[0]!,
      );

      props.thinkingEnabled = true;
      props.thinkingEffort = effort;
      await act(() => root.render(createElement(RuntimeControls, props)));
      expect(selectedMode()?.toLowerCase()).toBe(effort);
    },
  );

  it.each([
    { running: true, hostStatus: 'ready' as const },
    { running: false, hostStatus: 'loading' as const },
  ])(
    'locks runtime settings while unavailable but leaves run details accessible: %j',
    async (state) => {
      const props = runtimeProps({
        ...state,
        subagentCounts: { active: 1, total: 2, completed: 1, failed: 0 },
      });
      await act(() => root.render(createElement(RuntimeControls, props)));
      const toggle = container.querySelector<HTMLButtonElement>('[role="switch"]')!;
      expect(toggle.disabled).toBe(true);
      expect(thinkingButtons().every((button) => button.disabled)).toBe(true);
      const status = statusButton();
      expect(status.disabled).toBe(false);
      await click(toggle);
      await click(thinkingButtons()[0]);
      await click(status);
      expect(props.onSubagentsEnabledChange).not.toHaveBeenCalled();
      expect(props.onThinkingEnabledChange).not.toHaveBeenCalled();
      expect(props.onThinkingEffortChange).not.toHaveBeenCalled();
      expect(props.onToggleSubagentDetails).toHaveBeenCalledOnce();
    },
  );

  it('allows details for previous runs even when new subagents are disabled', async () => {
    const props = runtimeProps({ subagentsEnabled: false });
    await act(() => root.render(createElement(RuntimeControls, props)));
    expect(statusButton().disabled).toBe(true);
    props.subagentCounts = { active: 0, total: 3, completed: 1, failed: 1 };
    await act(() => root.render(createElement(RuntimeControls, props)));
    expect(statusButton().disabled).toBe(false);
    expect(statusButton().getAttribute('aria-label')).toBe(
      '0 in progress / 1 completed / 1 errors',
    );
    await click(statusButton());
    expect(props.onToggleSubagentDetails).toHaveBeenCalledOnce();
  });

  it('labels the compact status as in-progress, completed and errors in Chinese', async () => {
    await changeLanguage('zh-CN');
    const props = runtimeProps({
      subagentCounts: { active: 2, total: 10, completed: 5, failed: 1 },
    });
    await act(() => root.render(createElement(RuntimeControls, props)));
    expect(statusButton().textContent).toBe('2/5/1');
    expect(statusButton().title).toBe('进行中 2 / 已完成 5 / 错误 1');
    expect(statusButton().getAttribute('aria-label')).toBe(statusButton().title);
    expect(container.querySelector('.subagent-status-active')?.textContent).toBe('2');
    expect(container.querySelector('.subagent-status-completed')?.textContent).toBe('5');
    expect(container.querySelector('.subagent-status-failed')?.textContent).toBe('1');
    expect(container.querySelector('.subagent-status-total')).toBeNull();
    expect(container.querySelector('.thinking-mode-label')?.textContent).toBe('思考');
    expect(thinkingButtons().map((button) => button.textContent)).toEqual(['高', '中', '低', '关']);
  });
});

describe('ChatPanel runtime controls integration', () => {
  it('uses the existing thinking events to preserve effort while off and save a new enabled effort', async () => {
    const view = panelFixture();
    view.snapshot.subagentSquad!.runs = [];
    await view.render();
    await click(thinkingButtons()[3]);
    expect(
      view.events.filter(
        (event) =>
          event.type === 'chat.thinking.toggle' || event.type === 'chat.thinkingEffort.select',
      ),
    ).toEqual([{ type: 'chat.thinking.toggle', enabled: false }]);

    view.snapshot.thinkingEnabled = false;
    await view.render();
    expect(selectedMode()).toBe('Off');
    expect(view.snapshot.thinkingEffort).toBe('medium');
    await click(thinkingButtons()[0]);
    expect(
      view.events.filter(
        (event) =>
          event.type === 'chat.thinking.toggle' || event.type === 'chat.thinkingEffort.select',
      ),
    ).toEqual([
      { type: 'chat.thinking.toggle', enabled: false },
      { type: 'chat.thinkingEffort.select', effort: 'high' },
      { type: 'chat.thinking.toggle', enabled: true },
    ]);
    view.snapshot.thinkingEnabled = true;
    view.snapshot.thinkingEffort = 'high';
    await view.render();
    expect(selectedMode()).toBe('High');
  });

  it('places context usage with model selection and toggles merged details without canceling runs', async () => {
    const view = panelFixture({ running: true });
    await view.render();
    const modelRow = container.querySelector('.chat-model-row')!;
    expect([...modelRow.children].map((child) => child.className)).toEqual([
      'agent-engine-selector',
      'model-selector',
      'context-ring status-unknown',
      'chat-runtime-controls',
    ]);
    expect(statusButton().textContent).toBe('1/1/1');
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-squad-bar')).toBeNull();

    await click(statusButton());
    expect(statusButton().getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.agent-squad-panel[role="dialog"]')).not.toBeNull();
    expect(
      container.querySelector('.agent-squad-panel-header .agent-squad-stop-all'),
    ).not.toBeNull();
    expect(container.querySelector('.agent-squad-counts')?.textContent).toContain('1 in progress');
    await click(statusButton());
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    await click(statusButton());
    await click(container.querySelector<HTMLButtonElement>('.agent-squad-close'));
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(runtimeMutations(view.events)).toEqual([]);
  });

  it('uses identical Chinese count order in the status tooltip and merged details', async () => {
    await changeLanguage('zh-CN');
    const view = panelFixture();
    view.snapshot.subagentSquad!.runs = [
      childRun('running', 'active'),
      childRun('queued', 'waiting'),
      childRun('completed', 'done-1'),
      childRun('completed', 'done-2'),
      childRun('completed', 'done-3'),
      childRun('failed', 'failure'),
      childRun('interrupted', 'interrupted'),
    ];
    await view.render();
    expect(statusButton().textContent).toBe('2/3/1');
    expect(statusButton().title).toBe('进行中 2 / 已完成 3 / 错误 1');
    await click(statusButton());
    expect(container.querySelector('.agent-squad-counts')?.textContent).toBe(statusButton().title);
    expect(runtimeMutations(view.events)).toEqual([]);
  });

  it('resets expanded details when selecting a different session or engine', async () => {
    const view = panelFixture();
    await view.render();
    await click(statusButton());
    expect(container.querySelector('.agent-squad-panel')).not.toBeNull();
    view.snapshot.currentSessionId = 'another-session';
    await view.render();
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-squad-panel')).toBeNull();

    await click(statusButton());
    view.snapshot.engineId = 'pi';
    await view.render();
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-squad-panel')).toBeNull();
    expect(runtimeMutations(view.events)).toEqual([]);
  });

  it('keeps historical run details available after disabling new subagents', async () => {
    const view = panelFixture({ subagentsEnabled: false });
    view.snapshot.subagentSquad!.runs = [childRun('completed', 'finished')];
    await view.render();
    expect(statusButton().disabled).toBe(false);
    expect(statusButton().textContent).toBe('0/1/0');
    await click(statusButton());
    expect(
      container.querySelector('.agent-squad-panel .agent-run-row.state-completed'),
    ).not.toBeNull();
    expect(container.querySelector('.agent-role-models')).toBeNull();
    expect(container.querySelector('.agent-squad-stop-all')).toBeNull();
    expect(runtimeMutations(view.events)).toEqual([]);
  });

  it('closes an open child transcript from the status control without canceling the child', async () => {
    const view = panelFixture();
    view.snapshot.subagentSquad!.thread = {
      runId: 'active',
      displayName: 'Curie',
      role: 'explore',
      messages: [{ id: 'message', role: 'assistant', text: 'Still working.' }],
    };
    await view.render();
    expect(statusButton().getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('.agent-thread-body')?.textContent).toContain('Still working.');
    await click(statusButton());
    expect(view.events.filter((event) => event.type === 'chat.subagent.close')).toHaveLength(1);
    delete view.snapshot.subagentSquad!.thread;
    await view.render();
    expect(statusButton().getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('.agent-thread-drawer')).toBeNull();
    expect(runtimeMutations(view.events)).toEqual([]);
  });

  it.each(['details', 'thread'] as const)(
    'closes %s with Escape without canceling any running task',
    async (overlay) => {
      const view = panelFixture({ running: true });
      if (overlay === 'thread') {
        view.snapshot.subagentSquad!.thread = {
          runId: 'active',
          displayName: 'Curie',
          role: 'explore',
          messages: [],
        };
      }
      await view.render();
      if (overlay === 'details') await click(statusButton());
      expect(statusButton().getAttribute('aria-expanded')).toBe('true');

      await act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })));
      expect(statusButton().getAttribute('aria-expanded')).toBe('true');
      await act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
      expect(view.events.filter((event) => event.type === 'chat.subagent.close')).toHaveLength(
        overlay === 'thread' ? 1 : 0,
      );
      if (overlay === 'thread') {
        delete view.snapshot.subagentSquad!.thread;
        await view.render();
      }
      expect(statusButton().getAttribute('aria-expanded')).toBe('false');
      expect(container.querySelector('.agent-squad-panel')).toBeNull();
      expect(container.querySelector('.agent-thread-drawer')).toBeNull();
      await act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
      expect(view.events.filter((event) => event.type === 'chat.subagent.close')).toHaveLength(
        overlay === 'thread' ? 1 : 0,
      );
      expect(runtimeMutations(view.events)).toEqual([]);
    },
  );
});

function runtimeProps(
  input: Partial<
    Omit<
      Parameters<typeof RuntimeControls>[0],
      | 'onToggleSubagentDetails'
      | 'onSubagentsEnabledChange'
      | 'onThinkingEnabledChange'
      | 'onThinkingEffortChange'
    >
  > = {},
) {
  return {
    hostStatus: 'ready' as 'ready' | 'loading' | 'error',
    running: false,
    subagentsEnabled: true,
    thinkingEnabled: true,
    thinkingEffort: 'medium' as ThinkingEffortOption,
    subagentCounts: { active: 0, total: 0, completed: 0, failed: 0 },
    subagentDetailsOpen: false,
    onToggleSubagentDetails: vi.fn(),
    onSubagentsEnabledChange: vi.fn(),
    onThinkingEnabledChange: vi.fn(),
    onThinkingEffortChange: vi.fn(),
    ...input,
  };
}

function thinkingButtons(): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('.thinking-effort-control button')];
}

function selectedMode(): string | null | undefined {
  return container.querySelector('.thinking-effort-control [aria-pressed="true"]')?.textContent;
}

function statusButton(): HTMLButtonElement {
  return container.querySelector<HTMLButtonElement>('.subagent-status-button')!;
}

async function click(button: HTMLButtonElement | undefined | null): Promise<void> {
  if (!button) throw new Error('Expected control was not rendered.');
  await act(() => button.click());
}

function runtimeMutations(events: WebUiEvent[]): WebUiEvent[] {
  return events.filter(
    (event) =>
      event.type === 'chat.send' ||
      event.type === 'chat.stop' ||
      event.type === 'chat.subagent.cancel' ||
      event.type === 'chat.subagent.cancelAll',
  );
}

function childRun(state: AgentSubagentRunView['state'], runId: string): AgentSubagentRunView {
  return {
    runId,
    rootRunId: 'root',
    traceId: 'trace',
    agentId: `agent-${runId}`,
    displayName: 'Curie',
    colorIndex: 3,
    role: 'explore',
    description: `Task ${runId}`,
    access: 'read',
    writeScopes: [],
    state,
    background: true,
    createdAt: '2026-10-16T12:00:00Z',
    updatedAt: '2026-10-16T12:00:00Z',
  };
}

function panelFixture(input: Partial<ChatSnapshot> = {}) {
  const bus = createWebUiEventBus();
  const events: WebUiEvent[] = [];
  bus.subscribe((event) => events.push(event));
  const snapshot: ChatSnapshot = {
    engineId: 'claude',
    engineOptions: [
      { id: 'claude', label: 'ShenBi Max' },
      { id: 'pi', label: 'ShenBi Mini' },
    ],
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
    pendingPermissions: [],
    running: false,
    hostStatus: 'ready',
    modelOptions: {
      defaultProvider: 'provider',
      defaultModel: 'model',
      providers: [{ provider: 'provider', defaultModel: 'model', models: ['model'] }],
    },
    modelSelection: { provider: 'provider', model: 'model' },
    modelSelectorFocusToken: 0,
    chatMode: 'assistant',
    subagentsEnabled: true,
    subagentSquad: {
      runs: [
        childRun('running', 'active'),
        childRun('completed', 'done'),
        childRun('failed', 'failure'),
        childRun('interrupted', 'interrupted'),
      ],
      primaryModel: 'model',
      availableModels: ['model'],
      roleModels: {},
    },
    thinkingEnabled: true,
    thinkingEffort: 'medium',
    prompt: '',
    attachments: [],
    atSuggestions: [],
    commandSuggestions: [],
    statusItems: [],
    canSend: false,
    canClearSessionHistory: false,
    currentSessionId: 'initial-session',
    currentSessionTitle: 'Test conversation',
    sessions: [],
    canManageSessions: true,
    ...input,
  };
  return {
    snapshot,
    events,
    async render() {
      await act(() => root.render(createElement(ChatPanel, { snapshot, bus })));
    },
  };
}
