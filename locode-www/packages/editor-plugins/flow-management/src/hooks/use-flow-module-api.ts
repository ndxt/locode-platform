import { useCallback, useMemo, useState } from 'react';
import { FlowModuleApi } from '../flow-module-resources';
import { FlowApiClient } from '../api-client';
import type { FlowOrganize, FlowRole, FlowStage, FlowVariable } from '../types';

type SectionKey = 'variables' | 'stages' | 'roles' | 'organizes';

function getApplicationIdFromUrl(): string | undefined {
  const params = new URLSearchParams(window.location.search);
  return params.get('applicationId')?.trim() || params.get('id')?.trim() || undefined;
}

function getLocodeFlowModuleId(applicationId: string): string {
  return `${applicationId}_flow`;
}

const apiClient = new FlowApiClient();
const flowModuleApi = new FlowModuleApi(apiClient);

export function useFlowModuleApi() {
  const applicationId = useMemo(() => getApplicationIdFromUrl(), []);
  const moduleId = useMemo(
    () => (applicationId ? getLocodeFlowModuleId(applicationId) : undefined),
    [applicationId],
  );

  const [loadingMap, setLoadingMap] = useState<Record<SectionKey, boolean>>({
    variables: false,
    stages: false,
    roles: false,
    organizes: false,
  });
  const [error, setError] = useState<Error | undefined>();

  const withLoading = useCallback(async <T>(section: SectionKey, fn: () => Promise<T>): Promise<T> => {
    setLoadingMap((prev) => ({ ...prev, [section]: true }));
    setError(undefined);
    try {
      return await fn();
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      throw error;
    } finally {
      setLoadingMap((prev) => ({ ...prev, [section]: false }));
    }
  }, []);

  const listVariables = useCallback(() => {
    if (!moduleId) {
      return Promise.resolve([]);
    }
    return withLoading('variables', () => flowModuleApi.listVariables(moduleId));
  }, [moduleId, withLoading]);

  const createVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('variables', () => flowModuleApi.createVariable(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const updateVariable = useCallback(
    (input: Omit<FlowVariable, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('variables', () => flowModuleApi.updateVariable(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const deleteVariable = useCallback(
    (varName: string) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('variables', () => flowModuleApi.deleteVariable(moduleId, varName));
    },
    [moduleId, withLoading],
  );

  const listStages = useCallback(() => {
    if (!moduleId) {
      return Promise.resolve([]);
    }
    return withLoading('stages', () => flowModuleApi.listStages(moduleId));
  }, [moduleId, withLoading]);

  const createStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('stages', () => flowModuleApi.createStage(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const updateStage = useCallback(
    (input: Omit<FlowStage, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('stages', () => flowModuleApi.updateStage(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const deleteStage = useCallback(
    (stageCode: string) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('stages', () => flowModuleApi.deleteStage(moduleId, stageCode));
    },
    [moduleId, withLoading],
  );

  const listRoles = useCallback(() => {
    if (!moduleId) {
      return Promise.resolve([]);
    }
    return withLoading('roles', () => flowModuleApi.listRoles(moduleId));
  }, [moduleId, withLoading]);

  const createRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('roles', () => flowModuleApi.createRole(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const updateRole = useCallback(
    (input: Omit<FlowRole, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('roles', () => flowModuleApi.updateRole(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const deleteRole = useCallback(
    (roleCode: string) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('roles', () => flowModuleApi.deleteRole(moduleId, roleCode));
    },
    [moduleId, withLoading],
  );

  const listOrganizes = useCallback(() => {
    if (!moduleId) {
      return Promise.resolve([]);
    }
    return withLoading('organizes', () => flowModuleApi.listOrganizes(moduleId));
  }, [moduleId, withLoading]);

  const createOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('organizes', () => flowModuleApi.createOrganize(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const updateOrganize = useCallback(
    (input: Omit<FlowOrganize, 'moduleId'>) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('organizes', () => flowModuleApi.updateOrganize(moduleId, input));
    },
    [moduleId, withLoading],
  );

  const deleteOrganize = useCallback(
    (roleCode: string) => {
      if (!moduleId) {
        return Promise.reject(new Error('未找到模块 ID'));
      }
      return withLoading('organizes', () => flowModuleApi.deleteOrganize(moduleId, roleCode));
    },
    [moduleId, withLoading],
  );

  return {
    moduleId,
    loadingMap,
    error,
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
