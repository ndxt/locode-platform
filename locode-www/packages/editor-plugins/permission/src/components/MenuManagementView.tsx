import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText, usePermissionLocale } from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import {
  Button,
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
  getFileOptionRuntimeId,
  getPluginStorageAccess,
  projectWriteHeaders,
  type PluginBackendRequestOptions,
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
} from '../types';
import { findPermissionMenu, flattenPermissionMenus } from './permission-menu-tree-utils';
import { refreshPermissionMenus } from './permission-state';
import { ModuleDataScopePanel } from './datascope/ModuleDataScopePanel';
import { ResizableSplitPane } from '@shenbi/editor-ui';

const ROOT_PARENT_ID = '__root__';
const BACKEND_MENU_EXPANDED_ROOTS = ['system', 'log', 'monitor', 'resource'];
const backendPermissionMenuInflight = new Map<string, Promise<PermissionMenuItem[]>>();

type DetailTabKey = 'basic' | 'dataScope';
type MenuDropPosition = 'before' | 'after';
type MenuDataSource = 'backend' | 'idle';

interface MenuManagementViewProps {
  context: PluginContext;
  detailTab?: DetailTabKey | undefined;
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

export type BackendRequestOptions = PluginBackendRequestOptions;

export interface BackendAccess {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  captureProjectGeneration?: (() => string | undefined) | undefined;
  expectedGeneration?: string | undefined;
  assertCurrent?: (() => void) | undefined;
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
  disabled?: boolean;
  nodeId?: string | undefined;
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
  enabled: permissionText('enabled'),
  hidden: permissionText('hidden'),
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
    {
      get label() {
        return permissionText('noParentModule');
      },
      value: ROOT_PARENT_ID,
    },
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
    name: readBackendString(record, ['moduleName', 'name'], permissionText('unnamedModule')),
    moduleType: readBackendString(record, ['moduleType'], 'O'),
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
    name: readMenuStringProperty(value, 'name', permissionText('unnamedModule')),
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
    throw createDisplayError(() =>
      permissionText('visibleLeafRequiresPage', {
        name: missingPageItems.map((item) => item.name || item.id).join(', '),
      }),
    );
  }

