import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText } from '../i18n';
import { applyApiWorkspacePaths } from './role/api-workspace-paths';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type {
  PermissionApiResource,
  PermissionDataScopeOption,
  PermissionMenuItem,
  PermissionMenuRoleGrant,
  PermissionRole,
  PermissionRoleApiGrant,
  PermissionRoleDataScope,
  PermissionUser,
} from '../types';
import { loadApiResourcesFromFilesystem } from './role/api-resource-files';

interface PermissionStateSnapshot {
  roles: PermissionRole[];
  users: PermissionUser[];
  menus: PermissionMenuItem[];
  apiResources: PermissionApiResource[];
  apiResourcesLoaded: boolean;
  dataScopeOptions: PermissionDataScopeOption[];
  /** 数据范围选项最近一次加载失败的错误消息，空串表示正常 */
  dataScopeOptionsError: string;
  menuRoleGrants: PermissionMenuRoleGrant[];
  apiGrants: PermissionRoleApiGrant[];
  dataScopes: PermissionRoleDataScope[];
}

interface PermissionStateActions {
  setRoles: (updater: PermissionRole[] | ((roles: PermissionRole[]) => PermissionRole[])) => void;
  setUsers: (updater: PermissionUser[] | ((users: PermissionUser[]) => PermissionUser[])) => void;
  setApiResources: (
    updater:
      | PermissionApiResource[]
      | ((resources: PermissionApiResource[]) => PermissionApiResource[]),
  ) => void;
  setMenuRoleGrants: (
    updater:
      | PermissionMenuRoleGrant[]
      | ((grants: PermissionMenuRoleGrant[]) => PermissionMenuRoleGrant[]),
  ) => void;
  setDataScopeOptions: (
    updater:
      | PermissionDataScopeOption[]
      | ((options: PermissionDataScopeOption[]) => PermissionDataScopeOption[]),
  ) => void;
  setApiGrants: (
    updater:
      | PermissionRoleApiGrant[]
      | ((grants: PermissionRoleApiGrant[]) => PermissionRoleApiGrant[]),
  ) => void;
  setDataScopes: (
    updater:
      | PermissionRoleDataScope[]
      | ((scopes: PermissionRoleDataScope[]) => PermissionRoleDataScope[]),
  ) => void;
}

type PermissionStateStore = PermissionStateSnapshot & PermissionStateActions;

type PermissionStateListener = () => void;

const actions: PermissionStateActions = {
  setRoles: (updater) => updateSnapshot({ roles: resolveUpdater(storeSnapshot.roles, updater) }),
  setUsers: (updater) => updateSnapshot({ users: resolveUpdater(storeSnapshot.users, updater) }),
  setApiResources: (updater) =>
    updateSnapshot({
      apiResources: resolveUpdater(storeSnapshot.apiResources, updater),
      apiResourcesLoaded: true,
    }),
  setMenuRoleGrants: (updater) =>
    updateSnapshot({
      menuRoleGrants: resolveUpdater(storeSnapshot.menuRoleGrants, updater),
    }),
  setDataScopeOptions: (updater) =>
    updateSnapshot({
      dataScopeOptions: resolveUpdater(storeSnapshot.dataScopeOptions, updater),
    }),
  setApiGrants: (updater) =>
    updateSnapshot({
      apiGrants: resolveUpdater(storeSnapshot.apiGrants, updater),
    }),
  setDataScopes: (updater) =>
    updateSnapshot({
      dataScopes: resolveUpdater(storeSnapshot.dataScopes, updater),
    }),
};

let storeSnapshot: PermissionStateStore = {
  roles: [],
  users: [],
  menus: [],
  apiResources: [],
  apiResourcesLoaded: false,
  dataScopeOptions: [],
  dataScopeOptionsError: '',
  menuRoleGrants: [],
  apiGrants: [],
  dataScopes: [],
  ...actions,
};

