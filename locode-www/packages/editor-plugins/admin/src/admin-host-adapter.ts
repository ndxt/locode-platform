import { adminText } from './i18n';
import type {
  AdminHostAdapterContext,
  AdminHostAdapterRegistry,
  AdminHostInvokeResult,
  CreateAdminHostAdapterRegistryOptions,
} from './types';

function normalizeAdapterResult(value: unknown): AdminHostInvokeResult {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Partial<AdminHostInvokeResult>;
    if (typeof record.ok === 'boolean') {
      return {
        ok: record.ok,
        get reason() {
          return typeof record.reason === 'string' ? record.reason : undefined;
        },
        data: record.data,
      };
    }
  }
  return {
    ok: false,
    get reason() {
      return adminText('invalidHostAdapterResponse');
    },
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
          get reason() {
            return adminText('hostAdapterUnavailable');
          },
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
          get reason() {
            return error instanceof Error ? error.message : adminText('hostAdapterFailed');
          },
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
