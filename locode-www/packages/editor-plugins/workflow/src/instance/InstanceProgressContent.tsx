import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { Tag } from 'antd';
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
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import type { FlowCanvasNode, FlowInstanceNodeRecord, FlowNodeType } from '../types';
import {
  FLOW_INSTANCE_NODE_STATE_CONFIG,
  getFlowInstanceNodeStateLabel,
  getFlowInstanceNodeStateOption,
} from './instance-runtime';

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

function isFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && type in FLOW_NODE_DEFINITION_BY_TYPE;
}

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

function getNodeState(record: FlowInstanceNodeRecord): string | undefined {
  return record.nodeState ?? record.inststate;
}

function getNodeStateLabel(state: string | undefined): string {
  return getFlowInstanceNodeStateLabel(state, '-');
}

function renderNodeStateTag(state: string | undefined) {
  const option = getFlowInstanceNodeStateOption(state);
  const config = option ? FLOW_INSTANCE_NODE_STATE_CONFIG[option.value] : undefined;
  const color = config?.state ?? 'default';
  return (
    <Tag className="flow-progress-panel__state-tag" color={color} variant="filled">
      {getNodeStateLabel(state)}
    </Tag>
  );
}

function getNodeTitle(node: FlowCanvasNode): string {
  const nodeName = node.data.properties.nodeName;
  if (typeof nodeName === 'string' && nodeName.trim()) {
    return nodeName.trim();
  }
  return node.data.label;
}

export interface InstanceProgressContentProps {
  node?: FlowCanvasNode | undefined;
  records?: FlowInstanceNodeRecord[] | undefined;
  loading?: boolean | undefined;
  error?: string | undefined;
  flowInstId?: string | undefined;
}

/** Shared read-only content; the caller owns selection and supplies its existing records. */
export function InstanceProgressContent({
  node,
  records = [],
  loading,
  error,
  flowInstId,
}: InstanceProgressContentProps) {
  useCurrentLocale();
  const nodeType = node && isFlowNodeType(node.data.nodeType) ? node.data.nodeType : undefined;
  const definition = nodeType ? FLOW_NODE_DEFINITION_BY_TYPE[nodeType] : undefined;
  const Icon = nodeType ? NODE_ICONS[nodeType] : undefined;

  if (!node || !definition || !Icon) {
    return (
      <div className="flow-progress-panel">
        <div className="flow-progress-panel__empty">
          {workflowText(
            'instanceProgressPanel.InstanceProgressPanel.selectAnInstanceNodeToViewTaskProgress',
          )}
        </div>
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
              <div>
                {flowInstId
                  ? workflowText('instanceProgressPanel.instanceId', { id: flowInstId })
                  : ''}
              </div>
              <div>
                {workflowText('instanceProgressPanel.InstanceProgressPanel.nodeId')}
                {node.id}
              </div>
            </div>
          </div>
        </div>
        {node.data.instance ? renderNodeStateTag(node.data.instance.state) : null}
      </div>
      <div className="flow-progress-panel__body">
        {loading ? (
          <div className="flow-progress-panel__empty">
            {workflowText('instanceProgressPanel.InstanceProgressPanel.loadingNodeProgress')}
          </div>
        ) : null}
        {error ? <div className="flow-progress-panel__error">{error}</div> : null}
        {!loading && !error && records.length === 0 ? (
          <div className="flow-progress-panel__empty">
            {workflowText('instanceProgressPanel.InstanceProgressPanel.noNodeTaskRecords')}
          </div>
        ) : null}
        {!loading && !error
          ? records.map((record, index) => (
              <div
                key={record.nodeInstId ?? `${record.nodeId}-${index}`}
                className="flow-progress-panel__record"
              >
                <dl>
                  <dt>
                    {workflowText('instanceProgressPanel.InstanceProgressPanel.nodeInstanceId')}
                  </dt>
                  <dd>{record.nodeInstId ?? '-'}</dd>
                  <dt>{workflowText('instanceProgressPanel.InstanceProgressPanel.nodeState')}</dt>
                  <dd>{renderNodeStateTag(getNodeState(record))}</dd>
                  <dt>{workflowText('instanceProgressPanel.InstanceProgressPanel.createdAt')}</dt>
                  <dd>{formatDate(record.createTime)}</dd>
                  <dt>{workflowText('instanceProgressPanel.InstanceProgressPanel.operator')}</dt>
                  <dd>{getHandler(record)}</dd>
                  <dt>{workflowText('instanceProgressPanel.InstanceProgressPanel.processedAt')}</dt>
                  <dd>{formatDate(record.lastUpdateTime)}</dd>
                </dl>
              </div>
            ))
          : null}
      </div>
    </div>
  );
}
