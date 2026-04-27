import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button,
  Input,
  InputNumber,
  Radio,
  Select,
  Switch,
  Tabs,
  message as antdMessage,
} from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  EyeOff,
  Folder,
  List,
  Menu,
  MousePointerClick,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings2,
  SquareArrowOutUpRight,
  User,
  UserCog,
  Users,
} from 'lucide-react';
import {
  clonePermissionMenus,
  findPermissionMenu,
  flattenPermissionMenus,
  INITIAL_PERMISSION_MENUS,
  INITIAL_SELECTED_MENU_ID,
  summarizePermissionMenus,
} from '../mock-data';
import type {
  PermissionMenuItem,
  PermissionMenuOpenMode,
  PermissionMenuStatus,
  PermissionMenuType,
} from '../types';

const ROOT_PARENT_ID = '__root__';

type DetailTabKey = 'basic' | 'permission' | 'buttons';

interface MenuManagementViewProps {
  context: PluginContext;
}

interface MenuFormValues {
  parentId: string;
  type: PermissionMenuType;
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

interface MenuFilterState {
  keyword: string;
  type: 'all' | PermissionMenuType;
  status: 'all' | PermissionMenuStatus;
}

interface MenuTableRow {
  item: PermissionMenuItem;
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

const TYPE_LABELS: Record<PermissionMenuType, string> = {
  directory: '目录',
  menu: '菜单',
  button: '按钮',
};

const STATUS_LABELS: Record<PermissionMenuStatus, string> = {
  enabled: '启用',
  hidden: '隐藏',
};

function menuToForm(item: PermissionMenuItem): MenuFormValues {
  return {
    parentId: item.parentId ?? ROOT_PARENT_ID,
    type: item.type,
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
      .filter((item) => item.type !== 'button' && !excludedIds.has(item.id))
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

function saveMenuItem(
  items: PermissionMenuItem[],
  itemToSave: PermissionMenuItem,
  parentId: string | null,
) {
  const result = removeMenuItem(items, itemToSave.id);
  return insertMenuItem(result.items, parentId, itemToSave);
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

function createDraftMenuItem(
  type: PermissionMenuType,
  parentId: string | null,
  order: number,
): PermissionMenuItem {
  const suffix = Date.now().toString(36);
  const baseName = type === 'directory' ? '新建目录' : type === 'menu' ? '新建菜单' : '新建按钮';
  const route =
    type === 'directory' ? `/new-${suffix}` : type === 'menu' ? `/new/menu-${suffix}` : '';

  return {
    id: `permission-${type}-${suffix}`,
    parentId,
    name: baseName,
    type,
    order,
    status: 'enabled',
    route,
    component: type === 'menu' ? `views/new/menu-${suffix}/index.vue` : '',
    permission: type === 'button' ? `system:menu:${suffix}` : '',
    icon: type === 'directory' ? 'icon-folder' : 'icon-menu',
    visible: true,
    cache: type !== 'button',
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '前端 Mock 数据，保存后仅在当前页面生效。',
    buttonCount: type === 'button' ? 1 : 0,
  };
}

function itemFromDraft(base: PermissionMenuItem, draft: MenuFormValues): PermissionMenuItem {
  const visible = draft.visible;
  const status: PermissionMenuStatus = visible ? 'enabled' : 'hidden';
  const nextItem: PermissionMenuItem = {
    ...base,
    parentId: draft.parentId === ROOT_PARENT_ID ? null : draft.parentId,
    type: draft.type,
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

function filterMenuTree(
  items: PermissionMenuItem[],
  filters: MenuFilterState,
): PermissionMenuItem[] {
  const normalizedKeyword = filters.keyword.trim().toLowerCase();

  return items.flatMap((item) => {
    const children = item.children ? filterMenuTree(item.children, filters) : [];
    const matchesKeyword =
      normalizedKeyword.length === 0 ||
      item.name.toLowerCase().includes(normalizedKeyword) ||
      item.route.toLowerCase().includes(normalizedKeyword) ||
      item.permission.toLowerCase().includes(normalizedKeyword);
    const matchesType = filters.type === 'all' || item.type === filters.type;
    const matchesStatus = filters.status === 'all' || item.status === filters.status;
    const matchesSelf = matchesKeyword && matchesType && matchesStatus;

    if (!matchesSelf && children.length === 0) {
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

function getMenuIcon(item: PermissionMenuItem) {
  if (item.type === 'directory') {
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
  if (item.type === 'button') {
    return MousePointerClick;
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
  const [filters, setFilters] = useState<MenuFilterState>({
    keyword: '',
    type: 'all',
    status: 'all',
  });
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTabKey>('basic');
  const [draft, setDraft] = useState<MenuFormValues>(() => menuToForm(DEFAULT_SELECTED_MENU));

  const flattenedMenus = useMemo(() => flattenPermissionMenus(menus), [menus]);
  const selectedMenu = useMemo(
    () => findPermissionMenu(menus, selectedId) ?? flattenedMenus[0],
    [flattenedMenus, menus, selectedId],
  );
  const summary = useMemo(() => summarizePermissionMenus(menus), [menus]);
  const parentOptions = useMemo(
    () => buildParentOptions(menus, selectedMenu?.id),
    [menus, selectedMenu?.id],
  );
  const filteredTree = useMemo(() => filterMenuTree(menus, filters), [filters, menus]);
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

  const handleExpandAll = useCallback(() => {
    setExpandedIds(new Set(flattenedMenus.map((item) => item.id)));
  }, [flattenedMenus]);

  const handleCollapseAll = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const handleCreate = useCallback(
    (type: PermissionMenuType) => {
      const parentId =
        type === 'directory'
          ? null
          : selectedMenu?.type === 'directory'
            ? selectedMenu.id
            : (selectedMenu?.parentId ?? null);
      const nextItem = createDraftMenuItem(type, parentId, getSiblingCount(menus, parentId) + 1);

      setMenus((previous) => insertMenuItem(previous, parentId, nextItem));
      if (parentId) {
        setExpandedIds((previous) => new Set(previous).add(parentId));
      }
      setSelectedId(nextItem.id);
      setDraft(menuToForm(nextItem));
      notifySuccess(`已新增${TYPE_LABELS[type]}「${nextItem.name}」。`);
    },
    [menus, notifySuccess, selectedMenu],
  );

  const handleDelete = useCallback(
    (item: PermissionMenuItem) => {
      if (!window.confirm(`确认删除「${item.name}」及其下级配置吗？`)) {
        return;
      }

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
      notifySuccess(`已删除「${item.name}」。`);
    },
    [notifySuccess, selectedId],
  );

  const handleSaveDraft = useCallback(() => {
    if (!selectedMenu) {
      return;
    }
    if (!draft.name.trim()) {
      notifyWarning('请输入菜单名称。');
      return;
    }
    if (draft.type !== 'button' && !draft.route.trim()) {
      notifyWarning('请输入路由地址。');
      return;
    }
    if (draft.type === 'menu' && !draft.component.trim()) {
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

  const handleApplyFilters = useCallback(() => {
    notifySuccess('已应用菜单筛选条件。');
  }, [notifySuccess]);

  const statCards = [
    {
      id: 'total',
      label: '全部菜单',
      value: summary.total,
      suffix: '项',
      icon: List,
      tone: 'blue',
    },
    {
      id: 'enabled',
      label: '启用菜单',
      value: summary.enabled,
      suffix: '项',
      icon: CheckCircle2,
      tone: 'green',
    },
    {
      id: 'hidden',
      label: '隐藏菜单',
      value: summary.hidden,
      suffix: '项',
      icon: EyeOff,
      tone: 'orange',
    },
    {
      id: 'buttons',
      label: '按钮数量',
      value: summary.buttons,
      suffix: '个',
      icon: MousePointerClick,
      tone: 'violet',
    },
  ];

  return (
    <section className="permission-page permission-menu-page">
      <div className="permission-menu-page__header">
        <div>
          <div className="permission-page__breadcrumb">系统设置 / 权限中心 / 菜单配置</div>
          <h1 className="permission-page__title">菜单配置</h1>
          <p className="permission-page__subtitle">
            管理系统菜单结构、路由、图标、排序及显示状态等配置信息。
          </p>
        </div>
        <div className="permission-menu-page__actions">
          <Button icon={<Plus size={14} />} onClick={() => handleCreate('directory')}>
            新增目录
          </Button>
          <Button icon={<Plus size={14} />} onClick={() => handleCreate('menu')}>
            新增菜单
          </Button>
          <Button icon={<Plus size={14} />} onClick={() => handleCreate('button')}>
            新增按钮
          </Button>
          <Button type="primary" icon={<Save size={14} />} onClick={handleSaveDraft}>
            保存配置
          </Button>
        </div>
      </div>

      <div className="permission-stat-grid">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.id} className="permission-stat-card">
              <div
                className={`permission-stat-card__icon permission-stat-card__icon--${card.tone}`}
              >
                <Icon size={28} />
              </div>
              <div>
                <div className="permission-stat-card__label">{card.label}</div>
                <div className="permission-stat-card__value">
                  {card.value}
                  <span>{card.suffix}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="permission-filter-bar">
        <label className="permission-filter-bar__field permission-filter-bar__field--name">
          <span>菜单名称</span>
          <Input
            placeholder="请输入菜单名称"
            value={filters.keyword}
            onChange={(event) =>
              setFilters((previous) => ({ ...previous, keyword: event.target.value }))
            }
          />
        </label>
        <label className="permission-filter-bar__field">
          <span>菜单类型</span>
          <Select
            value={filters.type}
            options={[
              { label: '全部类型', value: 'all' },
              { label: '目录', value: 'directory' },
              { label: '菜单', value: 'menu' },
              { label: '按钮', value: 'button' },
            ]}
            onChange={(type) => setFilters((previous) => ({ ...previous, type }))}
          />
        </label>
        <label className="permission-filter-bar__field">
          <span>状态</span>
          <Select
            value={filters.status}
            options={[
              { label: '全部状态', value: 'all' },
              { label: '启用', value: 'enabled' },
              { label: '隐藏', value: 'hidden' },
            ]}
            onChange={(status) => setFilters((previous) => ({ ...previous, status }))}
          />
        </label>
        <div className="permission-filter-bar__actions">
          <Button type="primary" icon={<Search size={14} />} onClick={handleApplyFilters}>
            搜索
          </Button>
          <Button
            icon={<RefreshCw size={14} />}
            onClick={() => setFilters({ keyword: '', type: 'all', status: 'all' })}
          >
            重置
          </Button>
          <Button type="link" onClick={expandedIds.size > 0 ? handleCollapseAll : handleExpandAll}>
            {expandedIds.size > 0 ? '收起' : '展开'}
          </Button>
        </div>
      </div>

      <div className="permission-menu-workspace">
        <div className="permission-menu-list">
          <div className="permission-section-title">
            <span>菜单列表</span>
            <Settings2 size={14} />
          </div>
          <div className="permission-menu-table">
            <div className="permission-menu-table__head">
              <span>菜单名称</span>
              <span>类型</span>
              <span>排序</span>
              <span>状态</span>
              <span>路由</span>
              <span>操作</span>
            </div>
            <div className="permission-menu-table__body">
              {visibleRows.map(({ item, depth }) => {
                const Icon = getMenuIcon(item);
                const isExpanded = expandedIds.has(item.id);
                const hasChildren = Boolean(item.children?.length);
                const isSelected = selectedMenu?.id === item.id;

                return (
                  <div
                    key={item.id}
                    className={`permission-menu-table__row ${
                      isSelected ? 'permission-menu-table__row--selected' : ''
                    }`}
                    onClick={() => setSelectedId(item.id)}
                  >
                    <div className="permission-menu-table__name">
                      <span style={{ width: depth * 18 }} />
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
                          item.type === 'directory'
                            ? 'permission-menu-table__folder-icon'
                            : 'permission-menu-table__item-icon'
                        }
                      />
                      <span className="permission-menu-table__text">{item.name}</span>
                    </div>
                    <span>{TYPE_LABELS[item.type]}</span>
                    <span>{item.order}</span>
                    <span>
                      <span className={`permission-status permission-status--${item.status}`}>
                        {STATUS_LABELS[item.status]}
                      </span>
                    </span>
                    <span className="permission-menu-table__route">{item.route || '-'}</span>
                    <span className="permission-menu-table__ops">
                      <button type="button" onClick={() => setSelectedId(item.id)}>
                        编辑
                      </button>
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDelete(item);
                        }}
                      >
                        删除
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="permission-menu-detail">
          <div className="permission-section-title">
            <span>菜单详情</span>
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
                    <label className="permission-menu-form__field permission-menu-form__field--wide">
                      <span>菜单类型</span>
                      <Radio.Group
                        value={draft.type}
                        onChange={(event) => updateDraft({ type: event.target.value })}
                      >
                        <Radio value="directory">目录</Radio>
                        <Radio value="menu">菜单</Radio>
                        <Radio value="button">按钮</Radio>
                      </Radio.Group>
                    </label>
                    <label className="permission-menu-form__switch">
                      <span>缓存</span>
                      <Switch checked={draft.cache} onChange={(cache) => updateDraft({ cache })} />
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
                    <label className="permission-menu-form__switch">
                      <span>外链</span>
                      <Switch
                        checked={draft.external}
                        onChange={(external) => updateDraft({ external })}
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
                      <span>外链地址</span>
                      <Input
                        disabled={!draft.external}
                        placeholder="请输入外链地址"
                        value={draft.externalUrl}
                        onChange={(event) => updateDraft({ externalUrl: event.target.value })}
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
                      <span>
                        排序 <b>*</b>
                      </span>
                      <InputNumber
                        min={1}
                        value={draft.order}
                        onChange={(order) => updateDraft({ order: Number(order ?? 1) })}
                      />
                    </label>
                    <label className="permission-menu-form__field permission-menu-form__field--wide">
                      <span>备注</span>
                      <Input.TextArea
                        rows={4}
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
              {
                key: 'buttons',
                label: '关联按钮',
                children: (
                  <div className="permission-menu-detail__placeholder">
                    <MousePointerClick size={22} />
                    <div>
                      <strong>关联按钮将在后续版本接入</strong>
                      <span>按钮权限会按菜单聚合展示，并支持新增、编辑、删除等操作码维护。</span>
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
