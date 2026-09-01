import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import {
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Select,
  Spin,
  Switch,
  Tabs,
  Tooltip,
  message as antdMessage,
} from 'antd';
import type { InputRef } from 'antd';
import {
  getPluginStorageAccess,
  type PluginContext,
  type PluginFileOption,
  type PluginFileSystemService,
} from '@shenbi/editor-plugin-api';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  GripVertical,
  List,
  Menu,
  CirclePlus,
  Plus,
  RotateCcw,
  Search,
  SquareArrowOutUpRight,
  Trash2,
  User,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  PermissionMenuItem,
  PermissionMenuOpenMode,
  PermissionMenuRoleGrant,
  PermissionMenuStatus,
  PermissionRole,
  PermissionUser,
} from '../types';
import { findPermissionMenu, flattenPermissionMenus } from './permission-menu-tree-utils';
import { usePermissionState } from './permission-state';
import { ResizableSplitPane } from '@shenbi/editor-ui';

const ROOT_PARENT_ID = '__root__';
const MENU_PERMISSION_API_SUFFIX = 'show';
const MENU_PERMISSION_SCOPE_CODES = '';
const BACKEND_MENU_EXPANDED_ROOTS = ['system', 'log', 'monitor', 'resource'];
const PUBLIC_ROLE_ID = 'public';
const ANONYMOUS_ROLE_ID = 'anonymous';
const backendPermissionMenuInflight = new Map<string, Promise<PermissionMenuItem[]>>();

type DetailTabKey = 'basic' | 'permission';
type MenuDropPosition = 'before' | 'after';
type MenuDataSource = 'backend' | 'idle';

interface MenuManagementViewProps {
  context: PluginContext;
  fileId?: string | undefined;
  fileName?: string | undefined;
  refreshKey?: string | number | undefined;
  focusMenuId?: string | undefined;
  fallbackFocusMenuId?: string | undefined;
}

export function resolveRequestedMenuFocusId(
  menus: PermissionMenuItem[],
  focusMenuId?: string,
  fallbackFocusMenuId?: string,
): string | undefined {
  const requested = focusMenuId?.trim();
  if (requested && findPermissionMenu(menus, requested)) return requested;
  const fallback = fallbackFocusMenuId?.trim();
  return fallback && findPermissionMenu(menus, fallback) ? fallback : undefined;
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

export interface BackendRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface BackendAccess {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  canRequest: () => boolean;
  request: <T>(path: string, options?: BackendRequestOptions) => Promise<T> | undefined;
}

export interface BackendRolePower {
  roleCode: string;
  optApiId: string;
  optScopeCodes: string;
}

export interface BackendMenuRoleGrantDiff {
  addRoleCodes: string[];
  deleteRoleCodes: string[];
  savedRoleCodes: string[];
}

export interface BackendMenuRecycleResult {
  pageIds: string[];
  apiIds: string[];
}

export interface PermissionGeneratedMenuRoleGrant {
  menuId: string;
  roleCodes: string[];
}

export interface PermissionGeneratedMenuSyncPayload {
  menus: PermissionMenuItem[];
  menuRoleGrants: PermissionGeneratedMenuRoleGrant[];
  openAfterSync: boolean;
}

export interface PermissionGeneratedMenuSyncResult {
  syncedMenuIds: string[];
  createdMenuIds: string[];
  updatedMenuIds: string[];
  grantedMenuIds: string[];
}

export interface PermissionGeneratedMenuSyncOptions {
  pageComponentValues?: Iterable<string> | undefined;
}

export interface PermissionGeneratedMenuSyncContext {
  applicationId: string;
  topUnit?: string | undefined;
  menus: PermissionMenuItem[];
  roles: PermissionRole[];
  pageOptions?: PageFileOption[] | undefined;
}

export interface PageFileOption {
  label: string;
  value: string;
  filePath: string;
  searchText: string;
}

interface MenuFileDocument extends Record<string, unknown> {
  id?: string;
  name?: string;
  type?: string;
  menus?: PermissionMenuItem[];
  menuRoleGrants?: PermissionMenuRoleGrant[];
}

interface PermissionRoleSettingsProps {
  selectedMenu: PermissionMenuItem | undefined;
  roles: PermissionRole[];
  users: PermissionUser[];
  selectedRoleIds: string[];
  expandedRoleIds: Set<string>;
  showRoleUsers: boolean;
  onToggleRole: (role: PermissionRole) => void;
  onToggleRoleExpanded: (roleId: string) => void;
  onSave: () => void;
}

function getDefaultSelectedMenu(): PermissionMenuItem {
  return {
    id: '',
    parentId: null,
    name: '',
    order: 1,
    status: 'enabled',
    route: '',
    component: '',
    permission: '',
    icon: 'icon-menu',
    visible: true,
    cache: true,
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '',
  };
}

const DEFAULT_SELECTED_MENU = getDefaultSelectedMenu();

function cloneMenuTree(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return items.map(({ children, ...item }) => ({
    ...item,
    ...(children ? { children: cloneMenuTree(children) } : {}),
  }));
}

const STATUS_LABELS: Record<PermissionMenuStatus, string> = {
  enabled: '启用',
  hidden: '隐藏',
};

const ROLE_KIND_LABELS: Record<PermissionRole['kind'], string> = {
  normal: '普通角色',
  public: '固定角色',
  anonymous: '固定角色',
};

const ROLE_USER_PAGE_SIZE = 10;

function getUserInitials(name: string): string {
  return name.trim().slice(0, 1).toUpperCase();
}

function getRoleUsers(role: PermissionRole, users: PermissionUser[]): PermissionUser[] {
  const userMap = new Map(users.map((user) => [user.id, user]));
  return role.userIds.flatMap((userId) => {
    const user = userMap.get(userId);
    return user ? [user] : [];
  });
}

function roleMatchesKeyword(
  role: PermissionRole,
  users: PermissionUser[],
  normalizedKeyword: string,
): boolean {
  if (!normalizedKeyword) {
    return true;
  }

  const roleText = [role.name, role.code, role.description, ROLE_KIND_LABELS[role.kind]]
    .join(' ')
    .toLowerCase();
  if (roleText.includes(normalizedKeyword)) {
    return true;
  }

  return getRoleUsers(role, users).some((user) =>
    [user.name, user.account, user.org].join(' ').toLowerCase().includes(normalizedKeyword),
  );
}

function upsertMenuRoleGrant(
  grants: PermissionMenuRoleGrant[],
  menuId: string,
  roleIds: string[],
): PermissionMenuRoleGrant[] {
  const nextGrant = { menuId, roleIds };
  if (!grants.some((grant) => grant.menuId === menuId)) {
    return [...grants, nextGrant];
  }
  return grants.map((grant) => (grant.menuId === menuId ? nextGrant : grant));
}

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

function isMenuRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readMenuStringProperty(record: Record<string, unknown>, key: string, fallback = '') {
  const value = record[key];
  return typeof value === 'string' ? value : fallback;
}

function readMenuBooleanProperty(record: Record<string, unknown>, key: string, fallback: boolean) {
  const value = record[key];
  return typeof value === 'boolean' ? value : fallback;
}

function readMenuNumberProperty(record: Record<string, unknown>, key: string, fallback: number) {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readBackendString(record: Record<string, unknown>, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return fallback;
}

function readBackendNumber(
  record: Record<string, unknown>,
  keys: string[],
  fallback: number,
): number {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return fallback;
}

function readToolbarVisible(record: Record<string, unknown>, fallback = true): boolean {
  const value = record.isInToolbar ?? record.visible;
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return value !== 0;
  }
  if (typeof value !== 'string') {
    return fallback;
  }
  const normalized = value.trim().toLowerCase();
  if (['t', 'true', 'y', 'yes', '1', 'enabled', 'active'].includes(normalized)) {
    return true;
  }
  if (['f', 'false', 'n', 'no', '0', 'disabled', 'hidden', 'inactive'].includes(normalized)) {
    return false;
  }
  return fallback;
}

function extractBackendList(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  if (!isMenuRecord(value)) {
    return [];
  }
  for (const key of ['data', 'list', 'objList', 'rows', 'records']) {
    const nested = value[key];
    if (Array.isArray(nested)) {
      return nested;
    }
  }
  return [];
}

function collectBackendModuleRecords(
  value: unknown,
  fallbackParentId: string | null = null,
): Array<{ record: Record<string, unknown>; fallbackParentId: string | null }> {
  return extractBackendList(value).flatMap((item) => {
    if (!isMenuRecord(item)) {
      return [];
    }
    const moduleId = readBackendString(item, ['moduleId', 'id']);
    const children = collectBackendModuleRecords(item.children, moduleId || fallbackParentId);
    return [{ record: item, fallbackParentId }, ...children];
  });
}

function sortPermissionMenuTree(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return [...items]
    .sort((left, right) => {
      if (left.order !== right.order) {
        return left.order - right.order;
      }
      return left.name.localeCompare(right.name);
    })
    .map((item) => ({
      ...item,
      ...(item.children ? { children: sortPermissionMenuTree(item.children) } : {}),
    }));
}

function normalizeBackendModuleRecord(
  record: Record<string, unknown>,
  index: number,
  applicationId: string,
  fallbackParentId: string | null,
): PermissionMenuItem | undefined {
  const moduleId = readBackendString(record, ['moduleId', 'id']);
  if (!moduleId) {
    return undefined;
  }
  const rawParentId = readBackendString(record, ['preModuleId', 'parentId']);
  const parentId =
    rawParentId && rawParentId !== applicationId ? rawParentId : (fallbackParentId ?? null);
  const visible = readToolbarVisible(record);
  const item = {
    id: moduleId,
    parentId,
    name: readBackendString(record, ['moduleName', 'name'], '未命名菜单'),
    order: readBackendNumber(record, ['orderInd', 'order'], index + 1),
    status: visible ? 'enabled' : 'hidden',
    route: readBackendString(record, ['moduleUrl', 'route']),
    component: readBackendString(record, ['pageCode', 'component']),
    permission: readBackendString(record, ['permission']),
    icon: readBackendString(record, ['iconUri', 'icon'], 'icon-menu'),
    visible,
    cache: readMenuBooleanProperty(record, 'cache', true),
    external: readMenuBooleanProperty(record, 'external', false),
    externalUrl: readBackendString(record, ['externalUrl']),
    openMode: record.openMode === 'new-tab' ? 'new-tab' : 'internal',
    remark: readBackendString(record, ['remark', 'moduleDesc', 'description']),
  } satisfies PermissionMenuItem;
  return item;
}

export function moduleInfosToPermissionMenus(
  value: unknown,
  applicationId: string,
): PermissionMenuItem[] {
  const records = collectBackendModuleRecords(value);
  const items = records
    .map(({ record, fallbackParentId }, index) =>
      normalizeBackendModuleRecord(record, index, applicationId, fallbackParentId),
    )
    .filter((item): item is PermissionMenuItem => Boolean(item));
  const itemById = new Map(items.map((item) => [item.id, { ...item }]));
  const roots: PermissionMenuItem[] = [];

  for (const item of itemById.values()) {
    if (item.parentId && itemById.has(item.parentId)) {
      const parent = itemById.get(item.parentId);
      if (parent) {
        parent.children = [...(parent.children ?? []), item];
        continue;
      }
    }
    item.parentId = null;
    roots.push(item);
  }

  return sortPermissionMenuTree(roots);
}

export function getMenuPermissionApiId(moduleId: string): string {
  return `${moduleId}${MENU_PERMISSION_API_SUFFIX}`;
}

export function buildHiddenMenuPermissionRouteUrl(moduleId: string, pageCode: string): string {
  const normalizedPageCode = pageCode.trim();
  const routeTarget = encodeURIComponent(normalizedPageCode || moduleId);
  return normalizedPageCode
    ? `/__menu_permission/page/${routeTarget}`
    : `/__menu_permission/menu/${routeTarget}`;
}

function normalizeBackendRoleRecord(
  record: Record<string, unknown>,
  index: number,
): PermissionRole | undefined {
  const roleCode = readBackendString(record, ['roleCode', 'code', 'id']);
  if (!roleCode) {
    return undefined;
  }
  const roleName = readBackendString(record, ['roleName', 'name'], roleCode);
  const kind: PermissionRole['kind'] =
    roleCode === 'anonymous' ? 'anonymous' : roleCode === 'public' ? 'public' : 'normal';
  return {
    id: roleCode,
    name: roleName,
    code: roleCode,
    kind,
    status: readToolbarVisible({ isInToolbar: record.isValid ?? record.status }, true)
      ? 'enabled'
      : 'disabled',
    description: readBackendString(record, ['roleDesc', 'description']),
    remark: readBackendString(record, ['remark']),
    order: readBackendNumber(record, ['roleOrder', 'orderInd', 'order'], index + 1),
    userIds: [],
  };
}

export function normalizeBackendRoles(value: unknown): PermissionRole[] {
  return extractBackendList(value)
    .map((item, index) =>
      isMenuRecord(item) ? normalizeBackendRoleRecord(item, index) : undefined,
    )
    .filter((role): role is PermissionRole => Boolean(role));
}

export function mergeBackendPermissionRoles(backendRoles: PermissionRole[]): PermissionRole[] {
  return [...backendRoles].sort(
    (left, right) => left.order - right.order || left.name.localeCompare(right.name),
  );
}

function normalizeBackendRolePowerRecord(
  record: Record<string, unknown>,
): BackendRolePower | undefined {
  const roleCode = readBackendString(record, ['roleCode']);
  const optApiId = readBackendString(record, ['optApiId']);
  if (!roleCode || !optApiId) {
    return undefined;
  }
  return {
    roleCode,
    optApiId,
    optScopeCodes: readBackendString(record, ['optScopeCodes']),
  };
}

function normalizeBackendRolePowers(value: unknown): BackendRolePower[] {
  return extractBackendList(value)
    .map((item) => (isMenuRecord(item) ? normalizeBackendRolePowerRecord(item) : undefined))
    .filter((power): power is BackendRolePower => Boolean(power));
}

export function normalizeHiddenMenuPermissionApiDrafts(
  value: unknown,
  moduleId: string,
): unknown[] {
  const optApiId = getMenuPermissionApiId(moduleId);
  return extractBackendList(value).filter(
    (item) => isMenuRecord(item) && readBackendString(item, ['optApiId', 'id']) === optApiId,
  );
}

function normalizeBackendDraftIds(value: unknown, keys: string[]): string[] {
  return [
    ...new Set(
      extractBackendList(value)
        .flatMap((item) => {
          if (!isMenuRecord(item)) {
            return [];
          }
          const id = readBackendString(item, keys);
          return id ? [id] : [];
        })
        .filter(Boolean),
    ),
  ];
}

export function normalizeBackendPageDraftIds(value: unknown): string[] {
  return normalizeBackendDraftIds(value, ['pageId', 'id']);
}

export function normalizeBackendApiDraftIds(value: unknown): string[] {
  return normalizeBackendDraftIds(value, ['optApiId', 'id']);
}

export function calculateBackendMenuRoleGrantDiff(
  roles: PermissionRole[],
  selectedRoleIds: string[],
  currentPowers: BackendRolePower[],
): BackendMenuRoleGrantDiff {
  const roleById = new Map(roles.map((role) => [role.id, role]));
  const manageableRoleCodes = new Set(roles.map((role) => role.code));
  const nextRoleCodes = selectedRoleIds.flatMap((roleId) => {
    const roleCode = roleById.get(roleId)?.code;
    return roleCode ? [roleCode] : [];
  });
  const nextRoleCodeSet = new Set(nextRoleCodes);
  const currentRoleCodeSet = new Set(currentPowers.map((power) => power.roleCode));

  return {
    addRoleCodes: [...nextRoleCodeSet].filter((roleCode) => !currentRoleCodeSet.has(roleCode)),
    deleteRoleCodes: [...currentRoleCodeSet].filter(
      (roleCode) => manageableRoleCodes.has(roleCode) && !nextRoleCodeSet.has(roleCode),
    ),
    savedRoleCodes: nextRoleCodes,
  };
}

export function calculateBackendMenuRoleCodeGrantDiff(
  manageableRoleCodes: Iterable<string>,
  selectedRoleCodes: string[],
  currentPowers: BackendRolePower[],
): BackendMenuRoleGrantDiff {
  const manageableRoleCodeSet = new Set(manageableRoleCodes);
  const nextRoleCodes = [...new Set(selectedRoleCodes.map((roleCode) => roleCode.trim()))].filter(
    Boolean,
  );
  const nextRoleCodeSet = new Set(nextRoleCodes);
  const currentRoleCodeSet = new Set(currentPowers.map((power) => power.roleCode));

  return {
    addRoleCodes: nextRoleCodes.filter((roleCode) => !currentRoleCodeSet.has(roleCode)),
    deleteRoleCodes: [...currentRoleCodeSet].filter(
      (roleCode) => manageableRoleCodeSet.has(roleCode) && !nextRoleCodeSet.has(roleCode),
    ),
    savedRoleCodes: nextRoleCodes,
  };
}

function normalizePermissionMenuItem(
  value: unknown,
  index: number,
  fallbackParentId: string | null = null,
): PermissionMenuItem | undefined {
  if (!isMenuRecord(value)) {
    return undefined;
  }
  const id = readMenuStringProperty(value, 'id', `permission-menu-${index + 1}`).trim();
  const normalizedId = id || `permission-menu-${index + 1}`;
  const statusValue = value.status === 'hidden' ? 'hidden' : 'enabled';
  const visible = readMenuBooleanProperty(value, 'visible', statusValue !== 'hidden');
  const children = Array.isArray(value.children)
    ? value.children
        .map((child, childIndex) => normalizePermissionMenuItem(child, childIndex, normalizedId))
        .filter((child): child is PermissionMenuItem => Boolean(child))
    : [];
  const parentId =
    typeof value.parentId === 'string' && value.parentId.trim() ? value.parentId : fallbackParentId;
  const openMode = value.openMode === 'new-tab' ? 'new-tab' : 'internal';

  return {
    ...value,
    id: normalizedId,
    parentId,
    name: readMenuStringProperty(value, 'name', '未命名菜单'),
    order: readMenuNumberProperty(value, 'order', index + 1),
    status: visible ? statusValue : 'hidden',
    route: readMenuStringProperty(value, 'route'),
    component: readMenuStringProperty(value, 'component'),
    permission: readMenuStringProperty(value, 'permission'),
    icon: readMenuStringProperty(value, 'icon', 'icon-menu'),
    visible,
    cache: readMenuBooleanProperty(value, 'cache', true),
    external: readMenuBooleanProperty(value, 'external', false),
    externalUrl: readMenuStringProperty(value, 'externalUrl'),
    openMode,
    remark: readMenuStringProperty(value, 'remark'),
    ...(children.length > 0 ? { children } : {}),
  };
}

function normalizePermissionMenus(value: unknown): PermissionMenuItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item, index) => normalizePermissionMenuItem(item, index))
    .filter((item): item is PermissionMenuItem => Boolean(item));
}

