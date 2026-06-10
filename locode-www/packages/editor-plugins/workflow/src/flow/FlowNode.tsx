import React, { useRef } from 'react';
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
import { useFlowCanvasCallbacks } from './FlowCanvasContext';
import type { FlowNodePort, FlowNodePortSide } from '../types';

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

function readNodePorts(value: unknown): FlowNodePort[] {
  return Array.isArray(value)
    ? value.filter(
        (port): port is FlowNodePort =>
          Boolean(port) &&
          typeof port === 'object' &&
          typeof (port as FlowNodePort).id === 'string',
      )
    : [];
}

function resolvePortFromPointer(
  rect: DOMRect,
  event: PointerEvent | React.PointerEvent,
): Pick<FlowNodePort, 'side' | 'offset'> {
  const localX = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
  const localY = Math.max(0, Math.min(rect.height, event.clientY - rect.top));
  const distances = [
    { side: 'top' as const, value: localY },
    { side: 'right' as const, value: rect.width - localX },
    { side: 'bottom' as const, value: rect.height - localY },
    { side: 'left' as const, value: localX },
  ].sort((left, right) => left.value - right.value);
  const side = distances[0]?.side ?? 'bottom';
  const offset =
    side === 'top' || side === 'bottom'
      ? rect.width > 0
        ? localX / rect.width
        : 0.5
      : rect.height > 0
        ? localY / rect.height
        : 0.5;
  return {
    side,
    offset: Math.max(0, Math.min(1, offset)),
  };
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

function renderPortHandles(ports: FlowNodePort[]) {
  return ports.map((port) => (
    <Handle
      key={port.id}
      id={port.id}
      type={port.kind}
      position={mapPortSideToPosition(port.side)}
      className={`flow-node__handle flow-node__handle--port flow-node__handle--${port.kind}`}
      style={getPortHandleStyle(port)}
    />
  ));
}

export function FlowNodeView({ id, data, selected }: NodeProps<FlowCanvasNode>) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const { onNodePortsChange } = useFlowCanvasCallbacks();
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
  const ports = readNodePorts(data.ports);
  const hasPorts = ports.length > 0;
  const targetPorts = ports.filter((port) => port.kind === 'target');
  const sourcePorts = ports.filter((port) => port.kind === 'source');

  const handlePortPointerDown = (event: React.PointerEvent, port: FlowNodePort) => {
    if (!selected || !onNodePortsChange || !nodeRef.current) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const rect = nodeRef.current.getBoundingClientRect();
    const pointerId = event.pointerId;
    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      const nextPortPosition = resolvePortFromPointer(rect, upEvent);
      const nextPorts = ports.map((item) =>
        item.id === port.id
          ? {
              ...item,
              ...nextPortPosition,
              mode: 'manual' as const,
            }
          : item,
      );
      onNodePortsChange(id, nextPorts);
    };
    const handlePointerCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  };

  return (
    <div
      ref={nodeRef}
      className={`flow-node flow-node--${nodeType}${isRouteNode ? ' flow-node--route' : ''}${selected ? ' flow-node--selected' : ''}${issueCount > 0 ? ' flow-node--error' : ''}`}
      style={{ '--flow-node-color': definition.color } as React.CSSProperties}
    >
      {hasPorts ? renderPortHandles(ports) : null}
      {hasPorts && selected && onNodePortsChange
        ? ports.map((port) => (
            <button
              key={`drag-${port.id}`}
              type="button"
              className={`flow-node__port-dragger flow-node__port-dragger--${port.kind} flow-node__port-dragger--${port.side} nodrag nopan`}
              title={port.kind === 'source' ? '拖动出口位置' : '拖动入口位置'}
              aria-label={port.kind === 'source' ? '拖动出口位置' : '拖动入口位置'}
              style={getPortHandleStyle(port)}
              onPointerDown={(event) => handlePortPointerDown(event, port)}
            />
          ))
        : null}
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