const listeners = new Set<PermissionStateListener>();
let apiResourceLoadVersion = 0;
let backendPermissionLoadVersion = 0;
let backendMenuLoadVersion = 0;
let backendPermissionScopeKey = '';
let backendPermissionLoadedKey = '';
let backendPermissionLoadingKey = '';
let backendPermissionLoadingPromise: Promise<void> | null = null;
let dataScopeOptionsLoadedKey = '';
let dataScopeOptionsLoadingPromise: Promise<void> | null = null;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateSnapshot(patch: Partial<PermissionStateSnapshot>) {
  storeSnapshot = Object.defineProperties(
    {},
    {
      ...Object.getOwnPropertyDescriptors(storeSnapshot),
      ...Object.getOwnPropertyDescriptors(patch),
      ...Object.getOwnPropertyDescriptors(actions),
    },
  ) as PermissionStateStore;
  emitChange();
}

function resolveUpdater<T>(value: T, updater: T | ((value: T) => T)): T {
  return typeof updater === 'function' ? (updater as (value: T) => T)(value) : updater;
}

function subscribe(listener: PermissionStateListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PermissionStateStore {
  return storeSnapshot;
}

export function getPermissionStateSnapshot(): PermissionStateStore {
  return getSnapshot();
}

export const permissionStateTestSupport = {
  normalizeRoleApiPowerState,
  async reloadBackend(context: PluginContext) {
    backendPermissionLoadedKey = '';
    dataScopeOptionsLoadedKey = '';
    await loadBackendPermissionState(context);
  },
};

function trimApiPermissionState(resources: PermissionApiResource[]) {
  const validApiIds = new Set(resources.map((resource) => resource.id));
  updateSnapshot({
    apiGrants: storeSnapshot.apiGrants.map((grant) => ({
      ...grant,
      apiIds: grant.apiIds.filter((apiId) => validApiIds.has(apiId)),
    })),
    dataScopes: storeSnapshot.dataScopes.filter((scope) => validApiIds.has(scope.apiId)),
  });
}

let apiResourceLoading: { key: string; promise: Promise<void> } | undefined;

export function refreshPermissionApiResources(context: PluginContext): Promise<void> {
  const key = `${context.backend?.applicationId?.trim()}::${context.backend?.topUnit?.trim()}`;
  if (apiResourceLoading?.key === key) return apiResourceLoading.promise;
  const version = ++apiResourceLoadVersion;
  updateSnapshot({ apiResourcesLoaded: false });
  const applicationId = context.backend?.applicationId?.trim();
  const loading =
    applicationId && context.backend?.request
      ? Promise.all([
          requestBackend<unknown>(
            context,
            `/dde/info/application/${encodeURIComponent(applicationId)}/permissions`,
          ),
          requestBackend<unknown>(
            context,
            `/app/workspace/${encodeURIComponent(applicationId)}/snapshot`,
          ),
        ]).then(([payload, workspace]) =>
          applyApiWorkspacePaths(
            extractRows(payload).map(
              (row): PermissionApiResource => ({
                id: pickString(row, ['optApiId']),
                moduleId: pickString(row, ['moduleId']),
                group: '',
                name: pickString(row, ['optName', 'optApiId']),
                method:
                  ({ G: 'GET', P: 'POST', U: 'PUT', D: 'DELETE' } as const)[
                    String(row.taskType) as 'G'
                  ] || 'POST',
                path: pickString(row, ['routeUrl']),
                permission: pickString(row, ['optApiId']),
                description: pickString(row, ['optDesc']),
                draftDeleted: row.draftDeleted === 'T',
                publishedModuleId: pickString(row, ['publishedModuleId']),
              }),
            ),
            workspace,
          ),
        )
      : loadApiResourcesFromFilesystem(getPluginStorageAccess(context).filesystem);
  const promise = loading
    .then((apiResources) => {
      if (version !== apiResourceLoadVersion) return;
      updateSnapshot({ apiResources, apiResourcesLoaded: true });
      trimApiPermissionState(apiResources);
    })
    .catch((error) => {
      if (version !== apiResourceLoadVersion) return;
      updateSnapshot({ apiResourcesLoaded: false });
      context.notifications?.warning?.(
        error instanceof Error
          ? error.message
          : permissionText('failedToLoadTheAPIListRefreshAndRetry'),
      );
    })
    .finally(() => {
      if (apiResourceLoading?.promise === promise) apiResourceLoading = undefined;
    });
  apiResourceLoading = { key, promise };
  return promise;
}

interface BackendRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

interface PermissionMenuBackendAccess {
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  request: (path: string, options?: BackendRequestOptions) => Promise<unknown> | undefined;
}

/** Refresh only menu resources after a successful write, preserving role and API grant edits. */
export async function refreshPermissionMenus(backend: PermissionMenuBackendAccess): Promise<void> {
  const applicationId = backend.applicationId?.trim();
  const topUnit = backend.topUnit?.trim();
  const loadKey = `${applicationId}::${topUnit}`;
  if (!applicationId || !topUnit || backendPermissionScopeKey !== loadKey) return;

  const version = ++backendMenuLoadVersion;
  try {
    const pending = backend.request(`/app/module/list/${encodeURIComponent(applicationId)}`, {
      query: { topUnit, applicationId },
    });
    if (!pending)
      throw createDisplayError(() =>
        permissionText('backendRequestsAreUnavailableInThisEnvironment'),
      );
    const payload = await pending;
    if (version !== backendMenuLoadVersion || backendPermissionScopeKey !== loadKey) return;
    updateSnapshot({ menus: normalizeBackendMenus(payload, applicationId) });
  } catch (error) {
    if (version === backendMenuLoadVersion && backendPermissionScopeKey === loadKey) {
      backendPermissionLoadedKey = '';
    }
    throw error;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) {
    return payload.filter(isRecord);
  }
  if (!isRecord(payload)) {
    return [];
  }
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) {
      return rows.filter(isRecord);
    }
  }
  return [];
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number') {
      return String(value);
    }
  }
  return '';
}

