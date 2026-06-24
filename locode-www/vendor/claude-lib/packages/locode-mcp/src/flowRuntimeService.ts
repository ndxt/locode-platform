import { type LocodeBackendClient } from './client.js';
import type {
  LocodeFlowGetInstanceGraphInput,
  LocodeFlowGetInstanceGraphResult,
  LocodeFlowListInstancesInput,
  LocodeFlowListInstancesResult,
  LocodeFlowListLogsInput,
  LocodeFlowListLogsResult,
} from './types.js';
import { extractList, firstNumber, isRecord, normalizeString } from './utils.js';

export class LocodeFlowRuntimeService {
  constructor(private readonly client: LocodeBackendClient) {}

  async listInstances(
    input: LocodeFlowListInstancesInput = {},
  ): Promise<LocodeFlowListInstancesResult> {
    const payload = await this.client.request<unknown>('/flow/manager', {
      query: normalizeQuery(input),
    });
    const rows = extractList<unknown>(payload)
      .filter(isRecord)
      .map((row) => ({ ...row }));
    const pageDesc = isRecord(payload) && isRecord(payload.pageDesc) ? payload.pageDesc : undefined;
    const total =
      firstNumber(pageDesc, ['totalRows', 'totalCount', 'total', 'recordCount', 'rowsCount']) ??
      rows.length;
    return {
      rows,
      total,
      ...(firstNumber(pageDesc, ['pageNo', 'currentPage', 'pageIndex']) !== undefined
        ? { pageNo: firstNumber(pageDesc, ['pageNo', 'currentPage', 'pageIndex']) }
        : {}),
      ...(firstNumber(pageDesc, ['pageSize']) !== undefined
        ? { pageSize: firstNumber(pageDesc, ['pageSize']) }
        : {}),
    };
  }

  async getInstanceGraph(
    input: LocodeFlowGetInstanceGraphInput,
  ): Promise<LocodeFlowGetInstanceGraphResult> {
    const flowInstId = requireString(input.flowInstId, 'flowInstId');
    const [instance, graph, nodes] = await Promise.all([
      this.client.request<unknown>(`/flow/manager/instance/${flowInstId}`).catch(() => undefined),
      this.client.request<unknown>(`/flow/view/flowGraph/${flowInstId}`),
      this.client.request<unknown>(`/flow/view/nodes/${flowInstId}`).catch(() => undefined),
    ]);
    return {
      flowInstId,
      ...(instance !== undefined ? { instance } : {}),
      graph,
      ...(nodes !== undefined ? { nodes } : {}),
    };
  }

  async listLogs(input: LocodeFlowListLogsInput): Promise<LocodeFlowListLogsResult> {
    const kind = normalizeLogKind(input.kind);
    const payload = await this.client.request<unknown>(logPath(kind, input));
    return {
      kind,
      logs: extractList<unknown>(payload)
        .filter(isRecord)
        .map((row) => ({ ...row })),
    };
  }
}

function normalizeQuery(input: LocodeFlowListInstancesInput): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined && value !== null),
  );
}

function normalizeLogKind(value: unknown): LocodeFlowListLogsResult['kind'] {
  if (value === 'warnings' || value === 'node' || value === 'user') return value;
  return 'logs';
}

function logPath(kind: LocodeFlowListLogsResult['kind'], input: LocodeFlowListLogsInput): string {
  if (kind === 'user') return `/flow/manager/userLogs/${requireString(input.userCode, 'userCode')}`;
  if (kind === 'node') {
    const flowInstId = requireString(input.flowInstId, 'flowInstId');
    const nodeInstId = requireString(input.nodeInstId, 'nodeInstId');
    return `/flow/manager/nodeLogs/${flowInstId}/${nodeInstId}`;
  }
  const flowInstId = requireString(input.flowInstId, 'flowInstId');
  if (kind === 'warnings') return `/flow/manager/warnings/${flowInstId}`;
  return `/flow/manager/flowLogs/${flowInstId}`;
}

function requireString(value: unknown, name: string): string {
  const normalized = normalizeString(value);
  if (!normalized) throw new Error(`${name} is required.`);
  return normalized;
}
