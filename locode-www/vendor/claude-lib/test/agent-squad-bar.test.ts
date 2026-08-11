// @vitest-environment jsdom

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgentSquadBar,
  type AgentSubagentRunView,
  type AgentSubagentSquadSnapshot,
} from '../packages/web-ui/src/index.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mountedRoot: Root | undefined;

afterEach(async () => {
  if (mountedRoot) {
    await act(async () => mountedRoot?.unmount());
    mountedRoot = undefined;
  }
  document.body.innerHTML = '';
});

describe('AgentSquadBar', () => {
  it('stays hidden while the project-level feature is disabled and has no run history', async () => {
    const container = await renderSquad({ enabled: false });
    expect(container.innerHTML).toBe('');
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
      thread: {
        runId: 'run-rate',
        displayName: 'Curie',
        role: 'explore',
        messages: [{ id: 'message-1', role: 'assistant', text: 'Found the relevant files.' }],
      },
    };
    const container = await renderSquad({
      enabled: true,
      snapshot,
      onOpen,
      onCancel,
      onCancelAll,
      onCloseThread,
      onRoleModelChange,
    });

    expect(container.querySelectorAll('.agent-avatar-stack > .agent-avatar')).toHaveLength(6);
    expect(container.querySelector('.agent-avatar-more')?.textContent).toBe('+1');
    expect(container.querySelector('.agent-thread-body')?.textContent).toContain(
      'Found the relevant files.',
    );

    await click(container.querySelector<HTMLButtonElement>('.agent-squad-summary'));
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
    await click(rateLimitActions[0]);
    await click(rateLimitActions[1]);
    expect(onOpen).toHaveBeenCalledWith('run-rate');
    expect(onCancel).toHaveBeenCalledWith('run-rate');

    await click(container.querySelector<HTMLButtonElement>('.agent-squad-stop-all'));
    expect(onCancelAll).toHaveBeenCalledTimes(1);

    const exploreModel = container.querySelector<HTMLSelectElement>('.agent-role-models select');
    expect(exploreModel).toBeTruthy();
    await change(exploreModel, 'small-model');
    expect(onRoleModelChange).toHaveBeenCalledWith('explore', 'small-model');

    await click(container.querySelector<HTMLButtonElement>('.agent-thread-header .icon-button'));
    expect(onCloseThread).toHaveBeenCalledTimes(1);
  });
});

async function renderSquad(
  input: Partial<Parameters<typeof AgentSquadBar>[0]> & { enabled: boolean },
): Promise<HTMLDivElement> {
  const container = document.createElement('div');
  document.body.append(container);
  mountedRoot = createRoot(container);
  const props: Parameters<typeof AgentSquadBar>[0] = {
    enabled: input.enabled,
    snapshot: input.snapshot,
    onRoleModelChange: input.onRoleModelChange ?? vi.fn(),
    onOpen: input.onOpen ?? vi.fn(),
    onCloseThread: input.onCloseThread ?? vi.fn(),
    onCancel: input.onCancel ?? vi.fn(),
    onCancelAll: input.onCancelAll ?? vi.fn(),
  };
  await act(async () => mountedRoot?.render(createElement(AgentSquadBar, props)));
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
    role: state === 'waiting_writer' ? 'writer' : 'explore',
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
