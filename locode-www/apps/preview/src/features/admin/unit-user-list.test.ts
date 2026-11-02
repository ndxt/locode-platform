import { describe, expect, it } from 'vitest';
import { queryUnitUsers } from './unit-user-list';

const members = [
  { userCode: 'u1', userName: '张三' },
  { userCode: 'u2', userName: '高燕' },
  { userCode: 'u3', userName: '张四' },
  { userCode: 'u4', userName: 'Alice' },
];

describe('organization membership search', () => {
  it('searches all members before paging and retains the filtered total', () => {
    expect(
      queryUnitUsers(members, {
        topUnit: 'tenant',
        query: { userName: ' 张 ' },
        page: { pageNo: 2, pageSize: 1 },
      }),
    ).toEqual({ rows: [members[2]], total: 2 });
  });

  it('finds members outside the initial page and returns no rows for unmatched names', () => {
    expect(queryUnitUsers(members, { topUnit: 'tenant', query: { userName: '高燕' } })).toEqual({
      rows: [members[1]],
      total: 1,
    });
    expect(queryUnitUsers(members, { topUnit: 'tenant', query: { userName: '不存在' } })).toEqual({
      rows: [],
      total: 0,
    });
  });

  it('ignores case and restores the full count when the search is cleared', () => {
    expect(queryUnitUsers(members, { topUnit: 'tenant', query: { userName: 'ALICE' } })).toEqual({
      rows: [members[3]],
      total: 1,
    });
    expect(
      queryUnitUsers(members, {
        topUnit: 'tenant',
        query: { userName: ' ' },
        page: { pageNo: 1, pageSize: 2 },
      }),
    ).toEqual({ rows: members.slice(0, 2), total: 4 });
  });
});
