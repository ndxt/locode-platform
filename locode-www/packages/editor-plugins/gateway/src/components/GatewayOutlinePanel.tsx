import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import React from 'react';
import { getPresentedFileProjection, useDiagnosticStore } from '@shenbi/editor-ui';
import * as LucideIcons from 'lucide-react';
import { buildGatewayOutlineProjection, type GatewayOutlineItem } from '../gateway-outline';
import { useGatewaySidebarState } from './gateway-sidebar-state';

type LucideIconComponent = React.ComponentType<{
  size?: number;
  className?: string;
  strokeWidth?: number;
}>;

function renderNodeIcon(iconName?: string) {
  if (!iconName) {
    return <LucideIcons.Box size={14} />;
  }
  const Icon = (LucideIcons as unknown as Record<string, LucideIconComponent>)[iconName];
  if (!Icon) {
    return <LucideIcons.Box size={14} />;
  }
  return <Icon size={14} />;
}

function shouldIndentChildren(item: GatewayOutlineItem): boolean {
  if (item.kind === 'group') {
    return true;
  }
  if (item.kind !== 'node') {
    return false;
  }
  return item.nodeKind === 'branch' || item.nodeKind === 'loop-start';
}

function OutlineRow({
  item,
  depth,
  selectedNodeId,
  nodeErrorCount,
  nodeFirstMessage,
  onSelectNode,
}: {
  item: GatewayOutlineItem;
  depth: number;
  selectedNodeId?: string | undefined;
  nodeErrorCount: Record<string, number>;
  nodeFirstMessage: Record<string, string>;
  onSelectNode?: ((nodeId: string) => void) | undefined;
}) {
  const errorCount = item.nodeId ? (nodeErrorCount[item.nodeId] ?? 0) : 0;
  const isSelected = Boolean(item.nodeId && selectedNodeId === item.nodeId);
  const isClickable = Boolean(item.nodeId && item.kind === 'node');

  return (
    <div className="gateway-outline__branch">
      <button
        type="button"
        className={`gateway-outline__row${isSelected ? ' gateway-outline__row--selected' : ''}${errorCount > 0 ? ' gateway-outline__row--error' : ''}`}
        style={{ paddingLeft: 12 + depth * 16 }}
        title={errorCount > 0 && item.nodeId ? nodeFirstMessage[item.nodeId] : item.hint}
        disabled={!isClickable}
        onClick={() => {
          if (item.nodeId && onSelectNode) {
            onSelectNode(item.nodeId);
          }
        }}
      >
        <span
          className={`gateway-outline__icon${item.kind === 'reference' ? ' gateway-outline__icon--muted' : ''}`}
        >
          {renderNodeIcon(item.icon)}
        </span>
        <span className="gateway-outline__content">
          <span className="gateway-outline__label">{item.label}</span>
          {item.typeLabel ? <span className="gateway-outline__type">{item.typeLabel}</span> : null}
        </span>
        {errorCount > 0 ? <span className="gateway-outline__badge">{errorCount}</span> : null}
      </button>
      {item.children.length > 0 ? (
        <div className="gateway-outline__children">
          {item.children.map((child) => (
            <OutlineRow
              key={child.id}
              item={child}
              depth={depth + (shouldIndentChildren(item) ? 1 : 0)}
              selectedNodeId={selectedNodeId}
              nodeErrorCount={nodeErrorCount}
              nodeFirstMessage={nodeFirstMessage}
              onSelectNode={onSelectNode}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function GatewayOutlinePanel() {
  useCurrentLocale();
  const sidebarState = useGatewaySidebarState();
  const fileId = sidebarState.fileId;
  const nodes = sidebarState.nodes;
  const edges = sidebarState.edges;
  const diagnosticUpdatedAt = useDiagnosticStore((state) =>
    fileId ? state.files[fileId]?.updatedAt : undefined,
  );
  void diagnosticUpdatedAt;

  if (!fileId || !nodes || !edges) {
    return <div className="gateway-sidebar__empty">{gatewayText('outline.empty')}</div>;
  }

  const projection = getPresentedFileProjection(fileId, 'api');
  const outline = buildGatewayOutlineProjection({
    nodes: nodes.map((node) => ({
      id: node.id,
      kind: node.data.kind,
      label: node.data.label,
      position: node.position,
      config: node.data.config,
    })),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      sourceHandle: edge.sourceHandle ?? '',
      target: edge.target ?? '',
      targetHandle: edge.targetHandle ?? '',
    })),
  });

  return (
    <div className="gateway-sidebar">
      <div className="gateway-sidebar__section">
        <div className="gateway-sidebar__section-title">{gatewayText('outline.execution')}</div>
        <div className="gateway-outline">
          {outline.tree.map((item) => (
            <OutlineRow
              key={item.id}
              item={item}
              depth={0}
              selectedNodeId={sidebarState.selectedNodeId}
              nodeErrorCount={projection.nodeErrorCount}
              nodeFirstMessage={projection.nodeFirstMessage}
              onSelectNode={sidebarState.onSelectNode}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
