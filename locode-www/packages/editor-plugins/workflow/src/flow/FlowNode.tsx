import { getFlowNodePresentation } from '../node-presentation';
import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React, { useEffect, useRef } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { FloatingTooltip, formatValidationIssue } from '@shenbi/editor-ui';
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
import { useFlowValidationIssues } from '../use-flow-validation';
import { FLOW_BRANCH_EMPTY_ROUTE_HANDLE_ID } from '../flow-branch-routes';
import {
  clampFlowNodePortOffset,
  getFlowNodeFallbackSize,
  getFlowPortHandleStyle,
  isCompactFlowNodeType,
  resolveSourceHandleOffset,
} from '../flow-node-ports';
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
  compact = false,
): Pick<FlowNodePort, 'side' | 'offset'> {
  if (compact) {
    const dx = (event.clientX - rect.left) / rect.width - 0.5;
    const dy = (event.clientY - rect.top) / rect.height - 0.5;
    const length = Math.hypot(dx, dy) || 1;
    const side =
      Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom';
    return {
      side,
      offset: clampFlowNodePortOffset(
        0.5 + (side === 'left' || side === 'right' ? dy : dx) / length / 2,
      ),
    };
  }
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
    offset: clampFlowNodePortOffset(offset),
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

function renderPortHandles(ports: FlowNodePort[], nodeType: string) {
  return ports.map((port) => (
    <Handle
      key={port.id}
      id={port.id}
      type={port.kind}
      position={mapPortSideToPosition(port.side)}
      className={`flow-node__handle flow-node__handle--port flow-node__handle--${port.kind}`}
      style={getFlowPortHandleStyle(port, nodeType)}
    />
  ));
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

function renderNodeBadge(args: {
  variant: 'error' | 'warning' | 'instance-count';
  text: string;
  tooltip: string;
  ariaLabel: string;
}) {
  const { variant, text, tooltip, ariaLabel } = args;
  return (
    <FloatingTooltip label={tooltip} placement="top">
      {(triggerProps) => (
        <span
          {...triggerProps}
          className={
            variant === 'instance-count'
              ? 'flow-node__instance-count'
              : `flow-node__error-badge${variant === 'warning' ? ' flow-node__error-badge--warning' : ''}`
          }
          tabIndex={0}
          aria-label={ariaLabel}
        >
          {text}
        </span>
      )}
    </FloatingTooltip>
  );
}

export function FlowNodeView({ id, data, selected }: NodeProps<FlowCanvasNode>) {
  const locale = useCurrentLocale();
  const nodeRef = useRef<HTMLDivElement>(null);
  const portDragCleanupRef = useRef<(() => void) | null>(null);
  useEffect(() => () => portDragCleanupRef.current?.(), []);
  const { fileId, onNodePortChange, onNodePortPreviewChange, onNodePortReset, onSelectNode } =
    useFlowCanvasCallbacks();
  const validationIssues = useFlowValidationIssues(fileId);
  const updateNodeInternals = useUpdateNodeInternals();
  // 端口/分支路由把手集合变化时（选中物化、拖拽调整、增删流转线）主动触发 RF 重测
  // handleBounds——节点对象携带 measured 后 RF 不再自动重测，缺这一步线会锚到过时坐标。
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
  const issues = validationIssues.filter((issue) => issue.target.nodeId === id);
  const issueCount = issues.length;
  const hasError = issues.some((issue) => issue.level === 'error');
  const ports = readNodePorts(data.ports);
  const hasPorts = ports.length > 0;
  const editablePortIds = new Set(
    Array.isArray(data.editablePortIds)
      ? data.editablePortIds.filter((portId): portId is string => typeof portId === 'string')
      : [],
  );
  const targetPorts = ports.filter((port) => port.kind === 'target');
  const sourcePorts = ports.filter((port) => port.kind === 'source');
  const visuallySelected = selected || data.selectionState === 'selected';

  const handlePortPointerDown = (event: React.PointerEvent, port: FlowNodePort) => {
    if (!editablePortIds.has(port.id) || !onNodePortChange || !nodeRef.current) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    portDragCleanupRef.current?.();
    const rect = nodeRef.current.getBoundingClientRect();
    const pointerId = event.pointerId;
    const emitPreview = (pointerEvent: PointerEvent | React.PointerEvent) => {
      const nextPortPosition = resolvePortFromPointer(rect, pointerEvent, isRouteNode);
      onNodePortPreviewChange?.({
        nodeId: id,
        port: {
          ...port,
          ...nextPortPosition,
          mode: 'manual',
        },
      });
    };
    emitPreview(event);
    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }
      emitPreview(moveEvent);
    };
    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
      portDragCleanupRef.current = null;
      const nextPortPosition = resolvePortFromPointer(rect, upEvent, isRouteNode);
      onNodePortPreviewChange?.(null);
      onNodePortChange({
        nodeId: id,
        port: {
          ...port,
          ...nextPortPosition,
          mode: 'manual',
        },
      });
    };
    const handlePointerCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
      portDragCleanupRef.current = null;
      onNodePortPreviewChange?.(null);
    };
    const handleKeyDown = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key !== 'Escape') return;
      keyEvent.preventDefault();
      keyEvent.stopPropagation();
      portDragCleanupRef.current?.();
      onNodePortPreviewChange?.(null);
    };
    portDragCleanupRef.current = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
      portDragCleanupRef.current = null;
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
  };

  const handlePortDoubleClick = (event: React.MouseEvent, port: FlowNodePort) => {
    if (!editablePortIds.has(port.id) || !onNodePortReset) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    onNodePortReset({
      nodeId: id,
      port,
    });
  };

  const handleNodeClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.defaultPrevented || event.shiftKey || event.ctrlKey || event.metaKey) {
      return;
    }
    onSelectNode?.(id);
  };

  return (
    <div
      data-layout-direction={data.layoutDirection ?? 'vertical'}
      ref={nodeRef}
      className={`flow-node flow-node--${nodeType}${isRouteNode ? ' flow-node--route' : ''}${visuallySelected ? ' flow-node--selected' : ''}${hasError ? ' flow-node--error' : ''}`}
      style={
        {
          '--flow-node-color': definition.color,
          '--flow-node-width': `${nodeSize.width}px`,
          '--flow-node-height': `${nodeSize.height}px`,
        } as React.CSSProperties
      }
      onClick={handleNodeClick}
    >
      {data.layout?.fixed ? (
        <span
          className="flow-node__layout-pin"
          title={workflowText(
            'flowNode.FlowNodeView.title.automaticLayoutPreservesThisPositionManualDraggingIs',
          )}
        >
          {workflowText('flowNode.FlowNodeView.fixed')}
        </span>
      ) : null}
      {hasPorts ? renderPortHandles(ports, nodeType) : null}
      {hasPorts && onNodePortChange
        ? ports.map((port) =>
            editablePortIds.has(port.id) ? (
              <button
                key={`drag-${port.id}`}
                type="button"
                className={`flow-node__port-dragger flow-node__port-dragger--${port.kind} flow-node__port-dragger--${port.side} nodrag nopan`}
                title={
                  port.kind === 'source'
                    ? workflowText(
                        'flowNode.FlowNodeView.title.dragToAdjustTheOutgoingPortDoubleClick',
                      )
                    : workflowText(
                        'flowNode.FlowNodeView.title.dragToAdjustTheIncomingPortDoubleClick',
                      )
                }
                aria-label={
                  port.kind === 'source'
                    ? workflowText(
                        'flowNode.FlowNodeView.aria-label.dragToAdjustTheOutgoingPortDoubleClick',
                      )
                    : workflowText(
                        'flowNode.FlowNodeView.aria-label.dragToAdjustTheIncomingPortDoubleClick',
                      )
                }
                style={getFlowPortHandleStyle(port, nodeType)}
                onDoubleClick={(event) => handlePortDoubleClick(event, port)}
                onPointerDown={(event) => handlePortPointerDown(event, port)}
              />
            ) : null,
          )
        : null}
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
      {issueCount > 0
        ? renderNodeBadge({
            variant: hasError ? 'error' : 'warning',
            text: issueCount > 9 ? '9+' : `${issueCount}`,
            tooltip: issues[0] ? formatValidationIssue(issues[0]) : '',
            ariaLabel: workflowText('flowNode.validationIssueCount', { count: issueCount }),
          })
        : null}
    </div>
  );
}
