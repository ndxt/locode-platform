import type { PermissionOrgMember, PermissionOrgUnit, PermissionUser } from '../../types';

export interface OrgTreeRow {
  item: PermissionOrgUnit;
  depth: number;
}

export type OrgDropPosition = 'before' | 'after';

export interface OrgDropTarget {
  targetId: string;
  position: OrgDropPosition;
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
  includeChildren: boolean;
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

export function containsOrgUnit(item: PermissionOrgUnit, id: string): boolean {
  return item.id === id || Boolean(item.children?.some((child) => containsOrgUnit(child, id)));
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

function insertOrgUnitAtInternal(
  items: PermissionOrgUnit[],
  parentId: string | null,
  orgToInsert: PermissionOrgUnit,
  targetIndex: number,
): { items: PermissionOrgUnit[]; inserted: boolean } {
  if (!parentId) {
    const nextItems = [...items];
    nextItems.splice(Math.max(0, Math.min(targetIndex, nextItems.length)), 0, orgToInsert);
    return { items: nextItems, inserted: true };
  }

  let inserted = false;
  const nextItems = items.map((item) => {
    if (item.id === parentId) {
      const children = [...(item.children ?? [])];
      children.splice(Math.max(0, Math.min(targetIndex, children.length)), 0, orgToInsert);
      inserted = true;
      return {
        ...item,
        children,
      };
    }

    if (!item.children || inserted) {
      return item;
    }

    const result = insertOrgUnitAtInternal(item.children, parentId, orgToInsert, targetIndex);
    if (!result.inserted) {
      return item;
    }
    inserted = true;
    return {
      ...item,
      children: result.items,
    };
  });

  return { items: nextItems, inserted };
}

export function insertOrgUnitAt(
  items: PermissionOrgUnit[],
  parentId: string | null,
  orgToInsert: PermissionOrgUnit,
  targetIndex: number,
): PermissionOrgUnit[] {
  const result = insertOrgUnitAtInternal(items, parentId, orgToInsert, targetIndex);
  return result.inserted ? result.items : [...items, orgToInsert];
}

export function removeOrgUnit(
  items: PermissionOrgUnit[],
  id: string,
): { items: PermissionOrgUnit[]; removedIds: string[]; removed?: PermissionOrgUnit } {
  const nextItems: PermissionOrgUnit[] = [];
  const removedIds: string[] = [];
  let removed: PermissionOrgUnit | undefined;

  for (const item of items) {
    if (item.id === id) {
      removedIds.push(item.id, ...collectOrgDescendantIds(item));
      removed = item;
      continue;
    }
    if (item.children) {
      const result = removeOrgUnit(item.children, id);
      removedIds.push(...result.removedIds);
      if (result.removed) {
        removed = result.removed;
      }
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

  return removed
    ? { items: normalizeOrgOrders(nextItems), removedIds, removed }
    : { items: normalizeOrgOrders(nextItems), removedIds };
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

export function moveOrgUnit(
  items: PermissionOrgUnit[],
  draggedId: string,
  rows: OrgTreeRow[],
  target: OrgDropTarget,
): { items: PermissionOrgUnit[]; moved: boolean } {
  const draggedItem = findOrgUnit(items, draggedId);
  if (!draggedItem || containsOrgUnit(draggedItem, target.targetId)) {
    return { items, moved: false };
  }

  const rowsWithoutDragged = rows.filter((row) => !containsOrgUnit(draggedItem, row.item.id));
  const targetIndex = rowsWithoutDragged.findIndex((row) => row.item.id === target.targetId);
  if (targetIndex < 0) {
    return { items, moved: false };
  }

  const removedResult = removeOrgUnit(items, draggedId);
  if (!removedResult.removed) {
    return { items, moved: false };
  }

  const boundaryIndex = target.position === 'before' ? targetIndex : targetIndex + 1;
  let desiredDepth = Math.max(0, target.depth);
  const maxDepth =
    boundaryIndex > 0 ? Math.min(rowsWithoutDragged[boundaryIndex - 1]?.depth ?? 0, 8) + 1 : 0;
  desiredDepth = Math.min(desiredDepth, maxDepth);

  let parentId: string | null = null;
  while (desiredDepth > 0) {
    const parentRow = rowsWithoutDragged
      .slice(0, boundaryIndex)
      .reverse()
      .find((row) => row.depth === desiredDepth - 1);
    if (parentRow && findOrgUnit(removedResult.items, parentRow.item.id)) {
      parentId = parentRow.item.id;
      break;
    }
    desiredDepth -= 1;
  }

  const nextSibling = rowsWithoutDragged
    .slice(boundaryIndex)
    .find((row) => row.depth === desiredDepth && row.item.parentId === parentId);
  const siblings = parentId
    ? (findOrgUnit(removedResult.items, parentId)?.children ?? [])
    : removedResult.items;
  const insertIndex = nextSibling
    ? Math.max(
        0,
        siblings.findIndex((item) => item.id === nextSibling.item.id),
      )
    : siblings.length;
  if (insertIndex < 0) {
    return { items, moved: false };
  }

  const movedItem: PermissionOrgUnit = {
    ...removedResult.removed,
    parentId,
  };

  return {
    items: normalizeOrgOrders(
      insertOrgUnitAt(removedResult.items, parentId, movedItem, insertIndex),
    ),
    moved: true,
  };
}

export function filterOrgMembers(
  members: PermissionOrgMember[],
  users: PermissionUser[],
  orgIds: string[],
  filters: OrgMemberFilters,
): OrgMemberRow[] {
  const userMap = new Map(users.map((user) => [user.id, user]));
  const orgIdSet = new Set(orgIds);
  const orgOrderMap = new Map(orgIds.map((orgId, index) => [orgId, index]));
  const normalizedKeyword = filters.keyword.trim().toLowerCase();
  return members
    .filter((member) => orgIdSet.has(member.orgId))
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
    .sort((a, b) => {
      const orgOrderA = orgOrderMap.get(a.member.orgId) ?? Number.MAX_SAFE_INTEGER;
      const orgOrderB = orgOrderMap.get(b.member.orgId) ?? Number.MAX_SAFE_INTEGER;
      if (orgOrderA !== orgOrderB) {
        return orgOrderA - orgOrderB;
      }
      if (a.member.order !== b.member.order) {
        return a.member.order - b.member.order;
      }
      return a.member.id.localeCompare(b.member.id);
    });
}
