import { projectWriteHeaders } from '@shenbi/editor-plugin-api';
import type { LocodeApiClient } from './client';

export interface FlowVariable {
  varName: string;
  varType: string;
  varDesc?: string;
  defaultValue?: string;
}

export interface FlowStage {
  stageCode: string;
  stageName: string;
  stageDesc?: string;
  timeLimit?: string;
  expireOpt?: string;
  stageOrder?: number;
  expireCallApi?: string;
  warningParam?: string;
}

export interface FlowRole {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  formulaCode?: string;
  roleOrder?: number;
}

export interface FlowOrganize {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  roleOrder?: number;
}

export interface FlowVariableCreateInput {
  varName: string;
  varType: string;
  varDesc?: string;
  defaultValue?: string;
}

export interface FlowVariableUpdateInput {
  varName: string;
  varType: string;
  varDesc?: string;
  defaultValue?: string;
}

export interface FlowStageCreateInput {
  stageCode: string;
  stageName: string;
  stageDesc?: string;
  timeLimit?: string;
  expireOpt?: string;
  stageOrder?: number;
  expireCallApi?: string;
  warningParam?: string;
}

export interface FlowStageUpdateInput {
  stageCode: string;
  stageName: string;
  stageDesc?: string;
  timeLimit?: string;
  expireOpt?: string;
  stageOrder?: number;
  expireCallApi?: string;
  warningParam?: string;
}

export interface FlowRoleCreateInput {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  formulaCode?: string;
  roleOrder?: number;
}

export interface FlowRoleUpdateInput {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  formulaCode?: string;
  roleOrder?: number;
}

export interface FlowOrganizeCreateInput {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  roleOrder?: number;
}

export interface FlowOrganizeUpdateInput {
  roleCode: string;
  roleName: string;
  roleDesc?: string;
  roleOrder?: number;
}

export interface FlowDefineDraftSummary {
  flowCode: string;
  flowName: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractStringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') {
      result[key] = item;
    }
  }
  return result;
}

function extractRoleListMap(value: unknown): Record<string, string> {
  const rows = extractList<Record<string, unknown>>(value);
  return rows.reduce<Record<string, string>>((record, row) => {
    const roleCode = typeof row.roleCode === 'string' ? row.roleCode.trim() : '';
    if (!roleCode) {
      return record;
    }
    const roleName = typeof row.roleName === 'string' ? row.roleName.trim() : '';
    record[roleCode] = roleName || roleCode;
    return record;
  }, {});
}

function extractList<T>(value: unknown): T[] {
  if (Array.isArray(value)) {
    return value as T[];
  }
  if (!isRecord(value)) {
    return [];
  }
  if (Array.isArray(value.list)) {
    return value.list as T[];
  }
  if (Array.isArray(value.objList)) {
    return value.objList as T[];
  }
  if (Array.isArray(value.records)) {
    return value.records as T[];
  }
  return [];
}

export class LocodeFlowModuleApi {
  private client: LocodeApiClient;

  constructor(
    client: LocodeApiClient,
    private readonly captureProjectGeneration?: () => string,
  ) {
    this.client = client;
  }

  async listVariables(moduleId: string): Promise<FlowVariable[]> {
    const response = await this.client.request<unknown>(`/flow/module/variables/${moduleId}`);
    return extractList<FlowVariable>(response);
  }

  async listModuleFlows(moduleId: string): Promise<FlowDefineDraftSummary[]> {
    const response = await this.client.request<unknown>(`/flow/define/module/${moduleId}/map`, {
      query: { pageNo: 1, pageSize: 500 },
    });
    return extractList<FlowDefineDraftSummary>(response)
      .map((flow) => ({
        flowCode: typeof flow.flowCode === 'string' ? flow.flowCode.trim() : '',
        flowName: typeof flow.flowName === 'string' ? flow.flowName.trim() : '',
      }))
      .filter((flow) => flow.flowCode);
  }

  async listInsideUnitExpressions(applicationId: string): Promise<Record<string, string>> {
    const response = await this.client.request<unknown>('/flow/define/insideUnitExp', {
      query: { applicationId },
    });
    return extractStringMap(response);
  }

  async listRoleTypes(applicationId: string): Promise<Record<string, string>> {
    const response = await this.client.request<unknown>('/flow/define/roleTypes', {
      query: { applicationId },
    });
    return extractStringMap(response);
  }

