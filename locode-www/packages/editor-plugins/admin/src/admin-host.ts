import { adminText } from './i18n';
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
  'listTenantModels',
  'saveTenantModel',
  'deleteTenantModel',
  'setTenantModelDefault',
  'discoverTenantModels',
  'testTenantModel',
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
    return { ok: false, reason: adminText('adminRequestObjectRequired') };
  }

  const viewId = payload.viewId;
  const pageModule = getAdminPageModule(viewId);
  if (!pageModule) {
    return { ok: false, reason: adminText('invalidAdminView') };
  }

  if (!isAdminHostAction(payload.action)) {
    return { ok: false, reason: adminText('invalidAdminAction') };
  }

  if (payload.authorizationScope !== pageModule.authorizationScope) {
    return { ok: false, reason: adminText('adminScopeMismatch') };
  }

  if (payload.params !== undefined && !isRecord(payload.params)) {
    return { ok: false, reason: adminText('adminParamsObjectRequired') };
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
      get reason() {
        return typeof value.reason === 'string' ? value.reason : undefined;
      },
      data: value.data,
    };
  }
  return {
    ok: false,
    get reason() {
      return adminText('invalidAdminResponse');
    },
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
    return {
      ok: false,
      get reason() {
        return adminText('adminHostUnavailable');
      },
    };
  }

  const result = await commandAccess.execute(
    ADMIN_HOST_COMMAND_ID,
    buildAdminHostInvokeRequest(pageModule, action, params),
  );
  return normalizeAdminHostInvokeResult(result);
}
