import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type { FlowInstanceNodeRecord } from '../types';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';

/** 工作流任务的默认页面打开方式；业务待办也可以自行消费 optParamsJson。 */
export interface NodePageBinding extends Record<string, unknown> {
  pageId?: string | undefined;
  viewPageId?: string | undefined;
  mode?: string | undefined;
  params?: Array<{ name: string; from?: string; expr?: unknown }> | undefined;
}

export interface PageBindingMapping {
  name: string;
  from: string;
  expr: unknown;
}

const TASK_CONTEXT_FIELDS = new Set(['nodeInstId', 'flowInstId', 'userCode', 'grantor', 'taskId']);
const RESERVED_CONTEXT_FIELDS = new Set([...TASK_CONTEXT_FIELDS, 'flowOptId', 'mode']);
const FLOW_INSTANCE_FIELDS = new Set([
  'flowInstId',
  'flowCode',
  'flowOptId',
  'flowOptName',
  'flowOptTag',
  'instState',
  'unitCode',
  'userCode',
  'moduleId',
  'applicationId',
]);
// userCode/unitCode/instState 在待办行表示节点上下文，不能用作同名流程实例字段。
const FLOW_FIELDS_ON_TASK = new Set([
  'flowInstId',
  'flowCode',
  'flowOptId',
  'flowOptName',
  'flowOptTag',
  'applicationId',
]);

function normalizeMappings(params: NodePageBinding['params']): PageBindingMapping[] {
  if (!Array.isArray(params)) return [];
  return params
    .filter((item) => item && typeof item.name === 'string' && item.name.trim())
    .map((item) => ({
      name: item.name.trim(),
      from:
        item.from === undefined ? 'const' : typeof item.from === 'string' ? item.from.trim() : '',
      expr: item.expr,
    }));
}

function pageIdentity(value: unknown): string {
  const id = typeof value === 'string' ? value.trim() : '';
  return id === 'NO' ? '' : id;
}

/** 只解释当前 optParamsJson 合同；未指定目标时留给业务待办自行处理。 */
export function extractNodePageBinding(
  record: FlowInstanceNodeRecord,
  options?: { viewMode?: boolean },
): {
  binding: NodePageBinding;
  mappings: PageBindingMapping[];
  pageId: string;
  mode: 'form' | 'view';
} | null {
  const value = record.optParamsJson;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const binding = value as NodePageBinding;
  const mode = options?.viewMode === true || binding.mode === 'view' ? 'view' : 'form';
  const pageId =
    (mode === 'view' ? pageIdentity(binding.viewPageId) : '') || pageIdentity(binding.pageId);
  return pageId ? { binding, mappings: normalizeMappings(binding.params), pageId, mode } : null;
}

function recordString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return value === undefined || value === null ? '' : String(value).trim();
}

function flowFieldValue(
  record: FlowInstanceNodeRecord,
  field: string,
  flowRecord?: Record<string, unknown>,
): unknown {
  if (flowRecord && Object.hasOwn(flowRecord, field)) return flowRecord[field];
  return FLOW_FIELDS_ON_TASK.has(field) ? record[field] : undefined;
}

/** 常量保留空字符串、空格和 JSON 值；原生上下文由运行时提供，配置不得覆盖。 */
export function buildTaskContextQuery(
  record: FlowInstanceNodeRecord,
  mappings: PageBindingMapping[],
  flowRecord?: Record<string, unknown>,
  mode: 'form' | 'view' = 'form',
): Record<string, string> {
  const query: Record<string, string> = Object.create(null);
  const putContext = (key: string, value: unknown) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      query[key] = String(value);
    }
  };
  for (const name of TASK_CONTEXT_FIELDS) putContext(name, record[name]);
  putContext('flowOptId', record.flowOptId ?? flowRecord?.flowOptId);
  query.mode = mode;

  for (const mapping of mappings) {
    const name = mapping.name.trim();
    if (!name || RESERVED_CONTEXT_FIELDS.has(name)) continue;
    const field = typeof mapping.expr === 'string' ? mapping.expr.trim() : '';
    if (mapping.from === 'task' && TASK_CONTEXT_FIELDS.has(field)) {
      putContext(name, record[field]);
    } else if (mapping.from === 'flow' && FLOW_INSTANCE_FIELDS.has(field)) {
      putContext(name, flowFieldValue(record, field, flowRecord));
    } else if (mapping.from === 'const' && mapping.expr !== undefined) {
      const value = typeof mapping.expr === 'string' ? mapping.expr : JSON.stringify(mapping.expr);
      if (value !== undefined) query[name] = value;
    }
    // 未实现的来源（包括 var）不擅自解释成常量；原始配置仍保留在 optParamsJson。
  }
  return query;
}

function needsFlowRecord(
  record: FlowInstanceNodeRecord,
  mappings: PageBindingMapping[],
  flowRecord?: Record<string, unknown>,
): boolean {
  return mappings.some((mapping) => {
    const field = typeof mapping.expr === 'string' ? mapping.expr.trim() : '';
    return (
      mapping.from === 'flow' &&
      !RESERVED_CONTEXT_FIELDS.has(mapping.name) &&
      FLOW_INSTANCE_FIELDS.has(field) &&
      flowFieldValue(record, field, flowRecord) === undefined
    );
  });
}

/** 打开已授权任务记录的默认业务页；mode 仅是页面提示，不授予或撤销业务权限。 */
export async function openNodeTaskPage(
  pluginContext: PluginContext | undefined,
  record: FlowInstanceNodeRecord,
  options?: { viewMode?: boolean; flowRecord?: Record<string, unknown> },
): Promise<boolean> {
  const extracted = extractNodePageBinding(record, options);
  const commandAccess = pluginContext ? getPluginCommandAccess(pluginContext) : undefined;
  if (!extracted || !commandAccess?.canExecute()) return false;
  let flowRecord = options?.flowRecord;
  if (needsFlowRecord(record, extracted.mappings, flowRecord) && pluginContext) {
    flowRecord = await fetchFlowRecord(pluginContext, recordString(record, 'flowInstId'));
  }
  const result = (await commandAccess.execute('workspace.openRuntimeResource', {
    fileId: extracted.pageId,
    query: buildTaskContextQuery(record, extracted.mappings, flowRecord, extracted.mode),
  })) as { opened?: boolean } | undefined;
  return Boolean(result?.opened);
}

/** 仅在映射引用了任务行未携带的流程字段时补查，不增加页面读取或逐字段查询。 */
async function fetchFlowRecord(
  pluginContext: PluginContext,
  flowInstId: string,
): Promise<Record<string, unknown> | undefined> {
  if (!flowInstId) return undefined;
  const result = (await executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listInstances, {
    pageNo: 1,
    pageSize: 5,
    flowInstId,
  })) as { rows?: Array<Record<string, unknown>> } | undefined;
  return result?.rows?.find((item) => recordString(item, 'flowInstId') === flowInstId);
}
