import { describe, expect, it, vi } from 'vitest';
import {
  buildUnitTreeOptions,
  LocodeSystemPickerDirectory,
  normalizeUnitOptions,
} from './system-picker-directory';

describe('LocodeSystemPickerDirectory', () => {
  it('loads users through the authorized runtime fetcher and caches by directory instance', async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      expect(url).toContain('/sys/user?');
      expect(url).toContain('topUnit=tenant-a');
      expect(url).toContain('pageSize=-1');
      return new Response(
        JSON.stringify({
          code: 0,
          data: {
            objList: [
              { userCode: 'U001', userName: '张三', loginName: 'zhangsan' },
              { userCode: 'U002', userName: '李四', loginName: 'lisi' },
            ],
          },
        }),
        { status: 200 },
      );
    });
    const directory = new LocodeSystemPickerDirectory(fetcher, 'tenant-a');

    const [first, second] = await Promise.all([directory.listUsers(), directory.listUsers()]);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
    expect(first).toEqual([
      {
        value: 'U001',
        label: '张三',
        userCode: 'U001',
        userName: '张三',
        loginName: 'zhangsan',
        searchText: '张三 zhangsan u001',
      },
      {
        value: 'U002',
        label: '李四',
        userCode: 'U002',
        userName: '李四',
        loginName: 'lisi',
        searchText: '李四 lisi u002',
      },
    ]);
  });

  it('creates hierarchical unit options without adding a local organization table', () => {
    const options = normalizeUnitOptions([
      { unitCode: 'ROOT', unitName: '总部' },
      { unitCode: 'DEV', unitName: '研发部', parentUnit: 'ROOT' },
      { unitCode: 'OPS', unitName: '运维组', parentUnit: 'DEV' },
    ]);

    expect(buildUnitTreeOptions(options)).toEqual([
      expect.objectContaining({
        value: 'ROOT',
        label: '总部',
        children: [
          expect.objectContaining({
            value: 'DEV',
            label: '研发部',
            children: [
              expect.objectContaining({
                value: 'OPS',
                label: '运维组',
              }),
            ],
          }),
        ],
      }),
    ]);
  });

  it('does not retain a rejected request and surfaces backend errors', async () => {
    const fetcher = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ code: 500, message: '组织服务不可用' }), {
        status: 200,
      });
    });
    const directory = new LocodeSystemPickerDirectory(fetcher, 'tenant-a');

    await expect(directory.listUnits()).rejects.toThrow('组织服务不可用');
    await expect(directory.listUnits()).rejects.toThrow('组织服务不可用');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
