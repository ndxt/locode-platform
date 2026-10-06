import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText } from '../../i18n';
import type {
  PermissionMenuRoleGrant,
  PermissionRole,
  PermissionRoleApiGrant,
  PermissionRoleDataScope,
  PermissionRoleUserGrant,
} from '../../types';
import { getPermissionStateSnapshot } from '../permission-state';
import { collectMenuIds } from './role-utils';

export const PERMISSION_ROLE_COMMAND_IDS = {
  getState: 'permission.role.getState',
  create: 'permission.role.create',
  update: 'permission.role.update',
  delete: 'permission.role.delete',
  saveMembers: 'permission.role.saveMembers',
  saveMenuPermissions: 'permission.role.saveMenuPermissions',
  saveApiDataPermissions: 'permission.role.saveApiDataPermissions',
} as const;

export interface PermissionRoleEditValues {
  code: string;
  name: string;
  description: string;
}

export interface PermissionRoleMembersPayload {
  roleId: string;
  memberGrants: PermissionRoleUserGrant[];
}

export interface PermissionRoleMenuPermissionPayload {
  roleId: string;
  menuIds: string[];
}

export interface PermissionRoleApiDataPermissionPayload {
  menuIds?: string[];
  roleId: string;
  apiIds: string[];
  dataScopes: PermissionRoleDataScope[];
}

const SUPPORTED_DATA_SCOPE_MODES = new Set<PermissionRoleDataScope['mode']>([
  'all',
  'scopes',
  'none',
]);

export type PermissionRoleCommandId =
  (typeof PERMISSION_ROLE_COMMAND_IDS)[keyof typeof PERMISSION_ROLE_COMMAND_IDS];

export interface PermissionRoleCommandResultMap {
  [PERMISSION_ROLE_COMMAND_IDS.getState]: ReturnType<typeof getPermissionRoleCommandState>;
  [PERMISSION_ROLE_COMMAND_IDS.create]: PermissionRole;
  [PERMISSION_ROLE_COMMAND_IDS.update]: PermissionRole;
  [PERMISSION_ROLE_COMMAND_IDS.delete]: PermissionRole;
  [PERMISSION_ROLE_COMMAND_IDS.saveMembers]: PermissionRole;
  [PERMISSION_ROLE_COMMAND_IDS.saveMenuPermissions]: PermissionMenuRoleGrant[];
  [PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions]: {
    apiGrants: PermissionRoleApiGrant[];
    dataScopes: PermissionRoleDataScope[];
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => readString(item)).filter(Boolean) : [];
}

export function requirePayloadRecord(payload: unknown): Record<string, unknown> {
  if (!isRecord(payload)) {
    throw createDisplayError(() => permissionText('invalidCommandParameters'));
  }
  return payload;
}

export function requireRoleId(payload: Record<string, unknown>): string {
  const roleId = readString(payload.roleId);
  if (!roleId) {
    throw createDisplayError(() => permissionText('roleIDIsMissing'));
  }
  return roleId;
}

export function requireRoleEditValues(
  payload: unknown,
  allowEmptyCode = false,
): PermissionRoleEditValues {
  const record = requirePayloadRecord(payload);
  const values = isRecord(record.values) ? record.values : record;
  const code = readString(values.code);
  const name = readString(values.name);
  const description = readString(values.description);
  if (!name) {
    throw createDisplayError(() => permissionText('enterARoleName'));
  }
  if (!code && !allowEmptyCode) {
    throw createDisplayError(() => permissionText('enterARoleCode'));
  }
  return { code, name, description };
}

export function requireRoleUpdatePayload(payload: unknown): {
  roleId: string;
  values: PermissionRoleEditValues;
} {
  const record = requirePayloadRecord(payload);
  return {
    roleId: requireRoleId(record),
    values: requireRoleEditValues(isRecord(record.values) ? record.values : record),
  };
}