function pickNumber(record: Record<string, unknown>, keys: string[], fallback: number): number {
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

function readVisible(record: Record<string, unknown>, fallback = true): boolean {
  for (const key of ['isInToolbar', 'visible', 'show']) {
    const value = record[key];
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['f', 'false', '0', 'n', 'no'].includes(normalized)) {
        return false;
      }
      if (['t', 'true', '1', 'y', 'yes'].includes(normalized)) {
        return true;
      }
    }
  }
  return fallback;
}

const roleDisplayPriority = new Map([
  ['public', 0],
  ['anonymous', 1],
]);

function normalizeBackendRoles(value: unknown, applicationId: string): PermissionRole[] {
  return extractRows(value)
    .filter((row) => {
      const roleApplicationId = pickString(row, ['applicationId']).trim();
      return !roleApplicationId || roleApplicationId === applicationId;
    })
    .map((row, index): PermissionRole | undefined => {
      const code = pickString(row, ['roleCode', 'code', 'id']);
      if (!code) {
        return undefined;
      }
      const kind: PermissionRole['kind'] =
        code === 'anonymous' ? 'anonymous' : code === 'public' ? 'public' : 'normal';
      return {
        id: code,
        code,
        name: pickString(row, ['roleName', 'name', 'label']) || code,
        kind,
        status:
          pickString(row, ['isValid', 'roleStatus', 'status']).toUpperCase() === 'F'
            ? 'disabled'
            : 'enabled',
        description: pickString(row, ['roleDesc', 'description', 'desc']),
        remark: pickString(row, ['remark']),
        order: pickNumber(row, ['roleOrder', 'orderInd', 'order'], index + 1),
        userIds: [],
        memberGrants: [],
      };
    })
    .filter((role): role is PermissionRole => Boolean(role))
    .sort(
      (left, right) =>
        (roleDisplayPriority.get(left.code) ?? 2) - (roleDisplayPriority.get(right.code) ?? 2) ||
        left.order - right.order ||
        left.name.localeCompare(right.name),
    );
}