function normalizeGeneratedMenuRoleGrants(value: unknown): PermissionGeneratedMenuRoleGrant[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((item) => {
      if (!isMenuRecord(item)) {
        return undefined;
      }
      const menuId = readMenuStringProperty(item, 'menuId').trim();
      if (!menuId || !Array.isArray(item.roleCodes)) {
        return undefined;
      }
      const roleCodes = [
        ...new Set(
          item.roleCodes
            .filter((roleCode): roleCode is string => typeof roleCode === 'string')
            .map((roleCode) => roleCode.trim())
            .filter(Boolean),
        ),
      ];
      return roleCodes.length > 0 ? { menuId, roleCodes } : undefined;
    })
    .filter((item): item is PermissionGeneratedMenuRoleGrant => Boolean(item));
}

export function normalizeGeneratedMenuSyncPayload(
  payload: unknown,
): PermissionGeneratedMenuSyncPayload {
  const record = isMenuRecord(payload) ? payload : {};
  const menus = normalizePermissionMenus(Array.isArray(payload) ? payload : record.menus);
  return {
    menus,
    menuRoleGrants: normalizeGeneratedMenuRoleGrants(record.menuRoleGrants),
    openAfterSync: record.openAfterSync !== false,
  };
}

function isVisibleLeafMenuItem(item: PermissionMenuItem): boolean {
  return item.visible && (item.children?.length ?? 0) === 0;
}

function validateGeneratedMenuSyncItems(
  items: PermissionMenuItem[],
  options?: PermissionGeneratedMenuSyncOptions,
): void {
  const visibleLeafItems = items.filter(isVisibleLeafMenuItem);
  const missingPageItems = visibleLeafItems.filter((item) => !item.component.trim());
  if (missingPageItems.length > 0) {
    throw new Error(
      `可见叶子菜单必须绑定页面：${missingPageItems.map((item) => item.name || item.id).join(', ')}`,
    );
  }

  if (!options || options.pageComponentValues === undefined) {
    return;
  }
  const knownPageValues = new Set(
    [...options.pageComponentValues].map((value) => value.trim()).filter(Boolean),
  );
  const unknownPageItems = visibleLeafItems.filter(
    (item) => item.component.trim() && !knownPageValues.has(item.component.trim()),
  );
  if (unknownPageItems.length > 0) {
    throw new Error(
      `菜单绑定的页面不存在：${unknownPageItems
        .map((item) => `${item.name || item.id}(${item.component})`)
        .join(', ')}`,
    );
  }
}

export function normalizeMenuFileDocument(
  content: unknown,
  fallbackName: string | undefined,
): {
  document: MenuFileDocument;
  menus: PermissionMenuItem[];
  menuRoleGrants: PermissionMenuRoleGrant[];
} {
  const record =
    content && typeof content === 'object' && !Array.isArray(content)
      ? (content as MenuFileDocument)
      : {};
  return {
    document: {
      ...record,
      name:
        typeof record.name === 'string' && record.name.trim()
          ? record.name
          : (fallbackName ?? '菜单配置'),
      type: 'permission-menu',
    },
    menus: normalizePermissionMenus(record.menus),
    menuRoleGrants: Array.isArray(record.menuRoleGrants) ? record.menuRoleGrants : [],
  };
}

function createMenuFileDocument(
  baseDocument: MenuFileDocument | undefined,
  fallbackName: string | undefined,
  menus: PermissionMenuItem[],
  menuRoleGrants: PermissionMenuRoleGrant[],
): MenuFileDocument {
  return {
    ...(baseDocument ?? {}),
    id:
      typeof baseDocument?.id === 'string' && baseDocument.id.trim()
        ? baseDocument.id
        : (Date.now() >>> 0).toString(16).padStart(8, '0'),
    name:
      typeof baseDocument?.name === 'string' && baseDocument.name.trim()
        ? baseDocument.name
        : (fallbackName ?? '菜单配置'),
    type: 'permission-menu',
    menus,
    menuRoleGrants,
  };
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
        children: result.items,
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

function replaceMenuItem(
  items: PermissionMenuItem[],
  previousId: string,
  itemToSave: PermissionMenuItem,
  parentId: string | null,
) {
  const result = removeMenuItem(items, previousId);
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
  const route = parentId ? `/new/menu-${suffix}` : `/new-${suffix}`;

  return {
    id: suffix,
    parentId,
    name: '',
    order,
    status: 'enabled',
    route,
    component: '',
    permission: '',
    icon: 'icon-menu',
    visible: true,
    cache: true,
    external: false,
    externalUrl: '',
    openMode: 'internal',
    remark: '',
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

function getBackendApplicationId(backendAccess: BackendAccess): string | undefined {
  return backendAccess.applicationId?.trim() || undefined;
}

function getBackendTopUnit(backendAccess: BackendAccess): string | undefined {
  return backendAccess.topUnit?.trim() || undefined;
}

function buildBackendRolePowerDeleteOptions(backendAccess: BackendAccess): BackendRequestOptions {
  const topUnit = getBackendTopUnit(backendAccess);
  return topUnit ? { method: 'DELETE', query: { topUnit } } : { method: 'DELETE' };
}

function getBackendErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : String(error);
}

function getBackendErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') {
    return undefined;
  }
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' && Number.isFinite(status) ? status : undefined;
}

