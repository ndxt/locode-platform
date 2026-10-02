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
    : '宿主命令执行失败。';
}

function getBackendApplicationId(context: PluginContext): string {
  return context.backend?.applicationId?.trim() ?? '';
}

function requireBackendApplicationId(context: PluginContext): string {
  const applicationId = getBackendApplicationId(context);
  if (!applicationId) {
    throw new Error('当前环境缺少 applicationId，无法保存角色。');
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
    throw new Error('当前环境未接入宿主命令，无法保存角色管理数据。');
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
    throw new Error(isRecord(result) ? readResultMessage(result) : '宿主命令执行失败。');
  }
  return result.data;
}

function findCommandRole(roleId: string): PermissionRole {
  const role = getPermissionRoleCommandState().roles.find((item) => item.id === roleId);
  if (!role) {
    throw new Error('角色不存在。');
  }
  return role;
}

function assertEditableRole(role: PermissionRole) {
  if (role.kind !== 'normal') {
    throw new Error('匿名和公共角色不允许编辑。');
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
    throw new Error('接口缺少明确数据范围配置。');
  }
  if (scope.mode === 'all') {
    return 'all';
  }
  if (scope.mode === 'none') {
    return '';
  }
  const scopeCodes = scope.scopeCodes.map((code) => code.trim()).filter(Boolean);
  if (scopeCodes.length === 0) {
    throw new Error('指定数据范围模式必须至少勾选一个数据范围。');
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
      throw new Error(
        recoveryError instanceof Error && recoveryError.message
          ? `接口权限回读失败：${recoveryError.message}`
          : '接口权限尚未完整回读，请刷新后重试。',
      );
    }
  }
  if (!getPermissionStateSnapshot().apiResourcesLoaded) {
    await refreshPermissionApiResources(context);
    state = getPermissionRoleCommandState();
  }
  if (!getPermissionStateSnapshot().apiResourcesLoaded)
    throw new Error('接口清单尚未完整加载，请刷新后重试。');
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
    title: '同步 AI 生成菜单',
    category: 'Permission',
    description: '将 AI 生成的菜单定义同步到后台 ModuleInfo 和模块权限。',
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
          label: '业务模块',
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
    title: '读取 AI 菜单同步上下文',
    category: 'Permission',
    description: '读取后台菜单、可授权角色和页面选项，供 AI 同步菜单前确认现状。',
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
    title: '读取角色管理状态',
    category: 'Permission',
    description: '读取角色、用户、菜单权限、接口权限和数据范围等角色管理状态。',
    execute: () => getPermissionRoleCommandState(),
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.create,
    title: '新增角色',
    category: 'Permission',
    description: '新增普通角色，支持编码、名称和描述。',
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
      if (!code) throw new Error('角色已创建，但后台未返回角色编码，请刷新角色列表。');
      return executeCreatePermissionRoleCommand({ ...values, code });
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.update,
    title: '更新角色',
    category: 'Permission',
    description: '更新普通角色的编码、名称和描述。',
    execute: async (context, payload) => {
      const { roleId, values } = requireRoleUpdatePayload(payload);
      assertEditableRole(findCommandRole(roleId));
      await invokeAuthorizationAction(context, 'update', buildRoleRecord(context, values));
      return executeUpdatePermissionRoleCommand({ roleId, values });
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.delete,
    title: '删除角色',
    category: 'Permission',
    description: '删除普通角色，并同步清理菜单、接口和数据范围授权。',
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
    title: '保存角色用户',
    category: 'Permission',
    description: '保存角色关联用户和成员授权说明。',
    execute: async (context, payload) => {
      await syncRoleMembers(context, payload);
      return executeSavePermissionRoleMembersCommand(payload);
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.saveMenuPermissions,
    title: '保存角色菜单权限',
    category: 'Permission',
    description: '保存指定角色的菜单权限。',
    execute: async (context, payload) => {
      await syncRoleMenuPermissions(context, payload);
      return executeSavePermissionRoleMenuPermissionsCommand(payload);
    },
  },
  {
    id: PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions,
    title: '保存角色接口数据权限',
    category: 'Permission',
    description: '保存指定角色的接口授权和数据范围。',
    execute: async (context, payload) => {
      const result = await syncRoleApiDataPermissions(context, payload);
      const record = isRecord(result) ? result : {};
      if (!Array.isArray(record.powers) || typeof record.fingerprint !== 'string') {
        throw new Error('授权响应不完整，请刷新后确认保存结果。');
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
