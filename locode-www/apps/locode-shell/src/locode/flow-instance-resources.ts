import { shellText, shellError } from './i18n';
import type {
  FlowInstanceCreateInput,
  FlowInstanceGraphResult,
  FlowInstanceListItem,
  FlowInstanceListQuery,
  FlowInstanceListResult,
  FlowInstanceOperationPayload,
  FlowInstanceRole,
  FlowInstanceRolePayload,
  FlowInstanceVariable,
  FlowInstanceVariablePayload,
  FlowInstanceNodeProgressPayload,
  FlowInstanceNodeProgressResult,
  FlowInstanceNodeRecord,
  FlowInstanceNodeOperationPayload,
  FlowInstanceNodeOperator,
  FlowInstanceNodeRollbackPayload,
  FlowInstanceNodeStateUpdatePayload,
  FlowInstanceNodeSubmitPayload,
  FlowInstanceNodeTaskMovePayload,
  FlowLogEntry,
  FlowUnitOption,
  FlowUserOption,
} from '@shenbi/editor-plugin-workflow';
import type { LocodeApiClient } from './client';

interface FlowInstanceUpdatePayload extends FlowInstanceOperationPayload {
  timerStatus?: string | undefined;
}

const INSTANCE_NODE_RECORDS_CACHE_TTL = 800;

