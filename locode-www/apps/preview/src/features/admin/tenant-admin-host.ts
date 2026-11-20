import { adminText, adminHostText } from './i18n';
/**
 * Admin host adapter for `admin.tenant.current` (当前租户) and `admin.tenant` (租户管理).
 *
 * Tenant endpoints:
 *   list:    GET  /apis/sys/tenant/list
 *   stat:    GET  /apis/sys/tenant/stat/{topUnit}
 *   create:  POST /apis/sys/tenant
 *   update:  PUT  /apis/sys/tenant
 *   delete:  POST /apis/sys/tenant/blankOut
 */

import {
  isPlatformModelSettings,
  type AdminHostAdapter,
  type AdminHostAdapterContext,
  type AdminHostInvokeResult,
} from '@shenbi/editor-plugin-admin';
import { LOCODE_ADMIN_APPLICATION_COMMAND_IDS } from './application-admin-host';
import { LOCODE_ADMIN_USER_COMMAND_IDS } from './user-admin-host';
import { LOCODE_ADMIN_UNIT_COMMAND_IDS } from './unit-admin-host';
import {
  buildListData,
  buildListParams,
  createLocodeAdminHostAdapter,
  defaultListNormalizer,
  extractPageParams,
  firstQueryString,
  missingTopUnitResult,
  pickString,
  type AdminCommandExecutor,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';

export const LOCODE_ADMIN_TENANT_COMMAND_IDS = {
  list: 'locode.admin.tenant.list',
  get: 'locode.admin.tenant.get',
  stat: 'locode.admin.tenant.stat',
  create: 'locode.admin.tenant.create',
  update: 'locode.admin.tenant.update',
  delete: 'locode.admin.tenant.delete',
  listAdmins: 'locode.admin.tenant.listAdmins',
  setAdmin: 'locode.admin.tenant.setAdmin',
  removeAdmin: 'locode.admin.tenant.removeAdmin',
  transferOwner: 'locode.admin.tenant.transferOwner',
  configQuota: 'locode.admin.tenant.configQuota',
  listModels: 'locode.admin.tenant.listModels',
  saveModel: 'locode.admin.tenant.saveModel',
  deleteModel: 'locode.admin.tenant.deleteModel',
  setDefaultModelProvider: 'locode.admin.tenant.setDefaultModelProvider',
  discoverModels: 'locode.admin.tenant.discoverModels',
  testModel: 'locode.admin.tenant.testModel',
} as const;

const MODEL_COMMANDS = {
  listTenantModels: LOCODE_ADMIN_TENANT_COMMAND_IDS.listModels,
  saveTenantModel: LOCODE_ADMIN_TENANT_COMMAND_IDS.saveModel,
  deleteTenantModel: LOCODE_ADMIN_TENANT_COMMAND_IDS.deleteModel,
  setTenantModelDefault: LOCODE_ADMIN_TENANT_COMMAND_IDS.setDefaultModelProvider,
  discoverTenantModels: LOCODE_ADMIN_TENANT_COMMAND_IDS.discoverModels,
  testTenantModel: LOCODE_ADMIN_TENANT_COMMAND_IDS.testModel,
};

function supportsTenantAction(context: AdminHostAdapterContext): boolean {
  if (context.pageModule.viewId === 'admin.tenant.models') {
    return Object.hasOwn(MODEL_COMMANDS, context.request.action);
  }
  return (
    (context.pageModule.viewId === 'admin.tenant.current' ||
      context.pageModule.viewId === 'admin.tenant') &&
    [
      'list',
      'refresh',
      'detail',
      'create',
      'update',
      'delete',
      'getCurrentTenant',
      'listTenantAdmins',
      'setTenantAdmin',
      'removeTenantAdmin',
      'transferTenantOwner',
      'blankOutTenant',
      'configTenantQuota',
      'listUserOptions',
      'listUnitOptions',
      'uploadLogo',
    ].includes(context.request.action)
  );
}

function buildListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const q: Record<string, unknown> = {};
  const tenantName = firstQueryString(input.query, ['tenantName', 'keyword']);
  const topUnit = firstQueryString(input.query, ['topUnit']);
  if (tenantName) q['(like)tenantName_lk'] = tenantName;
  if (topUnit) q['(like)topUnit_lk'] = topUnit;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  return q;
}

function normalizeTenantListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function normalizeTenantRow(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const topUnit = pickString(row, 'topUnit');
  const tenantName = pickString(row, 'tenantName');
  if (!topUnit && !tenantName) return undefined;
  return { ...row, id: topUnit ?? '', key: topUnit ?? '' };
}

function mergeTenantWithStat(tenant: unknown, stat: unknown): Record<string, unknown> {
  const tenantRecord =
    tenant && typeof tenant === 'object' && !Array.isArray(tenant)
      ? (tenant as Record<string, unknown>)
      : {};
  const statRecord =
    stat && typeof stat === 'object' && !Array.isArray(stat)
      ? (stat as Record<string, unknown>)
      : {};
  return { ...tenantRecord, ...statRecord };
}

