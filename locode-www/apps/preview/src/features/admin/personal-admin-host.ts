/**
 * Admin host adapter for `admin.personalSettings` (个人设置).
 *
 * All data access is delegated through host commands in App.tsx.
 */

import type {
  AdminHostAdapter,
  AdminHostAdapterContext,
  AdminHostInvokeResult,
} from '@shenbi/editor-plugin-admin';
import {
  buildListData,
  buildListParams,
  createLocodeAdminHostAdapter,
  defaultListNormalizer,
  firstQueryString,
  missingTopUnitResult,
  pickString,
  type AdminCommandExecutor,
  type AdminListCommandParams,
  type AdminListCommandResult,
} from './locode-admin-utils';
import { LOCODE_ADMIN_TENANT_COMMAND_IDS } from './tenant-admin-host';
import { LOCODE_ADMIN_USER_COMMAND_IDS } from './user-admin-host';

export const LOCODE_ADMIN_PERSONAL_COMMAND_IDS = {
  getProfile: 'locode.admin.personal.getProfile',
  uploadAvatar: 'locode.admin.personal.uploadAvatar',
  loadVerifyCaptcha: 'locode.admin.personal.loadVerifyCaptcha',
  sendVerifyCode: 'locode.admin.personal.sendVerifyCode',
  updateSelf: 'locode.admin.personal.updateSelf',
  changePhone: 'locode.admin.personal.changePhone',
  changeEmail: 'locode.admin.personal.changeEmail',
  changeLoginName: 'locode.admin.personal.changeLoginName',
  changePassword: 'locode.admin.personal.changePassword',
  blankOutAccount: 'locode.admin.personal.blankOutAccount',
  loginInfos: 'locode.admin.personal.loginInfos',
  cancelAutoLogin: 'locode.admin.personal.cancelAutoLogin',
  deleteLoginInfo: 'locode.admin.personal.deleteLoginInfo',
  canCreateTenant: 'locode.admin.personal.canCreateTenant',
  createTenant: 'locode.admin.personal.createTenant',
  listTenants: 'locode.admin.personal.listTenants',
  listAvailableTenants: 'locode.admin.personal.listAvailableTenants',
  quitTenant: 'locode.admin.personal.quitTenant',
  cancelJoinTenant: 'locode.admin.personal.cancelJoinTenant',
  applyJoinTenant: 'locode.admin.personal.applyJoinTenant',
  acceptTenant: 'locode.admin.personal.acceptTenant',
  rejectTenant: 'locode.admin.personal.rejectTenant',
} as const;

function supportsPersonalAction(context: AdminHostAdapterContext): boolean {
  return (
    context.pageModule.viewId === 'admin.personalSettings' &&
    [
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
      'detail',
      'create',
      'update',
      'quitTenant',
      'cancelJoinTenant',
      'applyJoinTenant',
      'acceptTenant',
      'rejectTenant',
      'transferTenantOwner',
      'blankOutTenant',
      'listUserOptions',
    ].includes(context.request.action)
  );
}

function normalizeTenantListResult(payload: unknown): AdminListCommandResult {
  return defaultListNormalizer(payload);
}

function getRequestRecord(params: Record<string, unknown> | undefined): Record<string, unknown> {
  const record = params?.record;
  return record && typeof record === 'object' && !Array.isArray(record)
    ? (record as Record<string, unknown>)
    : (params ?? {});
}

