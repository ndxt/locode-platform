// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ChatPanel } from '../packages/web-ui/src/chat/ChatPanel.js';
import { createWebUiEventBus } from '../packages/web-ui/src/index.js';
import type { ChatSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';

vi.mock('../packages/web-ui/src/chat/ChatTimeline.js', () => ({ ChatTimeline: () => null }));
vi.mock('../packages/web-ui/src/chat/Composer.js', () => ({ Composer: () => null }));
vi.mock('../packages/web-ui/src/chat/AgentSquadDetails.js', () => ({
  AgentSquadDetails: () => null,
}));
vi.mock('../packages/web-ui/src/chat/ChatHeader.js', () => ({
  ChatHeader: ({ onShowDebug }: { onShowDebug(): void }) =>
    React.createElement('button', { onClick: onShowDebug }, 'open'),
}));
vi.mock('../packages/web-ui/src/chat/DebugEventDrawer.js', () => ({
  DebugEventDrawer: ({ open, onClose }: { open: boolean; onClose(): void }) =>
    open ? React.createElement('button', { onClick: onClose }, 'close') : null,
}));

it('reports actual debug visibility for clicks, command opening and unmount', async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const bus = createWebUiEventBus();
  const visible: boolean[] = [];
  const unsubscribe = bus.subscribe((event) => {
    if (event.type === 'chat.debug.visibility') visible.push(event.open);
  });
  const snapshot = {
    items: [],
    rawEvents: [],
    pendingPermissions: [],
    sessions: [],
    engineOptions: [],
    agentDebug: { openToken: 0, runs: [], events: [] },
  } as unknown as ChatSnapshot;
  const render = () => root.render(React.createElement(ChatPanel, { bus, snapshot }));
  try {
    await act(render);
    expect(visible.at(-1)).toBe(false);
    await act(() => container.querySelector('button')!.click());
    expect(visible.at(-1)).toBe(true);
    await act(() => container.querySelectorAll('button')[1]!.click());
    expect(visible.at(-1)).toBe(false);
    snapshot.agentDebug = { ...snapshot.agentDebug!, openToken: 1 };
    await act(render);
    expect(visible.at(-1)).toBe(true);
  } finally {
    await act(() => root.unmount());
    unsubscribe();
    container.remove();
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: false });
  }
  expect(visible.at(-1)).toBe(false);
});
