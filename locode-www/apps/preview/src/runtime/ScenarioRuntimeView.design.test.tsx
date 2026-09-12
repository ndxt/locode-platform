import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { PageSchema } from '@shenbi/schema';
import { ScenarioRuntimeView } from './ScenarioRuntimeView';

vi.mock('@shenbi/editor-ui', () => ({
  usePageDebugStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({
      recordActionEvent: vi.fn(),
      createActionDebugController: () => undefined,
      bindRuntime: vi.fn(),
      unbindRuntime: vi.fn(),
      updateRuntimeSnapshot: vi.fn(),
    }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps editing inert across file and mode changes, but runs live lifecycle/watchers/data sources', async () => {
  const counters = { mounted: 0, unmounted: 0, watched: 0 };
  vi.stubGlobal('__designModeTest', counters);
  const fetcher = vi.fn(
    async () =>
      new Response(JSON.stringify({ data: ['loaded'] }), {
        headers: { 'Content-Type': 'application/json' },
      }),
  );
  vi.stubGlobal('fetch', fetcher);
  const schema: PageSchema = {
    id: 'design-test',
    params: { label: 'Default label' },
    body: { component: 'Button', props: { children: '{{params.label}}' } },
    state: { keyword: { default: 'initial' } },
    lifecycle: {
      onMount: [{ type: 'script', code: 'globalThis.__designModeTest.mounted++' }],
      onUnmount: [{ type: 'script', code: 'globalThis.__designModeTest.unmounted++' }],
    },
    watchers: [
      {
        watch: 'state.keyword',
        immediate: true,
        handler: [{ type: 'script', code: 'globalThis.__designModeTest.watched++' }],
      },
    ],
    dataSources: { rows: { auto: true, api: { url: '/design-mode-test-data', method: 'GET' } } },
  };
  const view = render(<ScenarioRuntimeView schema={schema} fileId="file-a" designMode />);
  await screen.findByText('Default label');
  view.rerender(
    <ScenarioRuntimeView schema={{ ...schema, id: 'second' }} fileId="file-b" designMode />,
  );
  expect(counters).toEqual({ mounted: 0, unmounted: 0, watched: 0 });
  expect(fetcher).not.toHaveBeenCalled();
  view.rerender(<ScenarioRuntimeView schema={schema} fileId="file-a" />);
  await waitFor(() => expect(counters.mounted).toBe(1));
  await waitFor(() => expect(counters.watched).toBe(1));
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  view.rerender(<ScenarioRuntimeView schema={schema} fileId="file-a" designMode />);
  await waitFor(() => expect(counters.unmounted).toBe(1));
  view.unmount();
  expect(counters).toEqual({ mounted: 1, unmounted: 1, watched: 1 });
});