export function requireMembersPayload(payload: unknown): PermissionRoleMembersPayload {
  const record = requirePayloadRecord(payload);
  const roleId = requireRoleId(record);
  const memberGrants = Array.isArray(record.memberGrants)
    ? record.memberGrants.flatMap((item): PermissionRoleUserGrant[] => {
        if (!isRecord(item)) {
          return [];
        }
        const userId = readString(item.userId);
        if (!userId) {
          return [];
        }
        return [
          {
            userId,
            effectiveAt: readString(item.effectiveAt),
            expireAt: readString(item.expireAt),
            description: readString(item.description),
          },
        ];
      })
    : [];
  return { roleId, memberGrants };
}

export function requireMenuPermissionPayload(
  payload: unknown,
): PermissionRoleMenuPermissionPayload {
  const record = requirePayloadRecord(payload);
  return {
    roleId: requireRoleId(record),
    menuIds: readStringArray(record.menuIds),
  };
}

export function requireApiDataPermissionPayload(
  payload: unknown,
): PermissionRoleApiDataPermissionPayload {
  const record = requirePayloadRecord(payload);
  const roleId = requireRoleId(record);
  const apiIds = readStringArray(record.apiIds);
  const dataScopes = Array.isArray(record.dataScopes)
    ? record.dataScopes.flatMap((item): PermissionRoleDataScope[] => {
        if (!isRecord(item)) {
          return [];
        }
        const apiId = readString(item.apiId);
        if (!apiId) {
          return [];
        }
        const mode = readString(item.mode) as PermissionRoleDataScope['mode'];
        if (!SUPPORTED_DATA_SCOPE_MODES.has(mode)) {
          throw createDisplayError(() => permissionText('invalidApiScopeMode', { id: apiId }));
        }
        const scopeCodes = readStringArray(item.scopeCodes);
        if (mode === 'scopes' && scopeCodes.length === 0) {
          throw createDisplayError(() => permissionText('apiScopeRequired', { id: apiId }));
        }
        const rawScopeCodes =
          item.rawScopeCodes === null
            ? null
            : typeof item.rawScopeCodes === 'string'
              ? item.rawScopeCodes
              : undefined;
        return [
          {
            roleId,
            apiId,
            mode,
            scopeCodes: mode === 'scopes' ? scopeCodes : [],
            ...(rawScopeCodes === undefined ? {} : { rawScopeCodes }),
          },
        ];
      })
    : [];
  const apiIdSet = new Set(apiIds);
  const scopeByApiId = new Map<string, PermissionRoleDataScope>();
  for (const scope of dataScopes) {
    if (!apiIdSet.has(scope.apiId)) {
      throw createDisplayError(() => permissionText('scopeApiUnauthorized', { id: scope.apiId }));
    }
    if (scopeByApiId.has(scope.apiId)) {
      throw createDisplayError(() => permissionText('duplicateApiScope', { id: scope.apiId }));
    }
    scopeByApiId.set(scope.apiId, scope);
  }
  for (const apiId of apiIds) {
    if (!scopeByApiId.has(apiId)) {
      throw createDisplayError(() => permissionText('apiScopeModeMissing', { id: apiId }));
    }
  }
  return {
    roleId,
    apiIds,
    dataScopes,
    ...(record.menuIds === undefined ? {} : { menuIds: readStringArray(record.menuIds) }),
  };
}

function ensureUniqueRoleCode(code: string, currentRoleId?: string) {
  const { roles } = getPermissionStateSnapshot();
  if (roles.some((role) => role.id !== currentRoleId && role.code === code)) {
    throw createDisplayError(() => permissionText('roleCodeAlreadyExists'));
  }
}

function findRole(roleId: string): PermissionRole {
  const role = getPermissionStateSnapshot().roles.find((item) => item.id === roleId);
  if (!role) {
    throw createDisplayError(() => permissionText('roleDoesNotExist'));
  }
  return role;
}