export function createLocodeTenantAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.tenant-host',
    order: 3,
    supports: supportsTenantAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;

      switch (request.action) {
        case 'listTenantModels':
        case 'saveTenantModel':
        case 'setTenantModelDefault':
        case 'discoverTenantModels':
        case 'testTenantModel':
        case 'deleteTenantModel': {
          if (!topUnit) {
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          }
          const data = await executeCommand(MODEL_COMMANDS[request.action], {
            ...request.params,
            topUnit,
            scope: isPlatformModelSettings(runtimeContext) ? 'platform' : 'tenant',
          });
          return { ok: true, data };
        }
        case 'list':
        case 'refresh': {
          if (pageModule.viewId === 'admin.tenant.current') {
            if (!topUnit)
              return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
            const [tenant, stat] = await Promise.all([
              executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.get, { topUnit }),
              executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.stat, { topUnit }),
            ]);
            return { ok: true, data: mergeTenantWithStat(tenant, stat) };
          }
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.list,
            buildListQuery(params),
          );
          const result = normalizeTenantListResult(payload);
          result.rows = result.rows.map(normalizeTenantRow).filter(Boolean) as Record<
            string,
            unknown
          >[];
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'getCurrentTenant': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const [tenant, stat] = await Promise.all([
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.get, { topUnit }),
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.stat, { topUnit }),
          ]);
          return { ok: true, data: mergeTenantWithStat(tenant, stat) };
        }

        case 'detail': {
          const targetTopUnit =
            pickString(
              (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
              'topUnit',
            ) ?? topUnit;
          if (!targetTopUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const [tenant, stat] = await Promise.all([
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.get, { topUnit: targetTopUnit }),
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.stat, { topUnit: targetTopUnit }),
          ]);
          return { ok: true, data: mergeTenantWithStat(tenant, stat) };
        }

        case 'listTenantAdmins': {
          const targetTopUnit =
            pickString((request.params ?? {}) as Record<string, unknown>, 'topUnit') ?? topUnit;
          if (!targetTopUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const page = extractPageParams(request.params);
          const payload: Record<string, unknown> = { topUnit: targetTopUnit };
          if (page?.pageNo !== undefined) payload.pageNo = page.pageNo;
          if (page?.pageSize !== undefined) payload.pageSize = page.pageSize;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.listAdmins, {
            ...payload,
          });
          return { ok: true, data: result };
        }

        case 'setTenantAdmin': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.setAdmin, body);
          return {
            ok: true,
            get reason() {
              return adminText('saved');
            },
            data: result,
          };
        }

        case 'removeTenantAdmin': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.removeAdmin, body);
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
            data: result,
          };
        }

        case 'transferTenantOwner': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.transferOwner, body);
          return {
            ok: true,
            get reason() {
              return adminHostText('transferred');
            },
            data: result,
          };
        }

        case 'uploadLogo': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const body = (request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_APPLICATION_COMMAND_IDS.uploadLogo, {
            topUnit,
            ...body,
          });
          return {
            ok: true,
            get reason() {
              return adminHostText('uploaded');
            },
            data: result,
          };
        }

        case 'blankOutTenant': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.delete, body);
          return {
            ok: true,
            get reason() {
              return adminHostText('canceled');
            },
            data: result,
          };
        }

        case 'configTenantQuota': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.configQuota, body);
          return {
            ok: true,
            get reason() {
              return adminText('saved');
            },
            data: result,
          };
        }

        case 'listUserOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'listUnitOptions': {
          if (!topUnit)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(LOCODE_ADMIN_UNIT_COMMAND_IDS.listUnitOptions, {
            topUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'create': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.create, body);
          return {
            ok: true,
            get reason() {
              return adminHostText('created');
            },
            data: result,
          };
        }

        case 'update': {
          const body = (request.params?.record ?? request.params ?? {}) as Record<string, unknown>;
          const result = await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.update, body);
          return {
            ok: true,
            get reason() {
              return adminHostText('updated');
            },
            data: result,
          };
        }

        case 'delete': {
          const topUnitVal = pickString(
            (request.params?.record ?? request.params ?? {}) as Record<string, unknown>,
            pageModule.layout.primaryKey,
          );
          if (!topUnitVal)
            return {
              ok: false,
              get reason() {
                return adminHostText('missingPrimaryKey', { fields: 'topUnit' });
              },
            };
          await executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.delete, { topUnit: topUnitVal });
          return {
            ok: true,
            get reason() {
              return adminText('deleted');
            },
          };
        }

        default:
          return {
            ok: false,
            get reason() {
              return adminHostText('actionUnsupported', { action: request.action });
            },
          };
      }
    },
  });
}
