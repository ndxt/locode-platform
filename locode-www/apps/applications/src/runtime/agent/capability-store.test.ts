import { describe, expect, it, vi } from 'vitest';
import { CapabilityStore } from './capability-store';

const scope = { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' };
const tool = (id: string, effect = 'read') => ({
  title: id,
  description: '',
  _meta: {
    optApiId: id,
    topUnit: 'tenant',
    applicationId: 'app',
    definitionDigest: 'a'.repeat(64),
    execution: { effect },
  },
});
const page = (tools: unknown[], nextCursor?: string) =>
  Response.json({ code: 0, data: { tools, nextCursor } });

describe('application capability memory cache', () => {
  it('retrieves purpose and alternate names from authorized menu descriptions without merging equal titles', async () => {
    const menus = Array.from({ length: 8 }, (_, index) => ({
      moduleId: `menu-${index}`,
      moduleType: 'O',
      isInToolbar: 'T',
      moduleName: '办理入口',
      pageCode: `page-${index}`,
      moduleDesc: index >= 6 ? '领油、申请领用油料' : '归档查阅',
    }));
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async (url) =>
        Response.json({
          code: 0,
          data: String(url).includes('/modules/') ? menus : { objList: [] },
        }),
      );
    const store = new CapabilityStore(scope, fetcher);
    const candidates = await store.navigationCandidates('申请领用油料');
    expect(candidates.slice(0, 2)).toEqual([
      { source: 'menu', id: 'menu-6' },
      { source: 'menu', id: 'menu-7' },
    ]);
    expect(
      candidates.every((candidate) => Object.keys(candidate).sort().join(',') === 'id,source'),
    ).toBe(true);
    menus[6]!.isInToolbar = 'F';
    store.invalidate();
    expect(await store.navigationCandidates('领油')).not.toContainEqual({
      source: 'menu',
      id: 'menu-6',
    });
  });
  it('distinguishes permission rejection and backend errors from a malformed catalog', async () => {
    for (const code of [401, 403]) {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ code, message: 'internal detail' }));
      await expect(new CapabilityStore(scope, fetcher).load()).rejects.toThrow('访问被拒绝');
    }
    await expect(
      new CapabilityStore(
        scope,
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(Response.json({ code: 700, message: 'internal detail' })),
      ).load(),
    ).rejects.toThrow('错误码 700');
    await expect(
      new CapabilityStore(
        scope,
        vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 0, data: {} })),
      ).load(),
    ).rejects.toThrow('响应不完整');
    expect(
      await new CapabilityStore(scope, vi.fn<typeof fetch>().mockResolvedValue(page([]))).load(),
    ).toEqual([]);
  });
  it('searches large catalogs by authorized keywords without retaining a partial full catalog', async () => {
    let sequence = 0;
    let revoked = false;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const query = new URL(String(url), 'https://test.invalid').searchParams;
      if (query.has('keyword'))
        return revoked ? new Response('', { status: 403 }) : page([tool('matched')]);
      return page([tool(`partial-${++sequence}`)], `cursor-${sequence}`);
    });
    const store = new CapabilityStore(scope, fetcher);
    expect(await store.candidates('库存')).toEqual([
      { optApiId: 'matched', definitionDigest: 'a'.repeat(64) },
    ]);
    expect(sequence).toBe(20);
    await store.candidates('库存');
    expect(fetcher).toHaveBeenCalledTimes(21);
    revoked = true;
    store.invalidate();
    await expect(store.candidates('库存')).rejects.toThrow('访问被拒绝');
  });

  it('merges concurrent loads, follows pagination and refreshes after TTL', async () => {
    let now = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('read')], 'read'))
      .mockResolvedValueOnce(page([tool('write', 'write'), tool('unknown', 'unknown')]))
      .mockResolvedValueOnce(page([tool('new')]));
    const store = new CapabilityStore(scope, fetcher, () => now);
    const [first, second] = await Promise.all([store.candidates('read'), store.candidates('read')]);
    expect(first).toEqual(second);
    expect(first.map((t) => t.optApiId)).toEqual(['read']);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[1]?.cache).toBe('no-store');
    await store.load();
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = 60_000;
    expect((await store.load()).map((t) => t.optApiId)).toEqual(['new']);
  });

  it('drops late responses after identity invalidation and keeps the new request', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(page([tool('new')]));
    const store = new CapabilityStore(scope, fetcher);
    const pending = store.load();
    store.invalidate();
    const fresh = store.load();
    finish(page([tool('old')]));
    await expect(pending).rejects.toThrow('状态已变化');
    expect((await fresh)[0]?.optApiId).toBe('new');
    expect((await store.load())[0]?.optApiId).toBe('new');
  });

  it('never falls back to expired data or a partially loaded catalog', async () => {
    let now = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('old')]))
      .mockResolvedValueOnce(page([tool('partial')], 'cursor'))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
      .mockResolvedValueOnce(page([]));
    const store = new CapabilityStore(scope, fetcher, () => now);
    await store.load();
    now = 60_001;
    await expect(store.candidates('x')).rejects.toThrow('访问被拒绝');
    expect(await store.candidates('x')).toEqual([]);
  });

  it('rejects cross-application metadata, duplicate IDs and looping pagination', async () => {
    const bad = tool('bad');
    bad._meta.applicationId = 'other';
    await expect(
      new CapabilityStore(scope, vi.fn<typeof fetch>().mockResolvedValue(page([bad]))).load(),
    ).rejects.toThrow('标识无效');
    await expect(
      new CapabilityStore(
        scope,
        vi.fn<typeof fetch>().mockResolvedValue(page([tool('a'), tool('a')])),
      ).load(),
    ).rejects.toThrow('标识无效');
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('a')], 'cursor'))
      .mockResolvedValueOnce(page([tool('b')], 'cursor'));
    await expect(new CapabilityStore(scope, fetcher).load()).rejects.toThrow('分页无效');
  });
});