function assertNormalRole(role: PermissionRole) {
  if (role.kind !== 'normal') {
    throw createDisplayError(() => permissionText('anonymousAndPublicRolesCannotBeEdited'));
  }
}

export function upsertRoleApiGrant(
  grants: PermissionRoleApiGrant[],
  roleId: string,
  apiIds: string[],
): PermissionRoleApiGrant[] {
  const nextGrant = { roleId, apiIds };
  if (!grants.some((grant) => grant.roleId === roleId)) {
    return [...grants, nextGrant];
  }
  return grants.map((grant) => (grant.roleId === roleId ? nextGrant : grant));
}

export function replaceRoleDataScopes(
  scopes: PermissionRoleDataScope[],
  roleId: string,
  nextScopes: PermissionRoleDataScope[],
): PermissionRoleDataScope[] {
  return [...scopes.filter((scope) => scope.roleId !== roleId), ...nextScopes];
}

export function updateRoleMenuGrants(
  grants: PermissionMenuRoleGrant[],
  allMenuIds: string[],
  roleId: string,
  selectedMenuIds: string[],
): PermissionMenuRoleGrant[] {
  const selectedMenuIdSet = new Set(selectedMenuIds);
  const grantMap = new Map(grants.map((grant) => [grant.menuId, new Set(grant.roleIds)]));

  for (const menuId of allMenuIds) {
    const roleIds = grantMap.get(menuId) ?? new Set<string>();
    if (selectedMenuIdSet.has(menuId)) {
      roleIds.add(roleId);
    } else {
      roleIds.delete(roleId);
    }
    grantMap.set(menuId, roleIds);
  }

  return [...grantMap.entries()]
    .map(([menuId, roleIds]) => ({ menuId, roleIds: [...roleIds] }))
    .filter((grant) => grant.roleIds.length > 0);
}

export function removeRoleFromMenuGrants(
  grants: PermissionMenuRoleGrant[],
  roleId: string,
): PermissionMenuRoleGrant[] {
  return grants
    .map((grant) => ({ ...grant, roleIds: grant.roleIds.filter((id) => id !== roleId) }))
    .filter((grant) => grant.roleIds.length > 0);
}

export function getPermissionRoleCommandState() {
  const {
    roles,
    users,
    menus,
    apiResources,
    dataScopeOptions,
    menuRoleGrants,
    apiGrants,
    dataScopes,
  } = getPermissionStateSnapshot();
  return {
    roles,
    users,
    menus,
    apiResources,
    dataScopeOptions,
    menuRoleGrants,
    apiGrants,
    dataScopes,
  };
}

export function executeCreatePermissionRoleCommand(payload: unknown): PermissionRole {
  const values = requireRoleEditValues(payload);
  ensureUniqueRoleCode(values.code);
  const { roles, setRoles } = getPermissionStateSnapshot();
  const nextRole: PermissionRole = {
    id: values.code,
    name: values.name,
    code: values.code,
    kind: 'normal',
    status: 'enabled',
    description: values.description,
    remark: '',
    order: roles.length + 1,
    userIds: [],
    memberGrants: [],
  };
  setRoles((previous) => [...previous, nextRole].sort((a, b) => a.order - b.order));
  return nextRole;
}

export function executeUpdatePermissionRoleCommand(payload: unknown): PermissionRole {
  const { roleId, values } = requireRoleUpdatePayload(payload);
  const role = findRole(roleId);
  assertNormalRole(role);
  ensureUniqueRoleCode(values.code, role.id);
  const { setRoles, setMenuRoleGrants, setApiGrants, setDataScopes } = getPermissionStateSnapshot();
  const nextRole = {
    ...role,
    ...values,
    id: values.code,
  };
  setRoles((previous) =>
    previous
      .map((item) => (item.id === role.id ? nextRole : item))
      .sort((a, b) => a.order - b.order),
  );
  if (role.id !== nextRole.id) {
    setMenuRoleGrants((previous) =>
      previous.map((grant) => ({
        ...grant,
        roleIds: grant.roleIds.map((id) => (id === role.id ? nextRole.id : id)),
      })),
    );
    setApiGrants((previous) =>
      previous.map((grant) =>
        grant.roleId === role.id ? { ...grant, roleId: nextRole.id } : grant,
      ),
    );
    setDataScopes((previous) =>
      previous.map((scope) =>
        scope.roleId === role.id ? { ...scope, roleId: nextRole.id } : scope,
      ),
    );
  }
  return nextRole;
}

