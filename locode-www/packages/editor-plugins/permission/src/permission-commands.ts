import { createDisplayError } from '@shenbi/i18n/core';
import { permissionText } from './i18n';
import {
  getPluginBackendAccess,
  getPluginStorageAccess,
  type PluginContext,
  type PluginCommandContribution,
} from '@shenbi/editor-plugin-api';
import {
  buildPageFileOptions,
  collectPageFileOptionValues,
  loadGeneratedPermissionMenuSyncContext,
  normalizeGeneratedMenuSyncPayload,
  queryPermissionPageFileOptions,
  syncGeneratedPermissionMenus,
} from './components/MenuManagementView';
import {
  executeCreatePermissionRoleCommand,
  executeDeletePermissionRoleCommand,
  executeSavePermissionRoleApiDataPermissionsCommand,
  executeSavePermissionRoleMembersCommand,
  executeSavePermissionRoleMenuPermissionsCommand,
  executeUpdatePermissionRoleCommand,
  getPermissionRoleCommandState,
  PERMISSION_ROLE_COMMAND_IDS,
  requireApiDataPermissionPayload,
  requireMembersPayload,
  requireMenuPermissionPayload,
  requirePayloadRecord,
  requireRoleEditValues,
  requireRoleId,
  requireRoleUpdatePayload,
} from './components/role/role-host-commands';
import {
  decodeRawScopeCodes,
  getPermissionStateSnapshot,
  refreshPermissionApiResources,
  refreshRoleApiPowerGrant,
} from './components/permission-state';
import type {
  PermissionRole,
  PermissionRoleDataScope,
  PermissionRoleUserGrant,
  PermissionUser,
} from './types';

const ADMIN_INVOKE_COMMAND_ID = 'admin.invoke';
const AUTHORIZATION_VIEW_ID = 'admin.application.authorization';
const AUTHORIZATION_SCOPE = 'application';
const DEFAULT_ROLE_TYPE = 'S';

type AuthorizationAction =
  | 'create'
  | 'update'
  | 'delete'
  | 'addRoleUser'
  | 'removeRoleUser'
  | 'addRolePower'
  | 'removeRolePower'
  | 'syncRoleApiPowers';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readResultMessage(result: Record<string, unknown>): string {
  return typeof result.reason === 'string' && result.reason.trim()
    ? result.reason.trim()
    : permissionText('hostCommandFailed');
}

function getBackendApplicationId(context: PluginContext): string {
  return context.backend?.applicationId?.trim() ?? '';
}

function requireBackendApplicationId(context: PluginContext): string {
  const applicationId = getBackendApplicationId(context);
  if (!applicationId) {
    throw createDisplayError(() => permissionText('applicationIdIsMissingCannotSaveTheRole'));
  }
  return applicationId;
}

async function invokeAuthorizationAction(
  context: PluginContext,
  action: AuthorizationAction,
  record: Record<string, unknown>,
): Promise<unknown> {
  const execute = context.commands?.execute;
  if (!execute) {
    throw createDisplayError(() =>
      permissionText('hostCommandsAreUnavailableCannotSaveRoleManagementData'),
    );
  }
  const result = await execute(ADMIN_INVOKE_COMMAND_ID, {
    viewId: AUTHORIZATION_VIEW_ID,
    action,
    authorizationScope: AUTHORIZATION_SCOPE,
    params: {
      record: ['addRoleUser', 'removeRoleUser'].includes(action)
        ? record
        : {
            ...record,
            ...(action === 'delete' ? { roleType: DEFAULT_ROLE_TYPE } : {}),
            expectedGeneration:
              record.expectedGeneration ?? context.backend?.captureProjectGeneration?.(),
          },
    },
  });
  if (!isRecord(result) || result.ok !== true) {
    throw createDisplayError(() =>
      isRecord(result) ? readResultMessage(result) : permissionText('hostCommandFailed'),
    );
  }
  return result.data;
}

function findCommandRole(roleId: string): PermissionRole {
  const role = getPermissionRoleCommandState().roles.find((item) => item.id === roleId);
  if (!role) {
    throw createDisplayError(() => permissionText('roleDoesNotExist'));
  }
  return role;
}

function assertEditableRole(role: PermissionRole) {
  if (role.kind !== 'normal') {
    throw createDisplayError(() => permissionText('anonymousAndPublicRolesCannotBeEdited'));
  }
}

function buildRoleRecord(
  context: PluginContext,
  values: { code: string; name: string; description: string },
): Record<string, unknown> {
  return {
    ...(values.code ? { roleCode: values.code } : {}),
    roleName: values.name,
    applicationId: requireBackendApplicationId(context),
    roleDesc: values.description,
    roleType: DEFAULT_ROLE_TYPE,
  };
}

