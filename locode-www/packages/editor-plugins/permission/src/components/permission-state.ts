import { useEffect, useSyncExternalStore } from 'react';
import { getPluginStorageAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  cloneEditablePermissionRoles,
  clonePermissionMenuRoleGrants,
  clonePermissionMenus,
  clonePermissionOrgMembers,
  clonePermissionOrgUnits,
  clonePermissionRoleApiGrants,
  clonePermissionRoleDataScopes,
  clonePermissionUsers,
} from '../mock-data';
import type {
  PermissionApiResource,
  PermissionOrgMember,
  PermissionMenuItem,
  PermissionMenuRoleGrant,
  PermissionOrgOption,
  PermissionOrgUnit,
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
  orgUnits: PermissionOrgUnit[];
  orgMembers: PermissionOrgMember[];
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
  setOrgUnits: (
    updater: PermissionOrgUnit[] | ((orgUnits: PermissionOrgUnit[]) => PermissionOrgUnit[]),
  ) => void;
  setOrgMembers: (
    updater: PermissionOrgMember[] | ((orgMembers: PermissionOrgMember[]) => PermissionOrgMember[]),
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
  setOrgUnits: (updater) => {
    const orgUnits = resolveUpdater(storeSnapshot.orgUnits, updater);
    updateSnapshot({ orgUnits, orgOptions: orgUnitsToOptions(orgUnits) });
  },
  setOrgMembers: (updater) =>
    updateSnapshot({
      orgMembers: resolveUpdater(storeSnapshot.orgMembers, updater),
    }),
};

let storeSnapshot: PermissionStateStore = {
  roles: cloneEditablePermissionRoles(),
  users: clonePermissionUsers(),
  menus: clonePermissionMenus(),
  apiResources: [],
  apiResourcesLoaded: false,
  orgUnits: clonePermissionOrgUnits(),
  orgMembers: clonePermissionOrgMembers(),
  orgOptions: orgUnitsToOptions(clonePermissionOrgUnits()),
  menuRoleGrants: clonePermissionMenuRoleGrants(),
  apiGrants: clonePermissionRoleApiGrants(),
  dataScopes: clonePermissionRoleDataScopes(),
  ...actions,
};

const listeners = new Set<PermissionStateListener>();
let apiResourceLoadVersion = 0;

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

function orgUnitsToOptions(items: PermissionOrgUnit[]): PermissionOrgOption[] {
  return items.flatMap((item) => [
    { id: item.id, name: item.name, parentId: item.parentId },
    ...(item.children ? orgUnitsToOptions(item.children) : []),
  ]);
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

export function usePermissionState(context: PluginContext): PermissionStateStore {
  const store = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  useEffect(() => {
    loadApiResources(context);
  }, [context]);

  return store;
}