export function executeDeletePermissionRoleCommand(payload: unknown): PermissionRole {
  const record = requirePayloadRecord(payload);
  const role = findRole(requireRoleId(record));
  assertNormalRole(role);
  const { setRoles, setMenuRoleGrants, setApiGrants, setDataScopes } = getPermissionStateSnapshot();
  setRoles((previous) => previous.filter((item) => item.id !== role.id));
  setMenuRoleGrants((previous) => removeRoleFromMenuGrants(previous, role.id));
  setApiGrants((previous) => previous.filter((grant) => grant.roleId !== role.id));
  setDataScopes((previous) => previous.filter((scope) => scope.roleId !== role.id));
  return role;
}

export function executeSavePermissionRoleMembersCommand(payload: unknown): PermissionRole {
  const { roleId, memberGrants } = requireMembersPayload(payload);
  const role = findRole(roleId);
  const nextRole = {
    ...role,
    userIds: memberGrants.map((grant) => grant.userId),
    memberGrants: memberGrants.map((grant) => ({ ...grant })),
  };
  getPermissionStateSnapshot().setRoles((previous) =>
    previous.map((item) => (item.id === role.id ? nextRole : item)),
  );
  return nextRole;
}

export function executeSavePermissionRoleMenuPermissionsCommand(
  payload: unknown,
): PermissionMenuRoleGrant[] {
  const { roleId, menuIds } = requireMenuPermissionPayload(payload);
  findRole(roleId);
  const { menus, setMenuRoleGrants } = getPermissionStateSnapshot();
  const allMenuIds = collectMenuIds(menus);
  let nextGrants: PermissionMenuRoleGrant[] = [];
  setMenuRoleGrants((previous) => {
    nextGrants = updateRoleMenuGrants(previous, allMenuIds, roleId, menuIds);
    return nextGrants;
  });
  return nextGrants;
}

export function executeSavePermissionRoleApiDataPermissionsCommand(
  payload: unknown,
): PermissionRoleCommandResultMap[typeof PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions] {
  const { roleId, apiIds, dataScopes, menuIds } = requireApiDataPermissionPayload(payload);
  findRole(roleId);
  if (menuIds !== undefined) executeSavePermissionRoleMenuPermissionsCommand({ roleId, menuIds });
  const snapshot = getPermissionStateSnapshot();
  let nextApiGrants: PermissionRoleApiGrant[] = [];
  let nextDataScopes: PermissionRoleDataScope[] = [];
  snapshot.setApiGrants((previous) => {
    nextApiGrants = upsertRoleApiGrant(previous, roleId, apiIds);
    return nextApiGrants;
  });
  snapshot.setDataScopes((previous) => {
    nextDataScopes = replaceRoleDataScopes(previous, roleId, dataScopes);
    return nextDataScopes;
  });
  return {
    apiGrants: nextApiGrants,
    dataScopes: nextDataScopes,
  };
}

export async function executePermissionRoleHostCommand<TCommandId extends PermissionRoleCommandId>(
  execute: ((commandId: string, payload?: unknown) => unknown | Promise<unknown>) | undefined,
  commandId: TCommandId,
  payload: unknown,
  fallback: () => PermissionRoleCommandResultMap[TCommandId],
): Promise<PermissionRoleCommandResultMap[TCommandId]> {
  if (!execute) {
    return fallback();
  }
  return (await execute(commandId, payload)) as PermissionRoleCommandResultMap[TCommandId];
}
