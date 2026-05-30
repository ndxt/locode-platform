import type {
  AdminAuthorizationScope,
  AdminBusinessDomain,
  AdminHostInvokeRequest,
  AdminHostInvokeResult,
  AdminPageModule,
  AdminViewId,
} from './types';

export interface AdminHostRuntimeContext {
  projectId?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  userCode?: string | undefined;
  authorizationScope?: AdminAuthorizationScope | undefined;
  businessDomain?: AdminBusinessDomain | undefined;
  viewId?: AdminViewId | undefined;
  hostNamespace?: string | undefined;
  source?: string | undefined;
}

export interface AdminHostAdapterContext {
  request: AdminHostInvokeRequest;
  pageModule: AdminPageModule;
  runtimeContext: AdminHostRuntimeContext;
}

export interface AdminHostAdapter {
  id: string;
  order?: number | undefined;
  supports: (context: AdminHostAdapterContext) => boolean;
  invoke: (
    context: AdminHostAdapterContext,
  ) => AdminHostInvokeResult | Promise<AdminHostInvokeResult>;
}

export interface AdminHostAdapterRegistry {
  adapters: readonly AdminHostAdapter[];
  invoke: (
    request: AdminHostInvokeRequest,
    pageModule: AdminPageModule,
  ) => Promise<AdminHostInvokeResult>;
}

interface CreateAdminHostAdapterRegistryOptions {
  adapters?: AdminHostAdapter[] | undefined;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

function normalizeAdapterResult(value: unknown): AdminHostInvokeResult {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Partial<AdminHostInvokeResult>;
    if (typeof record.ok === 'boolean') {
      return {
        ok: record.ok,
        reason: typeof record.reason === 'string' ? record.reason : undefined,
        data: record.data,
      };
    }
  }
  return {
    ok: false,
    reason: 'admin host adapter 返回格式无效',
    data: value,
  };
}

export function createAdminHostAdapterRegistry(
  options: CreateAdminHostAdapterRegistryOptions = {},
): AdminHostAdapterRegistry {
  const adapters = [...(options.adapters ?? [])].sort(
    (left, right) => (left.order ?? 100) - (right.order ?? 100),
  );
  const baseRuntimeContext = options.runtimeContext ?? {};

  return {
    adapters,
    async invoke(request, pageModule) {
      const context: AdminHostAdapterContext = {
        request,
        pageModule,
        runtimeContext: {
          ...baseRuntimeContext,
          authorizationScope: pageModule.authorizationScope,
          businessDomain: pageModule.businessDomain,
          viewId: pageModule.viewId,
          hostNamespace: pageModule.hostNamespace,
        },
      };
      const adapter = adapters.find((item) => item.supports(context));
      if (!adapter) {
        return {
          ok: false,
          reason: '未注册可处理当前 admin 页面和动作的 host adapter',
          data: {
            viewId: request.viewId,
            action: request.action,
            hostNamespace: pageModule.hostNamespace,
          },
        };
      }

      try {
        return normalizeAdapterResult(await adapter.invoke(context));
      } catch (error) {
        return {
          ok: false,
          reason: error instanceof Error ? error.message : 'admin host adapter 执行失败',
          data: {
            adapterId: adapter.id,
            viewId: request.viewId,
            action: request.action,
            hostNamespace: pageModule.hostNamespace,
          },
        };
      }
    },
  };
}
