import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type { FlowInstanceNodeRecord } from '../types';

/**
 * 工作流任务 → 业务页面的前端桥接器（Phase 1）。
 *
 * <p>职责：从节点/待办记录中解析页面绑定（后端 optParamsJson 统一出参，
 * 或待办行 optApiId/optParam 兼容），组装任务上下文 query（标准保留参数集 +
 * PageBinding 常量参数），经宿主命令 `workspace.openRuntimeResource` 打开
 * 运行时页面——URL query 会自动成为目标页 `params.*`（页面引擎现成机制）。</p>
 *
 * <p>标准任务上下文参数（保留名，绑定参数不得占用）：nodeInstId / flowInstId /
 * userCode（节点属主）/ grantor（代办委托人）。参数求值只做常量与记录字段透传，
 * from=task/flow/var 的映射求值留待 Phase 2。</p>
 */

/** 节点记录上的页面绑定统一出参结构（PageBindingSupport.buildBindingOutput） */
export interface NodePageBinding {
  pageId?: string | undefined;
  viewPageId?: string | undefined;
  mode?: string | undefined;
  params?: Record<string, unknown> | undefined;
}

/** 从节点/待办记录解析页面绑定；无绑定时返回 null */
export function extractNodePageBinding(record: FlowInstanceNodeRecord): {
  binding: NodePageBinding;
  pageId: string;
} | null {
  // 优先：nodeList 接口的 optParamsJson（后端统一出参，pageId=optCode）
  const optParamsJson = record.optParamsJson;
  if (optParamsJson && typeof optParamsJson === 'object') {
    const binding = optParamsJson as NodePageBinding;
    if (typeof binding.pageId === 'string' && binding.pageId.trim() && binding.pageId !== 'NO') {
      return { binding, pageId: binding.pageId.trim() };
    }
  }
  // 兼容：待办行 optApiId（P1-1 修复后 SQL 已别名输出）；params 不再单独解析（Phase 1 记录已带 optParamsJson）
  const optApiId = typeof record.optApiId === 'string' ? record.optApiId.trim() : '';
  if (optApiId && optApiId !== 'NO') {
    return { binding: {}, pageId: optApiId };
  }
  return null;
}

/** 组装任务上下文 query（标准保留参数 + 绑定常量参数） */
export function buildTaskContextQuery(
  record: FlowInstanceNodeRecord,
  binding: NodePageBinding,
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
  // 页面绑定常量参数（Phase 1：值即常量透传；from 标记暂不参与求值）
  for (const [name, value] of Object.entries(binding.params ?? {})) {
    put(name, value);
  }
  return query;
}

/**
 * 打开节点/待办对应的业务办理页面（新标签）。
 *
 * @returns 是否发起打开（false 表示无绑定或命令不可用）
 */
export async function openNodeTaskPage(
  pluginContext: PluginContext | undefined,
  record: FlowInstanceNodeRecord,
  options?: { viewMode?: boolean },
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
  const result = (await commandAccess.execute('workspace.openRuntimeResource', {
    fileId: pageId,
    query: buildTaskContextQuery(record, extracted.binding),
  })) as { opened?: boolean } | undefined;
  return Boolean(result?.opened);
}
