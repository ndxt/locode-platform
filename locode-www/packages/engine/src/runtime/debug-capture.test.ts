import { describe, expect, it, vi } from 'vitest';
import { captureDebugValue, DEBUG_DATA_LIMITS } from './debug-capture';
import { executeActions } from './action-executor';

describe('bounded debug capture', () => {
  it('bounds deep, cyclic and large values without invoking getters or toJSON', () => {
    const getter = vi.fn(() => 'secret');
    const input: Record<string, unknown> = {
      rows: Array.from({ length: 1000 }, () => 'x'.repeat(10000)),
      toJSON: vi.fn(),
    };
    input.self = input;
    Object.defineProperty(input, 'getter', { enumerable: true, get: getter });
    const result = captureDebugValue(input);
    expect(result.truncated).toBe(true);
    expect(result.estimatedBytes).toBeLessThanOrEqual(DEBUG_DATA_LIMITS.detailBytes);
    expect(getter).not.toHaveBeenCalled();
    expect(input.toJSON).not.toHaveBeenCalled();
    expect(result.value).not.toBe(input);
    expect(JSON.stringify(result.value).length).toBeLessThan(DEBUG_DATA_LIMITS.detailBytes);
  });
  it('does not serialize response for disabled console logs', async () => {
    const toJSON = vi.fn(() => ({ data: 'copied' }));
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ toJSON }),
    }));
    await executeActions(
      [{ type: 'fetch', url: '/data' }],
      { state: {}, computed: {}, ds: {}, params: {}, refs: {} } as any,
      vi.fn(),
      { methods: {}, dataSources: {}, refs: {}, fetcher } as any,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(toJSON).not.toHaveBeenCalled();
  });
  it('does not resume actions after a paused execution is cancelled', async () => {
    let cancelled = false;
    const dispatch = vi.fn();
    await executeActions(
      [{ type: 'setState', key: 'value', value: 1 }],
      { state: {}, computed: {}, ds: {} } as any,
      dispatch,
      {
        actionDebugController: {
          isCancelled: () => cancelled,
          beforeAction: () => ({ pause: true }),
          waitForResume: async () => {
            cancelled = true;
          },
        },
      } as any,
    );
    expect(dispatch).not.toHaveBeenCalled();
  });
});
