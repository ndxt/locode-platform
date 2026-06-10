import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { FloatingTooltip } from '@shenbi/editor-ui';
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
import type { FlowCanvasNode, FlowNodeType } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
import { validateFlowNodeProperties } from '../flow-validation';
import { FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID } from '../flow-branch-routes';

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

function isFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && type in FLOW_NODE_DEFINITION_BY_TYPE;
}

function shouldRenderTargetHandle(type: FlowNodeType): boolean {
  return type !== 'start';
}

function shouldRenderSourceHandle(type: FlowNodeType): boolean {
  return type !== 'end';
}

function resolveSourceHandleOffset(index: number, count: number): string {
  if (count <= 1) {
    return '50%';
  }
  const min = 24;
  const max = 76;
  return `${min + ((max - min) * index) / (count - 1)}%`;
}

function renderSourceHandles(nodeType: FlowNodeType, sourceHandleIds: string[] | undefined) {
  if (!shouldRenderSourceHandle(nodeType)) {
    return null;
  }
  if (nodeType !== 'branch') {
    return <Handle type="source" position={Position.Bottom} className="flow-node__handle" />;
  }
  const handleIds = sourceHandleIds?.length ? sourceHandleIds : [FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID];
  return handleIds.map((handleId, index) => (
    <Handle
      key={handleId}
      id={handleId}
      type="source"
      position={Position.Bottom}
      className="flow-node__handle flow-node__handle--branch-source"
      style={{ left: resolveSourceHandleOffset(index, handleIds.length) }}
    />
  ));
}

export function FlowNodeView({ data, selected }: NodeProps<FlowCanvasNode>) {
  if (!isFlowNodeType(data.nodeType)) {
    return null;
  }
  const nodeType = data.nodeType;
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
  const Icon = NODE_ICONS[nodeType];
  const isRouteNode = definition.group === 'route';
  const nodeCode = data.properties.nodeCode;
  const customNodeName =
    typeof data.properties.nodeName === 'string' && data.properties.nodeName.trim()
      ? data.properties.nodeName.trim()
      : '';
  const originalNodeName = definition.label;
  const showOriginalNodeName = Boolean(customNodeName && customNodeName !== originalNodeName);
  const issues = validateFlowNodeProperties(nodeType, data.properties);
  const issueCount = issues.length;

  return (
    <div
      className={`flow-node flow-node--${nodeType}${isRouteNode ? ' flow-node--route' : ''}${selected ? ' flow-node--selected' : ''}${issueCount > 0 ? ' flow-node--error' : ''}`}
      style={{ '--flow-node-color': definition.color } as React.CSSProperties}
    >
      {shouldRenderTargetHandle(nodeType) ? (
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
      {renderSourceHandles(nodeType, data.sourceHandleIds)}
      {issueCount > 0 ? (
        <FloatingTooltip label={issues[0]?.message ?? ''} placement="top">
          {(triggerProps) => (
            <span
              {...triggerProps}
              className="flow-node__error-badge"
              tabIndex={0}
              aria-label={`校验问题数量：${issueCount}`}
            >
              {issueCount > 9 ? '9+' : issueCount}
            </span>
          )}
        </FloatingTooltip>
      ) : null}
    </div>
  );
}
