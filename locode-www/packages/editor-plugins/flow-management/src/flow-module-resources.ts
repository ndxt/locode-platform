import { FlowApiClient, extractList } from './api-client';
import type { FlowOrganize, FlowRole, FlowStage, FlowVariable } from './types';

export class FlowModuleApi {
  private client: FlowApiClient;

  constructor(client: FlowApiClient) {
    this.client = client;
  }

  async listVariables(moduleId: string): Promise<FlowVariable[]> {
    const response = await this.client.request<unknown>(`/flow/module/variables/${moduleId}`);
    return extractList<FlowVariable>(response);
  }

  async createVariable(moduleId: string, input: Omit<FlowVariable, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/variable', {
      method: 'POST',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateVariable(moduleId: string, input: Omit<FlowVariable, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/variable', {
      method: 'PUT',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteVariable(moduleId: string, varName: string): Promise<void> {
    await this.client.request(`/flow/module/variable/${moduleId}/${varName}`, {
      method: 'DELETE',
    });
  }

  async listStages(moduleId: string): Promise<FlowStage[]> {
    const response = await this.client.request<unknown>(`/flow/module/stages/${moduleId}`);
    return extractList<FlowStage>(response);
  }

  async createStage(moduleId: string, input: Omit<FlowStage, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/stage', {
      method: 'POST',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateStage(moduleId: string, input: Omit<FlowStage, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/stage', {
      method: 'PUT',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteStage(moduleId: string, stageCode: string): Promise<void> {
    await this.client.request(`/flow/module/stage/${moduleId}/${stageCode}`, {
      method: 'DELETE',
    });
  }

  async listRoles(moduleId: string): Promise<FlowRole[]> {
    const response = await this.client.request<unknown>(`/flow/module/roles/${moduleId}`);
    return extractList<FlowRole>(response);
  }

  async createRole(moduleId: string, input: Omit<FlowRole, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/role', {
      method: 'POST',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateRole(moduleId: string, input: Omit<FlowRole, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/role', {
      method: 'PUT',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteRole(moduleId: string, roleCode: string): Promise<void> {
    await this.client.request(`/flow/module/role/${moduleId}/${roleCode}`, {
      method: 'DELETE',
    });
  }

  async listOrganizes(moduleId: string): Promise<FlowOrganize[]> {
    const response = await this.client.request<unknown>(`/flow/module/organizes/${moduleId}`);
    return extractList<FlowOrganize>(response);
  }

  async createOrganize(moduleId: string, input: Omit<FlowOrganize, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/organize', {
      method: 'POST',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async updateOrganize(moduleId: string, input: Omit<FlowOrganize, 'moduleId'>): Promise<void> {
    await this.client.request('/flow/module/organize', {
      method: 'PUT',
      body: {
        moduleId,
        ...input,
      },
    });
  }

  async deleteOrganize(moduleId: string, roleCode: string): Promise<void> {
    await this.client.request(`/flow/module/organize/${moduleId}/${roleCode}`, {
      method: 'DELETE',
    });
  }
}