function indexUsersById(users: PermissionUser[]): Map<string, PermissionUser> {
  return new Map(users.map((user) => [user.id, user]));
}

function memberGrantChanged(
  current: PermissionRoleUserGrant | undefined,
  next: PermissionRoleUserGrant,
): boolean {
  return (
    !current ||
    current.effectiveAt !== next.effectiveAt ||
    current.expireAt !== next.expireAt ||
    current.description !== next.description
  );
}

function buildRoleUserRecord(
  role: PermissionRole,
  usersById: Map<string, PermissionUser>,
  grant: PermissionRoleUserGrant,
): Record<string, unknown> {
  const user = usersById.get(grant.userId);
  return {
    roleCode: role.code,
    roleName: role.name,
    userCode: grant.userId,
    userName: user?.name ?? grant.userId,
    loginName: user?.account ?? grant.userId,
    obtainDate: grant.effectiveAt,
    secedeDate: grant.expireAt,
    changeDesc: grant.description,
  };
}

async function syncRoleMembers(context: PluginContext, payload: unknown) {
  const { roleId, memberGrants } = requireMembersPayload(payload);
  const role = findCommandRole(roleId);
  const { users } = getPermissionRoleCommandState();
  const usersById = indexUsersById(users);
  const currentGrantByUserId = new Map(
    (role.memberGrants ?? []).map((grant) => [grant.userId, grant]),
  );
  const nextGrantByUserId = new Map(memberGrants.map((grant) => [grant.userId, grant]));
  const removedUserIds = [...currentGrantByUserId.keys()].filter(
    (userId) => !nextGrantByUserId.has(userId),
  );
  const changedGrants = memberGrants.filter((grant) =>
    currentGrantByUserId.has(grant.userId)
      ? memberGrantChanged(currentGrantByUserId.get(grant.userId), grant)
      : false,
  );
  const addedGrants = memberGrants.filter((grant) => !currentGrantByUserId.has(grant.userId));

  for (const userId of [...removedUserIds, ...changedGrants.map((grant) => grant.userId)]) {
    await invokeAuthorizationAction(context, 'removeRoleUser', {
      roleCode: role.code,
      userCode: userId,
    });
  }

  for (const grant of [...addedGrants, ...changedGrants]) {
    await invokeAuthorizationAction(
      context,
      'addRoleUser',
      buildRoleUserRecord(role, usersById, grant),
    );
  }
}

function collectCurrentRoleMenuIds(roleId: string): Set<string> {
  return new Set(
    getPermissionRoleCommandState().menuRoleGrants.flatMap((grant) =>
      grant.roleIds.includes(roleId) ? [grant.menuId] : [],
    ),
  );
}

async function syncRoleMenuPermissions(context: PluginContext, payload: unknown) {
  const expectedGeneration = context.backend?.captureProjectGeneration?.();
  const { roleId, menuIds } = requireMenuPermissionPayload(payload);
  const role = findCommandRole(roleId);
  const currentMenuIds = collectCurrentRoleMenuIds(role.id);
  const nextMenuIds = new Set(menuIds);
  const removedMenuIds = [...currentMenuIds].filter((menuId) => !nextMenuIds.has(menuId));
  const addedMenuIds = [...nextMenuIds].filter((menuId) => !currentMenuIds.has(menuId));

  for (const menuId of removedMenuIds) {
    await invokeAuthorizationAction(context, 'removeRolePower', {
      roleCode: role.code,
      optApiId: menuId,
      powerType: 'M',
      expectedGeneration,
    });
  }

  for (const menuId of addedMenuIds) {
    await invokeAuthorizationAction(context, 'addRolePower', {
      roleCode: role.code,
      optApiId: menuId,
      powerType: 'M',
      optScopeCodes: null,
      expectedGeneration,
    });
  }
}

function encodeDataScope(scope: PermissionRoleDataScope | undefined): string | null {
  if (!scope) {
    throw createDisplayError(() => permissionText('theAPIHasNoExplicitDataScopeConfiguration'));
  }
  if (scope.mode === 'all') {
    return 'all';
  }
  if (scope.mode === 'none') {
    return '';
  }
  const scopeCodes = scope.scopeCodes.map((code) => code.trim()).filter(Boolean);
  if (scopeCodes.length === 0) {
    throw createDisplayError(() => permissionText('selectedDataScopeModeRequiresAtLeastOneScope'));
  }
  return scopeCodes.join(',');
}

function indexDataScopesByApiId(
  scopes: PermissionRoleDataScope[],
): Map<string, PermissionRoleDataScope> {
  return new Map(scopes.map((scope) => [scope.apiId, scope]));
}