type BackendModuleRecord = { record: Record<string, unknown>; fallbackParentId: string | null };

function collectModuleRecords(
  value: unknown,
  fallbackParentId: string | null = null,
): BackendModuleRecord[] {
  return extractRows(value).flatMap((row) => {
    const moduleId = pickString(row, ['moduleId', 'id']);
    const children = collectModuleRecords(row.children, moduleId || fallbackParentId);
    return [{ record: row, fallbackParentId }, ...children];
  });
}

function sortMenus(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return [...items]
    .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name))
    .map((item) => ({
      ...item,
      ...(item.children ? { children: sortMenus(item.children) } : {}),
    }));
}

function normalizeBackendMenus(value: unknown, applicationId: string): PermissionMenuItem[] {
  const flatItems = collectModuleRecords(value)
    .map(({ record, fallbackParentId }, index): PermissionMenuItem | undefined => {
      const id = pickString(record, ['moduleId', 'id']);
      if (!id) {
        return undefined;
      }
      const rawParentId = pickString(record, ['preModuleId', 'parentId']);
      const parentId =
        rawParentId && rawParentId !== applicationId ? rawParentId : (fallbackParentId ?? null);
      const visible = readVisible(record, true);
      return {
        id,
        parentId,
        name: pickString(record, ['moduleName', 'name']) || '未命名菜单',
        order: pickNumber(record, ['orderInd', 'order'], index + 1),
        status: visible ? 'enabled' : 'hidden',
        route: pickString(record, ['moduleUrl', 'route']),
        component: pickString(record, ['pageCode', 'component']),
        permission: pickString(record, ['permission']),
        icon: pickString(record, ['iconUri', 'icon']) || 'icon-menu',
        visible,
        cache: true,
        external: false,
        externalUrl: pickString(record, ['externalUrl']),
        openMode: record.openMode === 'new-tab' ? 'new-tab' : 'internal',
        remark: pickString(record, ['remark', 'moduleDesc', 'description']),
      };
    })
    .filter((item): item is PermissionMenuItem => Boolean(item));

  const itemById = new Map(flatItems.map((item) => [item.id, { ...item }]));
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
  return sortMenus(roots);
}

function normalizeRoleUsers(value: unknown): PermissionUser[] {
  return extractRows(value)
    .map((row): PermissionUser | undefined => {
      const userCode = pickString(row, ['userCode', 'id']);
      if (!userCode) {
        return undefined;
      }
      return {
        id: userCode,
        name: pickString(row, ['userName', 'name']) || userCode,
        account: pickString(row, ['loginName', 'account']) || userCode,
        org: pickString(row, ['primaryUnitName', 'unitName', 'orgName', 'topUnit']) || '-',
        status:
          pickString(row, ['isValid', 'status']).toUpperCase() === 'F' ? 'disabled' : 'active',
      };
    })
    .filter((user): user is PermissionUser => Boolean(user));
}

interface BackendRoleApiPowerState {
  menuIds: string[];
  roleCode: string;
  fingerprint: string;
  apiIds: string[];
  scopes: PermissionRoleDataScope[];
}

/**
 * 将后台 OPT_SCOPE_CODES 原始值解码为三态数据范围：
 * 'all'（忽略大小写）→ all；空/null → none；其他 → scopes + 逗号拆分去空。
 */
export function decodeRawScopeCodes(
  rawScopeCodes: string | null | undefined,
): Pick<PermissionRoleDataScope, 'mode' | 'scopeCodes'> {
  const trimmed = rawScopeCodes?.trim() ?? '';
  if (trimmed.toLowerCase() === 'all') {
    return { mode: 'all', scopeCodes: [] };
  }
  if (!trimmed) {
    return { mode: 'none', scopeCodes: [] };
  }
  return {
    mode: 'scopes',
    scopeCodes: [
      ...new Set(
        trimmed
          .split(',')
          .map((code) => code.trim())
          .filter(Boolean),
      ),
    ],
  };
}