function buildTenantListQuery(input: AdminListCommandParams): Record<string, unknown> {
  const applyType = firstQueryString(input.query, ['mode', 'applyType']);
  const tenantName = firstQueryString(input.query, ['tenantName', 'keyword']);
  const q: Record<string, unknown> = {
    topUnit: input.topUnit,
    mode: applyType ?? 'O',
  };
  if (tenantName) q['(like)tenantName_lk'] = tenantName;
  if (input.page?.pageNo) q.pageNo = input.page.pageNo;
  if (input.page?.pageSize) q.pageSize = input.page.pageSize;
  if (applyType === 'U') {
    q.applyType = 'U';
    q['applyStates[]'] = ['A', 'R'];
  } else if (applyType === 'T') {
    q.applyType = 'T';
    q['applyStates[]'] = ['A'];
  }
  return q;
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

export function createLocodePersonalAdminHostAdapter({
  executeCommand,
}: {
  executeCommand: AdminCommandExecutor;
}): AdminHostAdapter {
  return createLocodeAdminHostAdapter({
    id: 'locode.admin.personal-host',
    order: 1,
    supports: supportsPersonalAction,
    async invoke({ request, pageModule, runtimeContext }): Promise<AdminHostInvokeResult> {
      const topUnit = runtimeContext.topUnit as string | undefined;
      const userCode = runtimeContext.userCode as string | undefined;

      switch (request.action) {
        case 'getProfile': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.getProfile, {
            userCode,
            topUnit,
          });
          return { ok: true, data: result };
        }

        case 'uploadAvatar': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.uploadAvatar, {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, reason: '上传成功', data: result };
        }

        case 'loadVerifyCaptcha': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.loadVerifyCaptcha, {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, data: result };
        }

        case 'sendVerifyCode': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.sendVerifyCode, {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, data: result };
        }

        case 'updateSelf':
        case 'changePhone':
        case 'changeEmail':
        case 'changeLoginName':
        case 'changePassword': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS[request.action], {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, reason: '保存成功', data: result };
        }

        case 'blankOutAccount': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.blankOutAccount, {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, reason: '账号已注销', data: result };
        }

        case 'loginInfos': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.loginInfos, {
            topUnit,
            userCode,
            ...getRequestRecord(request.params),
          });
          return { ok: true, data: result };
        }

        case 'cancelAutoLogin':
        case 'deleteLoginInfo': {
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS[request.action], {
            ...getRequestRecord(request.params),
            topUnit,
            userCode,
          });
          return { ok: true, reason: '操作成功', data: result };
        }

        case 'canCreateTenant': {
          const result = await executeCommand(
            LOCODE_ADMIN_PERSONAL_COMMAND_IDS.canCreateTenant,
            {
              topUnit,
              userCode,
            },
          );
          return { ok: true, data: result };
        }

        case 'listTenants': {
          const params = buildListParams(topUnit, request);
          if (!params)
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          const payload = await executeCommand(
            LOCODE_ADMIN_PERSONAL_COMMAND_IDS.listTenants,
            buildTenantListQuery(params),
          );
          const result = normalizeTenantListResult(payload);
          return {
            ok: true,
            data: buildListData(pageModule, request, runtimeContext, result),
          };
        }

        case 'listAvailableTenants': {
          const result = await executeCommand(
            LOCODE_ADMIN_PERSONAL_COMMAND_IDS.listAvailableTenants,
            {
              topUnit,
              ...getRequestRecord(request.params),
            },
          );
          return { ok: true, data: result };
        }

        case 'detail': {
          const targetTopUnit = pickString(getRequestRecord(request.params), 'topUnit');
          if (!targetTopUnit) {
            return { ok: false, reason: '缺少租户代码。' };
          }
          const [tenant, stat] = await Promise.all([
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.get, { topUnit: targetTopUnit }),
            executeCommand(LOCODE_ADMIN_TENANT_COMMAND_IDS.stat, { topUnit: targetTopUnit }),
          ]);
          return { ok: true, data: mergeTenantWithStat(tenant, stat) };
        }

        case 'create': {
          const result = await executeCommand(
            LOCODE_ADMIN_PERSONAL_COMMAND_IDS.createTenant,
            getRequestRecord(request.params),
          );
          return { ok: true, reason: '创建成功', data: result };
        }

        case 'update': {
          const result = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.update,
            getRequestRecord(request.params),
          );
          return { ok: true, reason: '更新成功', data: result };
        }

        case 'configTenantQuota': {
          const result = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.configQuota,
            getRequestRecord(request.params),
          );
          return { ok: true, reason: '保存成功', data: result };
        }

        case 'transferTenantOwner': {
          const result = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.transferOwner,
            getRequestRecord(request.params),
          );
          return { ok: true, reason: '转让成功', data: result };
        }

        case 'blankOutTenant': {
          const result = await executeCommand(
            LOCODE_ADMIN_TENANT_COMMAND_IDS.delete,
            getRequestRecord(request.params),
          );
          return { ok: true, reason: '注销成功', data: result };
        }

        case 'listUserOptions': {
          const params = getRequestRecord(request.params);
          const targetTopUnit = pickString(params, 'topUnit') ?? topUnit;
          if (!targetTopUnit) {
            return missingTopUnitResult(request.viewId, request.action, pageModule.hostNamespace);
          }
          const payload = await executeCommand(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
            topUnit: targetTopUnit,
            pageSize: -1,
          });
          return { ok: true, data: payload };
        }

        case 'quitTenant': {
          const targetTopUnit = pickString(getRequestRecord(request.params), 'topUnit');
          if (!targetTopUnit) {
            return { ok: false, reason: '缺少要退出的租户代码。' };
          }
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.quitTenant, {
            topUnit: targetTopUnit,
          });
          return { ok: true, reason: '操作成功', data: result };
        }

        case 'acceptTenant':
        case 'rejectTenant': {
          const params = getRequestRecord(request.params);
          const targetTopUnit = pickString(params, 'topUnit');
          const targetUserCode = pickString(params, 'userCode') ?? userCode;
          if (!targetTopUnit) {
            return { ok: false, reason: '缺少待处理的租户代码。' };
          }
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS[request.action], {
            topUnit: targetTopUnit,
            ...(targetUserCode ? { userCode: targetUserCode } : {}),
          });
          return { ok: true, reason: '操作成功', data: result };
        }

        case 'cancelJoinTenant': {
          const params = getRequestRecord(request.params);
          const targetTopUnit = pickString(params, 'topUnit');
          const targetUserCode = pickString(params, 'userCode') ?? userCode;
          if (!targetTopUnit) {
            return { ok: false, reason: '缺少待撤销申请的租户代码。' };
          }
          const result = await executeCommand(LOCODE_ADMIN_PERSONAL_COMMAND_IDS.cancelJoinTenant, {
            topUnit: targetTopUnit,
            ...(targetUserCode ? { userCode: targetUserCode } : {}),
          });
          return { ok: true, reason: '操作成功', data: result };
        }

        case 'applyJoinTenant': {
          const params = getRequestRecord(request.params);
          const targetTopUnit = pickString(params, 'topUnit');
          if (!targetTopUnit) {
            return { ok: false, reason: '缺少要申请加入的租户代码。' };
          }
          const payload = { ...params };
          delete payload.userCode;
          payload.topUnit = targetTopUnit;
          const result = await executeCommand(
            LOCODE_ADMIN_PERSONAL_COMMAND_IDS.applyJoinTenant,
            payload,
          );
          return { ok: true, reason: '操作成功', data: result };
        }

        default:
          return { ok: false, reason: `未实现 action: ${request.action}` };
      }
    },
  });
}