async function syncRoleApiDataPermissions(context: PluginContext, payload: unknown) {
  const expectedGeneration = context.backend?.captureProjectGeneration?.();
  const { roleId, apiIds, dataScopes, menuIds } = requireApiDataPermissionPayload(payload);
  const role = findCommandRole(roleId);
  let state = getPermissionRoleCommandState();
  let currentGrant = state.apiGrants.find((item) => item.roleId === role.id);
  if (!currentGrant?.fingerprint) {
    // 整体加载时若后端暂不可用，该角色授权会被跳过；此处按需回读一次自动恢复
    let recoveryError: unknown;
    try {
      await refreshRoleApiPowerGrant(context, role.code);
      currentGrant = getPermissionRoleCommandState().apiGrants.find(
        (item) => item.roleId === role.id,
      );
    } catch (error) {
      recoveryError = error;
    }
    if (!currentGrant?.fingerprint) {
      throw createDisplayError(() =>
        recoveryError instanceof Error && recoveryError.message
          ? permissionText('apiPermissionsReloadFailed', { reason: recoveryError.message })
          : permissionText('aPIPermissionsHaveNotBeenFullyReloadedRefreshAndRetry'),
      );
    }
  }
  if (!getPermissionStateSnapshot().apiResourcesLoaded) {
    await refreshPermissionApiResources(context);
    state = getPermissionRoleCommandState();
  }
  if (!getPermissionStateSnapshot().apiResourcesLoaded)
    throw createDisplayError(() => permissionText('theAPIListIsIncompleteRefreshAndRetry'));
  const nextScopes = indexDataScopesByApiId(dataScopes);
  const collectModules = (menus: typeof state.menus): string[] =>
    menus.flatMap((menu) => [menu.id, ...collectModules(menu.children ?? [])]);
  return await invokeAuthorizationAction(context, 'syncRoleApiPowers', {
    roleCode: role.code,
    expectedGeneration,
    applicationId: requireBackendApplicationId(context),
    managedApiIds: state.apiResources.map((resource) => resource.id),
    managedModuleIds: menuIds === undefined ? [] : collectModules(state.menus),
    expectedFingerprint: currentGrant.fingerprint,
    powers: [
      ...apiIds.map((apiId) => ({
        optApiId: apiId,
        powerType: 'A',
        optScopeCodes: encodeDataScope(nextScopes.get(apiId)),
      })),
      ...(menuIds ?? []).map((moduleId) => ({
        powerType: 'M',
        optApiId: moduleId,
        optScopeCodes: null,
      })),
    ],
  });
}