function normalizeBackendDataScopeOptions(value: unknown): PermissionDataScopeOption[] {
  return extractRows(value)
    .map((row): PermissionDataScopeOption | undefined => {
      const code = pickString(row, ['optScopeCode', 'scopeCode']);
      if (!code) {
        return undefined;
      }
      const memo = pickString(row, ['scopeMemo', 'memo']);
      const moduleId = pickString(row, ['moduleId']);
      const filterCondition = pickString(row, ['filterCondition']);
      return {
        code,
        name: pickString(row, ['scopeName', 'name']) || code,
        ...(memo ? { memo } : {}),
        ...(moduleId ? { moduleId } : {}),
        ...(filterCondition ? { filterCondition } : {}),
      };
    })
    .filter((option): option is PermissionDataScopeOption => Boolean(option));
}

function normalizeRoleApiPowerState(
  value: unknown,
  fallbackRoleCode: string,
): BackendRoleApiPowerState {
  const payload = unwrapPayload(value);
  const record = isRecord(payload) ? payload : {};
  const roleCode = pickString(record, ['roleCode']) || fallbackRoleCode;
  const fingerprint = pickString(record, ['fingerprint']);
  const powerRows = Array.isArray(record.powers)
    ? record.powers.filter(isRecord)
    : extractRows(payload);
  const apiIds: string[] = [];
  const menuIds: string[] = [];
  const scopes: PermissionRoleDataScope[] = [];
  const seenApiIds = new Set<string>();
  for (const row of powerRows) {
    if (row.powerType === 'M') {
      menuIds.push(pickString(row, ['optApiId']));
      continue;
    }
    if (row.powerType !== 'A')
      throw createDisplayError(() =>
        permissionText('invalidPermissionTypeCompleteTheDatabaseMigration'),
      );
    const apiId = pickString(row, ['optApiId', 'apiId']);
    if (!apiId || seenApiIds.has(apiId)) {
      continue;
    }
    seenApiIds.add(apiId);
    apiIds.push(apiId);
    const rawValue = row.optScopeCodes;
    const rawScopeCodes = rawValue === null || rawValue === undefined ? null : String(rawValue);
    const decoded = decodeRawScopeCodes(rawScopeCodes);
    scopes.push({
      roleId: roleCode,
      apiId,
      mode: decoded.mode,
      scopeCodes: decoded.scopeCodes,
      rawScopeCodes,
    });
  }
  return { roleCode, fingerprint, apiIds, menuIds, scopes };
}

async function requestBackend<T>(
  context: PluginContext,
  path: string,
  options?: BackendRequestOptions,
): Promise<T> {
  const request = context.backend?.request;
  if (!request) {
    throw createDisplayError(() =>
      permissionText('backendRequestsAreUnavailableInThisEnvironment'),
    );
  }
  return await request<T>(path, options);
}

/**
 * 单独加载/刷新应用级数据范围选项（F_OPT_DATA_SCOPE）。
 * 角色授权界面与数据范围管理视图共享这一份数据；数据范围定义页增删改后
 * 应以 force=true 调用，保证角色授权界面同步看到最新定义。
 * 失败时清空选项、记录 dataScopeOptionsError 并向上抛出，便于调用方提示。
 */
