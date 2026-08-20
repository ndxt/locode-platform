import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type { FlowInstanceNodeRecord } from '../types';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';

/**
 * 工作流任务 → 业务页面的前端桥接器。
 *
 * <p>职责：从节点/待办记录中解析页面绑定（后端 optParamsJson 统一出参，
 * 或待办行 optApiId 兼容），按 PageBinding.params 的 from 来源求值
 * （const 常量 / task 任务上下文 / flow 流程实例字段；var 流程变量留待 Phase 3），
 * 组装任务上下文 query，经宿主命令 `workspace.openRuntimeResource` 打开
 * 运行时页面——URL query 会自动成为目标页 `params.*`（页面引擎现成机制）。</p>
 *
 * <p>标准任务上下文参数（保留名，绑定参数不得占用）：nodeInstId / flowInstId /
 * userCode（节点属主）/ grantor（代办委托人）。</p>
 */

/** 节点记录上的页面绑定统一出参结构（PageBindingSupport.buildBindingOutput） */
export interface NodePageBinding {
  pageId?: string | undefined;
  viewPageId?: string | undefined;
  mode?: string | undefined;
  /** 映射数组（P2-3）；Phase 1 旧出参曾是 {name: expr} map，做两态兼容 */
  params?:
    | Array<{ name: string; from?: string; expr?: string }>
    | Record<string, unknown>
    | undefined;
}

/** PageBinding 参数映射的规范形态 */
export interface PageBindingMapping {
  name: string;
  from: string;
  expr: string;
}

/** from=task 可引用的任务上下文字段（标准保留名全集） */
const TASK_CONTEXT_FIELDS = new Set(['nodeInstId', 'flowInstId', 'userCode', 'grantor', 'taskId']);

/** from=flow 可引用的流程实例字段（REST 返回的驼峰字段名） */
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

/** 归一化 params 出参（P2-3 数组 / P1 map 两态）为映射数组 */
function normalizeMappings(params: NodePageBinding['params']): PageBindingMapping[] {
  if (Array.isArray(params)) {
    return params
      .filter(
        (item): item is { name: string; from?: string; expr?: string } =>
          Boolean(item) && typeof item.name === 'string' && item.name.trim() !== '',
      )
      .map((item) => ({
        name: item.name.trim(),
        from: (item.from ?? 'const').trim() || 'const',
        expr: typeof item.expr === 'string' ? item.expr.trim() : '',
      }));
  }
  // Phase 1 旧出参 map（{name: expr}）：一律视为 const
  if (params && typeof params === 'object') {
    return Object.entries(params as Record<string, unknown>)
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== '')
      .map(([name, value]) => ({ name, from: 'const', expr: String(value).trim() }));
  }
  return [];
}

/** 从节点/待办记录解析页面绑定；无绑定时返回 null */
export function extractNodePageBinding(record: FlowInstanceNodeRecord): {
  binding: NodePageBinding;
  mappings: PageBindingMapping[];
  pageId: string;
} | null {
  // 优先：nodeList 接口的 optParamsJson（后端统一出参，pageId=optCode）
  const optParamsJson = record.optParamsJson;
  if (optParamsJson && typeof optParamsJson === 'object') {
    const binding = optParamsJson as NodePageBinding;
    if (typeof binding.pageId === 'string' && binding.pageId.trim() && binding.pageId !== 'NO') {
      return {
        binding,
        mappings: normalizeMappings(binding.params),
        pageId: binding.pageId.trim(),
      };
    }
  }
  // 兼容：待办行 optApiId（P1-1 修复后 SQL 已别名输出）
  const optApiId = typeof record.optApiId === 'string' ? record.optApiId.trim() : '';
  if (optApiId && optApiId !== 'NO') {
    return { binding: {}, mappings: [], pageId: optApiId };
  }
  return null;
}

function recordString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return value === undefined || value === null ? '' : String(value).trim();
}

/**
 * 按 from 来源求值映射并组装 query：
 * const 透传 expr；task 取节点/待办记录的标准上下文字段；flow 取流程实例记录字段；
 * var（流程变量）Phase 2 尚未支持，跳过。
 */
