/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocodeApiClient } from './client';
import {
  bindDatabaseProjectGeneration,
  clearDatabaseProjectGenerations,
} from './database-project-generations';

afterEach(() => vi.unstubAllGlobals());
function fixture() {
  const maps: Record<string, Record<string, string>> = {
    one: { A: '9007199254740993', shared: '2' },
    two: { B: '4', shared: '2' },
    unbound: {},
  };
  const fetcher = vi.fn(async (url: string, _init: RequestInit) => {
    void _init;
    const path = new URL(url).pathname.replace('/apis/locode', '');
    const state = /^\/res\/service\/([^/]+)\/write-state$/.exec(path);
    let data: unknown = {};
    if (state) data = { serviceId: state[1], expectedGenerations: maps[state[1]!] };
    if (path === '/res/table/list/one') data = [{ tableId: 'old', serviceId: 'one' }];
    if (path === '/res/table/list/two') data = [{ tableId: 'new', serviceId: 'two' }];
    if (path === '/res/meta/relations/old')
      data = [{ relationId: 'rel', parentTableId: 'old', childTableId: 'new' }];
    return new Response(JSON.stringify({ code: 0, data }));
  });
  vi.stubGlobal('fetch', fetcher);
  return { client: new LocodeApiClient(), maps, fetcher };
}

