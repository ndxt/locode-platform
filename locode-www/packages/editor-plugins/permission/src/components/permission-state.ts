import { useEffect, useSyncExternalStore } from 'react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type {
  PermissionApiResource,
  PermissionMenuItem,
  PermissionMenuRoleGrant,
  PermissionOrgOption,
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
  orgOptions: PermissionOrgOption[];
  menuRoleGrants: PermissionMenuRoleGrant[];
  apiGrants: PermissionRoleApiGrant[];
  dataScopes: PermissionRoleDataScope[];
}

interface PermissionStateActions {
  setRoles: (updater: PermissionRole[] | ((roles: PermissionRole[]) => PermissionRole[])) => void;
  setUsers: (updater: PermissionUser[] | ((users: PermissionUser[]) => PermissionUser[])) => void;
  setMenuRoleGrants: (
    updater:
      | PermissionMenuRoleGrant[]
      | ((grants: PermissionMenuRoleGrant[]) => PermissionMenuRoleGrant[]),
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
  setMenuRoleGrants: (updater) =>
    updateSnapshot({
      menuRoleGrants: resolveUpdater(storeSnapshot.menuRoleGrants, updater),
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
  orgOptions: [],
  menuRoleGrants: [],
  apiGrants: [],
  dataScopes: [],
  ...actions,
};

const listeners = new Set<PermissionStateListener>();
let apiResourceLoadVersion = 0;
let backendPermissionLoadVersion = 0;
let backendPermissionLoadedKey = '';
let backendPermissionLoadingKey = '';
let backendPermissionLoadingPromise: Promise<void> | null = null;

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function updateSnapshot(patch: Partial<PermissionStateSnapshot>) {
  storeSnapshot = { ...storeSnapshot, ...patch, ...actions };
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

function trimApiPermissionState(resources: PermissionApiResource[]) {
  const validApiIds = new Set(resources.map((resource) => resource.id));
  updateSnapshot({
    apiGrants: storeSnapshot.apiGrants
      .map((grant) => ({
        ...grant,
        apiIds: grant.apiIds.filter((apiId) => validApiIds.has(apiId)),
      }))
      .filter((grant) => grant.apiIds.length > 0),
    dataScopes: storeSnapshot.dataScopes.filter((scope) => validApiIds.has(scope.apiId)),
  });
}

function loadApiResources(context: PluginContext) {
  const filesystem = getPluginStorageAccess(context).filesystem;
  const version = ++apiResourceLoadVersion;
  updateSnapshot({ apiResourcesLoaded: false });
  void loadApiResourcesFromFilesystem(filesystem)
    .then((apiResources) => {
      if (version !== apiResourceLoadVersion) {
        return;
      }
      updateSnapshot({ apiResources, apiResourcesLoaded: true });
      trimApiPermissionState(apiResources);
    })
    .catch(() => {
      if (version !== apiResourceLoadVersion) {
        return;
      }
      updateSnapshot({ apiResources: [], apiResourcesLoaded: true });
      trimApiPermissionState([]);
    });
}

interface BackendRequestOptions {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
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

function normalizeBackendRoles(value: unknown): PermissionRole[] {
  return extractRows(value)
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
    .sort((left, right) => left.order - right.order || left.name.localeCompare(right.name));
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

function flattenMenus(items: PermissionMenuItem[]): PermissionMenuItem[] {
  return items.flatMap((item) => [item, ...flattenMenus(item.children ?? [])]);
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

async function requestBackend<T>(
  context: PluginContext,
  path: string,
  options?: BackendRequestOptions,
): Promise<T> {
  const request = context.backend?.request;
  if (!request) {
    throw new Error('当前环境不支持后台接口请求。');
  }
  return await request<T>(path, options);
}

async function loadBackendPermissionState(context: PluginContext) {
  const request = context.backend?.request;
  const applicationId = context.backend?.applicationId?.trim();
  const topUnit = context.backend?.topUnit?.trim();
  if (!request || !applicationId || !topUnit) {
    backendPermissionLoadedKey = '';
    backendPermissionLoadingKey = '';
    backendPermissionLoadingPromise = null;
    updateSnapshot({
      roles: [],
      users: [],
      menus: [],
      menuRoleGrants: [],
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
  backendPermissionLoadingKey = loadKey;
  backendPermissionLoadingPromise = (async () => {
    const [rolePayload, menuPayload] = await Promise.all([
      requestBackend<unknown>(context, `/sys/power/topUnitRole/${encodeURIComponent(topUnit)}`, {
        query: { topUnit, pageSize: -1, pageNo: 1 },
      }),
      requestBackend<unknown>(context, `/app/module/list/${encodeURIComponent(applicationId)}`, {
        query: { topUnit, applicationId },
      }),
    ]);
    if (version !== backendPermissionLoadVersion) {
      return;
    }

    const roles = normalizeBackendRoles(rolePayload);
    const menus = normalizeBackendMenus(menuPayload, applicationId);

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
    const roleUserIdsByCode = new Map<string, string[]>();
    for (const result of roleUserResults) {
      if (result.status !== 'fulfilled') {
        continue;
      }
      const userIds = result.value.users.map((user) => user.id);
      roleUserIdsByCode.set(result.value.roleCode, userIds);
      for (const user of result.value.users) {
        usersById.set(user.id, user);
      }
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

    const menuGrantResults = await Promise.allSettled(
      flattenMenus(menus).map(async (menu) => {
        const optApiId = `${menu.id}show`;
        const payload = await requestBackend<unknown>(
          context,
          `/sys/power/rolePower/api/${encodeURIComponent(optApiId)}`,
        );
        const roleIds = extractRows(payload)
          .map((row) => pickString(row, ['roleCode']))
          .filter(Boolean);
        return { menuId: menu.id, roleIds };
      }),
    );
    if (version !== backendPermissionLoadVersion) {
      return;
    }

    const menuRoleGrants: PermissionMenuRoleGrant[] = menuGrantResults.flatMap((result) =>
      result.status === 'fulfilled' && result.value.roleIds.length > 0 ? [result.value] : [],
    );

    updateSnapshot({
      roles: rolesWithUsers,
      users: [...usersById.values()],
      menus,
      menuRoleGrants,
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

  useEffect(() => {
    loadApiResources(context);
  }, [context]);

  useEffect(() => {
    void loadBackendPermissionState(context);
  }, [context]);

  return store;
}