export function refreshDataScopeOptions(context: PluginContext, force = false): Promise<void> {
  const request = context.backend?.request;
  const applicationId = context.backend?.applicationId?.trim();
  if (!request || !applicationId) {
    dataScopeOptionsLoadedKey = '';
    updateSnapshot({ dataScopeOptions: [], dataScopeOptionsError: '' });
    return Promise.resolve();
  }
  if (!force && dataScopeOptionsLoadedKey === applicationId) {
    return Promise.resolve();
  }
  if (dataScopeOptionsLoadingPromise) {
    return dataScopeOptionsLoadingPromise;
  }
  dataScopeOptionsLoadingPromise = (async () => {
    try {
      const payload = await requestBackend<unknown>(
        context,
        `/dde/optScope/application/${encodeURIComponent(applicationId)}`,
      );
      updateSnapshot({
        dataScopeOptions: normalizeBackendDataScopeOptions(payload),
        dataScopeOptionsError: '',
      });
      dataScopeOptionsLoadedKey = applicationId;
    } catch (error) {
      dataScopeOptionsLoadedKey = '';
      updateSnapshot({
        dataScopeOptions: [],
        get dataScopeOptionsError() {
          return error instanceof Error && error.message
            ? error.message
            : permissionText('failedToLoadDataScopes');
        },
      });
      throw error;
    } finally {
      dataScopeOptionsLoadingPromise = null;
    }
  })();
  return dataScopeOptionsLoadingPromise;
}

/** 失效数据范围选项缓存，下次 refreshDataScopeOptions 会重新请求 */
export function invalidateDataScopeOptions() {
  dataScopeOptionsLoadedKey = '';
}

/**
 * 单独回读某角色在应用下的接口权限授权（fingerprint 乐观锁的来源）。
 * 整体加载时若后端不可用，对应角色的授权会被静默跳过；保存前发现缺失时
 * 用本函数按需恢复，避免强制用户整页刷新。
 */
export async function refreshRoleApiPowerGrant(
  context: PluginContext,
  roleCode: string,
): Promise<void> {
  const applicationId = context.backend?.applicationId?.trim();
  if (!applicationId) {
    throw createDisplayError(() =>
      permissionText('applicationIdIsMissingCannotReloadAPIPermissions'),
    );
  }
  const scopeKey = backendPermissionScopeKey;
  const payload = await requestBackend<unknown>(
    context,
    `/sys/power/rolePower/${encodeURIComponent(roleCode)}/application/${encodeURIComponent(applicationId)}`,
  );
  if (scopeKey !== backendPermissionScopeKey) {
    throw createDisplayError(() => permissionText('theProjectHasChangedReloadRolePermissions'));
  }
  const parsed = normalizeRoleApiPowerState(payload, roleCode);
  const manageableApiIds = storeSnapshot.apiResourcesLoaded
    ? new Set(storeSnapshot.apiResources.map((resource) => resource.id))
    : undefined;
  const apiIds = manageableApiIds
    ? parsed.apiIds.filter((apiId) => manageableApiIds.has(apiId))
    : parsed.apiIds;
  const scopes = parsed.scopes.filter(
    (scope) => !manageableApiIds || manageableApiIds.has(scope.apiId),
  );
  const menuRoleGrants = storeSnapshot.menuRoleGrants
    .map((grant) => ({ ...grant, roleIds: grant.roleIds.filter((id) => id !== roleCode) }))
    .filter((grant) => grant.roleIds.length > 0);
  for (const menuId of parsed.menuIds) {
    const grant = menuRoleGrants.find((item) => item.menuId === menuId);
    if (grant) grant.roleIds.push(roleCode);
    else menuRoleGrants.push({ menuId, roleIds: [roleCode] });
  }
  updateSnapshot({
    menuRoleGrants,
    apiGrants: [
      ...storeSnapshot.apiGrants.filter((grant) => grant.roleId !== roleCode),
      { roleId: roleCode, apiIds, fingerprint: parsed.fingerprint },
    ],
    dataScopes: [
      ...storeSnapshot.dataScopes.filter((scope) => scope.roleId !== roleCode),
      ...scopes,
    ],
  });
}