function isMissingBackendResourceError(error: unknown): boolean {
  const status = getBackendErrorStatus(error);
  if (status === 404) {
    return true;
  }
  const message = getBackendErrorMessage(error).toLowerCase();
  return (
    message.includes('404') ||
    message.includes('not found') ||
    message.includes('不存在') ||
    message.includes('object_not_found') ||
    message.includes('gettopunit') ||
    message.includes('nullpointer')
  );
}

function isDuplicateBackendResourceError(error: unknown): boolean {
  const message = getBackendErrorMessage(error).toLowerCase();
  return message.includes('duplicate') || message.includes('already') || message.includes('已存在');
}

function assertKnownBackendRoleCodes(
  manageableRoleCodes: Set<string>,
  selectedRoleCodes: string[],
): void {
  const unknownRoleCodes = [
    ...new Set(
      selectedRoleCodes
        .map((roleCode) => roleCode.trim())
        .filter((roleCode) => roleCode && !manageableRoleCodes.has(roleCode)),
    ),
  ];
  if (unknownRoleCodes.length > 0) {
    throw new Error(`菜单授权包含不存在的角色编码：${unknownRoleCodes.join(', ')}`);
  }
}

async function requestBackend<T>(
  backendAccess: BackendAccess,
  path: string,
  options?: BackendRequestOptions,
): Promise<T> {
  const result = backendAccess.request<T>(path, options);
  if (!result) {
    throw new Error('当前环境不支持后台接口请求。');
  }
  return await result;
}

async function loadBackendPermissionMenus(
  backendAccess: BackendAccess,
  applicationId: string,
): Promise<PermissionMenuItem[]> {
  const cacheKey = applicationId.trim();
  const inflight = backendPermissionMenuInflight.get(cacheKey);
  if (inflight) {
    return cloneMenuTree(await inflight);
  }

  const requestPromise = requestBackend<unknown>(
    backendAccess,
    `/app/module/list/${encodeURIComponent(applicationId)}`,
    {
      query: { onlyMenu: true },
    },
  ).then((content) => moduleInfosToPermissionMenus(content, applicationId));
  backendPermissionMenuInflight.set(cacheKey, requestPromise);

  try {
    return cloneMenuTree(await requestPromise);
  } finally {
    if (backendPermissionMenuInflight.get(cacheKey) === requestPromise) {
      backendPermissionMenuInflight.delete(cacheKey);
    }
  }
}

function buildBackendModuleBody(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
): Record<string, unknown> {
  const pageCode = item.component.trim();
  return {
    moduleId: item.id,
    applicationId,
    preModuleId: item.parentId ?? applicationId,
    moduleName: item.name,
    moduleType: 'O',
    orderInd: item.order,
    iconUri: item.icon,
    isInToolbar: item.visible ? 'T' : 'F',
    ...(pageCode ? { pageCode } : {}),
    ...(backendAccess.topUnit ? { topUnit: backendAccess.topUnit } : {}),
  };
}

async function createBackendMenuModule(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
): Promise<PermissionMenuItem> {
  const response = await requestBackend<unknown>(backendAccess, '/app/module', {
    method: 'POST',
    body: buildBackendModuleBody(backendAccess, applicationId, item),
  });
  if (!isMenuRecord(response)) {
    return item;
  }
  const moduleId = readBackendString(response, ['moduleId', 'id'], item.id);
  return {
    ...item,
    id: moduleId,
    parentId:
      readBackendString(response, ['preModuleId', 'parentId']) === applicationId
        ? null
        : item.parentId,
  };
}

async function updateBackendMenuModule(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
): Promise<void> {
  await requestBackend<unknown>(backendAccess, '/app/module', {
    method: 'PUT',
    body: buildBackendModuleBody(backendAccess, applicationId, item),
  });
}

function buildHiddenMenuPermissionApiBody(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
  existingDraft?: unknown,
): Record<string, unknown> {
  const existingRecord = isMenuRecord(existingDraft) ? existingDraft : {};
  const optApiId = getMenuPermissionApiId(item.id);
  const pageCode = item.component.trim();
  const now = new Date().toISOString();
  return {
    ...existingRecord,
    optApiId,
    optName: `${item.name}菜单权限`,
    applicationId,
    moduleId: item.id,
    routeUrl: buildHiddenMenuPermissionRouteUrl(item.id, pageCode),
    taskType: 'G',
    logLevel: 3,
    asyncRun: false,
    apiTag: 'menu-permission',
    optDesc: '菜单可见范围权限占位接口',
    dataOptDescJson: {
      kind: 'menu-permission',
      moduleId: item.id,
      menuName: item.name,
    },
    schemaProps: {
      menuPermission: true,
      moduleId: item.id,
    },
    extProps: {
      hidden: true,
      source: 'permission-menu',
      moduleId: item.id,
      params: [],
    },
    ...(backendAccess.topUnit ? { topUnit: backendAccess.topUnit } : {}),
    ...(backendAccess.userCode ? { creator: backendAccess.userCode } : {}),
    ...(backendAccess.userCode ? { lastUpdator: backendAccess.userCode } : {}),
    createTime: readBackendString(existingRecord, ['createTime']) || now,
    lastUpdateTime: now,
  };
}