export const permissionCommands: PluginCommandContribution[] = [
  {
    id: 'permission.menu.syncGeneratedMenus',
    get title() {
      return permissionText('syncAIGeneratedMenus');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText(
        'synchronizeAIGeneratedMenuDefinitionsToBackendModuleInfoAndModulePermissions',
      );
    },
    execute: async (context, payload) => {
      const rawPageOptions = queryPermissionPageFileOptions(
        getPluginStorageAccess(context).filesystem,
      );
      const normalizedPayload = normalizeGeneratedMenuSyncPayload(payload);
      const result = await syncGeneratedPermissionMenus(
        getPluginBackendAccess(context),
        normalizedPayload,
        {
          pageComponentValues: rawPageOptions
            ? collectPageFileOptionValues(rawPageOptions)
            : undefined,
        },
      );
      if (normalizedPayload.openAfterSync) {
        await context.commands?.execute?.('workbench.openView', {
          viewId: 'permission.menu',
          get label() {
            return permissionText('businessModules');
          },
          params: { refreshKey: Date.now() },
        });
        await context.commands?.execute?.('workbench.openPrimaryPanel', {
          panelId: 'dictionary',
        });
      }
      return result;
    },
  },
  {
    id: 'permission.menu.getSyncContext',
    get title() {
      return permissionText('readAIMenuSynchronizationContext');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText(
        'readBackendMenusAssignableRolesAndPageOptionsBeforeSynchronizingAIMenus',
      );
    },
    execute: async (context) => {
      const rawPageOptions = queryPermissionPageFileOptions(
        getPluginStorageAccess(context).filesystem,
      );
      return await loadGeneratedPermissionMenuSyncContext(getPluginBackendAccess(context), {
        pageOptions: rawPageOptions ? buildPageFileOptions(rawPageOptions) : undefined,
      });
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.getState,
    get title() {
      return permissionText('readRoleManagementState');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('readRolesUsersMenuPermissionsAPIPermissionsAndDataScopes');
    },
    execute: () => getPermissionRoleCommandState(),
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.create,
    get title() {
      return permissionText('addRole');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('createAStandardRoleWithCodeNameAndDescription');
    },
    execute: async (context, payload) => {
      const values = requireRoleEditValues(payload, true);
      const result = await invokeAuthorizationAction(
        context,
        'create',
        buildRoleRecord(context, values),
      );
      const code =
        isRecord(result) && typeof result.roleCode === 'string'
          ? result.roleCode.trim()
          : values.code;
      if (!code)
        throw createDisplayError(() =>
          permissionText('roleCreatedButNoRoleCodeWasReturnedRefreshTheRoleList'),
        );
      return executeCreatePermissionRoleCommand({ ...values, code });
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.update,
    get title() {
      return permissionText('updateRole');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('updateCodeNameAndDescriptionForAStandardRole');
    },
    execute: async (context, payload) => {
      const { roleId, values } = requireRoleUpdatePayload(payload);
      assertEditableRole(findCommandRole(roleId));
      await invokeAuthorizationAction(context, 'update', buildRoleRecord(context, values));
      return executeUpdatePermissionRoleCommand({ roleId, values });
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.delete,
    get title() {
      return permissionText('deleteRole');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('deleteAStandardRoleAndItsMenuAPIAndDataScopePermissions');
    },
    execute: async (context, payload) => {
      const record = requirePayloadRecord(payload);
      const role = findCommandRole(requireRoleId(record));
      assertEditableRole(role);
      await invokeAuthorizationAction(context, 'delete', { roleCode: role.code });
      return executeDeletePermissionRoleCommand(payload);
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.saveMembers,
    get title() {
      return permissionText('saveRoleUsers');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('saveAssociatedRoleUsersAndMemberAuthorizationDescriptions');
    },
    execute: async (context, payload) => {
      await syncRoleMembers(context, payload);
      return executeSavePermissionRoleMembersCommand(payload);
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.saveMenuPermissions,
    get title() {
      return permissionText('saveRoleMenuPermissions');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('saveMenuPermissionsForTheSpecifiedRole');
    },
    execute: async (context, payload) => {
      await syncRoleMenuPermissions(context, payload);
      return executeSavePermissionRoleMenuPermissionsCommand(payload);
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions,
    get title() {
      return permissionText('saveRoleAPIDataPermissions');
    },
    get category() {
      return permissionText('permissionCategory');
    },
    get description() {
      return permissionText('saveAPIPermissionsAndDataScopesForTheSpecifiedRole');
    },
    execute: async (context, payload) => {
      const result = await syncRoleApiDataPermissions(context, payload);
      const record = isRecord(result) ? result : {};
      if (!Array.isArray(record.powers) || typeof record.fingerprint !== 'string') {
        throw createDisplayError(() =>
          permissionText('theAuthorizationResponseIsIncompleteRefreshToConfirmTheSavedResult'),
        );
      }
      const allPowers = record.powers.filter(isRecord);
      const powers = allPowers.filter((power) => power.powerType === 'A');
      const roleId = requireRoleId(requirePayloadRecord(payload));
      const manageableApiIds = new Set(
        getPermissionRoleCommandState().apiResources.map((resource) => resource.id),
      );
      const nextPayload = {
        roleId,
        menuIds: allPowers
          .filter((power) => power.powerType === 'M')
          .map((power) => String(power.optApiId)),
        apiIds: powers.flatMap((power) =>
          typeof power.optApiId === 'string' &&
          power.optApiId.trim() &&
          manageableApiIds.has(power.optApiId.trim())
            ? [power.optApiId.trim()]
            : [],
        ),
        dataScopes: powers.flatMap((power): PermissionRoleDataScope[] => {
          const apiId = typeof power.optApiId === 'string' ? power.optApiId.trim() : '';
          if (!apiId || !manageableApiIds.has(apiId)) return [];
          const rawScopeCodes =
            power.optScopeCodes === null || power.optScopeCodes === undefined
              ? null
              : String(power.optScopeCodes);
          const decoded = decodeRawScopeCodes(rawScopeCodes);
          return [
            {
              roleId,
              apiId,
              mode: decoded.mode,
              scopeCodes: decoded.scopeCodes,
              rawScopeCodes,
            },
          ];
        }),
      };
      const saved = executeSavePermissionRoleApiDataPermissionsCommand(nextPayload);
      const fingerprint = typeof record.fingerprint === 'string' ? record.fingerprint : '';
      const snapshot = getPermissionStateSnapshot();
      // 保存成功后同步更新本地状态，避免刷新页面后数据丢失
      snapshot.setApiGrants((grants) =>
        grants.map((grant) =>
          grant.roleId === roleId ? { ...grant, apiIds: nextPayload.apiIds, fingerprint } : grant,
        ),
      );
      snapshot.setDataScopes((scopes) => [
        ...scopes.filter((scope) => scope.roleId !== roleId),
        ...nextPayload.dataScopes,
      ]);
      return saved;
    },
  },
];