/** 进入角色权限编辑器时同时回读目录、业务和授权，避免沿用上次打开时的版本。 */
export async function refreshPermissionRoleEditor(context: PluginContext, roleCode: string) {
  const scopeKey = `${context.backend?.applicationId?.trim()}::${context.backend?.topUnit?.trim()}`;
  // 先等待首次权限加载结束，防止它的旧快照稍后覆盖本次回读结果。
  await loadBackendPermissionState(context);
  const backend = context.backend;
  if (!backend?.request || !backend.applicationId || !backend.topUnit) {
    throw createDisplayError(() =>
      permissionText('projectOrTenantInformationIsMissingCannotRefreshRolePermissions'),
    );
  }
  if (scopeKey !== backendPermissionScopeKey)
    throw createDisplayError(() => permissionText('theProjectHasChangedReloadRolePermissions'));
  await Promise.all([
    refreshPermissionApiResources(context),
    refreshPermissionMenus({ ...backend, request: backend.request }),
    refreshDataScopeOptions(context, true).catch(() => undefined),
  ]);
  if (scopeKey !== backendPermissionScopeKey)
    throw createDisplayError(() => permissionText('theProjectHasChangedReloadRolePermissions'));
  if (!storeSnapshot.apiResourcesLoaded) {
    throw createDisplayError(() => permissionText('theAPIListIsIncompleteRefreshAndRetry'));
  }
  await refreshRoleApiPowerGrant(context, roleCode);
}

