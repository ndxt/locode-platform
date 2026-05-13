import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  Bot,
  Circle,
  CircleAlert,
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
import type { FlowCanvasNode, FlowNodeType } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import { validateFlowNodeProperties } from '../flow-validation';

const NODE_ICONS: Record<FlowNodeType, React.ComponentType<{ size?: number }>> = {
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

function shouldRenderTargetHandle(type: FlowNodeType): boolean {
  return type !== 'start';
}

function shouldRenderSourceHandle(type: FlowNodeType): boolean {
  return type !== 'end';
}

export function FlowNodeView({ data, selected }: NodeProps<FlowCanvasNode>) {
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[data.nodeType];
  const Icon = NODE_ICONS[data.nodeType];
  const isRouteNode = definition.group === 'route';
  const nodeCode = data.properties.nodeCode;
  const customNodeName =
    typeof data.properties.nodeName === 'string' && data.properties.nodeName.trim()
      ? data.properties.nodeName.trim()
      : '';
  const originalNodeName = definition.label;
  const showOriginalNodeName = Boolean(customNodeName && customNodeName !== originalNodeName);
  const issues = validateFlowNodeProperties(data.nodeType, data.properties);
  const issueCount = issues.length;
  const instanceState = data.instance?.state;
  const instanceClass = instanceState ? ` flow-node--instance-${instanceState}` : '';
  const progressClass = data.instance?.progressEnabled ? ' flow-node--progress-enabled' : '';

  return (
    <div
      className={`flow-node flow-node--${data.nodeType}${isRouteNode ? ' flow-node--route' : ''}${selected ? ' flow-node--selected' : ''}${issueCount > 0 ? ' flow-node--error' : ''}${instanceClass}${progressClass}`}
      style={{ '--flow-node-color': definition.color } as React.CSSProperties}
      title={data.instance?.progressEnabled ? '点击查看节点办理进度' : undefined}
    >
      {shouldRenderTargetHandle(data.nodeType) ? (
        <Handle type="target" position={Position.Top} className="flow-node__handle" />
      ) : null}
      <div className="flow-node__icon">
        <Icon size={18} />
      </div>
      <div className="flow-node__text">
        <div className="flow-node__label-wrap">
          <div className="flow-node__label">{customNodeName || data.label}</div>
          {showOriginalNodeName ? (
            <div className="flow-node__label-secondary">{originalNodeName}</div>
          ) : null}
        </div>
        {typeof nodeCode === 'string' && nodeCode.trim() ? (
          <div className="flow-node__code">{nodeCode}</div>
        ) : null}
      </div>
      {shouldRenderSourceHandle(data.nodeType) ? (
        <Handle type="source" position={Position.Bottom} className="flow-node__handle" />
      ) : null}
      {issueCount > 0 ? (
        <span className="flow-node__error-badge" title={issues[0]?.message}>
          {issueCount > 9 ? '9+' : issueCount}
        </span>
      ) : null}
      {data.instance && data.instance.count > 1 ? (
        <span className="flow-node__instance-count" title="节点实例数量">
          {data.instance.count}
        </span>
      ) : null}
    </div>
  );
}
