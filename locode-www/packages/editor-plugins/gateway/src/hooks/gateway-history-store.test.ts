import { describe, expect, it } from 'vitest';
import { GatewayHistoryStore, type GatewayHistoryCacheEntry } from './useGatewayHistory';

describe('workspace gateway history', () => {
  it('releases closed files and rejects late writes after reopening', () => {
    const open = new Set(['file']);
    const store = new GatewayHistoryStore(() => open);
    const doc = { id: 'doc', name: 'API', type: 'api-gateway' as const, nodes: [], edges: [] };
    const entry: GatewayHistoryCacheEntry = {
      snapshot: { current: doc, undoStack: [doc], redoStack: [] },
      savedSnapshot: doc,
    };
    const old = store.acquire('file');
    old.set(entry);
    expect(store.acquire('file').get()).toBe(entry);
    open.clear();
    store.retainOpenFiles();
    open.add('file');
    old.set(entry);
    expect(store.acquire('file').get()).toBeUndefined();
    const otherWorkspace = new GatewayHistoryStore(() => open);
    store.acquire('file').set(entry);
    expect(otherWorkspace.acquire('file').get()).toBeUndefined();
  });
});

it.each([100, 1000])(
  'releases %i closed history entries and ignores their late writes',
  (count) => {
    const open = new Set<string>();
    const store = new GatewayHistoryStore(() => open);
    const entry = { snapshot: {}, savedSnapshot: {} } as GatewayHistoryCacheEntry;
    for (let i = 0; i < count; i++) {
      const id = `file-${i}`;
      open.add(id);
      const lease = store.acquire(id);
      lease.set(entry);
      open.delete(id);
      store.retainOpenFiles();
      open.add(id);
      lease.set(entry);
      expect(store.acquire(id).get()).toBeUndefined();
      open.delete(id);
      store.retainOpenFiles();
    }
    expect((store as unknown as { entries: Map<string, unknown> }).entries.size).toBe(0);
    expect((store as unknown as { leases: Map<string, unknown> }).leases.size).toBe(0);
  },
);
