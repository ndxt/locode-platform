import { afterEach, expect, it, vi } from 'vitest';
import type { ActionChain, ExpressionContext } from '@shenbi/schema';
import { executeActions, disposeActionTimers, type ExecutorOptions } from './action-executor';
import { RuntimeNavigationCancelled } from './navigation-cancelled';
import { createInitialState } from './state';
const context: ExpressionContext = {
  state: {},
  params: {},
  computed: {},
  ds: {},
  refs: {},
  utils: {},
};
const options = (): ExecutorOptions => ({ methods: {}, dataSources: {}, refs: {} });
afterEach(() => vi.useRealTimers());

it('does not share debounce or mutable defaults between instances of the same schema', async () => {
  vi.useFakeTimers();
  const action: ActionChain = [
    { type: 'debounce', wait: 10, body: [{ type: 'setState', key: 'done', value: true }] },
  ];
  const a = vi.fn();
  const b = vi.fn();
  const first = executeActions(action, context, a, options());
  const second = executeActions(action, context, b, options());
  await vi.advanceTimersByTimeAsync(10);
  await Promise.all([first, second]);
  expect(a).toHaveBeenCalledTimes(1);
  expect(b).toHaveBeenCalledTimes(1);
  const schema = { state: { data: { default: { rows: ['original'] } } }, body: [] };
  const initialA = createInitialState(schema);
  const initialB = createInitialState(schema);
  initialA.data.rows.push('edited');
  expect(initialB.data.rows).toEqual(['original']);
  expect(schema.state.data.default.rows).toEqual(['original']);
});
it('cancels scheduled instance work and its following actions on disposal', async () => {
  vi.useFakeTimers();
  const runtime = options();
  const dispatch = vi.fn();
  const pending = executeActions(
    [
      { type: 'debounce', wait: 10, body: [{ type: 'setState', key: 'bad', value: true }] },
      { type: 'message', content: 'stale' },
    ],
    context,
    dispatch,
    runtime,
  );
  disposeActionTimers(runtime.refs);
  await vi.advanceTimersByTimeAsync(10);
  await pending;
  expect(dispatch).not.toHaveBeenCalled();
});
it('passes refresh selectors through the host and preserves the no-host single-page behavior', async () => {
  const runtime = options();
  const refreshTabs = vi.fn(async () => ({ accepted: 1, unsupported: 0, missing: false }));
  runtime.workspace = {
    instanceId: 'a',
    refreshTabs,
    registerRefresh: () => () => {},
    setTitle: vi.fn(),
    setDirty: vi.fn(),
  };
  await executeActions(
    [{ type: 'refreshTabs', target: { key: '{{ params.target }}' } }],
    { ...context, params: { target: 'contracts' } },
    vi.fn(),
    runtime,
  );
  expect(refreshTabs).toHaveBeenCalledWith({ key: 'contracts' });
  await expect(
    executeActions([{ type: 'refreshTabs' }], context, vi.fn(), options()),
  ).resolves.toBeUndefined();
});
it('propagates cancelled navigation through business catches, skips follow-up actions and runs finally', async () => {
  const dispatch = vi.fn();
  const runtime = options();
  runtime.router = {
    push: async () => {
      throw new RuntimeNavigationCancelled();
    },
  };
  await expect(
    executeActions(
      [
        {
          type: 'tryCatch',
          body: [
            { type: 'navigate', to: { pageId: 'detail' } },
            { type: 'setState', key: 'success', value: true },
          ],
          catch: [{ type: 'setState', key: 'error', value: true }],
          finally: [{ type: 'setState', key: 'cleanup', value: true }],
        },
      ],
      context,
      dispatch,
      runtime,
    ),
  ).rejects.toMatchObject({ runtimeNavigationCancelled: true });
  expect(dispatch.mock.calls).toEqual([[{ type: 'SET', key: 'cleanup', value: true }]]);
});