describe('native shared database write generation', () => {
  it('keeps deletion preview read-only while actual deletion uses the frozen resource generation', async () => {
    const f = fixture();
    await f.client.request('/res/table/removal/preview', {
      method: 'POST',
      body: { resourceId: 'one' },
    });
    expect(new Headers(f.fetcher.mock.calls[0]![1].headers).has('X-Project-Generations')).toBe(
      false,
    );
    await expect(
      f.client.request('/res/table/removal', { method: 'POST', body: { resourceId: 'one' } }),
    ).rejects.toThrow('原项目编辑基线');
    await f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    f.fetcher.mockClear();
    await f.client.request('/res/table/removal', {
      method: 'POST',
      body: { resourceId: 'one', expectedFingerprint: 'reviewed' },
    });
    expect(f.fetcher).toHaveBeenCalledOnce();
    expect(
      JSON.parse(new Headers(f.fetcher.mock.calls[0]![1].headers).get('X-Project-Generations')!),
    ).toEqual({ A: '9007199254740993', shared: '2' });
  });
  it('freezes the editor read baseline and never refreshes it while sending or re-reading', async () => {
    const f = fixture();
    bindDatabaseProjectGeneration(f.client, 'A', () => '9007199254740993');
    await f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    f.maps.one = { A: '9007199254740994', shared: '3' };
    await f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    f.fetcher.mockClear();
    await f.client.request('/res/table/publish/old', {
      method: 'POST',
      body: { fingerprint: 'original' },
    });
    expect(f.fetcher).toHaveBeenCalledOnce();
    const headers = new Headers(f.fetcher.mock.calls[0]![1].headers);
    expect(JSON.parse(headers.get('X-Project-Generations')!)).toEqual({
      A: '9007199254740993',
      shared: '2',
    });
    expect(f.fetcher.mock.calls[0]![0]).toContain('/res/table/publish/old');
  });

  it('rejects absent baselines before HTTP and cannot accept a fabricated header', async () => {
    const f = fixture();
    await expect(
      f.client.request('/res/table', {
        method: 'POST',
        body: { serviceId: 'one' },
        headers: { 'X-Project-Generations': '{"A":"new"}' },
      }),
    ).rejects.toThrow('原项目编辑基线');
    expect(f.fetcher).not.toHaveBeenCalled();
  });

  it('includes the native original owner plus the destination and both relation endpoints', async () => {
    const f = fixture();
    await f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    await f.client.request('/res/table/list/two', { captureDatabaseGeneration: 'two' });
    await f.client.request('/res/meta/relations/old');
    f.fetcher.mockClear();
    await f.client.request('/res/table', {
      method: 'PUT',
      body: { tableId: 'old', serviceId: 'two' },
    });
    await f.client.request('/res/meta/relation/rel', { method: 'DELETE' });
    expect(f.fetcher).toHaveBeenCalledTimes(2);
    for (const [, options] of f.fetcher.mock.calls)
      expect(JSON.parse(new Headers(options.headers).get('X-Project-Generations')!)).toEqual({
        A: '9007199254740993',
        B: '4',
        shared: '2',
      });
  });

  it('guards metadata, SQL drafts, batch, reverse sync, publish and revert through the same native transport', async () => {
    const f = fixture();
    await f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    await f.client.request('/res/table/list/two', { captureDatabaseGeneration: 'two' });
    f.fetcher.mockClear();
    const writes = [
      ['/res/table', 'POST', { serviceId: 'one', tableName: 'NEW' }],
      ['/res/table/updateFromSql', 'PUT', { tableId: 'old', serviceId: 'one', sql: 'ddl' }],
      ['/res/table/batchCreateColumns', 'POST', { tableIds: ['old', 'new'], columns: {} }],
      ['/res/table/batchDeleteColumn', 'PUT', { tableIds: ['old', 'new'], columnName: 'NAME' }],
      ['/res/meta/batchUpdateTable', 'PUT', { tableIds: ['old', 'new'], props: {} }],
      ['/res/meta/batchUpdateColumn', 'PUT', { tableIds: ['old', 'new'], props: {} }],
      ['/res/meta/column/old/NAME', 'PUT', {}],
      ['/res/meta/table/old', 'PUT', {}],
      ['/res/meta/syncTables', 'POST', { databaseId: 'one', tableNames: ['USERS'] }],
      ['/res/meta/syncDatabase/one', 'POST', undefined],
      ['/res/table/publishDatabase/one', 'POST', { fingerprints: {} }],
      [
        '/res/table/revert',
        'POST',
        { targets: [{ resourceId: 'one', tableId: 'old', fingerprint: 'original' }] },
      ],
    ] as const;
    for (const [path, method, body] of writes) await f.client.request(path, { method, body });
    expect(f.fetcher).toHaveBeenCalledTimes(writes.length);
    for (const [url, options] of f.fetcher.mock.calls) {
      expect(url).not.toContain('/write-state');
      const map = JSON.parse(new Headers(options.headers).get('X-Project-Generations')!);
      expect(map.A).toBe('9007199254740993');
      expect(map.shared).toBe('2');
    }
  });

  it('refuses a read baseline newer than the active editor and clears only after explicit replacement', async () => {
    const f = fixture();
    bindDatabaseProjectGeneration(f.client, 'A', () => '0');
    await expect(
      f.client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' }),
    ).rejects.toThrow('原项目代数');
    expect(f.fetcher).toHaveBeenCalledOnce();
    const unbound = fixture();
    await unbound.client.request('/res/service/unbound', { captureDatabaseGeneration: 'unbound' });
    await unbound.client.request('/res/table', { method: 'POST', body: { serviceId: 'unbound' } });
    clearDatabaseProjectGenerations(unbound.client);
    await expect(
      unbound.client.request('/res/table', { method: 'POST', body: { serviceId: 'unbound' } }),
    ).rejects.toThrow('原项目编辑基线');
  });

  it('freezes the active editor epoch before an asynchronous initial read can cross replacement', async () => {
    const client = new LocodeApiClient();
    let generation = '0';
    let finish!: () => void;
    bindDatabaseProjectGeneration(client, 'A', () => generation);
    const fetcher = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
      return new Response(
        JSON.stringify({ code: 0, data: { serviceId: 'one', expectedGenerations: { A: '1' } } }),
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const reading = client.request('/res/table/list/one', { captureDatabaseGeneration: 'one' });
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledOnce());
    generation = '1';
    finish();
    await expect(reading).rejects.toThrow('原项目代数');
    await expect(
      client.request('/res/table', { method: 'POST', body: { serviceId: 'one' } }),
    ).rejects.toThrow('原项目编辑基线');
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
