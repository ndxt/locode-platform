import {
  getAdminPageModule,
  type AdminHostInvokeRequest,
  type AdminHostRuntimeContext,
} from '@shenbi/editor-plugin-admin';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { LocodeApiClient } from '../../../../locode-shell/src/locode/client';
import { createLocodeAdminCommandBindings } from '../../../../locode-shell/src/locode/admin-command-bindings';
import { createLocodeDatabaseAdminHostAdapter } from './database-admin-host';
import { createLocodeDictionaryAdminHostAdapter } from './dictionary-admin-host';
import { createLocodeRuleAdminHostAdapter } from './rule-formula-admin-host';
import { createLocodeApplicationAdminHostAdapter } from './application-admin-host';

/** Development/test harness: production handlers and transport, with HTTP supplied by the test. */
export function createResourceRegressionContext(
  options: {
    applicationId?: string;
    topUnit?: string;
    capture?: () => string;
    notify?: (message: string) => void;
    onRefresh?: () => void;
  } = {},
) {
  const client = new LocodeApiClient('/__resource_test_api');
  const bindings = createLocodeAdminCommandBindings({
    locodeDatabaseApiClient: client,
    locodeDatabaseApi: undefined,
    locodeFlowApi: undefined,
    locodeFlowInstanceApi: undefined,
    locodeDatabaseHost: undefined,
    locodeDatabaseCommandContext: undefined,
    locodeFlowCommandContext: undefined,
  });
  const runtimeContext: AdminHostRuntimeContext = {
    topUnit: options.topUnit ?? 'tenant',
    tenantRole: 'tenantAdmin',
  };
  const executeCommand = async (id: string, payload?: unknown): Promise<unknown> => {
    if (id === 'fs.refreshTree') {
      options.onRefresh?.();
      return;
    }
    return (bindings as Record<string, ((payload?: unknown) => unknown) | undefined>)[id]?.(
      payload,
    );
  };
  const adapters = [
    createLocodeDatabaseAdminHostAdapter({ executeCommand }),
    createLocodeApplicationAdminHostAdapter({ executeCommand }),
    createLocodeDictionaryAdminHostAdapter({ executeCommand }),
    createLocodeRuleAdminHostAdapter({ executeCommand }),
  ];
  const context: PluginContext = {
    backend: {
      applicationId: options.applicationId ?? 'app',
      topUnit: runtimeContext.topUnit,
      captureProjectGeneration: options.capture ?? (() => '9007199254740993'),
      request: (path, requestOptions) => client.request(path, requestOptions),
    },
    commands: {
      execute: async (id, payload) => {
        if (id !== 'admin.invoke') return executeCommand(id, payload);
        const request = payload as AdminHostInvokeRequest;
        const pageModule = getAdminPageModule(request.viewId)!;
        const input = { request, pageModule, runtimeContext };
        try {
          return await adapters.find((adapter) => adapter.supports(input))?.invoke(input);
        } catch (error) {
          return { ok: false, reason: error instanceof Error ? error.message : String(error) };
        }
      },
    },
    notifications: {
      success: options.notify ?? (() => undefined),
      error: options.notify ?? (() => undefined),
      warning: options.notify ?? (() => undefined),
    },
  };
  return { context, client, runtimeContext, bindings };
}