export function buildTaskContextQuery(
  record: FlowInstanceNodeRecord,
  mappings: PageBindingMapping[],
  flowRecord?: Record<string, unknown> | undefined,
): Record<string, string> {
  const query: Record<string, string> = {};
  const put = (key: string, value: unknown) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      query[key] = String(value).trim();
    }
  };
  // 标准任务上下文（保留名）
  put('nodeInstId', record.nodeInstId);
  put('flowInstId', record.flowInstId);
  put('userCode', record.userCode);
  put('grantor', record.grantor);
  // 页面绑定参数按来源求值
  for (const mapping of mappings) {
    if (mapping.from === 'task') {
      if (TASK_CONTEXT_FIELDS.has(mapping.expr)) {
        put(mapping.name, recordString(record, mapping.expr));
      }
    } else if (mapping.from === 'flow') {
      if (FLOW_INSTANCE_FIELDS.has(mapping.expr) && flowRecord) {
        put(mapping.name, recordString(flowRecord, mapping.expr));
      }
    } else if (mapping.from === 'var') {
      // 流程变量求值需经变量查询 API，留待 Phase 3（方案 §6 决策 1）
      continue;
    } else {
      // const 及未知 from：常量透传
      put(mapping.name, mapping.expr);
    }
  }
  return query;
}

/** 需要流程实例数据才能完整求值（存在 from=flow 映射且未提供 flowRecord） */
function needsFlowRecord(
  mappings: PageBindingMapping[],
  flowRecord: Record<string, unknown> | undefined,
): boolean {
  return mappings.some((m) => m.from === 'flow') && !flowRecord;
}

/**
 * 打开节点/待办对应的业务办理页面（新标签）。
 *
 * @param options.viewMode true 时优先打开查看页（viewPageId）
 * @param options.flowRecord 流程实例记录（from=flow 求值用；缺省且有 flow 映射时自动按 flowInstId 查询）
 * @returns 是否发起打开（false 表示无绑定或命令不可用）
 */
export async function openNodeTaskPage(
  pluginContext: PluginContext | undefined,
  record: FlowInstanceNodeRecord,
  options?: { viewMode?: boolean; flowRecord?: Record<string, unknown> },
): Promise<boolean> {
  const extracted = extractNodePageBinding(record);
  if (!extracted) {
    return false;
  }
  const useView = options?.viewMode === true && Boolean(extracted.binding.viewPageId);
  const pageId = useView ? (extracted.binding.viewPageId as string) : extracted.pageId;
  const commandAccess = pluginContext ? getPluginCommandAccess(pluginContext) : undefined;
  if (!commandAccess || typeof pageId !== 'string') {
    return false;
  }
  let flowRecord = options?.flowRecord;
  if (!flowRecord && needsFlowRecord(extracted.mappings, flowRecord) && pluginContext) {
    flowRecord = await fetchFlowRecord(pluginContext, recordString(record, 'flowInstId'));
  }
  const result = (await commandAccess.execute('workspace.openRuntimeResource', {
    fileId: pageId,
    query: buildTaskContextQuery(record, extracted.mappings, flowRecord),
  })) as { opened?: boolean } | undefined;
  return Boolean(result?.opened);
}

/** 按 flowInstId 查询流程实例记录（from=flow 求值的自动补查） */
async function fetchFlowRecord(
  pluginContext: PluginContext,
  flowInstId: string,
): Promise<Record<string, unknown> | undefined> {
  if (!flowInstId) {
    return undefined;
  }
  try {
    // listInstances 返回分页结构 {rows: [...], total}（normalizePagedList 归一）
    const result = (await executeFlowHostCommand(
      pluginContext,
      FLOW_HOST_COMMAND_IDS.listInstances,
      {
        pageNo: 1,
        pageSize: 5,
        flowInstId,
      },
    )) as { rows?: Array<Record<string, unknown>> } | undefined;
    const rows = Array.isArray(result?.rows) ? result.rows : [];
    return rows.find((item) => recordString(item, 'flowInstId') === flowInstId);
  } catch {
    return undefined;
  }
}
