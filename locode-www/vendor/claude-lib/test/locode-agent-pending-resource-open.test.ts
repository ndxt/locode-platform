import { describe, expect, it } from 'vitest';
import {
  drainPendingResourceOpens,
  enqueuePendingResourceOpen,
  processPendingResourceOpenBatch,
  type PendingResourceOpen,
} from '../packages/locode-bridge/src/pendingResourceOpen';

describe('Locode Agent pending resource opens', () => {
  it('deduplicates stable keys while preserving distinct stream order', () => {
    const queue = new Map<string, PendingResourceOpen>();
    const first: PendingResourceOpen = {
      kind: 'file',
      operation: 'write',
      path: '\\workspace\\pages\\first.page.json',
    };
    const second: PendingResourceOpen = {
      kind: 'directory',
      operation: 'mkdir',
      path: '/workspace/pages/generated',
    };
    enqueuePendingResourceOpen(queue, first);
    enqueuePendingResourceOpen(queue, second);
    enqueuePendingResourceOpen(queue, {
      ...first,
      path: '/workspace/pages/first.page.json/',
    });

    expect(drainPendingResourceOpens(queue)).toEqual([
      expect.objectContaining({ kind: 'file', path: '/workspace/pages/first.page.json/' }),
      second,
    ]);
    expect(queue.size).toBe(0);
  });

  it('processes every target sequentially and continues after one fallback fails', async () => {
    const pending: PendingResourceOpen[] = [
      { kind: 'file', operation: 'write', path: '/one.page.json' },
      { kind: 'file', operation: 'write', path: '/two.page.json' },
      { kind: 'directory', operation: 'mkdir', path: '/generated' },
    ];
    const calls: string[] = [];

    await processPendingResourceOpenBatch(pending, async (item) => {
      calls.push(`start:${item.path}`);
      await Promise.resolve();
      if (item.path === '/two.page.json') throw new Error('unsupported');
      calls.push(`done:${item.path}`);
    });

    expect(calls).toEqual([
      'start:/one.page.json',
      'done:/one.page.json',
      'start:/two.page.json',
      'start:/generated',
      'done:/generated',
    ]);
  });
});
