import {
  Bot,
  Circle,
  GitBranch,
  GitMerge,
  Milestone,
  Play,
  Repeat2,
  Route,
  Split,
  TimerReset,
  UserRoundCheck,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useFlowInspectorState } from '../flow-store';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import type { FlowCanvasNode, FlowInstanceNodeRecord, FlowNodeType } from '../types';

const NODE_ICONS: Record<FlowNodeType, ComponentType<{ size?: number }>> = {
  start: Play,
  commonly: UserRoundCheck,
  auto: Bot,
  child: Milestone,
  synchro: TimerReset,
  end: Circle,
  branch: GitBranch,
  parallel: Split,
  instance: Repeat2,
  converge: GitMerge,
  youli: Route,
};

const NODE_STATE_LABELS: Record<string, string> = {
  N: '办理中',
  B: '已回退',
  C: '完成',
  F: '被强制结束',
  P: '暂停',
  W: '等待子流程返回',
  S: '等待前置节点完成',
  T: '同步节点',
  ready: '未到达',
  waiting: '办理中',
  complete: '完成',
  suspend: '暂停/挂起',
};

function formatDate(value: unknown): string {
  const format = (date: Date) => {
    const pad = (part: number) => String(part).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
      date.getHours(),
    )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  };

  if (value instanceof Date) {
    return format(value);
  }
  if (typeof value === 'number') {
    return format(new Date(value));
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) {
      return format(new Date(parsed));
    }
    return value.trim();
  }
  return '-';
}

function formatUserTasks(record: FlowInstanceNodeRecord): string {
  if (!Array.isArray(record.userTasks) || record.userTasks.length === 0) {
    return '';
  }
  return record.userTasks
    .map((task) => {
      const userName = typeof task.userName === 'string' ? task.userName : '';
      const userCode = typeof task.userCode === 'string' ? task.userCode : '';
      if (userName && userCode) {
        return `${userName}(${userCode})`;
      }
      return userName || userCode;
    })
    .filter(Boolean)
    .join('、');
}

function getHandler(record: FlowInstanceNodeRecord): string {
  const tasks = formatUserTasks(record);
  if (tasks) {
    return tasks;
  }
  return (
    record.userName ??
    record.lastUpdateUserName ??
    record.userCode ??
    record.lastUpdateUser ??
    record.lastUpdator ??
    '-'
  );
}

function getNodeStateLabel(record: FlowInstanceNodeRecord): string {
  const state = record.nodeState ?? record.inststate;
  return state ? (NODE_STATE_LABELS[state] ?? state) : '-';
}

function getNodeTitle(node: FlowCanvasNode): string {
  const nodeName = node.data.properties.nodeName;
  if (typeof nodeName === 'string' && nodeName.trim()) {
    return nodeName.trim();
  }
  return node.data.label;
}

export function InstanceProgressPanel() {
  const inspectorState = useFlowInspectorState();
  const node = inspectorState.progressNode ?? inspectorState.selectedNode;
  const records = inspectorState.progressRecords ?? [];
  const loading = inspectorState.progressLoading;
  const error = inspectorState.progressError;
  const flowInstId = inspectorState.flowInstId;
  const definition = node ? FLOW_NODE_DEFINITION_BY_TYPE[node.data.nodeType] : undefined;
  const Icon = node ? NODE_ICONS[node.data.nodeType] : undefined;

  if (!node || !definition || !Icon) {
    return (
      <div className="flow-progress-panel">
        <div className="flow-progress-panel__empty">请选择实例节点查看业务进度。</div>
      </div>
    );
  }

  return (
    <div className="flow-progress-panel">
      <div className="flow-progress-panel__header">
        <div className="flow-progress-panel__node-summary">
          <div className="flow-progress-panel__icon" style={{ backgroundColor: definition.color }}>
            <Icon size={14} />
          </div>
          <div className="flow-progress-panel__title-content">
            <div className="flow-progress-panel__title">{getNodeTitle(node)}</div>
            <div className="flow-progress-panel__subtitle">
              <div>{flowInstId ? `实例 ID：${flowInstId}` : ''}</div>
              <div>节点 ID：{node.id}</div>
            </div>
          </div>
        </div>
        {node.data.instance ? (
          <span
            className={`flow-progress-panel__state flow-progress-panel__state--${node.data.instance.state}`}
          >
            {NODE_STATE_LABELS[node.data.instance.state] ?? node.data.instance.state}
          </span>
        ) : null}
      </div>
      <div className="flow-progress-panel__body">
        {loading ? <div className="flow-progress-panel__empty">正在加载节点进度...</div> : null}
        {error ? <div className="flow-progress-panel__error">{error}</div> : null}
        {!loading && !error && records.length === 0 ? (
          <div className="flow-progress-panel__empty">暂无节点办理记录</div>
        ) : null}
        {!loading && !error
          ? records.map((record, index) => (
              <div
                key={record.nodeInstId ?? `${record.nodeId}-${index}`}
                className="flow-progress-panel__record"
              >
                <dl>
                  <dt>节点实例 ID：</dt>
                  <dd>{record.nodeInstId ?? '-'}</dd>
                  <dt>环节状态：</dt>
                  <dd>{getNodeStateLabel(record)}</dd>
                  <dt>创建时间：</dt>
                  <dd>{formatDate(record.createTime)}</dd>
                  <dt>办理人：</dt>
                  <dd>{getHandler(record)}</dd>
                  <dt>办理时间：</dt>
                  <dd>{formatDate(record.lastUpdateTime)}</dd>
                </dl>
              </div>
            ))
          : null}
      </div>
    </div>
  );
}
