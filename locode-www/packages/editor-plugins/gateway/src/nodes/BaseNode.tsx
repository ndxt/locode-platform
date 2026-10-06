import { gatewayText } from '../i18n';
// ---------------------------------------------------------------------------
// BaseNode — shared node shell component for all gateway nodes
// ---------------------------------------------------------------------------

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import { resolveContractPresentation } from '@shenbi/schema';
import { Handle, Position, type NodeProps, useUpdateNodeInternals } from '@xyflow/react';
import { getPresentedFileProjection, useDiagnosticStore } from '@shenbi/editor-ui';
import type { GatewayNodeData, GatewayNodeKind } from '../types';
import { NODE_CONTRACTS, PORT_TYPE_COLORS, getNodeInputs, getNodeOutputs } from '../types';
import { useGatewayCanvasCallbacks } from '../components/GatewayCanvasContext';
import { useGatewaySidebarState } from '../components/gateway-sidebar-state';
import {
  Box,
  Play,
  Square,
  Variable,
  FileJson,
  Database,
  GitBranch,
  Repeat,
  Plus,
  LogOut,
  SkipForward,
  MoreHorizontal,
  Copy,
  Trash2,
  ArrowLeftRight,
} from 'lucide-react';
import * as LucideIcons from 'lucide-react';

export type NodeMenuAction = 'duplicate' | 'delete' | 'change';

export interface BaseNodeProps extends NodeProps {
  data: GatewayNodeData;
  children?: React.ReactNode;
}

type LucideIconComponent = React.ComponentType<{
  size?: number;
  className?: string;
  strokeWidth?: number;
}>;

function renderNodeIcon(iconName?: string): React.ReactNode {
  if (!iconName) {
    return <Box size={14} className="gateway-node__icon" />;
  }

  const Icon = (LucideIcons as unknown as Record<string, LucideIconComponent>)[iconName];
  if (!Icon) {
    return <Box size={14} className="gateway-node__icon" />;
  }

  return <Icon size={14} className="gateway-node__icon" />;
}

function getHandleStyle(
  index: number,
  count: number,
  color: string,
  layoutDirection: 'horizontal' | 'vertical',
): React.CSSProperties {
  const offset = count === 1 ? '50%' : `${((index + 1) / (count + 1)) * 100}%`;
  const style: React.CSSProperties & { '--gateway-handle-offset': string } = {
    '--gateway-handle-offset': offset,
    backgroundColor: color,
    ...(layoutDirection === 'horizontal' ? { top: offset } : { left: offset }),
  };

  return style;
}

interface NodeContextMenuProps {
  nodeId: string;
  kind: GatewayNodeKind;
  description: string;
  onAction: (nodeId: string, action: NodeMenuAction) => void;
  onClose: () => void;
}

function NodeContextMenu({ nodeId, kind, description, onAction, onClose }: NodeContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [onClose]);

  const isStartNode = kind === 'start';

  return (
    <div
      ref={menuRef}
      className="gateway-node__context-menu nodrag nopan"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="gateway-node__context-menu-item"
        onClick={() => {
          onAction(nodeId, 'change');
          onClose();
        }}
      >
        <ArrowLeftRight size={14} />
        <span>{gatewayText('node.replace')}</span>
      </button>

      <button
        type="button"
        className="gateway-node__context-menu-item"
        onClick={() => {
          onAction(nodeId, 'duplicate');
          onClose();
        }}
      >
        <Copy size={14} />
        <span>{gatewayText('node.copy')}</span>
        <kbd className="gateway-node__context-menu-shortcut">Ctrl D</kbd>
      </button>

      <div className="gateway-node__context-menu-separator" />

      <button
        type="button"
        className="gateway-node__context-menu-item gateway-node__context-menu-item--danger"
        disabled={isStartNode}
        onClick={() => {
          if (!isStartNode) {
            onAction(nodeId, 'delete');
            onClose();
          }
        }}
      >
        <Trash2 size={14} />
        <span>{gatewayText('node.delete')}</span>
        <kbd className="gateway-node__context-menu-shortcut">Del</kbd>
      </button>

      <div className="gateway-node__context-menu-separator" />

      <div className="gateway-node__context-menu-about">
        <div className="gateway-node__context-menu-about-label">{gatewayText('node.about')}</div>
        <p className="gateway-node__context-menu-about-text">{description}</p>
      </div>
    </div>
  );
}