  if (!options || options.pageComponentValues === undefined) {
    return;
  }
  const knownPageValues = new Set(
    [...options.pageComponentValues].map((value) => value.trim()).filter(Boolean),
  );
  const unknownPageItems = items.filter(
    (item) => item.component.trim() && !knownPageValues.has(item.component.trim()),
  );
  if (unknownPageItems.length > 0) {
    throw createDisplayError(() =>
      permissionText('boundPageMissing', {
        name: unknownPageItems
          .map((item) => `${item.name || item.id}(${item.component})`)
          .join(', '),
      }),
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
          : (fallbackName ?? permissionText('menuConfiguration')),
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
        : (fallbackName ?? permissionText('menuConfiguration')),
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
  return sortPermissionMenuTree(insertMenuItem(result.items, parentId, itemToSave));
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

export function setPermissionMenuSubtreeVisibility(
  item: PermissionMenuItem,
  visible: boolean,
): PermissionMenuItem {
  return {
    ...item,
    visible,
    status: visible ? 'enabled' : 'hidden',
    ...(item.children
      ? {
          children: item.children.map((child) =>
            setPermissionMenuSubtreeVisibility(child, visible),
          ),
        }
      : {}),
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

  return base.visible === visible
    ? nextItem
    : setPermissionMenuSubtreeVisibility(nextItem, visible);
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
    throw createDisplayError(() =>
      permissionText('unknownRoleCode', { code: unknownRoleCodes.join(', ') }),
    );
  }
}

function freezeBackendWriteAccess(backend: BackendAccess): BackendAccess {
  if (backend.expectedGeneration !== undefined) {
    backend.assertCurrent?.();
    return backend;
  }
  const expectedGeneration = projectWriteHeaders(backend.captureProjectGeneration?.())[
    'X-Project-Generation'
  ]!;
  const assertCurrent = () => {
    backend.assertCurrent?.();
    if (backend.captureProjectGeneration?.() !== expectedGeneration)
      throw createDisplayError(() => permissionText('projectWriteContextChanged'));
  };
  return {
    ...backend,
    expectedGeneration,
    assertCurrent,
    request: <T,>(path: string, options?: BackendRequestOptions) => {
      assertCurrent();
      return backend.request<T>(path, options)?.then((value) => {
        assertCurrent();
        return value;
      });
    },
  };
}

async function requestBackend<T>(
  backendAccess: BackendAccess,
  path: string,
  options?: BackendRequestOptions,
): Promise<T> {
  const write = options?.method && options.method !== 'GET';
  const access = write ? freezeBackendWriteAccess(backendAccess) : backendAccess;
  access.assertCurrent?.();
  const result = access.request<T>(
    path,
    write
      ? {
          ...options,
          headers: { ...options.headers, ...projectWriteHeaders(access.expectedGeneration) },
        }
      : options,
  );
  if (!result)
    throw createDisplayError(() =>
      permissionText('backendRequestsAreUnavailableInThisEnvironment'),
    );
  const value = await result;
  access.assertCurrent?.();
  return value;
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
    moduleType: item.moduleType ?? 'O',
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
  backendAccess = freezeBackendWriteAccess(backendAccess);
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
  backendAccess = freezeBackendWriteAccess(backendAccess);
  await requestBackend<unknown>(backendAccess, '/app/module', {
    method: 'PUT',
    body: buildBackendModuleBody(backendAccess, applicationId, item),
  });
}

async function loadBackendRolePowers(
  backendAccess: BackendAccess,
  moduleId: string,
): Promise<BackendRolePower[]> {
  return normalizeBackendRolePowers(
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/target/M/${encodeURIComponent(moduleId)}`,
    ),
  );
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
  backendAccess = freezeBackendWriteAccess(backendAccess);
  const topUnit = getBackendTopUnit(backendAccess);
  if (!topUnit) {
    throw createDisplayError(() =>
      permissionText('tenantTopUnitIsMissingCannotSaveMenuPermissions'),
    );
  }
  const optApiId = selectedMenu.id;
  const currentPowers = await loadBackendRolePowers(backendAccess, selectedMenu.id);
  assertKnownBackendRoleCodes(manageableRoleCodes, selectedRoleCodes);
  const diff = calculateBackendMenuRoleCodeGrantDiff(
    manageableRoleCodes,
    selectedRoleCodes,
    currentPowers,
  );

  for (const roleCode of diff.deleteRoleCodes) {
    await requestBackend<unknown>(
      backendAccess,
      `/sys/power/rolePower/${encodeURIComponent(roleCode)}/M/${encodeURIComponent(optApiId)}`,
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
        powerType: 'M',
        optScopeCodes: null,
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
    throw createDisplayError(() =>
      permissionText('backendRequestsAreUnavailableInThisEnvironment'),
    );
  }
  const applicationId = getBackendApplicationId(backendAccess);
  if (!applicationId) {
    throw createDisplayError(() =>
      permissionText('applicationIDIsMissingCannotSyncBusinessModules'),
    );
  }
  if (payload.menus.length === 0) {
    throw createDisplayError(() => permissionText('noMenuConfigurationToSynchronize'));
  }

  backendAccess = freezeBackendWriteAccess(backendAccess);
  const existingMenus = await loadBackendPermissionMenus(backendAccess, applicationId);
  const existingMenuIds = new Set(flattenPermissionMenus(existingMenus).map((item) => item.id));
  const normalizedMenus = normalizeMenuOrders(payload.menus);
  const items = flattenPermissionMenus(normalizedMenus);
  validateGeneratedMenuSyncItems(items, options);
  const grantByMenuId = new Map(payload.menuRoleGrants.map((grant) => [grant.menuId, grant]));
  const newItems = items.filter((item) => !existingMenuIds.has(item.id));
  const topUnit = getBackendTopUnit(backendAccess);

  if ((newItems.length > 0 || grantByMenuId.size > 0) && !topUnit) {
    throw createDisplayError(() =>
      permissionText('tenantTopUnitIsMissingCannotSyncHiddenMenuPermissionAPIs'),
    );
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
      updatedMenuIds.push(item.id);
      syncedMenuIds.push(item.id);
      syncedItemByOriginalId.set(item.id, itemToSync);
      syncedIdByOriginalId.set(item.id, item.id);
      continue;
    }

    const createdItem = await createBackendMenuModule(backendAccess, applicationId, itemToSync);
    createdMenuIds.push(createdItem.id);
    syncedMenuIds.push(createdItem.id);
    existingMenuIds.add(createdItem.id);
    syncedItemByOriginalId.set(item.id, createdItem);
    syncedIdByOriginalId.set(item.id, createdItem.id);
  }

  const grantedMenuIds: string[] = [];
  await refreshPermissionMenus(backendAccess);
  if (grantByMenuId.size > 0 && topUnit) {
    const manageableRoleCodes = await loadBackendManageableRoleCodes(
      backendAccess,
      applicationId,
      topUnit,
    );
    for (const grant of payload.menuRoleGrants) {
      const selectedMenu = syncedItemByOriginalId.get(grant.menuId);
      if (!selectedMenu) {
        throw createDisplayError(() =>
          permissionText('menuGrantReferenceMissing', { id: grant.menuId }),
        );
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
    throw createDisplayError(() =>
      permissionText('backendRequestsAreUnavailableInThisEnvironment'),
    );
  }
  const applicationId = getBackendApplicationId(backendAccess);
  if (!applicationId) {
    throw createDisplayError(() =>
      permissionText('applicationIDIsMissingCannotReadBusinessModuleContext'),
    );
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
  backendAccess = freezeBackendWriteAccess(backendAccess);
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
    .map((option): PageFileOption | null => {
      const label = readStringProperty(option, 'label') || readStringProperty(option, 'fileName');
      const filePath = readStringProperty(option, 'filePath');
      const rawValue = readStringProperty(option, 'rawValue');
      const path = readStringProperty(option, 'path');
      const value = getFileOptionRuntimeId({
        remoteId: readStringProperty(option, 'remoteId'),
        runtimeId: readStringProperty(option, 'runtimeId'),
        status: readStringProperty(option, 'status'),
      });
      if (!label || !value) {
        return null;
      }
      return {
        label,
        value,
        nodeId: rawValue || undefined,
        filePath: filePath || path || rawValue || value,
        searchText: [label, filePath, rawValue, path, value]
          .filter(Boolean)
          .join(' ')
          .toLowerCase(),
      };
    })
    .filter((option): option is PageFileOption => Boolean(option));
}

export function queryPermissionPageFileOptions(
  filesystem: Pick<PluginFileSystemService, 'queryFileOptions'> | undefined,
): PluginFileOption[] | undefined {
  const queryFileOptions = filesystem?.queryFileOptions;
  if (!queryFileOptions) return undefined;
  return [
    ...queryFileOptions('page'),
    ...queryFileOptions('mobile'),
    ...queryFileOptions('react-page'),
  ];
}

export function collectPageFileOptionValues(rawOptions: unknown[]): string[] {
  return [...new Set(buildPageFileOptions(rawOptions).map((option) => option.value))];
}

export function getMenuPageBindingError(
  component: string,
  options: PageFileOption[],
): string | undefined {
  if (
    !component.trim() ||
    options.some((option) => !option.disabled && option.value === component.trim())
  ) {
    return undefined;
  }
  return permissionText('thePageBindingIsInvalidOrNotSynchronizedSelectASynchronizedPageAgain');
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
  detailTab,
  fileId,
  fileName,
  refreshKey,
  focusMenuId,
  fallbackFocusMenuId,
}: MenuManagementViewProps) {
  const locale = usePermissionLocale();
  const backendRequestRef = useRef(context.backend?.request);
  const notificationsRef = useRef(context.notifications);
  const backendCaptureRef = useRef(context.backend?.captureProjectGeneration);
  backendCaptureRef.current = context.backend?.captureProjectGeneration;
  backendRequestRef.current = context.backend?.request;
  notificationsRef.current = context.notifications;
  const backendApplicationId = context.backend?.applicationId?.trim() || undefined;
  const backendTopUnit = context.backend?.topUnit?.trim() || undefined;
  const backendUserCode = context.backend?.userCode?.trim() || undefined;
  const backendCanRequest = Boolean(context.backend?.request);
  const backendScopeRef = useRef({
    applicationId: backendApplicationId,
    topUnit: backendTopUnit,
    userCode: backendUserCode,
  });
  if (
    backendScopeRef.current.applicationId !== backendApplicationId ||
    backendScopeRef.current.topUnit !== backendTopUnit ||
    backendScopeRef.current.userCode !== backendUserCode
  )
    backendScopeRef.current = {
      applicationId: backendApplicationId,
      topUnit: backendTopUnit,
      userCode: backendUserCode,
    };
  const backendAccess = useMemo<BackendAccess>(() => {
    const scope = backendScopeRef.current;
    return {
      applicationId: backendApplicationId,
      topUnit: backendTopUnit,
      userCode: backendUserCode,
      captureProjectGeneration: () => {
        if (scope !== backendScopeRef.current)
          throw new DOMException('Workspace context changed', 'AbortError');
        return backendCaptureRef.current?.();
      },
      canRequest: () => backendCanRequest,
      assertCurrent: () => {
        if (scope !== backendScopeRef.current)
          throw new DOMException('Workspace context changed', 'AbortError');
      },
      request: <T,>(path: string, options?: BackendRequestOptions) => {
        const request = backendRequestRef.current;
        return request?.<T>(path, options);
      },
    };
  }, [backendApplicationId, backendCanRequest, backendTopUnit, backendUserCode]);
  const storageAccess = useMemo(
    () => getPluginStorageAccess(context),
    [context.filesystem, context.persistence],
  );
  const [menus, setMenus] = useState<PermissionMenuItem[]>([]);
  const [savingMenu, setSavingMenu] = useState(false);
  const savingMenuRef = useRef(false);
  const [selectedId, setSelectedId] = useState('');
  const [expandedIds, setExpandedIds] = useState(() => new Set(BACKEND_MENU_EXPANDED_ROOTS));
  const [menuKeyword, setMenuKeyword] = useState('');
  const [activeDetailTab, setActiveDetailTab] = useState<DetailTabKey>(detailTab ?? 'basic');
  useEffect(() => {
    if (detailTab) setActiveDetailTab(detailTab);
  }, [detailTab, refreshKey]);
  const [draft, setDraft] = useState<MenuFormValues>(() => menuToForm(DEFAULT_SELECTED_MENU));
  const [menuForm] = Form.useForm<MenuFormValues>();
  const [draggedMenuId, setDraggedMenuId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<MenuDropTarget | null>(null);
  const [pendingCreateId, setPendingCreateId] = useState<string | null>(null);
  const [pendingCreateName, setPendingCreateName] = useState('');
  const [menuRoleGrants, setMenuRoleGrants] = useState<PermissionMenuRoleGrant[]>([]);
  const [menuFileDocument, setMenuFileDocument] = useState<MenuFileDocument | undefined>();
  const [menuDataSource, setMenuDataSource] = useState<MenuDataSource>('idle');
  const [menuListLoading, setMenuListLoading] = useState(false);
  const menuRefreshRequestKey = String(refreshKey ?? '');
  const [loadedMenuRefreshKey, setLoadedMenuRefreshKey] = useState<string | null>(null);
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
  const [, refreshPageOptions] = useState(0);
  // The filesystem is a stable host proxy; its identity does not track tree updates.
  let pageFileOptions: PageFileOption[] = [];
  let pageOptionsError: string | undefined;
  try {
    pageFileOptions = buildPageFileOptions(
      queryPermissionPageFileOptions(storageAccess.filesystem) ?? [],
    );
  } catch (error) {
    pageOptionsError = permissionText('pageOptionsFailed', {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
  const pageFileOptionMap = useMemo(
    () =>
      new Map(
        pageFileOptions.flatMap((option) => [
          [option.value, option] as const,
          ...(option.nodeId ? [[option.nodeId, option] as const] : []),
        ]),
      ),
    [pageFileOptions],
  );
  const componentFileOptions = useMemo(() => {
    if (!draft.component || pageFileOptions.some((option) => option.value === draft.component)) {
      return pageFileOptions;
    }
    return [
      {
        get label() {
          return permissionText('invalidPageBindingLabel', {
            name: pageFileOptionMap.get(draft.component)?.label ?? getMenuFileName(draft.component),
          });
        },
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
      return permissionText('rootModule');
    }
    return findPermissionMenu(menus, selectedMenu.parentId)?.name ?? permissionText('rootModule');
  }, [locale, menus, selectedMenu]);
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
      notifyWarning(permissionText('applicationIDIsMissingCannotLoadBusinessModules'));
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
              ? permissionText('loadModulesFailedWithReason', { reason: error.message })
              : permissionText('failedToLoadBusinessModules'),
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
    setMenus([]);
    setMenuRoleGrants([]);
    setSelectedId('');
    setExpandedIds(new Set());
    setMenuFileDocument(undefined);
    notifyWarning(permissionText('backendRequestsAreUnavailableCannotLoadBusinessModules'));
  }, [backendCanRequest, notifyWarning]);

  const updateDraft = useCallback((patch: Partial<MenuFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const persistMenuFile = useCallback(
    async (
      nextMenus: PermissionMenuItem[] = menus,
      nextMenuRoleGrants: PermissionMenuRoleGrant[] = menuRoleGrants,
    ) => {
      if (menuDataSource === 'backend') {
        try {
          await refreshPermissionMenus(backendAccess);
        } catch (error) {
          notifyWarning(
            permissionText('modulePermissionsRefreshFailed', {
              reason: getBackendErrorMessage(error),
            }),
          );
        }
        return true;
      }
      if (!fileId) {
        return true;
      }
      const filesystem = storageAccess.filesystem;
      if (!filesystem?.writeFile) {
        notifyWarning(permissionText('savingMenuFilesIsUnavailableInThisEnvironment'));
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
            ? permissionText('menuSaveFailedWithReason', { reason: error.message })
            : permissionText('failedToSaveTheMenuFile'),
        );
        return false;
      }
    },
    [
      backendAccess,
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
        notifyWarning(permissionText('enterTheModuleNameAndPressEnterToSaveOrCancelTheNewModule'));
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
      notifyWarning(permissionText('enterAModuleName'));
      focusPendingCreateInput();
      return;
    }

    let nextItem: PermissionMenuItem = {
      ...pendingItem,
      name: menuName,
    };

    if (menuDataSource === 'backend') {
      if (!backendApplicationId) {
        notifyWarning(permissionText('applicationIDIsMissingCannotCreateABusinessModule'));
        return;
      }
      try {
        nextItem = await createBackendMenuModule(backendAccess, backendApplicationId, nextItem);
      } catch (error) {
        notifyWarning(
          error instanceof Error && error.message
            ? permissionText('moduleCreateFailedWithReason', { reason: error.message })
            : permissionText('failedToCreateTheModule'),
        );
        focusPendingCreateInput();
        return;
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
    notifySuccess(permissionText('itemAdded', { name: nextItem.name }));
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
          const task = freezeBackendWriteAccess(backendAccess);
          for (const removedItem of [...removedItems].reverse()) {
            await requestBackend<unknown>(
              task,
              `/app/module/${encodeURIComponent(removedItem.id)}`,
              { method: 'DELETE' },
            );
          }
        } catch (error) {
          notifyWarning(
            error instanceof Error && error.message
              ? permissionText('moduleDeleteFailedWithReason', { reason: error.message })
              : permissionText('failedToDeleteTheModule'),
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
      notifySuccess(permissionText('itemDeleted', { name: item.name }));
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
        notifyWarning(permissionText('finishOrCancelTheNewModuleBeforeReorderingModules'));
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
        notifyWarning(permissionText('aModuleCannotBeDraggedToItselfOrItsDescendants'));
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
          notifyWarning(permissionText('applicationIDIsMissingCannotMoveTheModule'));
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
              ? permissionText('moduleMoveFailedWithReason', { reason: error.message })
              : permissionText('failedToMoveTheModule'),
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
      notifySuccess(permissionText('moduleMoved'));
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
    if (!selectedMenu || savingMenuRef.current) {
      return false;
    }
    if (selectedMenu.id === pendingCreateId) {
      await handleCommitPendingCreate();
      return true;
    }
    if (!draft.name.trim()) {
      notifyWarning(permissionText('enterAModuleName'));
      return false;
    }

    const bindingError = getMenuPageBindingError(draft.component, pageFileOptions);
    if (bindingError) {
      notifyWarning(bindingError);
      return false;
    }

    savingMenuRef.current = true;
    setSavingMenu(true);
    try {
      const nextItem = itemFromDraft(selectedMenu, draft);
      const nextMenus = saveMenuItem(menus, nextItem, nextItem.parentId);
      if (menuDataSource === 'backend') {
        if (!backendApplicationId) {
          notifyWarning(permissionText('applicationIDIsMissingCannotSaveTheModule'));
          return false;
        }
        try {
          const itemsToSave =
            selectedMenu.visible === nextItem.visible
              ? [nextItem]
              : flattenPermissionMenus([nextItem]);
          for (const item of itemsToSave) {
            const error = getMenuPageBindingError(item.component, pageFileOptions);
            if (error) throw new Error(`${item.name}：${error}`);
          }
          const task = freezeBackendWriteAccess(backendAccess);
          for (const item of itemsToSave) {
            await updateBackendMenuModule(task, backendApplicationId, item);
          }
        } catch (error) {
          notifyWarning(
            error instanceof Error && error.message
              ? permissionText('moduleSaveFailedWithReason', { reason: error.message })
              : permissionText('failedToSaveTheModule'),
          );
          return false;
        }
      }

      setMenus(nextMenus);
      setSelectedId(nextItem.id);
      if (nextItem.parentId) {
        setExpandedIds((previous) => new Set(previous).add(nextItem.parentId ?? ''));
      }
      await persistMenuFile(nextMenus, menuRoleGrants);
      notifySuccess(permissionText('moduleConfigurationSaved', { name: nextItem.name }));
      return true;
    } finally {
      savingMenuRef.current = false;
      setSavingMenu(false);
    }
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
    pageFileOptions,
    selectedMenu,
  ]);

  const handleResetDraft = useCallback(() => {
    if (!selectedMenu) {
      return;
    }
    setDraft(menuToForm(selectedMenu));
  }, [selectedMenu]);

  return (
    <section
      className="permission-page permission-menu-page"
      aria-busy={savingMenu}
      style={{ position: 'relative' }}
    >
      {savingMenu && (
        <div
          role="status"
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            background: 'rgba(255, 255, 255, 0.65)',
          }}
        >
          <Spin />
          <span>{permissionText('savingTheMenuAndChildSettingsPleaseWait')}</span>
        </div>
      )}
      <div inert={savingMenu} style={{ display: 'contents' }}>
        <ResizableSplitPane
          className="permission-menu-workspace"
          defaultLeftWidth={640}
          minLeftWidth={360}
          minRightWidth={500}
          resizerLabel={permissionText('resizeModuleList')}
          left={
            <div className="permission-menu-list">
              <div className="permission-section-title">
                <span>{permissionText('moduleList')}</span>
                <div className="permission-menu-list__tools">
                  <Input
                    size="small"
                    allowClear
                    className="permission-menu-list__search"
                    placeholder={permissionText('searchModulesRoutesOrFiles')}
                    prefix={<Search size={13} />}
                    value={menuKeyword}
                    onChange={(event) => setMenuKeyword(event.target.value)}
                  />
                  <Tooltip title={permissionText('addModule')}>
                    <Button
                      size="small"
                      className="permission-role-list__create permission-action--primary"
                      icon={<Plus size={14} />}
                      aria-label={permissionText('addModule')}
                      onClick={() => {
                        void handleCreateRoot();
                      }}
                    />
                  </Tooltip>
                </div>
              </div>
              <div className="permission-menu-table">
                <div className="permission-menu-table__head">
                  <span>{permissionText('moduleName')}</span>
                  <span>{permissionText('status')}</span>
                  <span>{permissionText('route')}</span>
                  <span>{permissionText('modulePage')}</span>
                  <span>{permissionText('actions')}</span>
                </div>
                <div ref={menuTableBodyRef} className="permission-menu-table__body">
                  {menuListLoading ? (
                    <div className="permission-menu-table__empty">
                      <Spin size="small" />
                      <span>{permissionText('loadingModules')}</span>
                    </div>
                  ) : visibleRows.length === 0 ? (
                    <div className="permission-menu-table__empty">
                      <span>
                        {menuKeyword.trim()
                          ? permissionText('noMatchingModules')
                          : permissionText('noModules')}
                      </span>
                      <Tooltip title={permissionText('addRootModule')}>
                        <Button
                          size="small"
                          type="primary"
                          icon={<Plus size={13} />}
                          onClick={() => {
                            void handleCreateRoot();
                          }}
                        >
                          {permissionText('addRootModule')}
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
                            notifyWarning(
                              permissionText('finishOrCancelTheNewModuleBeforeReorderingModules'),
                            );
                            return;
                          }
                          if (menuKeyword.trim()) {
                            event.preventDefault();
                            notifyWarning(
                              permissionText('clearTheSearchBeforeDraggingToReorderModules'),
                            );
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
                          <span style={{ width: depth * 18, flexShrink: 0 }} />
                          <span
                            className="permission-menu-table__drag-handle"
                            title={permissionText('dragToReorder')}
                          >
                            <GripVertical size={13} />
                          </span>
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
                              placeholder={permissionText('enterModuleNameEnterToSave')}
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
                          <Tooltip
                            title={
                              hasChildren
                                ? isExpanded
                                  ? permissionText('collapseChildModules')
                                  : permissionText('expandChildModules')
                                : ''
                            }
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
                                hasChildren
                                  ? isExpanded
                                    ? permissionText('collapseChildModules')
                                    : permissionText('expandChildModules')
                                  : permissionText('noChildModules')
                              }
                              onClick={(event) => {
                                event.stopPropagation();
                                handleToggleExpand(item.id);
                              }}
                            />
                          </Tooltip>
                        </div>
                        <span>
                          {isPendingCreateRow ? (
                            <span className="permission-status permission-status--pending">
                              {permissionText('pendingSave')}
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
                              <Tooltip title={permissionText('saveNewModule')}>
                                <Button
                                  size="small"
                                  className="permission-action--primary"
                                  icon={<Check size={13} />}
                                  aria-label={permissionText('saveNewModule')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void handleCommitPendingCreate();
                                  }}
                                />
                              </Tooltip>
                              <Tooltip title={permissionText('cancelAddition')}>
                                <Button
                                  size="small"
                                  className="permission-action--danger"
                                  icon={<X size={13} />}
                                  aria-label={permissionText('cancelAddition')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    handleCancelPendingCreate();
                                  }}
                                />
                              </Tooltip>
                            </>
                          ) : (
                            <>
                              <Tooltip title={permissionText('addSiblingModule')}>
                                <Button
                                  size="small"
                                  className="permission-action--primary"
                                  icon={<Plus size={13} />}
                                  aria-label={permissionText('addSiblingModule')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void handleCreateSibling(item);
                                  }}
                                />
                              </Tooltip>
                              <Tooltip title={permissionText('addChildModule')}>
                                <Button
                                  size="small"
                                  className="permission-action--primary"
                                  icon={<CirclePlus size={13} />}
                                  aria-label={permissionText('addChildModule')}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    void handleCreateChild(item);
                                  }}
                                />
                              </Tooltip>
                              <Tooltip title={permissionText('common.delete')}>
                                <Popconfirm
                                  title={permissionText('deleteModuleConfirm', { name: item.name })}
                                  okText={permissionText('common.delete')}
                                  cancelText={permissionText('common.cancel')}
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
                                    aria-label={permissionText('common.delete')}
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
                      <span>
                        {isPendingCreateSelected ? permissionText('newModule') : selectedMenu.name}
                      </span>
                    </div>
                  </div>
                ) : (
                  <span className="permission-menu-detail__summary-empty">
                    {permissionText('noModuleSelected')}
                  </span>
                )}
              </div>
              {isPendingCreateSelected ? (
                <div className="permission-menu-detail__empty">
                  {permissionText('enterAModuleNameInTheLeftListPressEnterToSaveOrEsc')}
                </div>
              ) : (
                <Tabs
                  activeKey={activeDetailTab}
                  onChange={(key) => setActiveDetailTab(key as DetailTabKey)}
                  tabBarExtraContent={
                    activeDetailTab === 'basic' && selectedMenu ? (
                      <div className="permission-role-tabs__actions">
                        <Tooltip title={permissionText('common.save')}>
                          <Button
                            size="small"
                            className="permission-action--primary"
                            icon={<Check size={14} />}
                            aria-label={permissionText('common.save')}
                            loading={savingMenu}
                            onClick={() => {
                              void menuForm
                                .validateFields()
                                .then(handleSaveDraft)
                                .catch(() => undefined);
                            }}
                          />
                        </Tooltip>
                        <Tooltip title={permissionText('reset')}>
                          <Button
                            size="small"
                            className="permission-action--danger"
                            icon={<RotateCcw size={14} />}
                            aria-label={permissionText('reset')}
                            onClick={handleResetDraft}
                          />
                        </Tooltip>
                      </div>
                    ) : null
                  }
                  items={[
                    {
                      key: 'basic',
                      get label() {
                        return permissionText('basicInformation');
                      },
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
                            label={permissionText('parentModule')}
                            name="parentId"
                          >
                            <Select options={parentOptions} />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__switch"
                            label={permissionText('visibility')}
                            name="visible"
                            valuePropName="checked"
                          >
                            <Switch />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('moduleName')}
                            name="name"
                            rules={[
                              {
                                required: true,
                                whitespace: true,
                                message: permissionText('enterModuleName'),
                              },
                            ]}
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('routeURL')}
                            name="route"
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('modulePage')}
                            name="component"
                            normalize={(value) => value ?? ''}
                            validateStatus={
                              getMenuPageBindingError(draft.component, pageFileOptions)
                                ? 'error'
                                : ''
                            }
                            help={
                              pageOptionsError ??
                              getMenuPageBindingError(draft.component, pageFileOptions)
                            }
                            extra={
                              <Button
                                type="link"
                                size="small"
                                onClick={() => refreshPageOptions((value) => value + 1)}
                              >
                                {permissionText('refreshPageOptions')}
                              </Button>
                            }
                            rules={[
                              {
                                validator: async (_, value) => {
                                  const error = getMenuPageBindingError(
                                    value ?? '',
                                    pageFileOptions,
                                  );
                                  if (error) throw new Error(error);
                                },
                              },
                            ]}
                          >
                            <Select
                              showSearch
                              allowClear
                              options={componentFileOptions}
                              onOpenChange={(open) => {
                                if (open) refreshPageOptions((value) => value + 1);
                              }}
                              optionRender={(option) => (
                                <div>
                                  <div>{option.label}</div>
                                  <div
                                    style={{
                                      fontSize: 11,
                                      color: 'var(--color-text-secondary)',
                                      overflowWrap: 'anywhere',
                                      whiteSpace: 'normal',
                                    }}
                                  >
                                    {option.data.filePath}
                                  </div>
                                </div>
                              )}
                              optionFilterProp="searchText"
                              placeholder={permissionText('selectAPageFile')}
                              notFoundContent={
                                pageOptionsError ??
                                permissionText(
                                  'noSynchronizedPagesSaveAndSynchronizeAPageThenRefreshPageOptions',
                                )
                              }
                            />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('openMode')}
                            name="openMode"
                          >
                            <Select
                              options={[
                                {
                                  get label() {
                                    return permissionText('embedded');
                                  },
                                  value: 'internal',
                                },
                                {
                                  get label() {
                                    return permissionText('newWindow');
                                  },
                                  value: 'new-tab',
                                },
                              ]}
                            />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('permissionIdentifier')}
                            name="permission"
                          >
                            <Input />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('icon')}
                            name="icon"
                          >
                            <Input
                              prefix={<List size={14} />}
                              suffix={<SquareArrowOutUpRight size={14} />}
                            />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field"
                            label={permissionText('order')}
                            name="order"
                            normalize={(value) => Number(value ?? 1)}
                          >
                            <InputNumber min={1} />
                          </Form.Item>
                          <Form.Item
                            className="permission-menu-form__field permission-menu-form__field--wide"
                            label={permissionText('remarks')}
                            name="remark"
                          >
                            <Input.TextArea rows={3} />
                          </Form.Item>
                        </Form>
                      ) : (
                        <div className="permission-menu-detail__empty">
                          {permissionText('noBusinessModules')}
                        </div>
                      ),
                    },
                    {
                      key: 'dataScope',
                      get label() {
                        return permissionText('dataScope');
                      },
                      children: (
                        <ModuleDataScopePanel
                          key={`${backendTopUnit}:${backendApplicationId}:${selectedMenu?.id ?? ''}`}
                          context={context}
                          moduleId={selectedMenu?.id ?? ''}
                        />
                      ),
                    },
                  ]}
                />
              )}
            </div>
          }
        />
      </div>
    </section>
  );
}
