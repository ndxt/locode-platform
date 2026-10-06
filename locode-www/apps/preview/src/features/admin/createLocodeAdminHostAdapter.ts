import { adminHostText } from './i18n';
import type { AdminHostAdapter, AdminHostRuntimeContext } from '@shenbi/editor-plugin-admin';

function compactRuntimeContext(runtimeContext: AdminHostRuntimeContext) {
  return {
    ...(runtimeContext.projectId ? { projectId: runtimeContext.projectId } : {}),
    ...(runtimeContext.applicationId ? { applicationId: runtimeContext.applicationId } : {}),
    ...(runtimeContext.topUnit ? { topUnit: runtimeContext.topUnit } : {}),
    ...(runtimeContext.userCode ? { userCode: runtimeContext.userCode } : {}),
    ...(runtimeContext.authorizationScope
      ? { authorizationScope: runtimeContext.authorizationScope }
      : {}),
    ...(runtimeContext.businessDomain ? { businessDomain: runtimeContext.businessDomain } : {}),
    ...(runtimeContext.viewId ? { viewId: runtimeContext.viewId } : {}),
    ...(runtimeContext.hostNamespace ? { hostNamespace: runtimeContext.hostNamespace } : {}),
    ...(runtimeContext.source ? { source: runtimeContext.source } : {}),
  };
}

export function createLocodeAdminHostAdapter(): AdminHostAdapter {
  return {
    id: 'locode.admin-host.placeholder',
    order: 20,
    supports: ({ pageModule }) => pageModule.hostNamespace.startsWith('admin.'),
    invoke: ({ request, pageModule, runtimeContext }) => ({
      ok: false,
      get reason() {
        return adminHostText('locodeAdapterReserved', {
          namespace: pageModule.hostNamespace,
          action: request.action,
        });
      },
      data: {
        viewId: request.viewId,
        action: request.action,
        authorizationScope: request.authorizationScope,
        hostNamespace: pageModule.hostNamespace,
        runtimeContext: compactRuntimeContext(runtimeContext),
      },
    }),
  };
}
