import type {
  AdminHostAction,
  AdminHostInvokeParseResult,
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
  AdminPageModule,
} from './types';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { getAdminPageModule } from './admin-page-modules';

export type { AdminHostInvokeParseResult };

export const ADMIN_HOST_COMMAND_ID = 'admin.invoke';

const ADMIN_HOST_ACTIONS: AdminHostAction[] = [
  'resourceState',
  'list',
  'listAll',
  'refresh',
  'detail',
  'create',
  'update',
  'delete',
  'deletePreview',
  'exactQueryUser',
  'changeUserPassword',
  'acceptUserApply',
  'rejectUserApply',
  'testConnection',
  'getSoapNamespace',
  'previewTableSql',
  'queryMetaTables',
  'reverseSyncDatabase',
  'updateTableColumnsFromSql',
  'batchUpdateTableAttrs',
  'batchCreateTableColumn',
  'setTableField',
  'batchUpdateTableField',
  'batchRemoveTableField',
  'getMetaTable',
  'setMetaTable',
  'listTableFields',
  'listTableRelations',
  'createTableRelation',
  'updateTableRelation',
  'deleteTableRelation',
  'publishTable',
  'publishDatabase',
  'revertTables',
  'listLdapDirectories',
  'createLdapDirectory',
  'updateLdapDirectory',
  'deleteLdapDirectory',
  'syncLdapDirectory',
  'import',
  'export',
  'preview',
  'openIde',
  'openDocuments',
  'changeManager',
  'createLocalDatabase',
  'listServices',
  'listDictionaries',
  'listRoleUsers',
  'addRoleUser',
  'removeRoleUser',
  'listRolePowers',
  'addRolePower',
  'removeRolePower',
  'syncRoleApiPowers',
  'listPermissionTree',
  'listUserOptions',
  'listUnitOptions',
  'listResourceOptions',
  'listDictionaryOptions',
  'uploadLogo',
  'getProfile',
  'uploadAvatar',
  'loadVerifyCaptcha',
  'sendVerifyCode',
  'updateSelf',
  'changePhone',
  'changeEmail',
  'changeLoginName',
  'changePassword',
  'blankOutAccount',
  'loginInfos',
  'cancelAutoLogin',
  'deleteLoginInfo',
  'canCreateTenant',
  'listTenants',
  'listAvailableTenants',
  'quitTenant',
  'cancelJoinTenant',
  'applyJoinTenant',
  'acceptTenant',
  'rejectTenant',
  'addDispense',
  'removeDispense',
  'syncResources',
  'syncTables',
  'syncFields',
  'syncRows',
  'deleteBatch',
  'listCalendarMonth',
  'getCurrentTenant',
  'listTenantAdmins',
  'setTenantAdmin',
  'removeTenantAdmin',
  'transferTenantOwner',
  'blankOutTenant',
  'configTenantQuota',
  'listApplicationOptions',
  'uploadApk',
  'downloadApk',
];
const ADMIN_HOST_ACTION_SET = new Set<AdminHostAction>(ADMIN_HOST_ACTIONS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isAdminHostAction(value: unknown): value is AdminHostAction {
  return typeof value === 'string' && ADMIN_HOST_ACTION_SET.has(value as AdminHostAction);
}

export function buildAdminHostInvokeRequest(
  pageModule: AdminPageModule,
  action: AdminHostAction,
  params?: Record<string, unknown> | undefined,
): AdminHostInvokeRequest {
  const request: AdminHostInvokeRequest = {
    viewId: pageModule.viewId,
    action,
    authorizationScope: pageModule.authorizationScope,
  };
  if (params) {
    request.params = params;
  }
  return request;
}

export function parseAdminHostInvokeRequest(payload: unknown): AdminHostInvokeParseResult {
  if (!isRecord(payload)) {
    return { ok: false, reason: 'admin.invoke 请求必须是对象' };
  }

  const viewId = payload.viewId;
  const pageModule = getAdminPageModule(viewId);
  if (!pageModule) {
    return { ok: false, reason: '无效的 admin viewId' };
  }

  if (!isAdminHostAction(payload.action)) {
    return { ok: false, reason: '无效的 admin action' };
  }

  if (payload.authorizationScope !== pageModule.authorizationScope) {
    return { ok: false, reason: 'admin 鉴权范围与页面模块不匹配' };
  }

  if (payload.params !== undefined && !isRecord(payload.params)) {
    return { ok: false, reason: 'admin.invoke params 必须是对象' };
  }

  return {
    ok: true,
    pageModule,
    request: buildAdminHostInvokeRequest(pageModule, payload.action, payload.params),
  };
}

export function normalizeAdminHostInvokeResult(value: unknown): AdminHostInvokeResult {
  if (isRecord(value) && typeof value.ok === 'boolean') {
    return {
      ok: value.ok,
      reason: typeof value.reason === 'string' ? value.reason : undefined,
      data: value.data,
    };
  }
  return {
    ok: false,
    reason: 'admin.invoke 返回格式无效',
    data: value,
  };
}

export async function invokeAdminHostAction(
  pluginContext: PluginContext,
  pageModule: AdminPageModule,
  action: AdminHostAction,
  params?: Record<string, unknown> | undefined,
): Promise<AdminHostInvokeResult> {
  const commandAccess = getPluginCommandAccess(pluginContext);
  if (!commandAccess.canExecute()) {
    return { ok: false, reason: 'admin 宿主命令不可用' };
  }

  const result = await commandAccess.execute(
    ADMIN_HOST_COMMAND_ID,
    buildAdminHostInvokeRequest(pageModule, action, params),
  );
  return normalizeAdminHostInvokeResult(result);
}
