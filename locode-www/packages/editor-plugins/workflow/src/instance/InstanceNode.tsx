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
import type { FlowCanvasNode, FlowNodePort, FlowNodePortSide, FlowNodeType } from '../types';
import { FLOW_NODE_DEFINITION_BY_TYPE } from '../types';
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

function mapPortSideToPosition(side: FlowNodePortSide): Position {
  switch (side) {
    case 'top':
      return Position.Top;
    case 'right':
      return Position.Right;
    case 'left':
      return Position.Left;
    case 'bottom':
    default:
      return Position.Bottom;
  }
}

function getPortHandleStyle(port: FlowNodePort): React.CSSProperties {
  const percentage = `${Math.max(0, Math.min(1, port.offset)) * 100}%`;
  if (port.side === 'top' || port.side === 'bottom') {
    return { left: percentage };
  }
  return { top: percentage };
}

function renderPortHandles(ports: FlowNodePort[]) {
  return ports.map((port) => (
    <Handle
      key={port.id}
      id={port.id}
      type={port.kind}
      position={mapPortSideToPosition(port.side)}
      className="flow-node__handle flow-node__handle--port"
      style={getPortHandleStyle(port)}
    />
  ));
}

function readNodePorts(value: unknown): FlowNodePort[] {
  return Array.isArray(value)
    ? value.filter(
        (port): port is FlowNodePort =>
          Boolean(port) && typeof (port as FlowNodePort).id === 'string',
      )
    : [];
}

export function InstanceNodeView({ data, selected }: NodeProps<FlowCanvasNode>) {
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
  const instanceState = data.instance?.state;
  const instanceClass = instanceState ? ` flow-node--instance-${instanceState}` : '';
  const progressClass = data.instance?.progressEnabled ? ' flow-node--progress-enabled' : '';
  const instanceCount = data.instance?.count;
  const ports = readNodePorts(data.ports);
  const hasPorts = ports.length > 0;
  const targetPorts = ports.filter((port) => port.kind === 'target');
  const sourcePorts = ports.filter((port) => port.kind === 'source');

  return (
    <div
      className={`flow-node flow-node--${nodeType}${isRouteNode ? ' flow-node--route' : ''}${selected ? ' flow-node--selected' : ''}${instanceClass}${progressClass}`}
      style={{ '--flow-node-color': definition.color } as React.CSSProperties}
      title={data.instance?.progressEnabled ? '点击查看节点办理进度' : undefined}
    >
      {hasPorts ? renderPortHandles(ports) : null}
      {shouldRenderTargetHandle(nodeType) && (!hasPorts || targetPorts.length === 0) ? (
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
      {!hasPorts || sourcePorts.length === 0
        ? renderSourceHandles(nodeType, data.sourceHandleIds)
        : null}
      {instanceCount && instanceCount > 1 ? (
        <FloatingTooltip label={`节点办理次数：${instanceCount}`} placement="top">
          {(triggerProps) => (
            <span
              {...triggerProps}
              className="flow-node__instance-count"
              tabIndex={0}
              aria-label={`节点实例数量：${instanceCount}`}
            >
              {instanceCount}
            </span>
          )}
        </FloatingTooltip>
      ) : null}
    </div>
  );
}