  async listRolesByType(applicationId: string, roleType: string): Promise<Record<string, string>> {
    const response = await this.client.request<unknown>(
      `/flow/define/roles/${encodeURIComponent(roleType)}`,
      {
        query: { applicationId },
      },
    );
    return extractStringMap(response);
  }

  async listSystemRoles(topUnit: string): Promise<Record<string, string>> {
    const response = await this.client.request<unknown>(
      `/apis/sys/power/topUnitRole/${encodeURIComponent(topUnit)}`,
    );
    return extractRoleListMap(response);
  }

  async listVariablesWithMap(moduleId: string): Promise<FlowVariable[]> {
    const response = await this.client.request<unknown>(`/flow/module/variables/map/${moduleId}`);
    return extractList<FlowVariable>(response);
  }

  async createVariable(moduleId: string, input: FlowVariableCreateInput): Promise<void> {
    await this.client.request('/flow/module/variable', {
      method: 'POST',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateVariable(moduleId: string, input: FlowVariableUpdateInput): Promise<void> {
    await this.client.request('/flow/module/variable', {
      method: 'PUT',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteVariable(moduleId: string, varName: string): Promise<void> {
    await this.client.request(`/flow/module/variable/${moduleId}/${varName}`, {
      method: 'DELETE',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
    });
  }

  async listStages(moduleId: string): Promise<FlowStage[]> {
    const response = await this.client.request<unknown>(`/flow/module/stages/${moduleId}`);
    return extractList<FlowStage>(response);
  }

  async listStagesWithMap(moduleId: string): Promise<FlowStage[]> {
    const response = await this.client.request<unknown>(`/flow/module/stages/map/${moduleId}`);
    return extractList<FlowStage>(response);
  }

  async createStage(moduleId: string, input: FlowStageCreateInput): Promise<void> {
    await this.client.request('/flow/module/stage', {
      method: 'POST',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateStage(moduleId: string, input: FlowStageUpdateInput): Promise<void> {
    await this.client.request('/flow/module/stage', {
      method: 'PUT',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteStage(moduleId: string, stageCode: string): Promise<void> {
    await this.client.request(`/flow/module/stage/${moduleId}/${stageCode}`, {
      method: 'DELETE',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
    });
  }

  async listRoles(moduleId: string): Promise<FlowRole[]> {
    const response = await this.client.request<unknown>(`/flow/module/roles/${moduleId}`);
    return extractList<FlowRole>(response);
  }

  async listRolesWithMap(moduleId: string): Promise<FlowRole[]> {
    const response = await this.client.request<unknown>(`/flow/module/roles/map/${moduleId}`);
    return extractList<FlowRole>(response);
  }

  async createRole(moduleId: string, input: FlowRoleCreateInput): Promise<void> {
    await this.client.request('/flow/module/role', {
      method: 'POST',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateRole(moduleId: string, input: FlowRoleUpdateInput): Promise<void> {
    await this.client.request('/flow/module/role', {
      method: 'PUT',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteRole(moduleId: string, roleCode: string): Promise<void> {
    await this.client.request(`/flow/module/role/${moduleId}/${roleCode}`, {
      method: 'DELETE',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
    });
  }

  async listOrganizes(moduleId: string): Promise<FlowOrganize[]> {
    const response = await this.client.request<unknown>(`/flow/module/organizes/${moduleId}`);
    return extractList<FlowOrganize>(response);
  }

  async listOrganizesWithMap(moduleId: string): Promise<FlowOrganize[]> {
    const response = await this.client.request<unknown>(`/flow/module/organizes/map/${moduleId}`);
    return extractList<FlowOrganize>(response);
  }

  async createOrganize(moduleId: string, input: FlowOrganizeCreateInput): Promise<void> {
    await this.client.request('/flow/module/organize', {
      method: 'POST',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateOrganize(moduleId: string, input: FlowOrganizeUpdateInput): Promise<void> {
    await this.client.request('/flow/module/organize', {
      method: 'PUT',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteOrganize(moduleId: string, roleCode: string): Promise<void> {
    await this.client.request(`/flow/module/organize/${moduleId}/${roleCode}`, {
      method: 'DELETE',
      headers: projectWriteHeaders(this.captureProjectGeneration?.()),
    });
  }
}
