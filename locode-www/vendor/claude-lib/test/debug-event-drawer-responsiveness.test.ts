// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { DebugEventDrawer } from '../packages/web-ui/src/chat/DebugEventDrawer.js';
import type { AgentDebugSnapshot } from '../packages/web-ui/src/chat/chatPanelTypes.js';

let root: Root;
let container: HTMLDivElement;
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  await changeLanguage('en-US');
  HTMLElement.prototype.scrollTo = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
});

describe('Trace drawer bounded rendering and export controls', () => {
  it('keeps 5000 retained events available without mounting or serializing all closed details', async () => {
    const serialize = vi.fn(() => ({ payload: 'detail'.repeat(100) }));
    const onExport = vi.fn();
    const debug: AgentDebugSnapshot = {
      openToken: 1,
      level: 'detailed',
      consoleMirror: false,
      selectedTraceId: 'trace-fixture',
      selectedRunId: 'run-fixture',
      runs: [],
      events: Array.from({ length: 5000 }, (_, i) => ({
        eventId: `event-${i}`,
        traceId: 'trace-fixture',
        runId: 'run-fixture',
        timestamp: new Date(1700000000000 + i).toISOString(),
        source: 'fixture',
        sourceSequence: i,
        level: 'info',
        type: `event-${i}`,
        data: { toJSON: serialize },
      })),
    };
    const props = {
      events: [],
      debug,
      open: true,
      onExport,
      onClose: vi.fn(),
      onLevelChange: vi.fn(),
      onConsoleMirrorChange: vi.fn(),
      onTraceSelect: vi.fn(),
      onClear: vi.fn(),
    };
    const start = performance.now();
    await act(() => root.render(React.createElement(DebugEventDrawer, props)));
    console.info('Trace fixture initial render', {
      rows: container.querySelectorAll('.event-row').length,
      serializedDetails: serialize.mock.calls.length,
      ms: Math.round(performance.now() - start),
    });
    expect(container.querySelectorAll('.event-row').length).toBeLessThanOrEqual(100);
    expect(serialize).not.toHaveBeenCalled();
    expect(container.textContent).toContain('event-4999');
    const next = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Previous events'),
    )!;
    await act(() => next.click());
    expect(container.textContent).toContain('event-4800');
    expect(container.querySelectorAll('.event-row').length).toBeLessThanOrEqual(100);
    const first = container.querySelector('details')!;
    await act(() => {
      first.open = true;
      first.dispatchEvent(new Event('toggle'));
    });
    expect(serialize).toHaveBeenCalledTimes(1);
    const addedDebug = {
      ...debug,
      events: [
        ...debug.events,
        { ...debug.events[4999]!, eventId: 'event-5000', type: 'event-5000' },
      ],
    };
    await act(() =>
      root.render(React.createElement(DebugEventDrawer, { ...props, debug: addedDebug })),
    );
    expect(container.textContent).toContain('event-4800');
    expect(container.querySelector('.debug-event-list')?.textContent).not.toContain('event-5000');
    await act(() =>
      (container.querySelector('.debug-header-actions button') as HTMLButtonElement).click(),
    );
    expect(container.querySelector('.debug-event-list')?.textContent).toContain('event-5000');
    const exportButton = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Export trace'),
    )!;
    await act(() => exportButton.click());
    expect(onExport).toHaveBeenCalledWith('trace-fixture');
    await act(() =>
      root.render(
        React.createElement(DebugEventDrawer, { ...props, debug: { ...debug, exporting: true } }),
      ),
    );
    const busyExport = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Exporting'),
    )!;
    expect(busyExport.disabled).toBe(true);
  }, 30000);
});
