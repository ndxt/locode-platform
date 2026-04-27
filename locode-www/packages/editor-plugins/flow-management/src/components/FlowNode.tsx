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
  const nodeCode = data.properties.nodeCode;
  const issues = validateFlowNodeProperties(data.nodeType, data.properties);

  return (
    <div
      className={`flow-node flow-node--${data.nodeType}${selected ? ' flow-node--selected' : ''}`}
      style={{ '--flow-node-color': definition.color } as React.CSSProperties}
    >
      {shouldRenderTargetHandle(data.nodeType) ? (
        <Handle type="target" position={Position.Top} className="flow-node__handle" />
      ) : null}
      <div className="flow-node__icon">
        <Icon size={18} />
      </div>
      <div className="flow-node__text">
        <div className="flow-node__label">{data.label}</div>
        {typeof nodeCode === 'string' && nodeCode.trim() ? (
          <div className="flow-node__code">{nodeCode}</div>
        ) : null}
      </div>
      {shouldRenderSourceHandle(data.nodeType) ? (
        <Handle type="source" position={Position.Bottom} className="flow-node__handle" />
      ) : null}
      {issues.length > 0 ? (
        <div className="flow-node__warning" title={issues[0]?.message}>
          <CircleAlert size={13} />
        </div>
      ) : null}
    </div>
  );
}
