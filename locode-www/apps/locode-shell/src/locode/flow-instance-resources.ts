import type {
  FlowInstanceGraphResult,
  FlowInstanceNodeProgressPayload,
  FlowInstanceNodeProgressResult,
  FlowInstanceNodeRecord,
} from '@shenbi/editor-plugin-workflow';
import type { LocodeApiClient } from './client';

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
    throw new Error('流程实例代码 flowInstId 不能为空');
  }
  return flowInstId;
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
  const records = instance.length > 0 ? instance : normalizeList(value.records ?? value.nodes ?? value.data);
  return {
    flowInstId,
    nodeId,
    records: records as FlowInstanceNodeRecord[],
    ...(Array.isArray(value.logs) ? { logs: normalizeList(value.logs) } : {}),
  };
}

export class LocodeFlowInstanceApi {
  constructor(private readonly client: LocodeApiClient) {}

  async getInstanceGraph(payload: {
    flowInstId?: string | undefined;
    flowCode?: string | undefined;
  }): Promise<FlowInstanceGraphResult> {
    const flowInstId = getFlowInstId(payload);
    const [graphResponse, instanceResponse, nodeViewsResponse, nodeRecordsResponse] = await Promise.all([
      this.client.request<unknown>(`/flow/view/flowGraph/${flowInstId}`),
      this.client.request<unknown>(`/flow/manager/instance/${flowInstId}`).catch(() => undefined),
      this.client.request<unknown>(`/flow/view/nodes/${flowInstId}`).catch(() => undefined),
      this.client.request<unknown>(`/flow/manager/instance/${flowInstId}/nodeList`).catch(() => undefined),
    ]);

    const instance = isRecord(instanceResponse) ? instanceResponse : undefined;
    const flowInst = isRecord(instance?.flowInst) ? instance.flowInst : undefined;
    const viewFlowInst = isRecord(instance?.viewFlowInst) ? instance.viewFlowInst : undefined;
    const resolvedFlowCode =
      payload.flowCode ?? (flowInst ? readString(flowInst, ['flowCode', 'FLOW_CODE']) : undefined);

    return {
      flowInstId,
      ...(resolvedFlowCode ? { flowCode: resolvedFlowCode } : {}),
      flow: extractFlowDocument(graphResponse),
      ...(flowInst ? { flowInst } : {}),
      ...(viewFlowInst ? { viewFlowInst } : {}),
      nodeRecords: normalizeList(nodeRecordsResponse) as FlowInstanceNodeRecord[],
      nodeViews: normalizeList(nodeViewsResponse) as FlowInstanceNodeRecord[],
      ...(Array.isArray(instance?.stageList) ? { stageList: normalizeList(instance.stageList) } : {}),
    };
  }

  async getNodeProgress(
    payload: FlowInstanceNodeProgressPayload,
  ): Promise<FlowInstanceNodeProgressResult> {
    const flowInstId = getFlowInstId(payload);
    const nodeId = payload.nodeId.trim();
    if (!nodeId) {
      throw new Error('节点代码 nodeId 不能为空');
    }
    if (!payload.nodeInstId?.trim()) {
      return { flowInstId, nodeId, records: [] };
    }
    const response = await this.client.request<unknown>(
      `/flow/manager/nodeLogs/${flowInstId}/${payload.nodeInstId.trim()}`,
    );
    return normalizeProgressResponse(flowInstId, nodeId, response);
  }
}
