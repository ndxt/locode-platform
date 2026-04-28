import { describe, expect, it } from 'vitest';
import type { PermissionOrgMember, PermissionOrgUnit, PermissionUser } from '../../types';
import {
  buildOrgParentOptions,
  createDraftOrgUnit,
  filterOrgMembers,
  filterOrgTree,
  findOrgUnit,
  flattenOrgUnits,
  flattenVisibleOrgRows,
  insertOrgUnit,
  moveOrgUnit,
  removeOrgUnit,
} from './org-utils';

const orgUnits: PermissionOrgUnit[] = [
  {
    id: 'org-root',
    parentId: null,
    name: '总公司',
    code: 'root',
    shortName: '总',
    category: 'company',
    status: 'enabled',
    order: 1,
    tags: ['CN=Root'],
    description: '根机构',
    children: [
      {
        id: 'org-child',
        parentId: 'org-root',
        name: '技术部',
        code: 'tech',
        shortName: '技术',
        category: 'department',
        status: 'enabled',
        order: 1,
        tags: ['CN=Tech'],
        description: '技术部门',
      },
    ],
  },
];

const users: PermissionUser[] = [
  { id: 'user-a', name: '张三', account: 'zhang.san', org: '总公司', status: 'active' },
  { id: 'user-b', name: '李四', account: 'li.si', org: '技术部', status: 'active' },
];

const members: PermissionOrgMember[] = [
  {
    id: 'member-a-1',
    orgId: 'org-root',
    userId: 'user-a',
    duty: '部门经理',
    position: '领导岗位',
    relation: '工作部门',
    rank: '普通级别',
    order: 1,
    description: '工作关系',
  },
  {
    id: 'member-a-2',
    orgId: 'org-root',
    userId: 'user-a',
    duty: '分管高层',
    position: '领导岗位',
    relation: '归属部门',
    rank: '普通级别',
    order: 2,
    description: '归属关系',
  },
  {
    id: 'member-b-1',
    orgId: 'org-child',
    userId: 'user-b',
    duty: '普通员工',
    position: '业务岗位',
    relation: '工作部门',
    rank: '普通级别',
    order: 1,
    description: '技术成员',
  },
];

describe('org-utils', () => {
  it('inserts sibling and child org units', () => {
    const sibling = createDraftOrgUnit(null, 2);
    const child = createDraftOrgUnit('org-child', 1);
    const withSibling = insertOrgUnit(orgUnits, null, { ...sibling, id: 'org-sibling' });
    const withChild = insertOrgUnit(withSibling, 'org-child', { ...child, id: 'org-grandchild' });

    expect(flattenOrgUnits(withChild).map((org) => org.id)).toContain('org-sibling');
    expect(findOrgUnit(withChild, 'org-grandchild')?.parentId).toBe('org-child');
  });

  it('removes a parent org and all descendants', () => {
    const result = removeOrgUnit(orgUnits, 'org-root');

    expect(result.items).toEqual([]);
    expect(result.removedIds).toEqual(['org-root', 'org-child']);
  });

  it('moves org units by visible row target and updates parent id', () => {
    const sibling = {
      ...createDraftOrgUnit(null, 2),
      id: 'org-sibling',
      name: '运营部',
      code: 'ops',
    };
    const source = insertOrgUnit(orgUnits, null, sibling);
    const rows = flattenVisibleOrgRows(source, new Set(['org-root']));
    const result = moveOrgUnit(source, 'org-sibling', rows, {
      targetId: 'org-child',
      position: 'after',
      depth: 1,
    });

    expect(result.moved).toBe(true);
    expect(findOrgUnit(result.items, 'org-sibling')?.parentId).toBe('org-root');
  });

  it('excludes current org and descendants from parent options', () => {
    const options = buildOrgParentOptions(orgUnits, 'org-root').map((option) => option.value);

    expect(options).toEqual(['__root__']);
  });

  it('allows duplicated users in the same org with different relationships', () => {
    const rows = filterOrgMembers(members, users, ['org-root'], {
      keyword: '张三',
      duty: '',
      position: '',
      relation: '',
      includeChildren: false,
    });

    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.member.relation)).toEqual(['工作部门', '归属部门']);
  });

  it('filters org tree and org members', () => {
    expect(filterOrgTree(orgUnits, '技术')).toHaveLength(1);
    expect(
      filterOrgMembers(members, users, ['org-root'], {
        keyword: '',
        duty: '部门经理',
        position: '',
        relation: '工作部门',
        includeChildren: false,
      }),
    ).toHaveLength(1);
  });

  it('includes child org members when child org ids are provided', () => {
    const rows = filterOrgMembers(members, users, ['org-root', 'org-child'], {
      keyword: '',
      duty: '',
      position: '',
      relation: '',
      includeChildren: true,
    });

    expect(rows.map((row) => row.member.id)).toEqual(['member-a-1', 'member-a-2', 'member-b-1']);
  });
});
