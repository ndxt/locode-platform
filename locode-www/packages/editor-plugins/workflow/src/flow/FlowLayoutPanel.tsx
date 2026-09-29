import type { WorkflowLayoutOptions, WorkflowLayoutResult } from '@shenbi/workflow-layout';
import type { FlowDocumentSchema } from '../types';

const PROTECTION_REASONS: Record<string, string> = {
  fixed: '已固定',
  'outside-scope': '选区外，保持不变',
  'manual-position': '保留手工位置',
  'legacy-position': '保留已有位置',
  'protected-container': '属于受保护区域',
  'route-only': '仅整理连线，保持位置',
  'manual-route': '保留手工连线',
  'fixed-container-route': '保留固定区域内部连线',
};

function protectionLabel(
  result: WorkflowLayoutResult<FlowDocumentSchema>,
  item: WorkflowLayoutResult['protection'][number],
) {
  const document = result.document;
  if (item.kind === 'node') {
    const node = document.nodes.find((node) => node.id === item.id);
    return String(node?.properties?.nodeName ?? '节点');
  }
  if (item.kind === 'group')
    return document.groups?.find((group) => group.id === item.id)?.name ?? '分组';
  if (item.kind === 'stage')
    return String(
      document.stages?.find((stage) => stage.stageCode === item.id)?.stageName ?? '泳道',
    );
  return String(
    document.edges.find((edge) => edge.id === item.id)?.properties?.transName ?? '连线',
  );
}

export function FlowLayoutPanel({
  result,
  busy,
  hasSelection,
  showCandidate,
  resetManualRoutes,
  onResetManualRoutes,
  onRun,
  onToggle,
  onApply,
  onClose,
}: {
  result?: WorkflowLayoutResult<FlowDocumentSchema> | undefined;
  busy: boolean;
  hasSelection: boolean;
  showCandidate: boolean;
  resetManualRoutes: boolean;
  onResetManualRoutes(value: boolean): void;
  onRun(operation: NonNullable<WorkflowLayoutOptions['operation']>, selection: boolean): void;
  onToggle(value: boolean): void;
  onApply(): void;
  onClose(): void;
}) {
  const changed = result
    ? Object.values(result.changes).reduce((sum, ids) => sum + ids.length, 0)
    : 0;
  const applicable =
    result?.status === 'candidate' &&
    changed > 0 &&
    !result.quality.issues.some((issue) => issue.severity === 'error');
  return (
    <section
      className="flow-layout-panel nodrag nopan"
      aria-label="布局工具"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>{result ? '布局预览' : '整理布局'}</strong>
        <button aria-label="关闭布局工具" onClick={onClose}>
          ×
        </button>
      </header>
      {!result && !busy ? (
        <>
          <p>默认保留手工位置、固定区域和手动连线。</p>
          <div className="flow-layout-panel__actions">
            {hasSelection ? (
              <button onClick={() => onRun('rearrange', true)}>整理选中部分</button>
            ) : null}
            <button onClick={() => onRun('optimize', false)}>整理布局</button>
            <button onClick={() => onRun('route', hasSelection)}>仅整理连线</button>
            <button onClick={() => onRun('rearrange', false)}>全部重新排布</button>
          </div>
          <label>
            <input
              type="checkbox"
              checked={resetManualRoutes}
              onChange={(event) => onResetManualRoutes(event.target.checked)}
            />
            重新计算手工连线
          </label>
          <small>全部重排也会保留显式固定的位置；结果先预览，再应用。</small>
        </>
      ) : null}
      {busy ? <p role="status">正在计算预览，原图保持不变…</p> : null}
      {result ? (
        <>
          <div className="flow-layout-panel__switch">
            <button aria-pressed={!showCandidate} onClick={() => onToggle(false)}>
              原图
            </button>
            <button aria-pressed={showCandidate} onClick={() => onToggle(true)}>
              候选布局
            </button>
          </div>
          <p role="status">
            {result.status === 'blocked'
              ? '约束冲突，不能应用此布局'
              : changed === 0 || result.status === 'unchanged'
                ? '无需调整，现有布局已保留'
                : `将调整 ${result.changes.nodeIds.length} 个节点、${result.changes.edgeIds.length} 条连线`}
            ；保护 {result.protection.length} 项。
          </p>
          <table>
            <thead>
              <tr>
                <th>指标</th>
                <th>原图</th>
                <th>候选</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['crossings', '交叉'],
                  ['bends', '折点'],
                  ['totalLength', '线长'],
                  ['area', '占地'],
                  ['localBalance', '分支偏差'],
                  ['displacement', '移动距离'],
                ] as const
              ).map(([key, label]) => (
                <tr key={key}>
                  <td>{label}</td>
                  <td>
                    {key === 'localBalance'
                      ? `${(result.metrics.before[key] * 100).toFixed(1)}%`
                      : Math.round(result.metrics.before[key]).toLocaleString()}
                  </td>
                  <td>
                    {key === 'localBalance'
                      ? `${(result.metrics.after[key] * 100).toFixed(1)}%`
                      : Math.round(result.metrics.after[key]).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <small>分支偏差越低越均衡；占地为包含文字及连线的面积。</small>
          {result.quality.issues.length ? (
            <ul className="flow-layout-panel__issues">
              {result.quality.issues.slice(0, 5).map((issue, index) => (
                <li key={index}>{issue.message}</li>
              ))}
            </ul>
          ) : null}
          {result.protection.length ? (
            <details>
              <summary>受保护的内容</summary>
              <ul>
                {result.protection.slice(0, 20).map((item, index) => (
                  <li key={index} title={item.id}>
                    {protectionLabel(result, item)}：{PROTECTION_REASONS[item.reason] ?? '保持不变'}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <small>预览期间可比较原图；编辑属性会使本次预览作废。</small>
        </>
      ) : null}
      <footer>
        <button onClick={onClose}>{busy ? '取消计算' : '取消'}</button>
        {result ? (
          <button
            className="flow-layout-panel__apply"
            disabled={!applicable || busy}
            onClick={onApply}
          >
            应用布局
          </button>
        ) : null}
      </footer>
    </section>
  );
}