function encodePath(value: string): string {
  return encodeURIComponent(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}

function normalizeList(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter(isRecord).map((item) => ({ ...item }));
}

function normalizePagedList(value: unknown): FlowInstanceListResult {
  if (Array.isArray(value)) {
    const rows = normalizeList(value) as FlowInstanceListItem[];
    return { rows, total: rows.length };
  }
  if (!isRecord(value)) {
    return { rows: [], total: 0 };
  }

  const data = isRecord(value.data) ? value.data : value;
  const rows = normalizeList(data.objList ?? data.rows ?? data.list) as FlowInstanceListItem[];
  const pageDesc = isRecord(data.pageDesc) ? data.pageDesc : undefined;
  const total = Number(data.total ?? pageDesc?.totalRows ?? rows.length);
  const pageNo = Number(data.pageNo ?? pageDesc?.pageNo);
  const pageSize = Number(data.pageSize ?? pageDesc?.pageSize);

  return {
    rows,
    total: Number.isFinite(total) ? total : rows.length,
    ...(Number.isFinite(pageNo) ? { pageNo } : {}),
    ...(Number.isFinite(pageSize) ? { pageSize } : {}),
  };
}

function normalizeUserOptions(value: unknown): FlowUserOption[] {
  return normalizeList(value).flatMap((item) => {
    const userCode = readString(item, ['userCode', 'value']);
    if (!userCode) {
      return [];
    }
    const userName = readString(item, ['userName', 'displayName', 'label']);
    const loginName = readString(item, ['loginName', 'username']);
    const label =
      userName && loginName ? `${userName}（${loginName}）` : (userName ?? loginName ?? userCode);
    return [
      {
        ...item,
        value: userCode,
        label,
        userCode,
        ...(userName ? { userName } : {}),
        ...(loginName ? { loginName } : {}),
      },
    ];
  });
}

function normalizeUnitOptions(value: unknown): FlowUnitOption[] {
  return normalizeList(value).flatMap((item) => {
    const unitCode = readString(item, ['unitCode', 'value']);
    if (!unitCode) {
      return [];
    }
    const unitName = readString(item, ['unitName', 'label']) ?? unitCode;
    const parentUnit = readString(item, ['parentUnit', 'parentId']);
    return [
      {
        ...item,
        value: unitCode,
        label: unitName,
        unitCode,
        unitName,
        ...(parentUnit ? { parentUnit } : {}),
      } satisfies FlowUnitOption,
    ];
  });
}

function extractFlowDocument(value: unknown): unknown {
  if (!isRecord(value)) {
    return undefined;
  }
  const flow = value.flow;
  if (!isRecord(flow)) {
    return flow;
  }
  if (isRecord(flow.flowJsonDesc)) {
    return flow.flowJsonDesc;
  }
  return flow;
}

function getFlowInstId(payload: { flowInstId?: string | undefined }): string {
  const flowInstId = payload.flowInstId?.trim();
  if (!flowInstId) {
    throw shellError(() => shellText('messages.workflowInstanceCodeFlowinstidIsRequired'));
  }
  return flowInstId;
}

function getNodeInstId(payload: { nodeInstId?: string | undefined }): string {
  const nodeInstId = payload.nodeInstId?.trim();
  if (!nodeInstId) {
    throw shellError(() => shellText('messages.nodeInstanceCodeNodeinstidIsRequired'));
  }
  return nodeInstId;
}

function normalizeProgressResponse(
  flowInstId: string,
  nodeId: string,
  value: unknown,
): FlowInstanceNodeProgressResult {
  if (Array.isArray(value)) {
    return { flowInstId, nodeId, records: [], logs: normalizeList(value) };
  }
  if (!isRecord(value)) {
    return { flowInstId, nodeId, records: [] };
  }
  const instance = normalizeList(value.instance);
  const records =
    instance.length > 0 ? instance : normalizeList(value.records ?? value.nodes ?? value.data);
  return {
    flowInstId,
    nodeId,
    records: records as FlowInstanceNodeRecord[],
    ...(Array.isArray(value.logs) ? { logs: normalizeList(value.logs) } : {}),
  };
}

export class LocodeFlowInstanceApi {
  private readonly flowPublicationCache = new Map<string, Promise<string | undefined>>();
  private readonly userOptionsCache = new Map<string, Promise<FlowUserOption[]>>();
  private readonly unitOptionsCache = new Map<string, Promise<FlowUnitOption[]>>();
  private readonly nodeRecordsCache = new Map<
    string,
    { promise: Promise<FlowInstanceNodeRecord[]>; expiresAt: number }
  >();
  private readonly nodeOperatorRequests = new Map<string, Promise<FlowInstanceNodeOperator[]>>();

  constructor(private readonly client: LocodeApiClient) {}

  private requestInstanceNodeRecords(flowInstId: string): Promise<FlowInstanceNodeRecord[]> {
    const now = Date.now();
    const cached = this.nodeRecordsCache.get(flowInstId);
    if (cached && cached.expiresAt > now) {
      return cached.promise.then((records) => records.map((record) => ({ ...record })));
    }

    const promise = this.client
      .request<unknown>(`/flow/manager/instance/${flowInstId}/nodeList`)
      .then((response) => normalizeList(response) as FlowInstanceNodeRecord[]);

    this.nodeRecordsCache.set(flowInstId, {
      promise,
      expiresAt: now + INSTANCE_NODE_RECORDS_CACHE_TTL,
    });

    promise
      .then(() => {
        const current = this.nodeRecordsCache.get(flowInstId);
        if (current?.promise === promise) {
          current.expiresAt = Date.now() + INSTANCE_NODE_RECORDS_CACHE_TTL;
        }
      })
      .catch(() => {
        const current = this.nodeRecordsCache.get(flowInstId);
        if (current?.promise === promise) {
          this.nodeRecordsCache.delete(flowInstId);
        }
      });

    return promise.then((records) => records.map((record) => ({ ...record })));
  }

  private invalidateInstanceNodeRecords(flowInstId?: string | undefined): void {
    const normalizedFlowInstId = flowInstId?.trim();
    if (normalizedFlowInstId) {
      this.nodeRecordsCache.delete(normalizedFlowInstId);
      return;
    }
    this.nodeRecordsCache.clear();
  }

  async listInstances(payload: FlowInstanceListQuery): Promise<FlowInstanceListResult> {
    const response = await this.client.request<unknown>('/flow/manager', {
      query: payload,
    });
    const result = normalizePagedList(response);
    const flowCodes = [
      ...new Set(
        result.rows.map((row) => row.flowCode).filter((code): code is string => Boolean(code)),
      ),
    ];
    const publishTimes = new Map<string, string>();
    await Promise.all(
      flowCodes.map(async (flowCode) => {
        const versions = await this.client.request<unknown>(
          `/flow/define/versions/${encodePath(flowCode)}`,
          { query: { pageSize: -1 }, cache: 'no-store' },
        );
        for (const version of normalizePagedList(versions).rows) {
          if (version.flowCode !== flowCode || version.applicationId !== payload.applicationId)
            continue;
          const time = readString(version, ['flowPublishTime']);
          if (time) publishTimes.set(`${flowCode}:${version.flowVersion}`, time);
        }
      }),
    );
    return {
      ...result,
      rows: result.rows.map((row) => ({
        ...row,
        flowPublishTime: publishTimes.get(`${row.flowCode}:${row.flowVersion}`),
      })),
    };
  }

  async createInstance(payload: FlowInstanceCreateInput): Promise<void> {
    await this.client.request('/flow/engine/createInstance', {
      method: 'POST',
      body: payload,
    });
  }

  async deleteInstance(payload: FlowInstanceOperationPayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    await this.client.request(`/flow/manager/instance/${flowInstId}`, { method: 'DELETE' });
    this.invalidateInstanceNodeRecords(flowInstId);
  }

  async deleteInstances(payload: { flowInstIds?: string[] | undefined }): Promise<void> {
    const flowInstIds = Array.isArray(payload.flowInstIds) ? payload.flowInstIds : [];
    await Promise.all(flowInstIds.map((flowInstId) => this.deleteInstance({ flowInstId })));
  }

  /** R-C 死信清单：超时动作重试超限（warningType='D'）记录，按应用租户分页 */
  async listDeadLetters(applicationId: string): Promise<unknown[]> {
    const response = await this.client.request<unknown>('/flow/manager/deadLetters', {
      query: { applicationId },
    });
    return Array.isArray(response) ? response : [];
  }

  /** R-C 死信人工重触发：节点计时状态置回 T（重新计时/重扫），失效节点缓存以刷新视图 */
  async resetNodeTimer(nodeInstId: string): Promise<void> {
    await this.client.request(`/flow/manager/node/${nodeInstId}/resetTimer`, {
      method: 'POST',
    });
    this.nodeRecordsCache.clear();
  }

  async suspendInstance(payload: FlowInstanceOperationPayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    await this.client.request(`/flow/manager/instance/${flowInstId}/suspend`, {
      method: 'POST',
      body: { flowInstId },
    });
    this.invalidateInstanceNodeRecords(flowInstId);
  }

  async activateInstance(payload: FlowInstanceOperationPayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    await this.client.request(`/flow/manager/instance/${flowInstId}/activate`, {
      method: 'POST',
      body: { flowInstId },
    });
    this.invalidateInstanceNodeRecords(flowInstId);
  }

  async stopInstance(payload: FlowInstanceOperationPayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    await this.client.request(`/flow/manager/instance/${flowInstId}/stop`, {
      method: 'POST',
      body: { flowInstId },
    });
    this.invalidateInstanceNodeRecords(flowInstId);
  }

  async restartInstance(payload: FlowInstanceOperationPayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    await this.client.request(`/flow/manager/instance/${flowInstId}/restart`, {
      method: 'POST',
      body: { flowInstId },
    });
    this.invalidateInstanceNodeRecords(flowInstId);
  }

  async updateInstance(payload: FlowInstanceUpdatePayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    if (payload.timerStatus === 'P' || payload.timerStatus === 'pause') {
      await this.client.request(`/flow/manager/instance/${flowInstId}/timer/suspend`, {
        method: 'POST',
      });
      this.invalidateInstanceNodeRecords(flowInstId);
      return;
    }
    if (payload.timerStatus === 'T' || payload.timerStatus === 'run') {
      await this.client.request(`/flow/manager/instance/${flowInstId}/timer/activate`, {
        method: 'POST',
      });
      this.invalidateInstanceNodeRecords(flowInstId);
      return;
    }
    throw shellError(() => shellText('messages.thisWorkflowInstanceUpdateOperationIsNotSupported'));
  }

  async listInstanceRoles(payload: FlowInstanceOperationPayload): Promise<FlowInstanceRole[]> {
    const flowInstId = getFlowInstId(payload);
    return normalizeList(
      await this.client.request<unknown>(`/flow/engine/workTeam/${encodePath(flowInstId)}`),
    ) as FlowInstanceRole[];
  }

  async createInstanceRole(payload: FlowInstanceRolePayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    const roleCode = payload.roleCode?.trim();
    const userCode = payload.userCode?.trim();
    if (!roleCode) {
      throw shellError(() => shellText('messages.roleCodeRolecodeIsRequired'));
    }
    if (!userCode) {
      throw shellError(() => shellText('messages.userCodeUsercodeIsRequired'));
    }
    await this.client.request('/flow/engine/workTeam/single', {
      method: 'POST',
      body: {
        flowInstId,
        roleCode,
        userCode,
        ...(payload.runToken?.trim() ? { runToken: payload.runToken.trim() } : {}),
      },
    });
  }

  async deleteInstanceRole(payload: FlowInstanceRolePayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    const roleCode = payload.roleCode?.trim();
    const userCode = payload.userCode?.trim();
    if (!roleCode) {
      throw shellError(() => shellText('messages.roleCodeRolecodeIsRequired'));
    }
    const path = userCode
      ? `/flow/engine/workTeam/${encodePath(flowInstId)}/${encodePath(roleCode)}/${encodePath(userCode)}`
      : `/flow/engine/workTeam/${encodePath(flowInstId)}/${encodePath(roleCode)}`;
    await this.client.request(path, {
      method: 'DELETE',
      ...(payload.runToken ? { query: { runToken: payload.runToken } } : {}),
    });
  }

  async listInstanceVariables(
    payload: FlowInstanceOperationPayload,
  ): Promise<FlowInstanceVariable[]> {
    const flowInstId = getFlowInstId(payload);
    return normalizeList(
      await this.client.request<unknown>(`/flow/engine/flowVariables/${encodePath(flowInstId)}`),
    ) as FlowInstanceVariable[];
  }

  async saveInstanceVariable(payload: FlowInstanceVariablePayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    const varName = payload.varName?.trim();
    if (!varName) {
      throw shellError(() => shellText('messages.variableNameVarnameIsRequired'));
    }
    await this.client.request('/flow/engine/flowVariable', {
      method: 'POST',
      body: {
        flowInstId,
        varName,
        varValue: payload.varValue ?? '',
        ...(payload.varType?.trim() ? { varType: payload.varType.trim() } : {}),
        ...(payload.runToken?.trim() ? { runToken: payload.runToken.trim() } : {}),
      },
    });
  }

  async deleteInstanceVariable(payload: FlowInstanceVariablePayload): Promise<void> {
    const flowInstId = getFlowInstId(payload);
    const varName = payload.varName?.trim();
    if (!varName) {
      throw shellError(() => shellText('messages.variableNameVarnameIsRequired'));
    }
    await this.client.request('/flow/engine/flowVariable', {
      method: 'DELETE',
      body: {
        flowInstId,
        varName,
        ...(payload.runToken?.trim() ? { runToken: payload.runToken.trim() } : {}),
      },
    });
  }

  async listUsers(topUnit?: string | undefined): Promise<FlowUserOption[]> {
    const normalizedTopUnit = topUnit?.trim();
    if (!normalizedTopUnit) {
      return [];
    }
    const cached = this.userOptionsCache.get(normalizedTopUnit);
    if (cached) {
      return cached;
    }
    const request = this.client
      .request<unknown>('/sys/user', {
        query: { topUnit: normalizedTopUnit, pageSize: -1 },
      })
      .then((response) => {
        const data = isRecord(response)
          ? (response.objList ?? response.rows ?? response.list)
          : response;
        return normalizeUserOptions(data);
      })
      .catch((error) => {
        this.userOptionsCache.delete(normalizedTopUnit);
        throw error;
      });
    this.userOptionsCache.set(normalizedTopUnit, request);
    return request;
  }

  async listUnits(topUnit?: string | undefined): Promise<FlowUnitOption[]> {
    const normalizedTopUnit = topUnit?.trim();
    if (!normalizedTopUnit) {
      return [];
    }
    const cached = this.unitOptionsCache.get(normalizedTopUnit);
    if (cached) {
      return cached;
    }
    const request = this.client
      .request<unknown>('/sys/org/list/unit', {
        query: { topUnit: normalizedTopUnit, pageSize: -1 },
      })
      .then((response) => {
        const data = isRecord(response)
          ? (response.objList ?? response.rows ?? response.list)
          : response;
        return normalizeUnitOptions(data);
      })
      .catch((error) => {
        this.unitOptionsCache.delete(normalizedTopUnit);
        throw error;
      });
    this.unitOptionsCache.set(normalizedTopUnit, request);
    return request;
  }

  private async withFlowPublicationTime(instance: Record<string, unknown> | undefined) {
    if (!instance) return undefined;
    const flowCode = readString(instance, ['flowCode']);
    const version = Number(instance.flowVersion);
    const applicationId = readString(instance, ['applicationId']);
    if (!flowCode || !applicationId || !Number.isInteger(version) || version < 1) return instance;
    const key = `${applicationId}:${flowCode}:${version}`;
    let request = this.flowPublicationCache.get(key);
    if (!request) {
      request = this.client
        .request<unknown>(`/flow/define/detail/${encodePath(flowCode)}/${version}`)
        .then((definition) => {
          if (
            !isRecord(definition) ||
            definition.flowCode !== flowCode ||
            definition.applicationId !== applicationId ||
            Number(definition.flowVersion) !== version
          )
            return undefined;
          return readString(definition, ['flowPublishTime']);
        })
        .catch(() => {
          this.flowPublicationCache.delete(key);
          return undefined;
        });
      this.flowPublicationCache.set(key, request);
    }
    return { ...instance, flowPublishTime: await request };
  }

  async getInstanceGraph(payload: {
    flowInstId?: string | undefined;
    flowCode?: string | undefined;
    runtimeOnly?: boolean | undefined;
  }): Promise<FlowInstanceGraphResult> {
    const flowInstId = getFlowInstId(payload);
    if (payload.runtimeOnly) {
      const [instanceResponse, nodeRecordsResponse] = await Promise.all([
        this.client.request<unknown>(`/flow/manager/instance/${flowInstId}`).catch(() => undefined),
        this.requestInstanceNodeRecords(flowInstId).catch(() => []),
      ]);

      const instance = isRecord(instanceResponse) ? instanceResponse : undefined;
      const flowInst = await this.withFlowPublicationTime(
        isRecord(instance?.flowInst) ? instance.flowInst : undefined,
      );
      const viewFlowInst = isRecord(instance?.viewFlowInst) ? instance.viewFlowInst : undefined;
      const resolvedFlowCode =
        payload.flowCode ??
        (flowInst ? readString(flowInst, ['flowCode', 'FLOW_CODE']) : undefined);

      return {
        flowInstId,
        ...(resolvedFlowCode ? { flowCode: resolvedFlowCode } : {}),
        ...(flowInst ? { flowInst } : {}),
        ...(viewFlowInst ? { viewFlowInst } : {}),
        nodeRecords: normalizeList(nodeRecordsResponse) as FlowInstanceNodeRecord[],
        ...(Array.isArray(instance?.stageList)
          ? { stageList: normalizeList(instance.stageList) }
          : {}),
      };
    }
    const [graphResponse, instanceResponse, nodeViewsResponse, nodeRecordsResponse] =
      await Promise.all([
        this.client.request<unknown>(`/flow/view/flowGraph/${flowInstId}`),
        this.client.request<unknown>(`/flow/manager/instance/${flowInstId}`).catch(() => undefined),
        this.client.request<unknown>(`/flow/view/nodes/${flowInstId}`).catch(() => undefined),
        this.requestInstanceNodeRecords(flowInstId).catch(() => []),
      ]);

    const instance = isRecord(instanceResponse) ? instanceResponse : undefined;
    const flowInst = await this.withFlowPublicationTime(
      isRecord(instance?.flowInst) ? instance.flowInst : undefined,
    );
    const viewFlowInst = isRecord(instance?.viewFlowInst) ? instance.viewFlowInst : undefined;
    const resolvedFlowCode =
      payload.flowCode ?? (flowInst ? readString(flowInst, ['flowCode', 'FLOW_CODE']) : undefined);

    const extractedFlow = extractFlowDocument(graphResponse);

    return {
      flowInstId,
      ...(resolvedFlowCode ? { flowCode: resolvedFlowCode } : {}),
      flow: extractedFlow,
      ...(flowInst ? { flowInst } : {}),
      ...(viewFlowInst ? { viewFlowInst } : {}),
      nodeRecords: normalizeList(nodeRecordsResponse) as FlowInstanceNodeRecord[],
      nodeViews: normalizeList(nodeViewsResponse) as FlowInstanceNodeRecord[],
      ...(Array.isArray(instance?.stageList)
        ? { stageList: normalizeList(instance.stageList) }
        : {}),
    };
  }

  async listInstanceNodes(
    payload: FlowInstanceOperationPayload,
  ): Promise<FlowInstanceNodeRecord[]> {
    const flowInstId = getFlowInstId(payload);
    return this.requestInstanceNodeRecords(flowInstId);
  }

  async getNodeProgress(
    payload: FlowInstanceNodeProgressPayload,
  ): Promise<FlowInstanceNodeProgressResult> {
    const flowInstId = getFlowInstId(payload);
    const nodeId = payload.nodeId.trim();
    if (!nodeId) {
      throw shellError(() => shellText('messages.nodeCodeNodeidIsRequired'));
    }
    if (!payload.nodeInstId?.trim()) {
      return { flowInstId, nodeId, records: [] };
    }
    const response = await this.client.request<unknown>(
      `/flow/manager/nodeLogs/${flowInstId}/${payload.nodeInstId.trim()}`,
    );
    return normalizeProgressResponse(flowInstId, nodeId, response);
  }

  async listInstanceNodeOperators(
    payload: FlowInstanceNodeOperationPayload & { applicationId?: string | undefined },
  ): Promise<FlowInstanceNodeOperator[]> {
    const nodeInstId = getNodeInstId(payload);
    const applicationId = payload.applicationId?.trim();
    if (!applicationId) {
      return [];
    }
    const cacheKey = `${applicationId}:${nodeInstId}`;
    const cached = this.nodeOperatorRequests.get(cacheKey);
    if (cached) {
      return cached.then((operators) => operators.map((operator) => ({ ...operator })));
    }

    const request = this.client
      .request<unknown>(`/flow/task/nodeOperators/${nodeInstId}`, {
        query: { applicationId },
      })
      .then((response) => normalizeList(response) as FlowInstanceNodeOperator[]);

    this.nodeOperatorRequests.set(cacheKey, request);
    request
      .then(() => {
        if (this.nodeOperatorRequests.get(cacheKey) === request) {
          this.nodeOperatorRequests.delete(cacheKey);
        }
      })
      .catch(() => {
        if (this.nodeOperatorRequests.get(cacheKey) === request) {
          this.nodeOperatorRequests.delete(cacheKey);
        }
      });

    return request.then((operators) => operators.map((operator) => ({ ...operator })));
  }

  async updateInstanceNodeState(payload: FlowInstanceNodeStateUpdatePayload): Promise<void> {
    const nodeInstId = getNodeInstId(payload);
    const newState = payload.newState?.trim();
    if (!newState) {
      throw shellError(() => shellText('messages.nodeStateNewstateIsRequired'));
    }
    await this.client.request(
      `/flow/manager/node/${encodePath(nodeInstId)}/state/${encodePath(newState)}`,
      { method: 'PUT' },
    );
    this.invalidateInstanceNodeRecords(payload.flowInstId);
  }

  async rollbackInstanceNode(payload: FlowInstanceNodeRollbackPayload): Promise<void> {
    const nodeInstId = getNodeInstId(payload);
    await this.client.request('/flow/engine/rollBackNode', {
      method: 'POST',
      body: {
        nodeInstId,
        ...(payload.managerUserCode?.trim()
          ? { managerUserCode: payload.managerUserCode.trim() }
          : {}),
      },
    });
    this.invalidateInstanceNodeRecords(payload.flowInstId);
  }

  async resetInstanceNode(payload: FlowInstanceNodeOperationPayload): Promise<void> {
    const nodeInstId = getNodeInstId(payload);
    await this.client.request(`/flow/manager/node/${encodePath(nodeInstId)}/forceCommit`, {
      method: 'POST',
    });
    this.invalidateInstanceNodeRecords(payload.flowInstId);
  }

  async submitInstanceNode(payload: FlowInstanceNodeSubmitPayload): Promise<void> {
    const nodeInstId = getNodeInstId(payload);
    await this.client.request('/flow/engine/submitOpt', {
      method: 'POST',
      body: {
        ...payload,
        nodeInstId,
        variables: payload.variables ?? {},
        stages: payload.stages ?? {},
        flowRoleUsers: payload.flowRoleUsers ?? {},
        flowOrganizes: payload.flowOrganizes ?? {},
      },
    });
    this.invalidateInstanceNodeRecords(payload.flowInstId);
  }

  async moveInstanceNodeTasks(payload: FlowInstanceNodeTaskMovePayload): Promise<void> {
    const nodeInstId = getNodeInstId(payload);
    if (!payload.applicationId?.trim()) {
      throw shellError(() => shellText('messages.applicationCodeApplicationidIsRequired'));
    }
    if (!payload.toUser?.trim()) {
      throw shellError(() => shellText('messages.recipientTouserIsRequired'));
    }
    await this.client.request('/flow/task/moveSelectedUserTaskTo', {
      method: 'POST',
      body: {
        ...payload,
        nodeInstId,
        applicationId: payload.applicationId.trim(),
        nodeInstIds: payload.nodeInstIds.length ? payload.nodeInstIds : [nodeInstId],
        toUser: payload.toUser.trim(),
      },
    });
    this.invalidateInstanceNodeRecords(payload.flowInstId);
  }

  async listFlowLogs(flowInstId: string): Promise<FlowLogEntry[]> {
    const id = getFlowInstId({ flowInstId });
    const response = await this.client.request<unknown>(`/flow/manager/flowLogs/${id}`);
    return normalizeList(response) as FlowLogEntry[];
  }

  async listFlowWarnings(flowInstId: string): Promise<FlowLogEntry[]> {
    const id = getFlowInstId({ flowInstId });
    const response = await this.client.request<unknown>(`/flow/manager/warnings/${id}`);
    return normalizeList(response) as FlowLogEntry[];
  }

  async listFlowUserLogs(userCode: string): Promise<FlowLogEntry[]> {
    if (!userCode?.trim()) {
      throw shellError(() => shellText('messages.userCodeUsercodeIsRequired'));
    }
    const response = await this.client.request<unknown>(
      `/flow/manager/userLogs/${userCode.trim()}`,
    );
    return normalizeList(response) as FlowLogEntry[];
  }

  async listFlowNodeLogs(flowInstId: string, nodeInstId: string): Promise<FlowLogEntry[]> {
    const id = getFlowInstId({ flowInstId });
    if (!nodeInstId?.trim()) {
      throw shellError(() => shellText('messages.nodeInstanceCodeNodeinstidIsRequired'));
    }
    const response = await this.client.request<unknown>(
      `/flow/manager/nodeLogs/${id}/${nodeInstId.trim()}`,
    );
    return normalizeList(response) as FlowLogEntry[];
  }
}
