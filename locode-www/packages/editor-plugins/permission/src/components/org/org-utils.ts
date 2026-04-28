import type { PermissionOrgMember, PermissionOrgUnit, PermissionUser } from '../../types';

export interface OrgTreeRow {
  item: PermissionOrgUnit;
  depth: number;
}

export interface OrgMemberRow {
  member: PermissionOrgMember;
  user: PermissionUser;
}

export interface OrgMemberFilters {
  keyword: string;
  duty: string;
  position: string;
  relation: string;
}

export const ORG_STATUS_LABELS: Record<PermissionOrgUnit['status'], string> = {
  enabled: '启用',
  disabled: '停用',
};

export const ORG_CATEGORY_LABELS: Record<PermissionOrgUnit['category'], string> = {
  company: '公司',
  department: '一般机构',
  team: '工作组',
  virtual: '虚拟机构',
};

export const ORG_DUTY_OPTIONS = ['部门经理', '分管高层', '董事长', '总经理', '审计员', '普通员工'];
export const ORG_POSITION_OPTIONS = ['领导岗位', '业务岗位', '技术岗位', '运营岗位'];
export const ORG_RELATION_OPTIONS = ['工作部门', '归属部门', '兼职部门'];
export const ORG_RANK_OPTIONS = ['普通级别', '主管级别', '高级别'];

export function flattenOrgUnits(items: PermissionOrgUnit[]): PermissionOrgUnit[] {
  return items.flatMap((item) => [item, ...(item.children ? flattenOrgUnits(item.children) : [])]);
}

export function flattenVisibleOrgRows(
  items: PermissionOrgUnit[],
  expandedIds: Set<string>,
  depth = 0,
): OrgTreeRow[] {
  return items.flatMap((item) => [
    { item, depth },
    ...(item.children && expandedIds.has(item.id)
      ? flattenVisibleOrgRows(item.children, expandedIds, depth + 1)
      : []),
  ]);
}

export function findOrgUnit(items: PermissionOrgUnit[], id: string): PermissionOrgUnit | undefined {
  for (const item of items) {
    if (item.id === id) {
      return item;
    }
    const found = item.children ? findOrgUnit(item.children, id) : undefined;
    if (found) {
      return found;
    }
  }
  return undefined;
}

export function collectOrgDescendantIds(item: PermissionOrgUnit): string[] {
  return (item.children ?? []).flatMap((child) => [child.id, ...collectOrgDescendantIds(child)]);
}

export function filterOrgTree(items: PermissionOrgUnit[], keyword: string): PermissionOrgUnit[] {
  const normalizedKeyword = keyword.trim().toLowerCase();
  return items.flatMap((item) => {
    const children = item.children ? filterOrgTree(item.children, keyword) : [];
    const matched =
      !normalizedKeyword ||
      [
        item.name,
        item.code,
        item.shortName,
        item.description,
        ORG_CATEGORY_LABELS[item.category],
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase()
        .includes(normalizedKeyword);
    if (!matched && children.length === 0) {
      return [];
    }
    return [{ ...item, ...(children.length > 0 ? { children } : {}) }];
  });
}

export function buildOrgParentOptions(items: PermissionOrgUnit[], currentId?: string) {
  const currentItem = currentId ? findOrgUnit(items, currentId) : undefined;
  const excludedIds = new Set<string>();
  if (currentItem) {
    excludedIds.add(currentItem.id);
    for (const descendantId of collectOrgDescendantIds(currentItem)) {
      excludedIds.add(descendantId);
    }
  }

  return [
    { label: '无上级机构', value: '__root__' },
    ...flattenOrgUnits(items)
      .filter((item) => !excludedIds.has(item.id))
      .map((item) => ({ label: item.name, value: item.id })),
  ];
}

export function getSiblingCount(items: PermissionOrgUnit[], parentId: string | null): number {
  if (!parentId) {
    return items.length;
  }
  return findOrgUnit(items, parentId)?.children?.length ?? 0;
}

export function createDraftOrgUnit(parentId: string | null, order: number): PermissionOrgUnit {
  const suffix = Date.now().toString(36);
  return {
    id: `org-new-${suffix}`,
    parentId,
    name: '新建机构',
    code: `org_${suffix}`,
    shortName: '新机构',
    category: 'department',
    status: 'enabled',
    order,
    tags: [],
    description: '前端 Mock 数据，保存后仅在当前页面生效。',
  };
}

export function insertOrgUnit(
  items: PermissionOrgUnit[],
  parentId: string | null,
  orgToInsert: PermissionOrgUnit,
): PermissionOrgUnit[] {
  if (!parentId) {
    return normalizeOrgOrders([...items, orgToInsert]);
  }
  return normalizeOrgOrders(
    items.map((item) => {
      if (item.id === parentId) {
        return {
          ...item,
          children: [...(item.children ?? []), orgToInsert],
        };
      }
      if (!item.children) {
        return item;
      }
      return { ...item, children: insertOrgUnit(item.children, parentId, orgToInsert) };
    }),
  );
}

export function removeOrgUnit(
  items: PermissionOrgUnit[],
  id: string,
): { items: PermissionOrgUnit[]; removedIds: string[] } {
  const nextItems: PermissionOrgUnit[] = [];
  const removedIds: string[] = [];

  for (const item of items) {
    if (item.id === id) {
      removedIds.push(item.id, ...collectOrgDescendantIds(item));
      continue;
    }
    if (item.children) {
      const result = removeOrgUnit(item.children, id);
      removedIds.push(...result.removedIds);
      const nextItem: PermissionOrgUnit = { ...item };
      if (result.items.length > 0) {
        nextItem.children = result.items;
      } else {
        delete nextItem.children;
      }
      nextItems.push(nextItem);
      continue;
    }
    nextItems.push(item);
  }

  return { items: normalizeOrgOrders(nextItems), removedIds };
}

export function saveOrgUnit(
  items: PermissionOrgUnit[],
  orgToSave: PermissionOrgUnit,
): PermissionOrgUnit[] {
  return normalizeOrgOrders(
    items.map((item) => {
      if (item.id === orgToSave.id) {
        return item.children ? { ...orgToSave, children: item.children } : { ...orgToSave };
      }
      if (!item.children) {
        return item;
      }
      return { ...item, children: saveOrgUnit(item.children, orgToSave) };
    }),
  );
}

export function normalizeOrgOrders(items: PermissionOrgUnit[]): PermissionOrgUnit[] {
  return [...items]
    .sort((a, b) => a.order - b.order)
    .map((item, index) => ({
      ...item,
      order: index + 1,
      ...(item.children ? { children: normalizeOrgOrders(item.children) } : {}),
    }));
}

export function filterOrgMembers(
  members: PermissionOrgMember[],
  users: PermissionUser[],
  orgId: string,
  filters: OrgMemberFilters,
): OrgMemberRow[] {
  const userMap = new Map(users.map((user) => [user.id, user]));
  const normalizedKeyword = filters.keyword.trim().toLowerCase();
  return members
    .filter((member) => member.orgId === orgId)
    .flatMap((member) => {
      const user = userMap.get(member.userId);
      return user ? [{ member, user }] : [];
    })
    .filter(({ member, user }) => {
      const keywordMatched =
        !normalizedKeyword ||
        [user.name, user.account, user.org, member.description]
          .join(' ')
          .toLowerCase()
          .includes(normalizedKeyword);
      return (
        keywordMatched &&
        (!filters.duty || member.duty === filters.duty) &&
        (!filters.position || member.position === filters.position) &&
        (!filters.relation || member.relation === filters.relation)
      );
    })
    .sort((a, b) => a.member.order - b.member.order);
}