async function loadBackendPermissionState(context: PluginContext) {
  const request = context.backend?.request;
  const applicationId = context.backend?.applicationId?.trim();
  const topUnit = context.backend?.topUnit?.trim();
  if (!request || !applicationId || !topUnit) {
    ++backendPermissionLoadVersion;
    ++backendMenuLoadVersion;
    backendPermissionScopeKey = '';
    backendPermissionLoadedKey = '';
    backendPermissionLoadingKey = '';
    backendPermissionLoadingPromise = null;
    updateSnapshot({
      roles: [],
      users: [],
      menus: [],
      menuRoleGrants: [],
      apiGrants: [],
      dataScopes: [],
      dataScopeOptions: [],
      dataScopeOptionsError: '',
    });
    return;
  }

  const loadKey = `${applicationId}::${topUnit}`;
  if (backendPermissionLoadedKey === loadKey) {
    return;
  }
  if (backendPermissionLoadingKey === loadKey && backendPermissionLoadingPromise) {
    return backendPermissionLoadingPromise;
  }

  const version = ++backendPermissionLoadVersion;
  const menuVersion = ++backendMenuLoadVersion;
  backendPermissionScopeKey = loadKey;
  backendPermissionLoadedKey = '';
  backendPermissionLoadingKey = loadKey;
  backendPermissionLoadingPromise = (async () => {
    const [rolePayload, menuPayload, allUsersPayload] = await Promise.all([
      requestBackend<unknown>(context, `/sys/power/topUnitRole/${encodeURIComponent(topUnit)}`, {
        query: { topUnit, pageSize: -1, pageNo: 1 },
      }),
      requestBackend<unknown>(context, `/app/module/list/${encodeURIComponent(applicationId)}`, {
        query: { topUnit, applicationId },
      }),
      requestBackend<unknown>(context, `/sys/user`, {
        query: { topUnit, pageSize: -1, pageNo: 1 },
      }),
      // 数据范围选项由独立 slice 维护（内部写入 store），失败时记录 error 但不阻断整体加载
      refreshDataScopeOptions(context).catch(() => undefined),
    ]);
    if (version !== backendPermissionLoadVersion) {
      return;
    }

    const roles = normalizeBackendRoles(rolePayload, applicationId);
    const menus = normalizeBackendMenus(menuPayload, applicationId);
    const allUsers = normalizeRoleUsers(allUsersPayload);

    const roleUserResults = await Promise.allSettled(
      roles.map(async (role) => {
        const payload = await requestBackend<unknown>(
          context,
          `/sys/power/roleUser/${encodeURIComponent(role.code)}`,
          { query: { roleCode: role.code, topUnit } },
        );
        return { roleCode: role.code, users: normalizeRoleUsers(payload) };
      }),
    );
    if (version !== backendPermissionLoadVersion) {
      return;
    }

    const usersById = new Map<string, PermissionUser>();
    for (const user of allUsers) {
      usersById.set(user.id, user);
    }
    const roleUserIdsByCode = new Map<string, string[]>();
    for (const result of roleUserResults) {
      if (result.status !== 'fulfilled') {
        continue;
      }
      const userIds = result.value.users.map((user) => user.id);
      roleUserIdsByCode.set(result.value.roleCode, userIds);
      // 不再把角色用户接口返回的数据合并进 users：
      // users 只作为 /sys/user 全量租户用户的来源，避免其他角色里的脏数据/跨租户数据混进下拉选项。
    }

    const rolesWithUsers = roles.map((role) => ({
      ...role,
      userIds: roleUserIdsByCode.get(role.code) ?? [],
      memberGrants: (roleUserIdsByCode.get(role.code) ?? []).map((userId) => ({
        userId,
        effectiveAt: '',
        expireAt: '',
        description: '',
      })),
    }));

    const menuRoleGrants: PermissionMenuRoleGrant[] = [];

    const roleApiPowerResults = await Promise.allSettled(
      roles.map(async (role) => {
        const payload = await requestBackend<unknown>(
          context,
          `/sys/power/rolePower/${encodeURIComponent(role.code)}/application/${encodeURIComponent(applicationId)}`,
        );
        return normalizeRoleApiPowerState(payload, role.code);
      }),
    );
    if (version !== backendPermissionLoadVersion) {
      return;
    }
    const apiGrants: PermissionRoleApiGrant[] = [];
    const dataScopes: PermissionRoleDataScope[] = [];
    const manageableApiIds = storeSnapshot.apiResourcesLoaded
      ? new Set(storeSnapshot.apiResources.map((resource) => resource.id))
      : undefined;
    for (const result of roleApiPowerResults) {
      if (result.status !== 'fulfilled') {
        continue;
      }
      const apiIds = manageableApiIds
        ? result.value.apiIds.filter((apiId) => manageableApiIds.has(apiId))
        : result.value.apiIds;
      for (const menuId of result.value.menuIds) {
        const grant = menuRoleGrants.find((item) => item.menuId === menuId);
        if (grant) grant.roleIds.push(result.value.roleCode);
        else menuRoleGrants.push({ menuId, roleIds: [result.value.roleCode] });
      }
      apiGrants.push({
        roleId: result.value.roleCode,
        apiIds,
        fingerprint: result.value.fingerprint,
      });
      dataScopes.push(
        ...result.value.scopes.filter(
          (scope) => !manageableApiIds || manageableApiIds.has(scope.apiId),
        ),
      );
    }

    updateSnapshot({
      roles: rolesWithUsers,
      users: [...usersById.values()],
      ...(menuVersion === backendMenuLoadVersion ? { menus } : {}),
      menuRoleGrants,
      apiGrants,
      dataScopes,
    });
    backendPermissionLoadedKey = loadKey;
  })();

  try {
    await backendPermissionLoadingPromise;
  } catch {
    if (version !== backendPermissionLoadVersion) {
      return;
    }
    backendPermissionLoadedKey = '';
    updateSnapshot({
      roles: [],
      users: [],
      menus: [],
      menuRoleGrants: [],
      apiGrants: [],
      dataScopes: [],
      dataScopeOptions: [],
      dataScopeOptionsError: '',
    });
  } finally {
    if (backendPermissionLoadingKey === loadKey) {
      backendPermissionLoadingKey = '';
      backendPermissionLoadingPromise = null;
    }
  }
}

export function usePermissionState(context: PluginContext): PermissionStateStore {
  const store = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const applicationId = context.backend?.applicationId;
  const topUnit = context.backend?.topUnit;
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    void refreshPermissionApiResources(contextRef.current);
  }, [applicationId, topUnit, context.backend?.request, context.filesystem]);

  useEffect(() => {
    void loadBackendPermissionState(context);
  }, [context, applicationId, topUnit]);

  return store;
}