export function BaseNode({ id, data, selected, children }: BaseNodeProps) {
  const locale = useCurrentLocale();
  const {
    onAddNode,
    onNodeMenuAction,
    onRunToNode,
    readOnly,
    layoutDirection = 'horizontal',
  } = useGatewayCanvasCallbacks();
  const sidebarState = useGatewaySidebarState();
  const diagnosticUpdatedAt = useDiagnosticStore((state) =>
    !readOnly && sidebarState.fileId ? state.files[sidebarState.fileId]?.updatedAt : undefined,
  );
  void diagnosticUpdatedAt;
  const [mouseDownTime, setMouseDownTime] = useState<number>(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const nodeRef = useRef<HTMLDivElement>(null);
  const contract = NODE_CONTRACTS[data.kind as GatewayNodeKind];
  const presentation = contract
    ? resolveContractPresentation(contract, locale, 'gateway')
    : undefined;
  const inputs = contract ? getNodeInputs(data.kind as GatewayNodeKind, data.config, contract) : [];
  const outputs = contract
    ? getNodeOutputs(data.kind as GatewayNodeKind, data.config, presentation ?? contract)
    : [];
  const displayOutputs = outputs.map((port) =>
    data.kind === 'branch' && port.id === 'else'
      ? { ...port, label: gatewayText('node.else') }
      : port,
  );
  const updateNodeInternals = useUpdateNodeInternals();
  const displayType = presentation?.displayNameKey ?? '';
  const displayName = data.label;
  const showType = Boolean(displayType && displayType !== displayName);
  const displayDescription =
    typeof data.config?.description === 'string' && data.config.description.trim()
      ? data.config.description.trim()
      : '';
  const hasDescription = Boolean(displayDescription);
  const isVerticalLayout = layoutDirection === 'vertical';
  const inputHandlePosition = isVerticalLayout ? Position.Top : Position.Left;
  const outputHandlePosition = isVerticalLayout ? Position.Bottom : Position.Right;
  const diagnosticProjection =
    !readOnly && sidebarState.fileId
      ? getPresentedFileProjection(sidebarState.fileId, 'api')
      : undefined;
  const errorCount =
    id && diagnosticProjection ? (diagnosticProjection.nodeErrorCount[id] ?? 0) : 0;
  const firstErrorMessage =
    id && diagnosticProjection ? diagnosticProjection.nodeFirstMessage[id] : undefined;

  if (!contract) {
    return <div className="gateway-node gateway-node--unknown">{gatewayText('node.unknown')}</div>;
  }

  const handleMouseDown = () => {
    setMouseDownTime(Date.now());
  };

  const handleMouseUp = (portId: string) => {
    const clickDuration = Date.now() - mouseDownTime;
    if (clickDuration < 200 && onAddNode) {
      onAddNode(id!, portId);
    }
  };

  const handleMenuAction = useCallback(
    (nodeId: string, action: NodeMenuAction) => {
      onNodeMenuAction?.(nodeId, action);
    },
    [onNodeMenuAction],
  );

  useEffect(() => {
    if (id) {
      requestAnimationFrame(() => {
        updateNodeInternals(id);
      });
    }
  }, [
    displayDescription,
    displayName,
    inputs.length,
    layoutDirection,
    outputs.length,
    id,
    showType,
    updateNodeInternals,
  ]);

  useEffect(() => {
    if (!id || !nodeRef.current || typeof ResizeObserver === 'undefined') {
      return undefined;
    }

    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => {
        updateNodeInternals(id);
      });
    });

    observer.observe(nodeRef.current);
    return () => observer.disconnect();
  }, [id, updateNodeInternals]);

  return (
    <div
      ref={nodeRef}
      className={`gateway-node gateway-node--layout-${layoutDirection} ${selected ? 'gateway-node--selected' : ''} ${menuOpen ? 'gateway-node--menu-open' : ''} ${errorCount > 0 ? 'gateway-node--error' : ''}`}
      style={{ '--node-color': contract.color } as React.CSSProperties}
      title={firstErrorMessage}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (id && onNodeMenuAction) {
          setMenuOpen(true);
        }
      }}
    >
      {/* Hover toolbar: ▶ ··· */}
      {!readOnly ? (
        <div className="gateway-node__toolbar nodrag nopan">
          <button
            type="button"
            className="gateway-node__toolbar-btn"
            title={gatewayText('node.run')}
            onClick={(e) => {
              e.stopPropagation();
              if (id && onRunToNode) {
                onRunToNode(id);
              }
            }}
          >
            <Play size={10} fill="currentColor" />
          </button>
          <button
            type="button"
            className="gateway-node__toolbar-btn"
            title={gatewayText('node.more')}
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
          >
            <MoreHorizontal size={12} />
          </button>
        </div>
      ) : null}

      {menuOpen && id && onNodeMenuAction ? (
        <NodeContextMenu
          nodeId={id}
          kind={data.kind as GatewayNodeKind}
          description={presentation?.description ?? ''}
          onAction={handleMenuAction}
          onClose={() => setMenuOpen(false)}
        />
      ) : null}

      {errorCount > 0 ? (
        <span
          className="gateway-node__error-badge"
          aria-label={gatewayText('node.errors', { count: errorCount })}
        >
          {errorCount > 9 ? '9+' : errorCount}
        </span>
      ) : null}

      {/* Input Handles */}
      {inputs.map((port, index) => {
        const isSingleInput = inputs.length === 1;
        return (
          <Handle
            key={port.id}
            type="target"
            isConnectable={!readOnly}
            position={inputHandlePosition}
            id={port.id}
            className={`gateway-node__handle gateway-node__handle--input ${isSingleInput ? 'gateway-node__handle--single' : ''}`}
            style={getHandleStyle(
              index,
              inputs.length,
              PORT_TYPE_COLORS[port.dataType],
              layoutDirection,
            )}
          />
        );
      })}

      {/* Node Content */}
      <div
        className={`gateway-node__content ${hasDescription ? 'gateway-node__content--with-description' : 'gateway-node__content--compact'}`}
      >
        <div className="gateway-node__icon-wrapper" style={{ backgroundColor: contract.color }}>
          {renderNodeIcon(contract.icon)}
        </div>
        <div className="gateway-node__text">
          <div className="gateway-node__label-row">
            <div className="gateway-node__label">{displayName}</div>
            {showType ? <div className="gateway-node__type">{displayType}</div> : null}
          </div>
          {displayDescription ? (
            <div className="gateway-node__description">{displayDescription}</div>
          ) : null}
        </div>
      </div>

      {/* Custom body content */}
      {children ? <div className="gateway-node__body">{children}</div> : null}

      {/* Output Handles double as quick-add affordances on click. */}
      {displayOutputs.map((port, index) => {
        const isSingleOutput = outputs.length === 1;
        const showLabel = outputs.length > 1;
        return (
          <Handle
            key={port.id}
            type="source"
            isConnectable={!readOnly}
            position={outputHandlePosition}
            id={port.id}
            className={`gateway-node__handle gateway-node__handle--output ${isSingleOutput ? 'gateway-node__handle--single' : ''}`}
            style={getHandleStyle(
              index,
              outputs.length,
              PORT_TYPE_COLORS[port.dataType],
              layoutDirection,
            )}
            onMouseDown={handleMouseDown}
            onMouseUp={() => handleMouseUp(port.id)}
          >
            {showLabel ? <span className="gateway-node__handle-label">{port.label}</span> : null}
            {onAddNode ? (
              <span className="gateway-node__handle-plus" aria-hidden="true">
                <Plus size={10} strokeWidth={3} />
              </span>
            ) : null}
          </Handle>
        );
      })}
    </div>
  );
}
