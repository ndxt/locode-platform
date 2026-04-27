import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import { Button, Input, InputNumber, Select, Switch, Tabs, message as antdMessage } from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  GripVertical,
  List,
  Menu,
  Plus,
  Search,
  Settings2,
  SquareArrowOutUpRight,
  Trash2,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import {
  clonePermissionMenus,
  findPermissionMenu,
  flattenPermissionMenus,
  INITIAL_PERMISSION_MENUS,
  INITIAL_SELECTED_MENU_ID,
} from '../mock-data';
import type { PermissionMenuItem, PermissionMenuOpenMode, PermissionMenuStatus } from '../types';

const ROOT_PARENT_ID = '__root__';

type DetailTabKey = 'basic' | 'permission';
type MenuDropPosition = 'before' | 'after';

interface MenuManagementViewProps {
  context: PluginContext;
}

interface MenuFormValues {
  parentId: string;
  name: string;
  route: string;
  component: string;
  permission: string;
  icon: string;
  order: number;
  visible: boolean;
  cache: boolean;
  external: boolean;
  externalUrl: string;
  openMode: PermissionMenuOpenMode;
  remark: string;
}

interface MenuTableRow {
  item: PermissionMenuItem;
  depth: number;
}

interface MenuDropTarget {
  targetId: string;
  position: MenuDropPosition;
  depth: number;
}

function getDefaultSelectedMenu(): PermissionMenuItem {
  const item =
    findPermissionMenu(INITIAL_PERMISSION_MENUS, INITIAL_SELECTED_MENU_ID) ??
    flattenPermissionMenus(INITIAL_PERMISSION_MENUS)[0];
  if (!item) {
    throw new Error('Permission menu mock data must include at least one item.');
  }
  return item;
}

const DEFAULT_SELECTED_MENU = getDefaultSelectedMenu();

const STATUS_LABELS: Record<PermissionMenuStatus, string> = {
  enabled: '启用',
  hidden: '隐藏',
};

function menuToForm(item: PermissionMenuItem): MenuFormValues {
  return {
    parentId: item.parentId ?? ROOT_PARENT_ID,
    name: item.name,
    route: item.route,
    component: item.component,
    permission: item.permission,
    icon: item.icon,
    order: item.order,
    visible: item.visible,
    cache: item.cache,
    external: item.external,
    externalUrl: item.externalUrl,
    openMode: item.openMode,
    remark: item.remark,
  };
}

function collectDescendantIds(item: PermissionMenuItem, ids: Set<string>) {
  for (const child of item.children ?? []) {
    ids.add(child.id);
    collectDescendantIds(child, ids);
  }
}

function buildParentOptions(items: PermissionMenuItem[], currentId: string | undefined) {
  const currentItem = currentId ? findPermissionMenu(items, currentId) : undefined;
  const excludedIds = new Set<string>();
  if (currentItem) {
    excludedIds.add(currentItem.id);
    collectDescendantIds(currentItem, excludedIds);
  }

  return [
    { label: '无上级菜单', value: ROOT_PARENT_ID },
    ...flattenPermissionMenus(items)
      .filter((item) => !excludedIds.has(item.id))
      .map((item) => ({ label: item.name, value: item.id })),
  ];
}

function removeMenuItem(
  items: PermissionMenuItem[],
  id: string,
): { items: PermissionMenuItem[]; removed?: PermissionMenuItem } {
  let removed: PermissionMenuItem | undefined;
  const nextItems: PermissionMenuItem[] = [];

  for (const item of items) {
    if (item.id === id) {
      removed = item;
      continue;
    }

    if (item.children) {
      const result = removeMenuItem(item.children, id);
      if (result.removed) {
        removed = result.removed;
      }
      nextItems.push({
        ...item,
        ...(result.items.length > 0 ? { children: result.items } : {}),
      });
      continue;
    }

    nextItems.push(item);
  }

  return removed ? { items: nextItems, removed } : { items: nextItems };
}

