import { describe, expect, it, vi } from 'vitest';
import { LocodeOptionsClient } from './options-client';

describe('LocodeOptionsClient', () => {
  it('queries the unified option endpoint and normalizes the page envelope', async () => {
    const fetcher = vi.fn<typeof fetch>(async (_input, init) => {
      expect(init?.method).toBe('POST');
      expect(JSON.parse(String(init?.body))).toEqual({
        source: 'dictionary',
        topUnit: 'tenant-a',
        catalogCode: 'orderType',
        keyword: '启用',
        pageNo: 1,
        pageSize: 20,
      });
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            objList: [
              { value: '1', label: '启用', group: '状态', selected: true },
              { value: '0', label: '停用', disabled: true },
            ],
            pageDesc: { pageNo: 1, pageSize: 20, totalRows: 2 },
          },
        }),
        { status: 200 },
      );
    });
    const client = new LocodeOptionsClient(fetcher, 'tenant-a');

    const result = await client.query({
      source: 'dictionary',
      catalogCode: ' orderType ',
      keyword: ' 启用 ',
      pageNo: 1,
      pageSize: 20,
    });

    expect(fetcher).toHaveBeenCalledWith('/res/options/query', expect.any(Object));
    expect(result.options).toEqual([
      expect.objectContaining({ value: '1', label: '启用', group: '状态', selected: true }),
      expect.objectContaining({ value: '0', label: '停用', disabled: true }),
    ]);
    expect(result.pageDesc).toMatchObject({ totalRows: 2 });
  });

  it('lets the server resolve each application tenant when the same user opens two applications', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ code: 0, data: {} }));
    for (const applicationId of ['app-a', 'app-b']) {
      await new LocodeOptionsClient(fetcher, 'system', applicationId).query({ source: 'user' });
    }
    expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { source: 'user', applicationId: 'app-a' },
      { source: 'user', applicationId: 'app-b' },
    ]);
  });

  it('caches identical requests and evicts rejected requests', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 500, message: '暂不可用' }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ code: 0, data: { objList: [] } }), { status: 200 }),
      );
    const client = new LocodeOptionsClient(fetcher);
    const query = { source: 'user' as const, unitCode: 'U1' };

    await expect(client.query(query)).rejects.toThrow('暂不可用');
    await expect(client.query(query)).resolves.toEqual({ options: [] });
    await client.query(query);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
