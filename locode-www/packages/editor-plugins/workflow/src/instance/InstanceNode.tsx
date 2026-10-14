import { getFlowNodePresentation } from '../node-presentation';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React, { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { FloatingTooltip } from '@shenbi/editor-ui/canvas-controls';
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
import {
  getFlowNodeFallbackSize,
  getFlowPortHandleStyle,
  isCompactFlowNodeType,
  resolveSourceHandleOffset,
} from '../flow-node-ports';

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

function renderRouteLabel(args: {
  label: string;
  originalLabel: string;
  showOriginalLabel: boolean;
  code: string;
}) {
  const { label, originalLabel, showOriginalLabel, code } = args;
  return (
    <div className="flow-node__route-text">
      <div className="flow-node__label" title={label}>
        {label}
      </div>
      {showOriginalLabel ? <div className="flow-node__label-secondary">{originalLabel}</div> : null}
      {code ? <div className="flow-node__code">{code}</div> : null}
    </div>
  );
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
      style={getFlowPortHandleStyle(
        {
          id: handleId,
          kind: 'source',
          side: 'bottom',
          offset:
            handleIds.length <= 1
              ? 0.5
              : Number.parseFloat(resolveSourceHandleOffset(index, handleIds.length)) /
                getFlowNodeFallbackSize(nodeType).width,
          mode: 'auto',
        },
        nodeType,
      )}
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

function renderPortHandles(ports: FlowNodePort[], nodeType: string) {
  return ports.map((port) => (
    <Handle
      key={port.id}
      id={port.id}
      type={port.kind}
      position={mapPortSideToPosition(port.side)}
      className="flow-node__handle flow-node__handle--port"
      style={getFlowPortHandleStyle(port, nodeType)}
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

export function InstanceNodeView({ id, data, selected }: NodeProps<FlowCanvasNode>) {
  const locale = useCurrentLocale();
  const updateNodeInternals = useUpdateNodeInternals();
  const handleSignature = `${(data.sourceHandleIds ?? []).join(',')}|${readNodePorts(data.ports)
    .map((port) => `${port.id}:${port.kind}:${port.side}:${port.offset}`)
    .join(',')}`;
  useEffect(() => {
    updateNodeInternals(id);
  }, [id, data.nodeType, handleSignature, updateNodeInternals]);
  if (!isFlowNodeType(data.nodeType)) {
    return null;
  }
  const nodeType = data.nodeType;
  const definition = FLOW_NODE_DEFINITION_BY_TYPE[nodeType];
  const Icon = NODE_ICONS[nodeType];
  const isRouteNode = isCompactFlowNodeType(nodeType);
  const nodeSize = getFlowNodeFallbackSize(nodeType);
  const nodeCode = data.properties.nodeCode;
  const customNodeName =
    typeof data.properties.nodeName === 'string' && data.properties.nodeName.trim()
      ? data.properties.nodeName.trim()
      : '';
  const originalNodeName = getFlowNodePresentation(definition).label;
  const showOriginalNodeName = Boolean(customNodeName && customNodeName !== definition.label);
  const instanceState = data.instance?.state;
  const instanceClass = instanceState ? ` flow-node--instance-${instanceState}` : '';
  const progressClass = data.instance?.progressEnabled ? ' flow-node--progress-enabled' : '';
  const instanceCount = data.instance?.count;
  const repeatedClass = instanceCount && instanceCount > 1 ? ' flow-node--instance-repeated' : '';
  const ports = readNodePorts(data.ports);
  const hasPorts = ports.length > 0;
  const targetPorts = ports.filter((port) => port.kind === 'target');
  const sourcePorts = ports.filter((port) => port.kind === 'source');

  return (
    <div
      data-layout-direction={data.layoutDirection ?? 'vertical'}
      className={`flow-node flow-node--${nodeType}${isRouteNode ? ' flow-node--route' : ''}${selected ? ' flow-node--selected' : ''}${instanceClass}${progressClass}${repeatedClass}`}
      style={
        {
          '--flow-node-color': definition.color,
          '--flow-node-width': `${nodeSize.width}px`,
          '--flow-node-height': `${nodeSize.height}px`,
        } as React.CSSProperties
      }
      title={
        data.instance?.progressEnabled
          ? workflowText('instanceNode.InstanceNodeView.title.clickToViewNodeTaskProgress')
          : undefined
      }
    >
      {hasPorts ? renderPortHandles(ports, nodeType) : null}
      {shouldRenderTargetHandle(nodeType) && (!hasPorts || targetPorts.length === 0) ? (
        <Handle type="target" position={Position.Top} className="flow-node__handle" />
      ) : null}
      <div className="flow-node__icon">
        <Icon size={isRouteNode ? 14 : 18} />
      </div>
      {isRouteNode ? (
        renderRouteLabel({
          label: customNodeName || data.label,
          originalLabel: originalNodeName,
          showOriginalLabel: false,
          code: typeof nodeCode === 'string' && nodeCode.trim() ? nodeCode : '',
        })
      ) : (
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
      )}
      {!hasPorts || sourcePorts.length === 0
        ? renderSourceHandles(nodeType, data.sourceHandleIds)
        : null}
      {instanceCount && instanceCount > 1 ? (
        <FloatingTooltip
          label={workflowText('instanceNode.nodeTaskCount', { count: instanceCount })}
          placement="top"
        >
          {(triggerProps) => (
            <span
              {...triggerProps}
              className="flow-node__instance-count"
              tabIndex={0}
              aria-label={workflowText('instanceNode.nodeInstanceCount', { count: instanceCount })}
            >
              {instanceCount}
            </span>
          )}
        </FloatingTooltip>
      ) : null}
    </div>
  );
}