function insertMenuItemInternal(
  items: PermissionMenuItem[],
  parentId: string | null,
  itemToInsert: PermissionMenuItem,
): { items: PermissionMenuItem[]; inserted: boolean } {
  if (!parentId) {
    return { items: [...items, itemToInsert], inserted: true };
  }

  let inserted = false;
  const nextItems = items.map((item) => {
    if (item.id === parentId) {
      inserted = true;
      return {
        ...item,
        children: [...(item.children ?? []), itemToInsert],
      };
    }

    if (!item.children) {
      return item;
    }

    const result = insertMenuItemInternal(item.children, parentId, itemToInsert);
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

function insertMenuItem(
  items: PermissionMenuItem[],
  parentId: string | null,
  itemToInsert: PermissionMenuItem,
): PermissionMenuItem[] {
  const result = insertMenuItemInternal(items, parentId, itemToInsert);
  return result.inserted ? result.items : [...items, itemToInsert];
}

function insertMenuItemAtInternal(
  items: PermissionMenuItem[],
  parentId: string | null,
  itemToInsert: PermissionMenuItem,
  targetIndex: number,
): { items: PermissionMenuItem[]; inserted: boolean } {
  if (!parentId) {
    const nextItems = [...items];
    nextItems.splice(Math.max(0, Math.min(targetIndex, nextItems.length)), 0, itemToInsert);
    return { items: nextItems, inserted: true };
  }

  let inserted = false;
  const nextItems = items.map((item) => {
    if (item.id === parentId) {
      const children = [...(item.children ?? [])];
      children.splice(Math.max(0, Math.min(targetIndex, children.length)), 0, itemToInsert);
      inserted = true;
      return {
        ...item,
        children,
      };
    }

    if (!item.children || inserted) {
      return item;
    }

    const result = insertMenuItemAtInternal(item.children, parentId, itemToInsert, targetIndex);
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

function insertMenuItemAt(
  items: PermissionMenuItem[],
  parentId: string | null,
  itemToInsert: PermissionMenuItem,
  targetIndex: number,
): PermissionMenuItem[] {
  const result = insertMenuItemAtInternal(items, parentId, itemToInsert, targetIndex);
  return result.inserted ? result.items : [...items, itemToInsert];
}

function normalizeMenuOrders(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return items.map((item, index) => ({
    ...item,
    order: index + 1,
    ...(item.children ? { children: normalizeMenuOrders(item.children) } : {}),
  }));
}

function saveMenuItem(
  items: PermissionMenuItem[],
  itemToSave: PermissionMenuItem,
  parentId: string | null,
) {
  const result = removeMenuItem(items, itemToSave.id);
  return insertMenuItem(result.items, parentId, itemToSave);
}

function moveMenuItem(
  items: PermissionMenuItem[],
  draggedId: string,
  rows: MenuTableRow[],
  target: MenuDropTarget,
): { items: PermissionMenuItem[]; moved: boolean } {
  const draggedItem = findPermissionMenu(items, draggedId);
  if (!draggedItem) {
    return { items, moved: false };
  }

  const rowsWithoutDragged = rows.filter((row) => !containsMenuItem(draggedItem, row.item.id));
  const targetIndex = rowsWithoutDragged.findIndex((row) => row.item.id === target.targetId);
  if (targetIndex < 0) {
    return { items, moved: false };
  }

  const removedResult = removeMenuItem(items, draggedId);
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
    if (parentRow && findPermissionMenu(removedResult.items, parentRow.item.id)) {
      parentId = parentRow.item.id;
      break;
    }
    desiredDepth -= 1;
  }

  const nextSibling = rowsWithoutDragged
    .slice(boundaryIndex)
    .find((row) => row.depth === desiredDepth && row.item.parentId === parentId);
  const siblings = parentId
    ? (findPermissionMenu(removedResult.items, parentId)?.children ?? [])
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

  const movedItem = {
    ...removedResult.removed,
    parentId,
  };
  return {
    items: normalizeMenuOrders(
      insertMenuItemAt(removedResult.items, parentId, movedItem, insertIndex),
    ),
    moved: true,
  };
}

function getSiblingCount(items: PermissionMenuItem[], parentId: string | null): number {
  if (!parentId) {
    return items.length;
  }
  const parent = findPermissionMenu(items, parentId);
  return parent?.children?.length ?? 0;
}

function containsMenuItem(item: PermissionMenuItem, id: string): boolean {
  return item.id === id || Boolean(item.children?.some((child) => containsMenuItem(child, id)));
}

function createDraftMenuItem(parentId: string | null, order: number): PermissionMenuItem {
  const suffix = Date.now().toString(36);
  const baseName = '新建菜单';
  const route = parentId ? `/new/menu-${suffix}` : `/new-${suffix}`;

  return {
    id: `permission-menu-${suffix}`,
    parentId,
    name: baseName,
    order,
    status: 'enabled',
    route,
    component: `views/new/menu-${suffix}/index.vue`,
    permission: '',
    icon: 'icon-menu',
    visible: true,
    cache: true,
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '前端 Mock 数据，保存后仅在当前页面生效。',
  };
}

function itemFromDraft(base: PermissionMenuItem, draft: MenuFormValues): PermissionMenuItem {
  const visible = draft.visible;
  const status: PermissionMenuStatus = visible ? 'enabled' : 'hidden';
  const nextItem: PermissionMenuItem = {
    ...base,
    parentId: draft.parentId === ROOT_PARENT_ID ? null : draft.parentId,
    name: draft.name.trim(),
    route: draft.route.trim(),
    component: draft.component.trim(),
    permission: draft.permission.trim(),
    icon: draft.icon.trim(),
    order: draft.order,
    status,
    visible,
    cache: draft.cache,
    external: draft.external,
    externalUrl: draft.externalUrl.trim(),
    openMode: draft.openMode,
    remark: draft.remark.trim(),
  };

  return nextItem;
}

function filterMenuTree(items: PermissionMenuItem[], keyword: string): PermissionMenuItem[] {
  const normalizedKeyword = keyword.trim().toLowerCase();

  return items.flatMap((item) => {
    const children = item.children ? filterMenuTree(item.children, keyword) : [];
    const matchesKeyword =
      normalizedKeyword.length === 0 ||
      item.name.toLowerCase().includes(normalizedKeyword) ||
      item.route.toLowerCase().includes(normalizedKeyword) ||
      item.permission.toLowerCase().includes(normalizedKeyword);

    if (!matchesKeyword && children.length === 0) {
      return [];
    }

    return [
      {
        ...item,
        ...(children.length > 0 ? { children } : {}),
      },
    ];
  });
}

function flattenVisibleRows(
  items: PermissionMenuItem[],
  expandedIds: Set<string>,
  depth = 0,
): MenuTableRow[] {
  return items.flatMap((item) => [
    { item, depth },
    ...(item.children && expandedIds.has(item.id)
      ? flattenVisibleRows(item.children, expandedIds, depth + 1)
      : []),
  ]);
}

function resolveMenuDropTarget(event: DragEvent<HTMLElement>, row: MenuTableRow): MenuDropTarget {
  const rect = event.currentTarget.getBoundingClientRect();
  const ratio = (event.clientY - rect.top) / rect.height;
  const relativeX = event.clientX - rect.left;
  let depth = row.depth;
  if (relativeX < row.depth * 18 + 18) {
    depth = Math.max(0, row.depth - 1);
  } else if (relativeX > row.depth * 18 + 96) {
    depth = row.depth + 1;
  }

  return {
    targetId: row.item.id,
    position: ratio < 0.5 ? 'before' : 'after',
    depth,
  };
}

function getMenuIcon(item: PermissionMenuItem) {
  if (item.children?.length) {
    return Folder;
  }
  if (item.permission.includes(':role')) {
    return UserCog;
  }
  if (item.permission.includes(':org')) {
    return Users;
  }
  if (item.permission.includes(':user')) {
    return User;
  }
  return Menu;
}

export function MenuManagementView({ context }: MenuManagementViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const [menus, setMenus] = useState<PermissionMenuItem[]>(() => clonePermissionMenus());
  const [selectedId, setSelectedId] = useState(INITIAL_SELECTED_MENU_ID);
  const [expandedIds, setExpandedIds] = useState(
    () => new Set(['system', 'log', 'monitor', 'resource']),
  );
  const [menuKeyword, setMenuKeyword] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTabKey>('basic');
  const [draft, setDraft] = useState<MenuFormValues>(() => menuToForm(DEFAULT_SELECTED_MENU));
  const [draggedMenuId, setDraggedMenuId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<MenuDropTarget | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const flattenedMenus = useMemo(() => flattenPermissionMenus(menus), [menus]);
  const selectedMenu = useMemo(
    () => findPermissionMenu(menus, selectedId) ?? flattenedMenus[0],
    [flattenedMenus, menus, selectedId],
  );
  const parentOptions = useMemo(
    () => buildParentOptions(menus, selectedMenu?.id),
    [menus, selectedMenu?.id],
  );
  const selectedParentName = useMemo(() => {
    if (!selectedMenu?.parentId) {
      return '根菜单';
    }
    return findPermissionMenu(menus, selectedMenu.parentId)?.name ?? '根菜单';
  }, [menus, selectedMenu]);
  const filteredTree = useMemo(() => filterMenuTree(menus, menuKeyword), [menuKeyword, menus]);
  const visibleRows = useMemo(
    () => flattenVisibleRows(filteredTree, expandedIds),
    [expandedIds, filteredTree],
  );

  useEffect(() => {
    if (!selectedMenu) {
      return;
    }
    setDraft(menuToForm(selectedMenu));
  }, [selectedMenu]);

  useEffect(() => {
    if (pendingDeleteId && !findPermissionMenu(menus, pendingDeleteId)) {
      setPendingDeleteId(null);
    }
  }, [menus, pendingDeleteId]);

  const notifySuccess = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void antdMessage.success(message);
    },
    [feedbackAccess],
  );

  const notifyWarning = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.warning) {
        feedbackAccess.notifications.warning(message);
        return;
      }
      void antdMessage.warning(message);
    },
    [feedbackAccess],
  );

  const updateDraft = useCallback((patch: Partial<MenuFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const handleToggleExpand = useCallback((id: string) => {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleCreateChild = useCallback(
    (item: PermissionMenuItem) => {
      const parentId = item.id;
      const nextItem = createDraftMenuItem(parentId, getSiblingCount(menus, parentId) + 1);

      setMenus((previous) => insertMenuItem(previous, parentId, nextItem));
      setExpandedIds((previous) => new Set(previous).add(parentId));
      setSelectedId(nextItem.id);
      setDraft(menuToForm(nextItem));
      notifySuccess(`已在「${item.name}」下新增菜单。`);
    },
    [menus, notifySuccess],
  );

  const handleCreateSibling = useCallback(
    (item: PermissionMenuItem) => {
      const parentId = item.parentId ?? null;
      const nextItem = createDraftMenuItem(parentId, getSiblingCount(menus, parentId) + 1);

      setMenus((previous) => insertMenuItem(previous, parentId, nextItem));
      if (parentId) {
        setExpandedIds((previous) => new Set(previous).add(parentId));
      }
      setSelectedId(nextItem.id);
      setDraft(menuToForm(nextItem));
      notifySuccess('已新增同级菜单。');
    },
    [menus, notifySuccess],
  );

  const handleDelete = useCallback(
    (item: PermissionMenuItem) => {
      setMenus((previous) => {
        const result = removeMenuItem(previous, item.id);
        const nextFirstItem = flattenPermissionMenus(result.items)[0];
        if (
          selectedId === item.id ||
          (result.removed && containsMenuItem(result.removed, selectedId))
        ) {
          setSelectedId(nextFirstItem?.id ?? '');
        }
        return result.items;
      });
      setPendingDeleteId(null);
      notifySuccess(`已删除「${item.name}」。`);
    },
    [notifySuccess, selectedId],
  );

  const handleDropMove = useCallback(
    (target: MenuDropTarget) => {
      if (!draggedMenuId || draggedMenuId === target.targetId) {
        setDraggedMenuId(null);
        setDropTarget(null);
        return;
      }

      const draggedItem = findPermissionMenu(menus, draggedMenuId);
      const targetItem = findPermissionMenu(menus, target.targetId);
      if (!draggedItem || !targetItem) {
        setDraggedMenuId(null);
        setDropTarget(null);
        return;
      }

      if (containsMenuItem(draggedItem, targetItem.id)) {
        notifyWarning('不能将菜单拖到自身或自己的下级菜单附近。');
        setDraggedMenuId(null);
        setDropTarget(null);
        return;
      }

      const result = moveMenuItem(menus, draggedMenuId, visibleRows, target);
      if (!result.moved) {
        setDraggedMenuId(null);
        setDropTarget(null);
        return;
      }

      setMenus(result.items);
      const movedItem = findPermissionMenu(result.items, draggedMenuId);
      if (movedItem?.parentId) {
        setExpandedIds((previous) => new Set(previous).add(movedItem.parentId ?? ''));
      }
      setDraggedMenuId(null);
      setDropTarget(null);
      notifySuccess('已移动菜单位置。');
    },
    [draggedMenuId, menus, notifySuccess, notifyWarning, visibleRows],
  );

  const handleSaveDraft = useCallback(() => {
    if (!selectedMenu) {
      return;
    }
    if (!draft.name.trim()) {
      notifyWarning('请输入菜单名称。');
      return;
    }
    if (!draft.route.trim()) {
      notifyWarning('请输入路由地址。');
      return;
    }
    if (!draft.component.trim()) {
      notifyWarning('请输入组件路径。');
      return;
    }

    const nextItem = itemFromDraft(selectedMenu, draft);
    setMenus((previous) => saveMenuItem(previous, nextItem, nextItem.parentId));
    setSelectedId(nextItem.id);
    if (nextItem.parentId) {
      setExpandedIds((previous) => new Set(previous).add(nextItem.parentId ?? ''));
    }
    notifySuccess(`已保存「${nextItem.name}」配置。`);
  }, [draft, notifySuccess, notifyWarning, selectedMenu]);

  const handleResetDraft = useCallback(() => {
    if (!selectedMenu) {
      return;
    }
    setDraft(menuToForm(selectedMenu));
  }, [selectedMenu]);

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-menu-workspace">
        <div className="permission-menu-list">
          <div className="permission-section-title">
            <span>菜单列表</span>
            <div className="permission-menu-list__tools">
              <Input
                size="small"
                allowClear
                className="permission-menu-list__search"
                placeholder="搜索菜单名称"
                prefix={<Search size={13} />}
                value={menuKeyword}
                onChange={(event) => setMenuKeyword(event.target.value)}
              />
            </div>
          </div>
          <div className="permission-menu-table">
            <div className="permission-menu-table__head">
              <span>菜单名称</span>
              <span>状态</span>
              <span>路由</span>
            </div>
            <div className="permission-menu-table__body">
              {visibleRows.map(({ item, depth }) => {
                const row = { item, depth };
                const Icon = getMenuIcon(item);
                const isExpanded = expandedIds.has(item.id);
                const hasChildren = Boolean(item.children?.length);
                const isSelected = selectedMenu?.id === item.id;
                const activeDropPosition =
                  dropTarget?.targetId === item.id ? dropTarget.position : null;
                const rowStyle =
                  activeDropPosition && dropTarget
                    ? ({
                        '--permission-drop-indent': `${dropTarget.depth * 18 + 10}px`,
                      } as CSSProperties)
                    : undefined;

                return (
                  <div
                    key={item.id}
                    className={`permission-menu-table__row ${
                      isSelected ? 'permission-menu-table__row--selected' : ''
                    } ${
                      activeDropPosition
                        ? `permission-menu-table__row--drop-${activeDropPosition}`
                        : ''
                    } ${draggedMenuId === item.id ? 'permission-menu-table__row--dragging' : ''}`}
                    style={rowStyle}
                    draggable
                    onDragStart={(event) => {
                      if (menuKeyword.trim()) {
                        event.preventDefault();
                        notifyWarning('请清空搜索后再拖拽调整菜单位置。');
                        return;
                      }
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', item.id);
                      setDraggedMenuId(item.id);
                    }}
                    onDragOver={(event) => {
                      if (!draggedMenuId || draggedMenuId === item.id) {
                        return;
                      }
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'move';
                      setDropTarget(resolveMenuDropTarget(event, row));
                    }}
                    onDragLeave={() => {
                      setDropTarget((previous) =>
                        previous?.targetId === item.id ? null : previous,
                      );
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      handleDropMove(resolveMenuDropTarget(event, row));
                    }}
                    onDragEnd={() => {
                      setDraggedMenuId(null);
                      setDropTarget(null);
                    }}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <div className="permission-menu-table__name">
                      <span style={{ width: depth * 18 }} />
                      <span className="permission-menu-table__drag-handle" title="拖拽排序">
                        <GripVertical size={13} />
                      </span>
                      <button
                        type="button"
                        className="permission-menu-table__expand"
                        disabled={!hasChildren}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleToggleExpand(item.id);
                        }}
                      >
                        {hasChildren ? (
                          isExpanded ? (
                            <ChevronDown size={13} />
                          ) : (
                            <ChevronRight size={13} />
                          )
                        ) : null}
                      </button>
                      <Icon
                        size={15}
                        className={
                          item.children?.length
                            ? 'permission-menu-table__folder-icon'
                            : 'permission-menu-table__item-icon'
                        }
                      />
                      <span className="permission-menu-table__text">{item.name}</span>
                      <span className="permission-menu-table__row-actions">
                        {pendingDeleteId === item.id ? (
                          <>
                            <button
                              type="button"
                              className="permission-menu-table__action-confirm"
                              title="确认删除"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleDelete(item);
                              }}
                            >
                              <Check size={13} />
                            </button>
                            <button
                              type="button"
                              title="取消删除"
                              onClick={(event) => {
                                event.stopPropagation();
                                setPendingDeleteId(null);
                              }}
                            >
                              <X size={13} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              title="新增同级菜单"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleCreateSibling(item);
                              }}
                            >
                              <Plus size={13} />
                            </button>
                            <button
                              type="button"
                              title="新增子菜单"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleCreateChild(item);
                              }}
                            >
                              <Menu size={13} />
                            </button>
                            <button
                              type="button"
                              title="删除"
                              onClick={(event) => {
                                event.stopPropagation();
                                setPendingDeleteId(item.id);
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </span>
                    </div>
                    <span>
                      <span className={`permission-status permission-status--${item.status}`}>
                        {STATUS_LABELS[item.status]}
                      </span>
                    </span>
                    <span className="permission-menu-table__route">{item.route || '-'}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="permission-menu-detail">
          <div className="permission-menu-detail__summary">
            {selectedMenu ? (
              <>
                <div className="permission-menu-detail__summary-main">
                  <div className="permission-menu-detail__summary-title">
                    <span>{selectedMenu.name}</span>
                    <span className={`permission-status permission-status--${selectedMenu.status}`}>
                      {STATUS_LABELS[selectedMenu.status]}
                    </span>
                  </div>
                  <div className="permission-menu-detail__summary-note">
                    {selectedMenu.remark || '暂无备注'}
                  </div>
                </div>
                <div className="permission-menu-detail__summary-meta">
                  <span>上级：{selectedParentName}</span>
                  <span>路由：{selectedMenu.route || '-'}</span>
                  <span>权限：{selectedMenu.permission || '-'}</span>
                </div>
              </>
            ) : (
              <span className="permission-menu-detail__summary-empty">暂无选中菜单</span>
            )}
          </div>
          <Tabs
            activeKey={activeDetailTab}
            onChange={(key) => setActiveDetailTab(key as DetailTabKey)}
            items={[
              {
                key: 'basic',
                label: '基础信息',
                children: selectedMenu ? (
                  <div className="permission-menu-form">
                    <label className="permission-menu-form__field">
                      <span>上级菜单</span>
                      <Select
                        value={draft.parentId}
                        options={parentOptions}
                        onChange={(parentId) => updateDraft({ parentId })}
                      />
                    </label>
                    <label className="permission-menu-form__switch">
                      <span>是否显示</span>
                      <Switch
                        checked={draft.visible}
                        onChange={(visible) => updateDraft({ visible })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>
                        菜单名称 <b>*</b>
                      </span>
                      <Input
                        value={draft.name}
                        onChange={(event) => updateDraft({ name: event.target.value })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>
                        路由地址 <b>*</b>
                      </span>
                      <Input
                        value={draft.route}
                        onChange={(event) => updateDraft({ route: event.target.value })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>
                        组件路径 <b>*</b>
                      </span>
                      <Input
                        value={draft.component}
                        onChange={(event) => updateDraft({ component: event.target.value })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>打开方式</span>
                      <Select
                        value={draft.openMode}
                        options={[
                          { label: '内嵌打开', value: 'internal' },
                          { label: '新窗口打开', value: 'new-tab' },
                        ]}
                        onChange={(openMode) => updateDraft({ openMode })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>权限标识</span>
                      <Input
                        value={draft.permission}
                        onChange={(event) => updateDraft({ permission: event.target.value })}
                      />
                    </label>
                    <label className="permission-menu-form__field permission-menu-form__icon-field">
                      <span>图标</span>
                      <Input
                        prefix={<List size={14} />}
                        suffix={<SquareArrowOutUpRight size={14} />}
                        value={draft.icon}
                        onChange={(event) => updateDraft({ icon: event.target.value })}
                      />
                    </label>
                    <label className="permission-menu-form__field">
                      <span>排序</span>
                      <InputNumber
                        min={1}
                        value={draft.order}
                        onChange={(order) => updateDraft({ order: Number(order ?? 1) })}
                      />
                    </label>
                    <label className="permission-menu-form__field permission-menu-form__field--wide">
                      <span>备注</span>
                      <Input.TextArea
                        rows={3}
                        value={draft.remark}
                        onChange={(event) => updateDraft({ remark: event.target.value })}
                      />
                    </label>
                    <div className="permission-menu-form__footer">
                      <Button type="primary" onClick={handleSaveDraft}>
                        保存
                      </Button>
                      <Button onClick={handleResetDraft}>重置</Button>
                    </div>
                  </div>
                ) : (
                  <div className="permission-menu-detail__empty">暂无菜单配置。</div>
                ),
              },
              {
                key: 'permission',
                label: '权限设置',
                children: (
                  <div className="permission-menu-detail__placeholder">
                    <ShieldPermissionIcon />
                    <div>
                      <strong>权限设置将在后续版本接入</strong>
                      <span>当前菜单的接口授权、数据范围和角色关联会在这里集中配置。</span>
                    </div>
                  </div>
                ),
              },
            ]}
          />
        </div>
      </div>
    </section>
  );
}

function ShieldPermissionIcon() {
  return <Settings2 size={22} />;
}
