import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { useCallback, useEffect, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { loadFlowModuleContext } from '../flow/flow-context-data';
import type {
  FlowHostContext,
  FlowOrganize,
  FlowRole,
  FlowStage,
  FlowVariable,
  SectionKey,
} from '../types';

export function useFlowHostAdapter(pluginContext?: PluginContext) {
  const inspector = useFlowInspectorState();
  const document = usePublishedFlowDocument(inspector.fileId);
  const activeModuleId = document?.attrs?.moduleId;
  const [moduleContext, setModuleContext] = useState<FlowHostContext>({});
  const [loadingMap, setLoadingMap] = useState<Record<SectionKey, boolean>>({
    variables: false,
    stages: false,
    roles: false,
    organizes: false,
  });
  const [error, setError] = useState<Error | undefined>();

  const refreshModuleContext = useCallback(async () => {
    if (!pluginContext?.commands?.execute) {
      setModuleContext({ disabledReason: '当前宿主未提供流程管理命令能力' });
      return undefined;
    }
    const nextContext = await loadFlowModuleContext(pluginContext);
    if (!nextContext) {
      setModuleContext({ disabledReason: '当前宿主未提供流程管理命令能力' });
      return undefined;
    }
    setModuleContext(nextContext);
    return nextContext;
  }, [pluginContext, activeModuleId]);

  useEffect(() => {
    void refreshModuleContext().catch((err) => {
      const nextError = err instanceof Error ? err : new Error(String(err));
      setError(nextError);
      setModuleContext({ disabledReason: nextError.message });
    });
  }, [refreshModuleContext]);

  const withLoading = useCallback(
    async <T>(section: SectionKey, fn: () => Promise<T>): Promise<T> => {
      setLoadingMap((prev) => ({ ...prev, [section]: true }));
      setError(undefined);
      try {
        return await fn();
      } catch (err) {
        const nextError = err instanceof Error ? err : new Error(String(err));
        setError(nextError);
        throw nextError;
      } finally {
        setLoadingMap((prev) => ({ ...prev, [section]: false }));
      }
    },
    [],
  );

  const listVariables = useCallback(() => {
    return withLoading('variables', async () => {
      return await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listVariables,
        undefined,
      );
    });
  }, [pluginContext, withLoading]);

  const createVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      return withLoading('variables', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createVariable, input);
      });
    },
    [pluginContext, withLoading],
  );

  const updateVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      return withLoading('variables', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateVariable, input);
      });
    },
    [pluginContext, withLoading],
  );

  const deleteVariable = useCallback(
    (varName: string) => {
      return withLoading('variables', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteVariable, {
          code: varName,
        });
      });
    },
    [pluginContext, withLoading],
  );

  const listStages = useCallback(() => {
    return withLoading('stages', async () => {
      return await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listStages,
        undefined,
      );
    });
  }, [pluginContext, withLoading]);

  const createStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      return withLoading('stages', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createStage, input);
      });
    },
    [pluginContext, withLoading],
  );

  const updateStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      return withLoading('stages', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateStage, input);
      });
    },
    [pluginContext, withLoading],
  );

  const deleteStage = useCallback(
    (stageCode: string) => {
      return withLoading('stages', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteStage, {
          code: stageCode,
        });
      });
    },
    [pluginContext, withLoading],
  );

  const listRoles = useCallback(() => {
    return withLoading('roles', async () => {
      return await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listRoles,
        undefined,
      );
    });
  }, [pluginContext, withLoading]);

  const createRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      return withLoading('roles', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createRole, input);
      });
    },
    [pluginContext, withLoading],
  );

  const updateRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      return withLoading('roles', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateRole, input);
      });
    },
    [pluginContext, withLoading],
  );

  const deleteRole = useCallback(
    (roleCode: string) => {
      return withLoading('roles', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteRole, {
          code: roleCode,
        });
      });
    },
    [pluginContext, withLoading],
  );

  const listOrganizes = useCallback(() => {
    return withLoading('organizes', async () => {
      return await executeFlowHostCommand(
        pluginContext,
        FLOW_HOST_COMMAND_IDS.listOrganizes,
        undefined,
      );
    });
  }, [pluginContext, withLoading]);

  const createOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      return withLoading('organizes', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.createOrganize, input);
      });
    },
    [pluginContext, withLoading],
  );

  const updateOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      return withLoading('organizes', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateOrganize, input);
      });
    },
    [pluginContext, withLoading],
  );

  const deleteOrganize = useCallback(
    (roleCode: string) => {
      return withLoading('organizes', async () => {
        await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.deleteOrganize, {
          code: roleCode,
        });
      });
    },
    [pluginContext, withLoading],
  );

  return {
    moduleId: moduleContext.moduleId,
    applicationId: moduleContext.applicationId,
    disabledReason: moduleContext.disabledReason,
    loadingMap,
    error,
    refreshModuleContext,
    listVariables,
    createVariable,
    updateVariable,
    deleteVariable,
    listStages,
    createStage,
    updateStage,
    deleteStage,
    listRoles,
    createRole,
    updateRole,
    deleteRole,
    listOrganizes,
    createOrganize,
    updateOrganize,
    deleteOrganize,
  };
}
