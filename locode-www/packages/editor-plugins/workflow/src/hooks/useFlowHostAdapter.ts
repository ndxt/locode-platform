import { workflowText } from '../i18n';
import { useFlowInspectorState, usePublishedFlowDocument } from '../flow-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { loadFlowModuleContext } from '../flow/flow-context-data';
import type {
  FlowHostContext,
  FlowHostCommandId,
  FlowHostCommandMap,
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
  const activeModuleRef = useRef(activeModuleId);
  activeModuleRef.current = activeModuleId;
  const executeModuleCommand = useCallback(
    <TCommandId extends FlowHostCommandId>(
      commandId: TCommandId,
      payload: FlowHostCommandMap[TCommandId]['payload'],
    ) => executeFlowHostCommand(pluginContext, commandId, payload, activeModuleId ?? ''),
    [pluginContext, activeModuleId],
  );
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
      setModuleContext({
        get disabledReason() {
          return workflowText(
            'useFlowHostAdapter.refreshModuleContext.disabledReason.theCurrentHostDoesNotProvideWorkflowManagement',
          );
        },
      });
      return undefined;
    }
    const nextContext = await loadFlowModuleContext(pluginContext, {
      moduleId: activeModuleId ?? '',
    });
    if (activeModuleRef.current !== activeModuleId) return undefined;
    if (!nextContext) {
      setModuleContext({
        get disabledReason() {
          return workflowText(
            'useFlowHostAdapter.refreshModuleContext.disabledReason.theCurrentHostDoesNotProvideWorkflowManagement',
          );
        },
      });
      return undefined;
    }
    setModuleContext(nextContext);
    return nextContext;
  }, [pluginContext, activeModuleId]);

  useEffect(() => {
    let active = true;
    setModuleContext({});
    setError(undefined);
    void refreshModuleContext().catch((err) => {
      if (!active) return;
      const nextError = err instanceof Error ? err : new Error(String(err));
      setError(nextError);
      setModuleContext({ disabledReason: nextError.message });
    });
    return () => {
      active = false;
    };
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
      return await executeModuleCommand(FLOW_HOST_COMMAND_IDS.listVariables, undefined);
    });
  }, [executeModuleCommand, withLoading]);

  const createVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      return withLoading('variables', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.createVariable, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const updateVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      return withLoading('variables', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.updateVariable, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const deleteVariable = useCallback(
    (varName: string) => {
      return withLoading('variables', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.deleteVariable, {
          code: varName,
        });
      });
    },
    [executeModuleCommand, withLoading],
  );

  const listStages = useCallback(() => {
    return withLoading('stages', async () => {
      return await executeModuleCommand(FLOW_HOST_COMMAND_IDS.listStages, undefined);
    });
  }, [executeModuleCommand, withLoading]);

  const createStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      return withLoading('stages', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.createStage, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const updateStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      return withLoading('stages', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.updateStage, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const deleteStage = useCallback(
    (stageCode: string) => {
      return withLoading('stages', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.deleteStage, {
          code: stageCode,
        });
      });
    },
    [executeModuleCommand, withLoading],
  );

  const listRoles = useCallback(() => {
    return withLoading('roles', async () => {
      return await executeModuleCommand(FLOW_HOST_COMMAND_IDS.listRoles, undefined);
    });
  }, [executeModuleCommand, withLoading]);

  const createRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      return withLoading('roles', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.createRole, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const updateRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      return withLoading('roles', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.updateRole, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const deleteRole = useCallback(
    (roleCode: string) => {
      return withLoading('roles', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.deleteRole, {
          code: roleCode,
        });
      });
    },
    [executeModuleCommand, withLoading],
  );

  const listOrganizes = useCallback(() => {
    return withLoading('organizes', async () => {
      return await executeModuleCommand(FLOW_HOST_COMMAND_IDS.listOrganizes, undefined);
    });
  }, [executeModuleCommand, withLoading]);

  const createOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      return withLoading('organizes', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.createOrganize, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const updateOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      return withLoading('organizes', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.updateOrganize, input);
      });
    },
    [executeModuleCommand, withLoading],
  );

  const deleteOrganize = useCallback(
    (roleCode: string) => {
      return withLoading('organizes', async () => {
        await executeModuleCommand(FLOW_HOST_COMMAND_IDS.deleteOrganize, {
          code: roleCode,
        });
      });
    },
    [executeModuleCommand, withLoading],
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