async function findHiddenMenuPermissionApiDraft(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<unknown | undefined> {
  const content = await requestBackend<unknown>(
    backendAccess,
    `/dde/info/draft/module/${encodeURIComponent(moduleId)}`,
  );
  return normalizeHiddenMenuPermissionApiDrafts(content, moduleId)[0];
}

async function hasHiddenMenuPermissionApiDraft(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<boolean> {
  try {
    return Boolean(await findHiddenMenuPermissionApiDraft(backendAccess, moduleId));
  } catch (error) {
    if (isMissingBackendResourceError(error)) {
      return false;
    }
    throw error;
  }
}

async function publishHiddenMenuPermissionApi(
  backendAccess: BackendAccess,
  optApiId: string,
): Promise<void> {
  await requestBackend<unknown>(
    backendAccess,
    `/dde/info/publish/${encodeURIComponent(optApiId)}`,
    { method: 'POST' },
  );
}

function isHiddenMenuPermissionApiDraftSaved(
  savedDraft: unknown,
  moduleId: string,
  body: Record<string, unknown>,
): boolean {
  if (!isMenuRecord(savedDraft)) {
    return false;
  }
  const expectedOptApiId = typeof body.optApiId === 'string' ? body.optApiId : '';
  const expectedOptName = typeof body.optName === 'string' ? body.optName : '';
  const expectedRouteUrl = typeof body.routeUrl === 'string' ? body.routeUrl : '';
  return (
    readBackendString(savedDraft, ['optApiId', 'id']) === expectedOptApiId &&
    readBackendString(savedDraft, ['moduleId']) === moduleId &&
    readBackendString(savedDraft, ['optName', 'name']) === expectedOptName &&
    readBackendString(savedDraft, ['routeUrl']) === expectedRouteUrl
  );
}

async function saveHiddenMenuPermissionApiDraft(
  backendAccess: BackendAccess,
  moduleId: string,
  method: 'POST' | 'PUT',
  body: Record<string, unknown>,
): Promise<void> {
  try {
    await requestBackend<unknown>(backendAccess, '/dde/info/draft', {
      method,
      body,
    });
  } catch (error) {
    if (isDuplicateBackendResourceError(error)) {
      throw error;
    }
    const savedDraft = await findHiddenMenuPermissionApiDraft(backendAccess, moduleId).catch(
      () => undefined,
    );
    if (isHiddenMenuPermissionApiDraftSaved(savedDraft, moduleId, body)) {
      return;
    }
    throw error;
  }
}

async function ensureHiddenMenuPermissionApi(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
): Promise<void> {
  await upsertHiddenMenuPermissionApi(backendAccess, applicationId, item, {
    createIfMissing: true,
  });
}

async function syncExistingHiddenMenuPermissionApi(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
): Promise<boolean> {
  return await upsertHiddenMenuPermissionApi(backendAccess, applicationId, item, {
    createIfMissing: false,
  });
}

async function upsertHiddenMenuPermissionApi(
  backendAccess: BackendAccess,
  applicationId: string,
  item: PermissionMenuItem,
  options: { createIfMissing: boolean },
): Promise<boolean> {
  const optApiId = getMenuPermissionApiId(item.id);
  const existingDraft = await findHiddenMenuPermissionApiDraft(backendAccess, item.id).catch(
    (error) => {
      if (isMissingBackendResourceError(error)) {
        return undefined;
      }
      throw error;
    },
  );

  if (existingDraft) {
    await saveHiddenMenuPermissionApiDraft(
      backendAccess,
      item.id,
      'PUT',
      buildHiddenMenuPermissionApiBody(backendAccess, applicationId, item, existingDraft),
    );
    await publishHiddenMenuPermissionApi(backendAccess, optApiId);
    return true;
  }

  if (!options.createIfMissing) {
    return false;
  }
  if (!getBackendTopUnit(backendAccess)) {
    throw new Error('当前环境缺少租户 topUnit，无法创建菜单隐藏权限接口。');
  }

  try {
    await saveHiddenMenuPermissionApiDraft(
      backendAccess,
      item.id,
      'POST',
      buildHiddenMenuPermissionApiBody(backendAccess, applicationId, item),
    );
  } catch (error) {
    if (!isDuplicateBackendResourceError(error)) {
      throw error;
    }
    await saveHiddenMenuPermissionApiDraft(
      backendAccess,
      item.id,
      'PUT',
      buildHiddenMenuPermissionApiBody(backendAccess, applicationId, item),
    );
  }
  await publishHiddenMenuPermissionApi(backendAccess, optApiId);
  return true;
}

async function recycleHiddenMenuPermissionApi(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<void> {
  if (!(await hasHiddenMenuPermissionApiDraft(backendAccess, moduleId))) {
    return;
  }
  const optApiId = getMenuPermissionApiId(moduleId);
  try {
    await requestBackend<unknown>(
      backendAccess,
      `/dde/info/recycle/${encodeURIComponent(optApiId)}`,
      { method: 'POST' },
    );
  } catch (error) {
    if (!isMissingBackendResourceError(error)) {
      throw error;
    }
  }
}

async function loadBackendPageDraftIdsByModule(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<string[]> {
  try {
    return normalizeBackendPageDraftIds(
      await requestBackend<unknown>(
        backendAccess,
        `/page/info/draft/module/${encodeURIComponent(moduleId)}`,
        {
          query: { pageNo: 1, pageSize: 500 },
        },
      ),
    );
  } catch (error) {
    if (isMissingBackendResourceError(error)) {
      return [];
    }
    throw error;
  }
}

async function loadBackendApiDraftIdsByModule(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<string[]> {
  try {
    return normalizeBackendApiDraftIds(
      await requestBackend<unknown>(
        backendAccess,
        `/dde/info/draft/module/${encodeURIComponent(moduleId)}`,
        {
          query: { pageNo: 1, pageSize: 500 },
        },
      ),
    );
  } catch (error) {
    if (isMissingBackendResourceError(error)) {
      return [];
    }
    throw error;
  }
}

async function recycleBackendApiDraft(
  backendAccess: BackendAccess,
  optApiId: string,
): Promise<void> {
  try {
    await requestBackend<unknown>(
      backendAccess,
      `/dde/info/recycle/${encodeURIComponent(optApiId)}`,
      { method: 'POST' },
    );
  } catch (error) {
    if (!isMissingBackendResourceError(error)) {
      throw error;
    }
  }
}

async function recycleBackendPageDraft(
  backendAccess: BackendAccess,
  pageId: string,
): Promise<void> {
  try {
    await requestBackend<unknown>(
      backendAccess,
      `/page/info/recycle/${encodeURIComponent(pageId)}`,
      { method: 'POST' },
    );
  } catch (error) {
    if (!isMissingBackendResourceError(error)) {
      throw error;
    }
  }
}

async function loadBackendRolePowers(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<BackendRolePower[]> {
  if (!(await hasHiddenMenuPermissionApiDraft(backendAccess, moduleId))) {
    return [];
  }
  const optApiId = getMenuPermissionApiId(moduleId);
  try {
    return normalizeBackendRolePowers(
      await requestBackend<unknown>(
        backendAccess,
        `/sys/power/rolePower/api/${encodeURIComponent(optApiId)}`,
      ),
    );
  } catch (error) {
    if (isMissingBackendResourceError(error)) {
      return [];
    }
    throw error;
  }
}

async function loadBackendRolePowersByApiId(
  backendAccess: BackendAccess,
  optApiId: string,
): Promise<BackendRolePower[]> {
  try {
    return normalizeBackendRolePowers(
      await requestBackend<unknown>(
        backendAccess,
        `/sys/power/rolePower/api/${encodeURIComponent(optApiId)}`,
      ),
    );
  } catch (error) {
    if (isMissingBackendResourceError(error)) {
      return [];
    }
    throw error;
  }
}

async function cleanupBackendRolePowersForApi(
  backendAccess: BackendAccess,
  optApiId: string,
): Promise<void> {
  const powers = await loadBackendRolePowersByApiId(backendAccess, optApiId);
  for (const power of powers) {
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/${encodeURIComponent(power.roleCode)}/${encodeURIComponent(optApiId)}`,
      buildBackendRolePowerDeleteOptions(backendAccess),
    );
  }
}

async function cleanupMenuPermissionRolePowers(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<void> {
  const optApiId = getMenuPermissionApiId(moduleId);
  const powers = await loadBackendRolePowers(backendAccess, moduleId);
  for (const power of powers) {
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/${encodeURIComponent(power.roleCode)}/${encodeURIComponent(optApiId)}`,
      buildBackendRolePowerDeleteOptions(backendAccess),
    );
  }
}

export async function recycleBackendMenuPhysicalResources(
  backendAccess: BackendAccess,
  removedItems: PermissionMenuItem[],
): Promise<BackendMenuRecycleResult> {
  const hiddenApiIds = new Set(removedItems.map((item) => getMenuPermissionApiId(item.id)));
  const pageIds = new Set<string>();
  const apiIds = new Set<string>();

  for (const item of removedItems) {
    for (const pageId of await loadBackendPageDraftIdsByModule(backendAccess, item.id)) {
      pageIds.add(pageId);
    }
    for (const optApiId of await loadBackendApiDraftIdsByModule(backendAccess, item.id)) {
      if (!hiddenApiIds.has(optApiId)) {
        apiIds.add(optApiId);
      }
    }
  }

  for (const optApiId of apiIds) {
    await cleanupBackendRolePowersForApi(backendAccess, optApiId);
    await recycleBackendApiDraft(backendAccess, optApiId);
  }
  for (const pageId of pageIds) {
    await recycleBackendPageDraft(backendAccess, pageId);
  }

  return {
    pageIds: [...pageIds],
    apiIds: [...apiIds],
  };
}

async function saveBackendMenuRoleGrants(
  backendAccess: BackendAccess,
  applicationId: string,
  selectedMenu: PermissionMenuItem,
  roles: PermissionRole[],
  selectedRoleIds: string[],
): Promise<string[]> {
  const topUnit = getBackendTopUnit(backendAccess);
  if (!topUnit) {
    throw new Error('当前环境缺少租户 topUnit，无法保存菜单权限。');
  }
  await ensureHiddenMenuPermissionApi(backendAccess, applicationId, selectedMenu);
  const optApiId = getMenuPermissionApiId(selectedMenu.id);
  const currentPowers = await loadBackendRolePowers(backendAccess, selectedMenu.id);
  const currentPowerByRole = new Map(currentPowers.map((power) => [power.roleCode, power]));
  const diff = calculateBackendMenuRoleGrantDiff(roles, selectedRoleIds, currentPowers);

  for (const roleCode of diff.deleteRoleCodes) {
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/${encodeURIComponent(roleCode)}/${encodeURIComponent(optApiId)}`,
      buildBackendRolePowerDeleteOptions(backendAccess),
    );
  }

  for (const roleCode of diff.addRoleCodes) {
    await requestBackend<unknown>(backendAccess, '/sys/power/rolePower', {
      method: 'POST',
      query: { topUnit },
      body: {
        roleCode,
        optApiId,
        optScopeCodes:
          currentPowerByRole.get(roleCode)?.optScopeCodes ?? MENU_PERMISSION_SCOPE_CODES,
      },
    });
  }

  return diff.savedRoleCodes;
}

async function loadBackendManageableRoleCodes(
  backendAccess: BackendAccess,
  applicationId: string,
  topUnit: string,
): Promise<Set<string>> {
  return new Set(
    (await loadBackendManageableRoles(backendAccess, applicationId, topUnit)).map(
      (role) => role.code,
    ),
  );
}

async function loadBackendManageableRoles(
  backendAccess: BackendAccess,
  applicationId: string,
  topUnit: string,
): Promise<PermissionRole[]> {
  const backendRoles = normalizeBackendRoles(
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/appRole/${encodeURIComponent(applicationId)}`,
      {
        query: { applicationId, topUnit },
      },
    ),
  );
  return mergeBackendPermissionRoles(backendRoles);
}

async function saveBackendMenuRoleCodeGrants(
  backendAccess: BackendAccess,
  applicationId: string,
  selectedMenu: PermissionMenuItem,
  manageableRoleCodes: Set<string>,
  selectedRoleCodes: string[],
): Promise<string[]> {
  const topUnit = getBackendTopUnit(backendAccess);
  if (!topUnit) {
    throw new Error('当前环境缺少租户 topUnit，无法保存菜单权限。');
  }
  await ensureHiddenMenuPermissionApi(backendAccess, applicationId, selectedMenu);
  const optApiId = getMenuPermissionApiId(selectedMenu.id);
  const currentPowers = await loadBackendRolePowers(backendAccess, selectedMenu.id);
  const currentPowerByRole = new Map(currentPowers.map((power) => [power.roleCode, power]));
  assertKnownBackendRoleCodes(manageableRoleCodes, selectedRoleCodes);
  const diff = calculateBackendMenuRoleCodeGrantDiff(
    manageableRoleCodes,
    selectedRoleCodes,
    currentPowers,
  );

  for (const roleCode of diff.deleteRoleCodes) {
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/${encodeURIComponent(roleCode)}/${encodeURIComponent(optApiId)}`,
      buildBackendRolePowerDeleteOptions(backendAccess),
    );
  }

  for (const roleCode of diff.addRoleCodes) {
    await requestBackend<unknown>(backendAccess, '/sys/power/rolePower', {
      method: 'POST',
      query: { topUnit },
      body: {
        roleCode,
        optApiId,
        optScopeCodes:
          currentPowerByRole.get(roleCode)?.optScopeCodes ?? MENU_PERMISSION_SCOPE_CODES,
      },
    });
  }

  return diff.savedRoleCodes;
}

export async function syncGeneratedPermissionMenus(
  backendAccess: BackendAccess,
  payload: PermissionGeneratedMenuSyncPayload,
  options?: PermissionGeneratedMenuSyncOptions,
): Promise<PermissionGeneratedMenuSyncResult> {
  if (!backendAccess.canRequest()) {
    throw new Error('当前环境不支持后台接口请求。');
  }
  const applicationId = getBackendApplicationId(backendAccess);
  if (!applicationId) {
    throw new Error('当前环境缺少应用 ID，无法同步后台菜单。');
  }
  if (payload.menus.length === 0) {
    throw new Error('缺少需要同步的菜单配置。');
  }

  const existingMenus = await loadBackendPermissionMenus(backendAccess, applicationId);
  const existingMenuIds = new Set(flattenPermissionMenus(existingMenus).map((item) => item.id));
  const normalizedMenus = normalizeMenuOrders(payload.menus);
  const items = flattenPermissionMenus(normalizedMenus);
  validateGeneratedMenuSyncItems(items, options);
  const grantByMenuId = new Map(payload.menuRoleGrants.map((grant) => [grant.menuId, grant]));
  const newItems = items.filter((item) => !existingMenuIds.has(item.id));
  const topUnit = getBackendTopUnit(backendAccess);

  if ((newItems.length > 0 || grantByMenuId.size > 0) && !topUnit) {
    throw new Error('当前环境缺少租户 topUnit，无法同步菜单隐藏权限接口。');
  }

  const syncedMenuIds: string[] = [];
  const createdMenuIds: string[] = [];
  const updatedMenuIds: string[] = [];
  const syncedItemByOriginalId = new Map<string, PermissionMenuItem>();
  const syncedIdByOriginalId = new Map<string, string>();

  for (const item of items) {
    const parentId = item.parentId
      ? (syncedIdByOriginalId.get(item.parentId) ?? item.parentId)
      : null;
    const itemToSync = { ...item, parentId };
    if (existingMenuIds.has(item.id)) {
      await updateBackendMenuModule(backendAccess, applicationId, itemToSync);
      await syncExistingHiddenMenuPermissionApi(backendAccess, applicationId, itemToSync);
      updatedMenuIds.push(item.id);
      syncedMenuIds.push(item.id);
      syncedItemByOriginalId.set(item.id, itemToSync);
      syncedIdByOriginalId.set(item.id, item.id);
      continue;
    }

    const createdItem = await createBackendMenuModule(backendAccess, applicationId, itemToSync);
    await ensureHiddenMenuPermissionApi(backendAccess, applicationId, createdItem);
    createdMenuIds.push(createdItem.id);
    syncedMenuIds.push(createdItem.id);
    existingMenuIds.add(createdItem.id);
    syncedItemByOriginalId.set(item.id, createdItem);
    syncedIdByOriginalId.set(item.id, createdItem.id);
  }

  const grantedMenuIds: string[] = [];
  if (grantByMenuId.size > 0 && topUnit) {
    const manageableRoleCodes = await loadBackendManageableRoleCodes(
      backendAccess,
      applicationId,
      topUnit,
    );
    for (const grant of payload.menuRoleGrants) {
      const selectedMenu = syncedItemByOriginalId.get(grant.menuId);
      if (!selectedMenu) {
        throw new Error(`菜单授权引用不存在：${grant.menuId}`);
      }
      await saveBackendMenuRoleCodeGrants(
        backendAccess,
        applicationId,
        selectedMenu,
        manageableRoleCodes,
        grant.roleCodes,
      );
      grantedMenuIds.push(selectedMenu.id);
    }
  }

  return {
    syncedMenuIds,
    createdMenuIds,
    updatedMenuIds,
    grantedMenuIds,
  };
}

export async function loadGeneratedPermissionMenuSyncContext(
  backendAccess: BackendAccess,
  options?: { pageOptions?: PageFileOption[] | undefined },
): Promise<PermissionGeneratedMenuSyncContext> {
  if (!backendAccess.canRequest()) {
    throw new Error('当前环境不支持后台接口请求。');
  }
  const applicationId = getBackendApplicationId(backendAccess);
  if (!applicationId) {
    throw new Error('当前环境缺少应用 ID，无法读取后台菜单上下文。');
  }
  const topUnit = getBackendTopUnit(backendAccess);
  const menus = await loadBackendPermissionMenus(backendAccess, applicationId);
  const roles = topUnit
    ? await loadBackendManageableRoles(backendAccess, applicationId, topUnit)
    : [];
  return {
    applicationId,
    ...(topUnit ? { topUnit } : {}),
    menus,
    roles,
    ...(options?.pageOptions ? { pageOptions: options.pageOptions } : {}),
  };
}

function collectMenuSubtreeItems(item: PermissionMenuItem): PermissionMenuItem[] {
  return [item, ...(item.children ?? []).flatMap((child) => collectMenuSubtreeItems(child))];
}

async function persistBackendMenuOrderChanges(
  backendAccess: BackendAccess,
  applicationId: string,
  previousMenus: PermissionMenuItem[],
  nextMenus: PermissionMenuItem[],
): Promise<void> {
  const previousById = new Map(
    flattenPermissionMenus(previousMenus).map((item) => [item.id, item]),
  );
  for (const nextItem of flattenPermissionMenus(nextMenus)) {
    const previousItem = previousById.get(nextItem.id);
    if (
      previousItem &&
      previousItem.parentId === nextItem.parentId &&
      previousItem.order === nextItem.order
    ) {
      continue;
    }
    await updateBackendMenuModule(backendAccess, applicationId, nextItem);
  }
}

function filterMenuTree(items: PermissionMenuItem[], keyword: string): PermissionMenuItem[] {
  const normalizedKeyword = keyword.trim().toLowerCase();

  return items.flatMap((item) => {
    const children = item.children ? filterMenuTree(item.children, keyword) : [];
    const matchesKeyword =
      normalizedKeyword.length === 0 ||
      item.name.toLowerCase().includes(normalizedKeyword) ||
      item.route.toLowerCase().includes(normalizedKeyword) ||
      item.component.toLowerCase().includes(normalizedKeyword) ||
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

function getMenuFileName(component: string): string {
  const normalizedComponent = component.trim();
  if (!normalizedComponent) {
    return '-';
  }
  const segments = normalizedComponent.split(/[\\/]/).filter(Boolean);
  return segments.at(-1) ?? normalizedComponent;
}

function readStringProperty(value: unknown, key: string): string {
  if (!value || typeof value !== 'object') {
    return '';
  }
  const record = value as Record<string, unknown>;
  return typeof record[key] === 'string' ? record[key] : '';
}

export function buildPageFileOptions(rawOptions: unknown[]): PageFileOption[] {
  return rawOptions
    .map((option) => {
      const label = readStringProperty(option, 'label') || readStringProperty(option, 'fileName');
      const filePath = readStringProperty(option, 'filePath');
      const rawValue = readStringProperty(option, 'rawValue');
      const path = readStringProperty(option, 'path');
      const value = rawValue || filePath || path || label;
      if (!label || !value) {
        return null;
      }
      return {
        label,
        value,
        filePath: filePath || path || rawValue || value,
        searchText: [label, filePath, rawValue, path].filter(Boolean).join(' ').toLowerCase(),
      };
    })
    .filter((option): option is PageFileOption => Boolean(option));
}

export function queryPermissionPageFileOptions(
  filesystem: Pick<PluginFileSystemService, 'queryFileOptions'> | undefined,
): PluginFileOption[] | undefined {
  const queryFileOptions = filesystem?.queryFileOptions;
  if (!queryFileOptions) return undefined;
  return [...queryFileOptions('page'), ...queryFileOptions('react-page')];
}

export function collectPageFileOptionValues(rawOptions: unknown[]): string[] {
  const values = new Set<string>();
  for (const option of rawOptions) {
    for (const key of ['rawValue', 'filePath', 'path', 'label', 'fileName']) {
      const value = readStringProperty(option, key).trim();
      if (value) {
        values.add(value);
      }
    }
  }
  for (const option of buildPageFileOptions(rawOptions)) {
    values.add(option.value);
    values.add(option.filePath);
  }
  return [...values];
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
  const permission = typeof item.permission === 'string' ? item.permission : '';
  if (item.children?.length) {
    return Folder;
  }
  if (permission.includes(':role')) {
    return UserCog;
  }
  if (permission.includes(':org')) {
    return Users;
  }
  if (permission.includes(':user')) {
    return User;
  }
  return Menu;
}

export function MenuManagementView({
  context,
  fileId,
  fileName,
  refreshKey,
  focusMenuId,
  fallbackFocusMenuId,
}: MenuManagementViewProps) {
  const backendRequestRef = useRef(context.backend?.request);
  const notificationsRef = useRef(context.notifications);
  backendRequestRef.current = context.backend?.request;
  notificationsRef.current = context.notifications;
  const backendApplicationId = context.backend?.applicationId?.trim() || undefined;
  const backendTopUnit = context.backend?.topUnit?.trim() || undefined;
  const backendUserCode = context.backend?.userCode?.trim() || undefined;
  const backendCanRequest = Boolean(context.backend?.request);
  const backendAccess = useMemo<BackendAccess>(
    () => ({
      applicationId: backendApplicationId,
      topUnit: backendTopUnit,
      userCode: backendUserCode,
      canRequest: () => backendCanRequest,
      request: <T,>(path: string, options?: BackendRequestOptions) => {
        const request = backendRequestRef.current;
        return request?.<T>(path, options);
      },
    }),
    [backendApplicationId, backendCanRequest, backendTopUnit, backendUserCode],
  );
  const storageAccess = useMemo(
    () => getPluginStorageAccess(context),
    [context.filesystem, context.persistence],
  );
  const { roles: editableRoles, users } = usePermissionState(context);
  const [menus, setMenus] = useState<PermissionMenuItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set(BACKEND_MENU_EXPANDED_ROOTS));
  const [menuKeyword, setMenuKeyword] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTabKey>('basic');
  const [draft, setDraft] = useState<MenuFormValues>(() => menuToForm(DEFAULT_SELECTED_MENU));
  const [menuForm] = Form.useForm<MenuFormValues>();
  const [draggedMenuId, setDraggedMenuId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<MenuDropTarget | null>(null);
  const [pendingCreateId, setPendingCreateId] = useState<string | null>(null);
  const [pendingCreateName, setPendingCreateName] = useState('');
  const [menuRoleGrants, setMenuRoleGrants] = useState<PermissionMenuRoleGrant[]>([]);
  const [expandedRoleIds, setExpandedRoleIds] = useState(() => new Set<string>());
  const [menuFileDocument, setMenuFileDocument] = useState<MenuFileDocument | undefined>();
  const [menuDataSource, setMenuDataSource] = useState<MenuDataSource>('idle');
  const [menuListLoading, setMenuListLoading] = useState(false);
  const menuRefreshRequestKey = String(refreshKey ?? '');
  const [loadedMenuRefreshKey, setLoadedMenuRefreshKey] = useState<string | null>(null);
  const [backendRoles, setBackendRoles] = useState<PermissionRole[] | undefined>();
  const pendingCreateInputRef = useRef<InputRef>(null);
  const menuTableBodyRef = useRef<HTMLDivElement>(null);
  const lastAppliedFocusRequestRef = useRef('');

  const flattenedMenus = useMemo(() => flattenPermissionMenus(menus), [menus]);
  const selectedMenu = useMemo(
    () => findPermissionMenu(menus, selectedId) ?? flattenedMenus[0],
    [flattenedMenus, menus, selectedId],
  );
  const isPendingCreateSelected = Boolean(
    selectedMenu && pendingCreateId && selectedMenu.id === pendingCreateId,
  );
  const parentOptions = useMemo(
    () => buildParentOptions(menus, selectedMenu?.id),
    [menus, selectedMenu?.id],
  );
  const pageFileOptions = useMemo(() => {
    const rawOptions = queryPermissionPageFileOptions(storageAccess.filesystem);
    return buildPageFileOptions(rawOptions ?? []);
  }, [storageAccess]);
  const pageFileOptionMap = useMemo(
    () => new Map(pageFileOptions.map((option) => [option.value, option])),
    [pageFileOptions],
  );
  const componentFileOptions = useMemo(() => {
    if (!draft.component || pageFileOptionMap.has(draft.component)) {
      return pageFileOptions;
    }
    return [
      {
        label: getMenuFileName(draft.component),
        value: draft.component,
        filePath: draft.component,
        searchText: draft.component.toLowerCase(),
        disabled: true,
      },
      ...pageFileOptions,
    ];
  }, [draft.component, pageFileOptionMap, pageFileOptions]);
  const selectedParentName = useMemo(() => {
    if (!selectedMenu?.parentId) {
      return '根菜单';
    }
    return findPermissionMenu(menus, selectedMenu.parentId)?.name ?? '根菜单';
  }, [menus, selectedMenu]);
  const permissionRoles = useMemo(
    () => (backendRoles ? mergeBackendPermissionRoles(backendRoles) : editableRoles),
    [backendRoles, editableRoles],
  );
  const filteredTree = useMemo(() => filterMenuTree(menus, menuKeyword), [menuKeyword, menus]);
  const visibleRows = useMemo(
    () => flattenVisibleRows(filteredTree, expandedIds),
    [expandedIds, filteredTree],
  );

  useEffect(() => {
    if (loadedMenuRefreshKey !== menuRefreshRequestKey) return;
    const requestedId = resolveRequestedMenuFocusId(menus, focusMenuId, fallbackFocusMenuId);
    if (!requestedId) return;
    const requestKey = `${menuRefreshRequestKey}:${focusMenuId ?? ''}:${fallbackFocusMenuId ?? ''}`;
    if (lastAppliedFocusRequestRef.current === requestKey) return;
    lastAppliedFocusRequestRef.current = requestKey;
    setMenuKeyword('');
    setSelectedId(requestedId);
    const ancestors = new Set<string>();
    let current = findPermissionMenu(menus, requestedId);
    while (current?.parentId) {
      ancestors.add(current.parentId);
      current = findPermissionMenu(menus, current.parentId);
    }
    setExpandedIds((previous) => new Set([...previous, ...ancestors]));
    window.requestAnimationFrame(() => {
      const row = Array.from(
        menuTableBodyRef.current?.querySelectorAll<HTMLElement>('[data-menu-id]') ?? [],
      ).find((candidate) => candidate.dataset.menuId === requestedId);
      row?.scrollIntoView?.({ block: 'nearest' });
    });
  }, [fallbackFocusMenuId, focusMenuId, loadedMenuRefreshKey, menuRefreshRequestKey, menus]);
  const selectedMenuRoleIds = useMemo(() => {
    if (!selectedMenu) {
      return [];
    }
    return menuRoleGrants.find((grant) => grant.menuId === selectedMenu.id)?.roleIds ?? [];
  }, [menuRoleGrants, selectedMenu]);

  useEffect(() => {
    if (!selectedMenu) {
      return;
    }
    setDraft(menuToForm(selectedMenu));
  }, [selectedMenu]);

  useEffect(() => {
    if (!selectedMenu || isPendingCreateSelected) {
      return;
    }
    menuForm.setFieldsValue(draft);
  }, [draft, isPendingCreateSelected, menuForm, selectedMenu]);

  useEffect(() => {
    if (pendingCreateId && !findPermissionMenu(menus, pendingCreateId)) {
      setPendingCreateId(null);
      setPendingCreateName('');
    }
  }, [menus, pendingCreateId]);

  const notifySuccess = useCallback((message: string) => {
    const notifications = notificationsRef.current;
    if (notifications?.success) {
      notifications.success(message);
      return;
    }
    void antdMessage.success(message);
  }, []);

  const notifyWarning = useCallback((message: string) => {
    const notifications = notificationsRef.current;
    if (notifications?.warning) {
      notifications.warning(message);
      return;
    }
    void antdMessage.warning(message);
  }, []);

  const focusPendingCreateInput = useCallback(() => {
    window.setTimeout(() => {
      pendingCreateInputRef.current?.focus();
    }, 0);
  }, []);

  useEffect(() => {
    if (!backendCanRequest) {
      setMenuListLoading(false);
      return;
    }
    if (!backendApplicationId) {
      setMenuDataSource('backend');
      setMenuListLoading(false);
      setMenus([]);
      setMenuRoleGrants([]);
      setSelectedId('');
      setExpandedIds(new Set());
      setMenuFileDocument(undefined);
      notifyWarning('当前环境缺少应用 ID，无法加载后台菜单。');
      return;
    }

    let disposed = false;
    setMenuDataSource('backend');
    setMenuListLoading(true);
    setLoadedMenuRefreshKey(null);
    setMenus([]);
    setMenuRoleGrants([]);
    setSelectedId('');
    setExpandedIds(new Set());
    setMenuFileDocument(undefined);
    void loadBackendPermissionMenus(backendAccess, backendApplicationId)
      .then((nextMenus) => {
        if (disposed) {
          return;
        }
        const flattened = flattenPermissionMenus(nextMenus);
        setMenuFileDocument(undefined);
        setMenus(nextMenus);
        setMenuRoleGrants([]);
        setSelectedId(flattened[0]?.id ?? '');
        setExpandedIds(new Set(flattened.map((item) => item.id)));
        setMenuListLoading(false);
        setLoadedMenuRefreshKey(menuRefreshRequestKey);
      })
      .catch((error) => {
        if (!disposed) {
          setMenuListLoading(false);
          setMenus([]);
          setMenuRoleGrants([]);
          setSelectedId('');
          setExpandedIds(new Set());
          setLoadedMenuRefreshKey(null);
          notifyWarning(
            error instanceof Error && error.message
              ? `加载后台菜单失败：${error.message}`
              : '加载后台菜单失败。',
          );
        }
      });
    return () => {
      disposed = true;
    };
  }, [
    backendAccess,
    backendApplicationId,
    backendCanRequest,
    menuRefreshRequestKey,
    notifyWarning,
  ]);

  useEffect(() => {
    if (backendCanRequest) {
      return;
    }
    setMenuDataSource('backend');
    setMenuListLoading(false);
    setBackendRoles(undefined);
    setMenus([]);
    setMenuRoleGrants([]);
    setSelectedId('');
    setExpandedIds(new Set());
    setMenuFileDocument(undefined);
    notifyWarning('当前环境不支持后台接口请求，无法加载菜单配置。');
  }, [backendCanRequest, notifyWarning]);

  useEffect(() => {
    if (!backendCanRequest || !backendApplicationId) {
      setBackendRoles(undefined);
      return;
    }
    if (!backendTopUnit) {
      setBackendRoles([]);
      notifyWarning('当前环境缺少租户 topUnit，无法加载后台角色。');
      return;
    }

    let disposed = false;
    void requestBackend<unknown>(
      backendAccess,
      `/sys/power/appRole/${encodeURIComponent(backendApplicationId)}`,
      {
        query: {
          applicationId: backendApplicationId,
          topUnit: backendTopUnit,
        },
      },
    )
      .then((content) => {
        if (!disposed) {
          setBackendRoles(normalizeBackendRoles(content));
        }
      })
      .catch((error) => {
        if (!disposed) {
          setBackendRoles([]);
          notifyWarning(
            error instanceof Error && error.message
              ? `加载后台角色失败：${error.message}`
              : '加载后台角色失败。',
          );
        }
      });
    return () => {
      disposed = true;
    };
  }, [backendAccess, backendApplicationId, backendCanRequest, backendTopUnit, notifyWarning]);

  useEffect(() => {
    if (
      menuDataSource !== 'backend' ||
      !backendCanRequest ||
      !selectedMenu ||
      selectedMenu.id === pendingCreateId
    ) {
      return;
    }

    let disposed = false;
    void loadBackendRolePowers(backendAccess, selectedMenu.id)
      .then((powers) => {
        if (disposed) {
          return;
        }
        const roleIdByCode = new Map(permissionRoles.map((role) => [role.code, role.id]));
        const nextRoleIds = powers.flatMap((power) => {
          const roleId = roleIdByCode.get(power.roleCode);
          return roleId ? [roleId] : [];
        });
        setMenuRoleGrants((previous) =>
          upsertMenuRoleGrant(previous, selectedMenu.id, nextRoleIds),
        );
      })
      .catch((error) => {
        if (!disposed) {
          notifyWarning(
            error instanceof Error && error.message
              ? `加载菜单权限失败：${error.message}`
              : '加载菜单权限失败。',
          );
        }
      });
    return () => {
      disposed = true;
    };
  }, [
    backendAccess,
    backendCanRequest,
    menuDataSource,
    notifyWarning,
    pendingCreateId,
    permissionRoles,
    selectedMenu,
  ]);

  const updateDraft = useCallback((patch: Partial<MenuFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const persistMenuFile = useCallback(
    async (
      nextMenus: PermissionMenuItem[] = menus,
      nextMenuRoleGrants: PermissionMenuRoleGrant[] = menuRoleGrants,
    ) => {
      if (menuDataSource === 'backend') {
        return true;
      }
      if (!fileId) {
        return true;
      }
      const filesystem = storageAccess.filesystem;
      if (!filesystem?.writeFile) {
        notifyWarning('当前环境不支持保存菜单文件。');
        return false;
      }
      const nextDocument = createMenuFileDocument(
        menuFileDocument,
        fileName,
        nextMenus,
        nextMenuRoleGrants,
      );
      try {
        await filesystem.writeFile(fileId, nextDocument);
        setMenuFileDocument(nextDocument);
        return true;
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `保存菜单文件失败：${error.message}`
            : '保存菜单文件失败。',
        );
        return false;
      }
    },
    [
      fileId,
      fileName,
      menuFileDocument,
      menuDataSource,
      menuRoleGrants,
      menus,
      notifyWarning,
      storageAccess.filesystem,
    ],
  );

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

  const handleStartPendingCreate = useCallback(
    (parentId: string | null) => {
      if (pendingCreateId) {
        setSelectedId(pendingCreateId);
        setMenuKeyword('');
        setActiveDetailTab('basic');
        focusPendingCreateInput();
        notifyWarning('请先输入菜单名称并回车保存，或取消当前新增。');
        return;
      }

      const nextItem = createDraftMenuItem(parentId, getSiblingCount(menus, parentId) + 1);
      setPendingCreateId(nextItem.id);
      setPendingCreateName('');
      setMenuKeyword('');
      setMenus((previous) => insertMenuItem(previous, parentId, nextItem));
      if (parentId) {
        setExpandedIds((previous) => new Set(previous).add(parentId));
      }
      setSelectedId(nextItem.id);
      setDraft(menuToForm(nextItem));
      setActiveDetailTab('basic');
      focusPendingCreateInput();
    },
    [focusPendingCreateInput, menus, notifyWarning, pendingCreateId],
  );

  const handleCreateRoot = useCallback(() => {
    handleStartPendingCreate(null);
  }, [handleStartPendingCreate]);

  const handleCreateChild = useCallback(
    (item: PermissionMenuItem) => {
      handleStartPendingCreate(item.id);
    },
    [handleStartPendingCreate],
  );

  const handleCreateSibling = useCallback(
    (item: PermissionMenuItem) => {
      handleStartPendingCreate(item.parentId ?? null);
    },
    [handleStartPendingCreate],
  );

  const handleCommitPendingCreate = useCallback(async () => {
    if (!pendingCreateId) {
      return;
    }
    const pendingItem = findPermissionMenu(menus, pendingCreateId);
    if (!pendingItem) {
      setPendingCreateId(null);
      setPendingCreateName('');
      return;
    }

    const menuName = pendingCreateName.trim();
    if (!menuName) {
      notifyWarning('请输入菜单名称。');
      focusPendingCreateInput();
      return;
    }

    let nextItem: PermissionMenuItem = {
      ...pendingItem,
      name: menuName,
    };

    if (menuDataSource === 'backend') {
      if (!backendApplicationId) {
        notifyWarning('当前环境缺少应用 ID，无法新增后台菜单。');
        return;
      }
      try {
        nextItem = await createBackendMenuModule(backendAccess, backendApplicationId, nextItem);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `新增菜单失败：${error.message}`
            : '新增菜单失败。',
        );
        focusPendingCreateInput();
        return;
      }
      try {
        await ensureHiddenMenuPermissionApi(backendAccess, backendApplicationId, nextItem);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `菜单已新增，创建隐藏权限接口失败：${error.message}`
            : '菜单已新增，创建隐藏权限接口失败。',
        );
      }
    }

    const nextMenus = replaceMenuItem(menus, pendingCreateId, nextItem, nextItem.parentId);
    setMenus(nextMenus);
    setPendingCreateId(null);
    setPendingCreateName('');
    setSelectedId(nextItem.id);
    setDraft(menuToForm(nextItem));
    if (nextItem.parentId) {
      setExpandedIds((previous) => new Set(previous).add(nextItem.parentId ?? ''));
    }
    await persistMenuFile(nextMenus, menuRoleGrants);
    notifySuccess(`已新增「${nextItem.name}」。`);
  }, [
    backendAccess,
    backendApplicationId,
    focusPendingCreateInput,
    menuDataSource,
    menuRoleGrants,
    menus,
    notifySuccess,
    notifyWarning,
    pendingCreateId,
    pendingCreateName,
    persistMenuFile,
  ]);

  const handleCancelPendingCreate = useCallback(() => {
    if (!pendingCreateId) {
      return;
    }
    const result = removeMenuItem(menus, pendingCreateId);
    const nextFirstItem = flattenPermissionMenus(result.items)[0];
    setMenus(result.items);
    setPendingCreateId(null);
    setPendingCreateName('');
    setSelectedId((previous) =>
      previous === pendingCreateId ? (nextFirstItem?.id ?? '') : previous,
    );
    setDraft(nextFirstItem ? menuToForm(nextFirstItem) : menuToForm(DEFAULT_SELECTED_MENU));
  }, [menus, pendingCreateId]);

  const handleDelete = useCallback(
    async (item: PermissionMenuItem) => {
      const result = removeMenuItem(menus, item.id);
      const nextFirstItem = flattenPermissionMenus(result.items)[0];
      const removedItems = collectMenuSubtreeItems(item);
      const removedIds = new Set(removedItems.map((removedItem) => removedItem.id));
      const nextMenuRoleGrants = menuRoleGrants.filter((grant) => !removedIds.has(grant.menuId));

      if (menuDataSource === 'backend') {
        try {
          for (const removedItem of removedItems) {
            await cleanupMenuPermissionRolePowers(backendAccess, removedItem.id);
          }
          await recycleBackendMenuPhysicalResources(backendAccess, removedItems);
          for (const removedItem of removedItems) {
            await recycleHiddenMenuPermissionApi(backendAccess, removedItem.id);
          }
          for (const removedItem of [...removedItems].reverse()) {
            await requestBackend<unknown>(
              backendAccess,
              `/app/module/${encodeURIComponent(removedItem.id)}`,
              { method: 'DELETE' },
            );
          }
        } catch (error) {
          notifyWarning(
            error instanceof Error && error.message
              ? `删除菜单失败：${error.message}`
              : '删除菜单失败。',
          );
          return;
        }
      }

      if (
        selectedId === item.id ||
        (result.removed && containsMenuItem(result.removed, selectedId))
      ) {
        setSelectedId(nextFirstItem?.id ?? '');
      }
      setMenus(result.items);
      setMenuRoleGrants(nextMenuRoleGrants);
      void persistMenuFile(result.items, nextMenuRoleGrants);
      notifySuccess(`已删除「${item.name}」。`);
    },
    [
      backendAccess,
      menuDataSource,
      menuRoleGrants,
      menus,
      notifySuccess,
      notifyWarning,
      persistMenuFile,
      selectedId,
    ],
  );

  const handleDropMove = useCallback(
    async (target: MenuDropTarget) => {
      if (pendingCreateId) {
        notifyWarning('请先完成或取消当前新增菜单，再调整菜单顺序。');
        setDraggedMenuId(null);
        setDropTarget(null);
        return;
      }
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

      if (menuDataSource === 'backend') {
        if (!backendApplicationId) {
          notifyWarning('当前环境缺少应用 ID，无法移动后台菜单。');
          setDraggedMenuId(null);
          setDropTarget(null);
          return;
        }
        try {
          await persistBackendMenuOrderChanges(
            backendAccess,
            backendApplicationId,
            menus,
            result.items,
          );
        } catch (error) {
          notifyWarning(
            error instanceof Error && error.message
              ? `移动菜单失败：${error.message}`
              : '移动菜单失败。',
          );
          setDraggedMenuId(null);
          setDropTarget(null);
          return;
        }
      }

      setMenus(result.items);
      void persistMenuFile(result.items, menuRoleGrants);
      const movedItem = findPermissionMenu(result.items, draggedMenuId);
      if (movedItem?.parentId) {
        setExpandedIds((previous) => new Set(previous).add(movedItem.parentId ?? ''));
      }
      setDraggedMenuId(null);
      setDropTarget(null);
      notifySuccess('已移动菜单位置。');
    },
    [
      draggedMenuId,
      backendAccess,
      backendApplicationId,
      menuRoleGrants,
      menuDataSource,
      menus,
      notifySuccess,
      notifyWarning,
      pendingCreateId,
      persistMenuFile,
      visibleRows,
    ],
  );

  const handleSaveDraft = useCallback(async (): Promise<boolean> => {
    if (!selectedMenu) {
      return false;
    }
    if (selectedMenu.id === pendingCreateId) {
      await handleCommitPendingCreate();
      return true;
    }
    if (!draft.name.trim()) {
      notifyWarning('请输入菜单名称。');
      return false;
    }

    const nextItem = itemFromDraft(selectedMenu, draft);
    const nextMenus = saveMenuItem(menus, nextItem, nextItem.parentId);
    if (menuDataSource === 'backend') {
      if (!backendApplicationId) {
        notifyWarning('当前环境缺少应用 ID，无法保存后台菜单。');
        return false;
      }
      try {
        await updateBackendMenuModule(backendAccess, backendApplicationId, nextItem);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `保存菜单失败：${error.message}`
            : '保存菜单失败。',
        );
        return false;
      }
      try {
        await syncExistingHiddenMenuPermissionApi(backendAccess, backendApplicationId, nextItem);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `菜单已保存，更新隐藏权限接口失败：${error.message}`
            : '菜单已保存，更新隐藏权限接口失败。',
        );
      }
    }

    setMenus(nextMenus);
    setSelectedId(nextItem.id);
    if (nextItem.parentId) {
      setExpandedIds((previous) => new Set(previous).add(nextItem.parentId ?? ''));
    }
    await persistMenuFile(nextMenus, menuRoleGrants);
    notifySuccess(`已保存「${nextItem.name}」配置。`);
    return true;
  }, [
    backendAccess,
    backendApplicationId,
    draft,
    menuDataSource,
    menuRoleGrants,
    menus,
    notifySuccess,
    notifyWarning,
    pendingCreateId,
    persistMenuFile,
    handleCommitPendingCreate,
    selectedMenu,
  ]);

  const handleResetDraft = useCallback(() => {
    if (!selectedMenu) {
      return;
    }
    setDraft(menuToForm(selectedMenu));
  }, [selectedMenu]);

  const handleToggleRoleGrant = useCallback(
    (role: PermissionRole) => {
      if (!selectedMenu) {
        return;
      }
      if (selectedMenu.id === pendingCreateId) {
        notifyWarning('请先输入菜单名称并回车保存，再设置菜单权限。');
        return;
      }

      setMenuRoleGrants((previous) => {
        const currentRoleIds =
          previous.find((grant) => grant.menuId === selectedMenu.id)?.roleIds ?? [];
        const roleIdSet = new Set(currentRoleIds);

        if (roleIdSet.has(role.id)) {
          roleIdSet.delete(role.id);
        } else {
          if (role.id === PUBLIC_ROLE_ID) {
            roleIdSet.delete(ANONYMOUS_ROLE_ID);
          }
          if (role.id === ANONYMOUS_ROLE_ID) {
            roleIdSet.delete(PUBLIC_ROLE_ID);
          }
          roleIdSet.add(role.id);
        }

        const nextRoleIds = permissionRoles
          .filter((item) => roleIdSet.has(item.id))
          .map((item) => item.id);
        return upsertMenuRoleGrant(previous, selectedMenu.id, nextRoleIds);
      });
    },
    [notifyWarning, pendingCreateId, permissionRoles, selectedMenu],
  );

  const handleToggleRoleExpanded = useCallback((roleId: string) => {
    setExpandedRoleIds((previous) => {
      const next = new Set(previous);
      if (next.has(roleId)) {
        next.delete(roleId);
      } else {
        next.add(roleId);
      }
      return next;
    });
  }, []);

  const handleSaveRoleGrants = useCallback(async () => {
    if (!selectedMenu) {
      return;
    }
    if (selectedMenu.id === pendingCreateId) {
      notifyWarning('请先输入菜单名称并回车保存，再设置菜单权限。');
      return;
    }
    if (menuDataSource === 'backend') {
      if (!backendApplicationId) {
        notifyWarning('当前环境缺少应用 ID，无法保存菜单权限。');
        return;
      }
      if (!backendTopUnit) {
        notifyWarning('当前环境缺少租户 topUnit，无法保存菜单权限。');
        return;
      }
      try {
        const savedRoleCodes = await saveBackendMenuRoleGrants(
          backendAccess,
          backendApplicationId,
          selectedMenu,
          permissionRoles,
          selectedMenuRoleIds,
        );
        const roleIdByCode = new Map(permissionRoles.map((role) => [role.code, role.id]));
        const savedRoleIds = savedRoleCodes.flatMap((roleCode) => {
          const roleId = roleIdByCode.get(roleCode);
          return roleId ? [roleId] : [];
        });
        setMenuRoleGrants((previous) =>
          upsertMenuRoleGrant(previous, selectedMenu.id, savedRoleIds),
        );
        notifySuccess(`已保存「${selectedMenu.name}」可见范围。`);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? `保存菜单权限失败：${error.message}`
            : '保存菜单权限失败。',
        );
      }
      return;
    }

    await persistMenuFile(menus, menuRoleGrants);
    notifySuccess(`已保存「${selectedMenu.name}」可见范围。`);
  }, [
    backendAccess,
    backendApplicationId,
    backendTopUnit,
    menuDataSource,
    menuRoleGrants,
    menus,
    notifySuccess,
    notifyWarning,
    permissionRoles,
    pendingCreateId,
    persistMenuFile,
    selectedMenu,
    selectedMenuRoleIds,
  ]);

  return (
    <section className="permission-page permission-menu-page">
      <ResizableSplitPane
        className="permission-menu-workspace"
        defaultLeftWidth={640}
        minLeftWidth={360}
        minRightWidth={500}
        resizerLabel="调整菜单列表宽度"
        left={
          <div className="permission-menu-list">
            <div className="permission-section-title">
              <span>菜单列表</span>
              <div className="permission-menu-list__tools">
                <Input
                  size="small"
                  allowClear
                  className="permission-menu-list__search"
                  placeholder="搜索菜单、路由或文件"
                  prefix={<Search size={13} />}
                  value={menuKeyword}
                  onChange={(event) => setMenuKeyword(event.target.value)}
                />
                <Tooltip title="新增菜单">
                  <Button
                    size="small"
                    className="permission-role-list__create permission-action--primary"
                    icon={<Plus size={14} />}
                    aria-label="新增菜单"
                    onClick={() => {
                      void handleCreateRoot();
                    }}
                  />
                </Tooltip>
              </div>
            </div>
            <div className="permission-menu-table">
              <div className="permission-menu-table__head">
                <span>菜单名称</span>
                <span>状态</span>
                <span>路由</span>
                <span>文件名</span>
                <span>操作</span>
              </div>
              <div ref={menuTableBodyRef} className="permission-menu-table__body">
                {menuListLoading ? (
                  <div className="permission-menu-table__empty">
                    <Spin size="small" />
                    <span>菜单加载中...</span>
                  </div>
                ) : visibleRows.length === 0 ? (
                  <div className="permission-menu-table__empty">
                    <span>{menuKeyword.trim() ? '未找到匹配菜单。' : '暂无菜单。'}</span>
                    <Tooltip title="新增根菜单">
                      <Button
                        size="small"
                        type="primary"
                        icon={<Plus size={13} />}
                        onClick={() => {
                          void handleCreateRoot();
                        }}
                      >
                        新增根菜单
                      </Button>
                    </Tooltip>
                  </div>
                ) : null}
                {visibleRows.map(({ item, depth }, rowIndex) => {
                  const row = { item, depth };
                  const Icon = getMenuIcon(item);
                  const isExpanded = expandedIds.has(item.id);
                  const hasChildren = Boolean(item.children?.length);
                  const isSelected = selectedMenu?.id === item.id;
                  const isPendingCreateRow = pendingCreateId === item.id;
                  const activeDropPosition =
                    !isPendingCreateRow && dropTarget?.targetId === item.id
                      ? dropTarget.position
                      : null;
                  const rowStyle =
                    activeDropPosition && dropTarget
                      ? ({
                          '--permission-drop-indent': `${dropTarget.depth * 18 + 10}px`,
                        } as CSSProperties)
                      : undefined;

                  return (
                    <div
                      key={`${item.id}-${rowIndex}`}
                      data-menu-id={item.id}
                      className={`permission-menu-table__row ${
                        isSelected ? 'permission-menu-table__row--selected' : ''
                      } ${
                        activeDropPosition
                          ? `permission-menu-table__row--drop-${activeDropPosition}`
                          : ''
                      } ${draggedMenuId === item.id ? 'permission-menu-table__row--dragging' : ''} ${
                        isPendingCreateRow ? 'permission-menu-table__row--pending-create' : ''
                      }`}
                      style={rowStyle}
                      draggable={!isPendingCreateRow}
                      onDragStart={(event) => {
                        if (isPendingCreateRow) {
                          event.preventDefault();
                          return;
                        }
                        if (pendingCreateId) {
                          event.preventDefault();
                          notifyWarning('请先完成或取消当前新增菜单，再调整菜单顺序。');
                          return;
                        }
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
                        if (!draggedMenuId || draggedMenuId === item.id || isPendingCreateRow) {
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
                        void handleDropMove(resolveMenuDropTarget(event, row));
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
                        <Tooltip
                          title={hasChildren ? (isExpanded ? '收起子菜单' : '展开子菜单') : ''}
                        >
                          <Button
                            size="small"
                            className="permission-menu-table__expand"
                            disabled={!hasChildren}
                            icon={
                              hasChildren ? (
                                isExpanded ? (
                                  <ChevronDown size={13} />
                                ) : (
                                  <ChevronRight size={13} />
                                )
                              ) : null
                            }
                            aria-label={
                              hasChildren ? (isExpanded ? '收起子菜单' : '展开子菜单') : '无子菜单'
                            }
                            onClick={(event) => {
                              event.stopPropagation();
                              handleToggleExpand(item.id);
                            }}
                          />
                        </Tooltip>
                        <Icon
                          size={15}
                          className={
                            item.children?.length
                              ? 'permission-menu-table__folder-icon'
                              : 'permission-menu-table__item-icon'
                          }
                        />
                        {isPendingCreateRow ? (
                          <Input
                            ref={pendingCreateInputRef}
                            size="small"
                            className="permission-menu-table__create-input"
                            value={pendingCreateName}
                            placeholder="输入菜单名称，回车保存"
                            onClick={(event) => event.stopPropagation()}
                            onChange={(event) => setPendingCreateName(event.target.value)}
                            onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                              if (event.key === 'Enter') {
                                event.preventDefault();
                                event.stopPropagation();
                                void handleCommitPendingCreate();
                                return;
                              }
                              if (event.key === 'Escape') {
                                event.preventDefault();
                                event.stopPropagation();
                                handleCancelPendingCreate();
                              }
                            }}
                          />
                        ) : (
                          <span className="permission-menu-table__text">{item.name}</span>
                        )}
                      </div>
                      <span>
                        {isPendingCreateRow ? (
                          <span className="permission-status permission-status--pending">
                            待保存
                          </span>
                        ) : (
                          <span className={`permission-status permission-status--${item.status}`}>
                            {STATUS_LABELS[item.status]}
                          </span>
                        )}
                      </span>
                      <span className="permission-menu-table__route">
                        {isPendingCreateRow ? '-' : item.route || '-'}
                      </span>
                      <span className="permission-menu-table__file" title={item.component || '-'}>
                        {isPendingCreateRow
                          ? '-'
                          : (pageFileOptionMap.get(item.component)?.label ??
                            getMenuFileName(item.component))}
                      </span>
                      <span className="permission-menu-table__row-actions">
                        {isPendingCreateRow ? (
                          <>
                            <Tooltip title="保存新增菜单">
                              <Button
                                size="small"
                                className="permission-action--primary"
                                icon={<Check size={13} />}
                                aria-label="保存新增菜单"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void handleCommitPendingCreate();
                                }}
                              />
                            </Tooltip>
                            <Tooltip title="取消新增">
                              <Button
                                size="small"
                                className="permission-action--danger"
                                icon={<X size={13} />}
                                aria-label="取消新增"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  handleCancelPendingCreate();
                                }}
                              />
                            </Tooltip>
                          </>
                        ) : (
                          <>
                            <Tooltip title="新增同级菜单">
                              <Button
                                size="small"
                                className="permission-action--primary"
                                icon={<Plus size={13} />}
                                aria-label="新增同级菜单"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void handleCreateSibling(item);
                                }}
                              />
                            </Tooltip>
                            <Tooltip title="新增子菜单">
                              <Button
                                size="small"
                                className="permission-action--primary"
                                icon={<CirclePlus size={13} />}
                                aria-label="新增子菜单"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  void handleCreateChild(item);
                                }}
                              />
                            </Tooltip>
                            <Tooltip title="删除">
                              <Popconfirm
                                title={`确认删除菜单“${item.name}”吗？`}
                                okText="删除"
                                cancelText="取消"
                                onConfirm={(event) => {
                                  event?.stopPropagation();
                                  return handleDelete(item);
                                }}
                                onPopupClick={(event) => event.stopPropagation()}
                              >
                                <Button
                                  size="small"
                                  className="permission-action--danger"
                                  icon={<Trash2 size={13} />}
                                  aria-label="删除"
                                  onClick={(event) => event.stopPropagation()}
                                />
                              </Popconfirm>
                            </Tooltip>
                          </>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        }
        right={
          <div className="permission-menu-detail">
            <div className="permission-menu-detail__summary">
              {selectedMenu ? (
                <div className="permission-menu-detail__summary-main">
                  <div className="permission-menu-detail__summary-title">
                    <span>{isPendingCreateSelected ? '新建菜单' : selectedMenu.name}</span>
                  </div>
                </div>
              ) : (
                <span className="permission-menu-detail__summary-empty">暂无选中菜单</span>
              )}
            </div>
            {isPendingCreateSelected ? (
              <div className="permission-menu-detail__empty">
                请在左侧菜单列表输入菜单名称，按 Enter 保存，或按 Esc 取消。
              </div>
            ) : (
              <Tabs
                activeKey={activeDetailTab}
                onChange={(key) => setActiveDetailTab(key as DetailTabKey)}
                tabBarExtraContent={
                  activeDetailTab === 'basic' && selectedMenu ? (
                    <div className="permission-role-tabs__actions">
                      <Tooltip title="保存">
                        <Button
                          size="small"
                          className="permission-action--primary"
                          icon={<Check size={14} />}
                          aria-label="保存"
                          onClick={() => {
                            void menuForm
                              .validateFields()
                              .then(handleSaveDraft)
                              .catch(() => undefined);
                          }}
                        />
                      </Tooltip>
                      <Tooltip title="重置">
                        <Button
                          size="small"
                          className="permission-action--danger"
                          icon={<RotateCcw size={14} />}
                          aria-label="重置"
                          onClick={handleResetDraft}
                        />
                      </Tooltip>
                    </div>
                  ) : null
                }
                items={[
                  {
                    key: 'basic',
                    label: '基础信息',
                    children: selectedMenu ? (
                      <Form<MenuFormValues>
                        form={menuForm}
                        className="permission-menu-form"
                        layout="vertical"
                        onValuesChange={(changedValues: Partial<MenuFormValues>) =>
                          updateDraft(changedValues)
                        }
                      >
                        <Form.Item
                          className="permission-menu-form__field"
                          label="上级菜单"
                          name="parentId"
                        >
                          <Select options={parentOptions} />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__switch"
                          label="是否显示"
                          name="visible"
                          valuePropName="checked"
                        >
                          <Switch />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="菜单名称"
                          name="name"
                          rules={[{ required: true, whitespace: true, message: '请输入菜单名称' }]}
                        >
                          <Input />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="路由地址"
                          name="route"
                        >
                          <Input />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="文件"
                          name="component"
                          normalize={(value) => value ?? ''}
                        >
                          <Select
                            showSearch
                            allowClear
                            options={componentFileOptions}
                            optionFilterProp="searchText"
                            placeholder="请选择页面文件"
                            notFoundContent="暂无可选页面文件"
                          />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="打开方式"
                          name="openMode"
                        >
                          <Select
                            options={[
                              { label: '内嵌打开', value: 'internal' },
                              { label: '新窗口打开', value: 'new-tab' },
                            ]}
                          />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="权限标识"
                          name="permission"
                        >
                          <Input />
                        </Form.Item>
                        <Form.Item className="permission-menu-form__field" label="图标" name="icon">
                          <Input
                            prefix={<List size={14} />}
                            suffix={<SquareArrowOutUpRight size={14} />}
                          />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field"
                          label="排序"
                          name="order"
                          normalize={(value) => Number(value ?? 1)}
                        >
                          <InputNumber min={1} />
                        </Form.Item>
                        <Form.Item
                          className="permission-menu-form__field permission-menu-form__field--wide"
                          label="备注"
                          name="remark"
                        >
                          <Input.TextArea rows={3} />
                        </Form.Item>
                      </Form>
                    ) : (
                      <div className="permission-menu-detail__empty">暂无菜单配置。</div>
                    ),
                  },
                  {
                    key: 'permission',
                    label: '权限设置',
                    children: (
                      <PermissionRoleSettings
                        selectedMenu={selectedMenu}
                        roles={permissionRoles}
                        users={users}
                        selectedRoleIds={selectedMenuRoleIds}
                        expandedRoleIds={expandedRoleIds}
                        showRoleUsers={menuDataSource !== 'backend'}
                        onToggleRole={handleToggleRoleGrant}
                        onToggleRoleExpanded={handleToggleRoleExpanded}
                        onSave={handleSaveRoleGrants}
                      />
                    ),
                  },
                ]}
              />
            )}
          </div>
        }
      />
    </section>
  );
}

function PermissionRoleSettings({
  selectedMenu,
  roles,
  users,
  selectedRoleIds,
  expandedRoleIds,
  showRoleUsers,
  onToggleRole,
  onToggleRoleExpanded,
  onSave,
}: PermissionRoleSettingsProps) {
  const [roleKeyword, setRoleKeyword] = useState('');
  const [roleUserPages, setRoleUserPages] = useState<Record<string, number>>({});

  if (!selectedMenu) {
    return <div className="permission-menu-detail__empty">暂无菜单配置。</div>;
  }

  const selectedRoleIdSet = new Set(selectedRoleIds);
  const selectedRoles = roles.filter((role) => selectedRoleIdSet.has(role.id));
  const selectedNormalRoles = selectedRoles.filter((role) => role.kind === 'normal');
  const publicSelected = selectedRoleIdSet.has(PUBLIC_ROLE_ID);
  const anonymousSelected = selectedRoleIdSet.has(ANONYMOUS_ROLE_ID);
  const visibleUserMap = new Map<string, PermissionUser>();
  const userCountLabel = showRoleUsers
    ? publicSelected || anonymousSelected
      ? '显式用户'
      : '去重用户'
    : '角色明细';
  const normalizedRoleKeyword = roleKeyword.trim().toLowerCase();
  const filteredRoles = roles.filter((role) =>
    roleMatchesKeyword(role, showRoleUsers ? users : [], normalizedRoleKeyword),
  );

  if (showRoleUsers) {
    for (const role of selectedNormalRoles) {
      for (const user of getRoleUsers(role, users)) {
        if (user.status === 'active') {
          visibleUserMap.set(user.id, user);
        }
      }
    }
  }

  const visibleUserCount = visibleUserMap.size;
  const specialNotice = showRoleUsers
    ? publicSelected
      ? '所有登录用户可见，普通角色作为显式授权保留。'
      : anonymousSelected
        ? '未登录访客可见，普通角色作为显式授权保留。'
        : selectedRoleIds.length > 0
          ? `${visibleUserCount} 名已启用用户可见。`
          : '尚未配置可见角色。'
    : selectedRoleIds.length > 0
      ? `已选择 ${selectedRoleIds.length} 个角色。`
      : '尚未配置可见角色。';

  return (
    <div className="permission-role-settings">
      <div className="permission-visibility-overview">
        <div className="permission-visibility-overview__item">
          <span>关联角色</span>
          <strong>{selectedRoleIds.length}</strong>
        </div>
        <div className="permission-visibility-overview__item">
          <span>{userCountLabel}</span>
          <strong>{showRoleUsers ? visibleUserCount : '-'}</strong>
        </div>
        <div className="permission-visibility-overview__notice">{specialNotice}</div>
        <Tooltip title="保存权限">
          <Button type="primary" onClick={onSave}>
            保存权限
          </Button>
        </Tooltip>
      </div>

      <div className="permission-role-toolbar">
        <Input
          allowClear
          prefix={<Search size={14} />}
          placeholder={showRoleUsers ? '搜索角色、用户、账号或机构' : '搜索角色名称或编码'}
          value={roleKeyword}
          onChange={(event) => setRoleKeyword(event.target.value)}
        />
        <span>
          共 {filteredRoles.length} 个角色
          {normalizedRoleKeyword ? ` / ${roles.length}` : ''}
        </span>
      </div>

      <div className="permission-role-grid">
        {filteredRoles.length === 0 ? (
          <div className="permission-role-empty">没有匹配的角色或用户。</div>
        ) : null}
        {filteredRoles.map((role) => {
          const checked = selectedRoleIdSet.has(role.id);
          const roleUsers = getRoleUsers(role, users);
          const activeUserCount = roleUsers.filter((user) => user.status === 'active').length;
          const isSpecialRole = role.kind !== 'normal';
          const canExpandUsers = showRoleUsers && !isSpecialRole;
          const expanded = canExpandUsers && expandedRoleIds.has(role.id);
          const totalUserPages = Math.max(1, Math.ceil(roleUsers.length / ROLE_USER_PAGE_SIZE));
          const currentUserPage = Math.min(roleUserPages[role.id] ?? 1, totalUserPages);
          const pagedRoleUsers = roleUsers.slice(
            (currentUserPage - 1) * ROLE_USER_PAGE_SIZE,
            currentUserPage * ROLE_USER_PAGE_SIZE,
          );
          const roleUserSummary =
            role.kind === 'public'
              ? '所有登录用户'
              : role.kind === 'anonymous'
                ? '未登录访客'
                : showRoleUsers
                  ? `${activeUserCount} 名启用用户`
                  : '后端角色';

          return (
            <div
              key={role.id}
              className={`permission-role-card ${
                checked ? 'permission-role-card--selected' : ''
              } ${isSpecialRole ? 'permission-role-card--special' : ''}`}
            >
              <div className="permission-role-card__head">
                <Checkbox checked={checked} onChange={() => onToggleRole(role)} />
                <div className="permission-role-card__title">
                  <span>{role.name}</span>
                  <em>{ROLE_KIND_LABELS[role.kind]}</em>
                </div>
                {canExpandUsers ? (
                  <Tooltip title={expanded ? '收起角色用户' : '展开角色用户'}>
                    <Button
                      size="small"
                      className="permission-role-card__expand"
                      icon={expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      aria-label={expanded ? '收起角色用户' : '展开角色用户'}
                      onClick={() => onToggleRoleExpanded(role.id)}
                    />
                  </Tooltip>
                ) : null}
              </div>
              <div className="permission-role-card__desc">{role.description}</div>
              <div className="permission-role-card__meta">
                <span>{roleUserSummary}</span>
                {checked ? <span>已关联</span> : <span>未关联</span>}
              </div>

              {expanded ? (
                isSpecialRole ? (
                  <div className="permission-role-card__special-note">
                    {role.kind === 'public'
                      ? '公共角色不展开具体用户，表示所有已登录账号均可看到该菜单。'
                      : '匿名角色不绑定具体用户，表示未登录访客也可看到该菜单。'}
                  </div>
                ) : (
                  <div className="permission-role-users">
                    {pagedRoleUsers.map((user) => (
                      <div key={user.id} className="permission-role-user">
                        <span className="permission-role-user__avatar">
                          {getUserInitials(user.name)}
                        </span>
                        <span className="permission-role-user__name">{user.name}</span>
                        <span className="permission-role-user__account">{user.account}</span>
                        <span className="permission-role-user__org">{user.org}</span>
                        <span
                          className={`permission-role-user__status permission-role-user__status--${user.status}`}
                        >
                          {user.status === 'active' ? '启用' : '停用'}
                        </span>
                      </div>
                    ))}
                    <div className="permission-role-users__pager">
                      <span>
                        第 {currentUserPage}/{totalUserPages} 页 · 共 {roleUsers.length} 人
                      </span>
                      <div>
                        <Tooltip title="上一页">
                          <Button
                            size="small"
                            disabled={currentUserPage <= 1}
                            onClick={() =>
                              setRoleUserPages((previous) => ({
                                ...previous,
                                [role.id]: currentUserPage - 1,
                              }))
                            }
                          >
                            上一页
                          </Button>
                        </Tooltip>
                        <Tooltip title="下一页">
                          <Button
                            size="small"
                            disabled={currentUserPage >= totalUserPages}
                            onClick={() =>
                              setRoleUserPages((previous) => ({
                                ...previous,
                                [role.id]: currentUserPage + 1,
                              }))
                            }
                          >
                            下一页
                          </Button>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                )
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
