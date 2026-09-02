import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  AppWindow,
  Boxes,
  Braces,
  ChevronsRight,
  CircleAlert,
  FileText,
  FolderTree,
  LayoutPanelTop,
  Menu,
  MessageSquareWarning,
  PanelRightOpen,
  PlugZap,
} from 'lucide-react';
import type { ApplicationMapNode as ApplicationMapNodeContract } from '@shenbi/application-map';

export interface ApplicationMapFlowNodeData extends Record<string, unknown> {
  mapNode: ApplicationMapNodeContract;
  apiCount: number;
}

const KIND_LABELS: Record<ApplicationMapNodeContract['kind'], string> = {
  application: '应用',
  entry: '入口',
  menu: '菜单',
  page: '页面',
  module: '页面模块',
  interaction: '交互',
  api: '接口',
};

const STATUS_LABELS: Record<ApplicationMapNodeContract['syncStatus'], string> = {
  planned: '规划',
  'in-sync': '已同步',
  unreviewed: '待确认',
  drift: '偏差',
  missing: '缺失',
};

function getNodeTone(node: ApplicationMapNodeContract): string {
  if (node.kind !== 'interaction') return node.kind;
  return node.interactionKind ?? 'modal';
}

function getNodeTypeLabel(node: ApplicationMapNodeContract): string {
  if (node.kind !== 'interaction') return KIND_LABELS[node.kind];
  if (node.interactionKind === 'drawer') return '抽屉';
  if (node.interactionKind === 'confirm') return '确认框';
  return '弹窗';
}

function NodeIcon({ node }: { node: ApplicationMapNodeContract }) {
  const props = { size: 17, strokeWidth: 1.9 };
  if (node.kind === 'application') return <AppWindow {...props} />;
  if (node.kind === 'entry') return <ChevronsRight {...props} />;
  if (node.kind === 'menu') return <Menu {...props} />;
  if (node.kind === 'page') return <FileText {...props} />;
  if (node.kind === 'module') return <LayoutPanelTop {...props} />;
  if (node.kind === 'api') return <PlugZap {...props} />;
  if (node.interactionKind === 'drawer') return <PanelRightOpen {...props} />;
  if (node.interactionKind === 'confirm') return <MessageSquareWarning {...props} />;
  return <Boxes {...props} />;
}

function ApplicationMapNodeComponent({ data, selected }: NodeProps) {
  const typedData = data as ApplicationMapFlowNodeData;
  const node = typedData.mapNode;
  const summary =
    node.spec.summaryMarkdown.trim() || node.observed?.summary?.trim() || '补充功能与业务说明';

  return (
    <article
      className={`application-map-node application-map-node--${getNodeTone(node)}${
        selected ? ' application-map-node--selected' : ''
      } application-map-node--status-${node.syncStatus}`}
      data-node-kind={node.kind}
      data-sync-status={node.syncStatus}
    >
      <Handle className="application-map-node__handle" type="target" position={Position.Left} />
      <header className="application-map-node__header">
        <span className="application-map-node__icon">
          <NodeIcon node={node} />
        </span>
        <span className="application-map-node__kind">{getNodeTypeLabel(node)}</span>
        <span
          className={`application-map-node__status application-map-node__status--${node.syncStatus}`}
        >
          {STATUS_LABELS[node.syncStatus]}
        </span>
      </header>
      <div className="application-map-node__title" title={node.title}>
        {node.title}
      </div>
      <div className="application-map-node__summary" title={summary}>
        {summary}
      </div>
      <footer className="application-map-node__meta">
        {node.binding ? (
          <span title={node.binding.path ?? node.binding.refId}>
            <FolderTree size={12} /> 已绑定
          </span>
        ) : (
          <span>
            <CircleAlert size={12} /> 未绑定
          </span>
        )}
        {typedData.apiCount > 0 && node.kind !== 'api' ? (
          <span>
            <Braces size={12} /> {typedData.apiCount} 个接口
          </span>
        ) : null}
      </footer>
      <Handle className="application-map-node__handle" type="source" position={Position.Right} />
    </article>
  );
}

export const ApplicationMapNode = React.memo(ApplicationMapNodeComponent);
