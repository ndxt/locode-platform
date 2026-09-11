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
