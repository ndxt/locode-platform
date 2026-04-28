import { describe, expect, it } from 'vitest';
import type {
  PermissionOrgMember,
  PermissionOrgUnit,
  PermissionRole,
  PermissionUser,
} from '../../types';
import {
  cleanupUserReferences,
  filterUsers,
  removeUserRoleGrant,
  upsertUserRoleGrant,
} from './user-utils';

const orgUnits: PermissionOrgUnit[] = [
  {
    id: 'org-root',
    parentId: null,
    name: '平台部',
    code: 'platform',
    shortName: '平台',
    category: 'department',
    status: 'enabled',
    order: 1,
    tags: [],
    description: '',
    children: [
      {
        id: 'org-child',
        parentId: 'org-root',
        name: '配置组',
        code: 'config',
        shortName: '配置',
        category: 'team',
        status: 'enabled',
        order: 1,
        tags: [],
        description: '',
      },
    ],
  },
];

const users: PermissionUser[] = [
  {
    id: 'user-a',
    name: '张三',
    account: 'zhang.san',
    org: '平台部',
    status: 'active',
    phone: '18800000001',
    tags: ['核心'],
    primaryOrgId: 'org-root',
    order: 1,
  },
  {
    id: 'user-b',
    name: '李四',
    account: 'li.si',
    org: '配置组',
    status: 'active',
    phone: '18800000002',
    tags: ['配置'],
    primaryOrgId: 'org-child',
    order: 2,
  },
];

const orgMembers: PermissionOrgMember[] = [
  {
    id: 'member-a',
    orgId: 'org-root',
    userId: 'user-a',
    duty: '部门经理',
    position: '领导岗位',
    relation: '工作部门',
    rank: '普通级别',
    order: 1,
    description: '',
  },
  {
    id: 'member-b',
    orgId: 'org-child',
    userId: 'user-b',
    duty: '普通员工',
    position: '业务岗位',
    relation: '工作部门',
    rank: '普通级别',
    order: 1,
    description: '',
  },
  {
    id: 'member-b-copy',
    orgId: 'org-child',
    userId: 'user-b',
    duty: '审计员',
    position: '业务岗位',
    relation: '兼职部门',
    rank: '普通级别',
    order: 2,
    description: '',
  },
];

const roles: PermissionRole[] = [
  {
    id: 'role-admin',
    name: '管理员',
    code: 'admin',
    kind: 'normal',
    status: 'enabled',
    description: '',
    remark: '',
    order: 1,
    userIds: ['user-a'],
    memberGrants: [{ userId: 'user-a', effectiveAt: '2026-01-01', expireAt: '' }],
  },
];

describe('user-utils', () => {
  it('filters users by keyword, phone and tag', () => {
    expect(
      filterUsers(users, orgMembers, orgUnits, {
        keyword: '张',
        orgId: '',
        duty: '',
        position: '',
        phone: '18800000001',
        tag: '核心',
        includeChildren: false,
      }).map((row) => row.user.id),
    ).toEqual(['user-a']);
  });

  it('filters users by organization with child organization option', () => {
    const withoutChildren = filterUsers(users, orgMembers, orgUnits, {
      keyword: '',
      orgId: 'org-root',
      duty: '',
      position: '',
      phone: '',
      tag: '',
      includeChildren: false,
    });
    const withChildren = filterUsers(users, orgMembers, orgUnits, {
      keyword: '',
      orgId: 'org-root',
      duty: '',
      position: '',
      phone: '',
      tag: '',
      includeChildren: true,
    });

    expect(withoutChildren.map((row) => row.user.id)).toEqual(['user-a']);
    expect(withChildren.map((row) => row.user.id)).toEqual(['user-a', 'user-b']);
  });

  it('cleans role members and org members when deleting a user', () => {
    const result = cleanupUserReferences('user-a', roles, orgMembers);

    expect(result.roles[0].userIds).toEqual([]);
    expect(result.roles[0].memberGrants).toEqual([]);
    expect(result.orgMembers.map((member) => member.userId)).not.toContain('user-a');
  });

  it('allows duplicated user relations in the same organization', () => {
    const rows = filterUsers(users, orgMembers, orgUnits, {
      keyword: '李四',
      orgId: 'org-child',
      duty: '',
      position: '',
      phone: '',
      tag: '',
      includeChildren: false,
    });

    expect(rows[0].orgMembers).toHaveLength(2);
  });

  it('upserts and removes user role grants', () => {
    const withGrant = upsertUserRoleGrant(roles, 'role-admin', {
      userId: 'user-b',
      effectiveAt: '2026-04-27',
      expireAt: '',
    });
    const withoutGrant = removeUserRoleGrant(withGrant, 'role-admin', 'user-b');

    expect(withGrant[0].userIds).toEqual(['user-a', 'user-b']);
    expect(withoutGrant[0].userIds).toEqual(['user-a']);
  });
});
