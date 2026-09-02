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
  Menu,
  PanelRightOpen,
} from 'lucide-react';
import type {
  ApplicationMapImplementationResource,
  ApplicationMapNode as ApplicationMapNodeContract,
} from '@shenbi/application-map';

export interface ApplicationMapFlowNodeData extends Record<string, unknown> {
  mapNode: ApplicationMapNodeContract;
  apiCount: number;
  implementationResource?: ApplicationMapImplementationResource | undefined;
  selectedFeatureId?: string | undefined;
  onSelectFeature?: ((surfaceId: string, featureId: string) => void) | undefined;
}

const STATUS_LABELS: Record<ApplicationMapNodeContract['syncStatus'], string> = {
  planned: '规划',
  'in-sync': '已同步',
  unreviewed: '待确认',
  drift: '偏差',
  missing: '缺失',
};

function getNodeTone(node: ApplicationMapNodeContract): string {
  return node.kind === 'surface' ? node.surfaceKind : node.kind;
}

function getNodeTypeLabel(node: ApplicationMapNodeContract): string {
  if (node.kind === 'application') return '应用';
  if (node.kind === 'entry') return '入口';
  if (node.kind === 'menu') return '菜单';
  if (node.kind === 'surface' && node.surfaceKind === 'drawer') return '抽屉界面';
  if (node.kind === 'surface' && node.surfaceKind === 'modal') return '弹窗界面';
  return '页面';
}

function NodeIcon({ node }: { node: ApplicationMapNodeContract }) {
  const props = { size: 17, strokeWidth: 1.9 };
  if (node.kind === 'application') return <AppWindow {...props} />;
  if (node.kind === 'entry') return <ChevronsRight {...props} />;
  if (node.kind === 'menu') return <Menu {...props} />;
  if (node.kind === 'surface' && node.surfaceKind === 'drawer')
    return <PanelRightOpen {...props} />;
  if (node.kind === 'surface' && node.surfaceKind === 'modal') return <Boxes {...props} />;
  return <FileText {...props} />;
}

function ApplicationMapNodeComponent({ data, selected }: NodeProps) {
  const typedData = data as ApplicationMapFlowNodeData;
  const node = typedData.mapNode;
  const resource = typedData.implementationResource;
  if (resource) {
    return (
      <article
        className="application-map-node application-map-node--implementation-resource"
        data-transient-implementation-resource={resource.id}
      >
        <Handle className="application-map-node__handle" type="target" position={Position.Left} />
        <header className="application-map-node__header">
          <span className="application-map-node__icon">
            <Braces size={17} strokeWidth={1.9} />
          </span>
          <span className="application-map-node__kind">实现依赖 · API</span>
          <span
            className={`application-map-node__status application-map-node__status--${resource.syncStatus}`}
          >
            {STATUS_LABELS[resource.syncStatus]}
          </span>
        </header>
        <div className="application-map-node__title" title={resource.title}>
          {resource.title}
        </div>
        <div
          className="application-map-node__summary"
          title={resource.contract?.path ?? resource.binding.path}
        >
          {[resource.contract?.method, resource.contract?.path ?? resource.binding.path]
            .filter(Boolean)
            .join(' ') || resource.binding.refId}
        </div>
        <footer className="application-map-node__meta">
          <span>临时投影，不保存到地图</span>
        </footer>
      </article>
    );
  }
  const summary =
    node.descriptionMarkdown.trim() ||
    node.observed?.descriptionMarkdown?.trim() ||
    (node.kind === 'surface' ? '从功能点理解并规划这个界面' : '补充功能与业务说明');
  const components =
    node.kind === 'surface'
      ? [...new Set((node.observed?.components ?? []).map((component) => component.label))]
      : [];
  const featureRows =
    node.kind === 'surface'
      ? node.features.length > 5
        ? [...node.features.slice(0, 4), undefined]
        : node.features
      : [];

  return (
    <article
      className={`application-map-node application-map-node--${getNodeTone(node)}${
        node.kind === 'surface' ? ' application-map-node--surface' : ''
      }${selected ? ' application-map-node--selected' : ''} application-map-node--status-${node.syncStatus}`}
      data-node-kind={node.kind}
      data-surface-kind={node.kind === 'surface' ? node.surfaceKind : undefined}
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
      {node.kind === 'surface' ? (
        <>
          <div className="application-map-node__composition" title={components.join('、')}>
            {components.length > 0 ? `包含：${components.join(' · ')}` : '尚未识别页面组件'}
          </div>
          <div className="application-map-node__features" aria-label={`${node.title}功能点`}>
            {featureRows.length === 0 ? (
              <span className="application-map-node__feature-empty">暂无功能点</span>
            ) : (
              featureRows.map((feature, index) =>
                feature ? (
                  <button
                    type="button"
                    key={feature.id}
                    className={typedData.selectedFeatureId === feature.id ? 'is-active' : undefined}
                    data-feature-id={feature.id}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.stopPropagation();
                      typedData.onSelectFeature?.(node.id, feature.id);
                    }}
                    title={feature.descriptionMarkdown || feature.title}
                  >
                    <span>{feature.title}</span>
                    <i
                      className={`application-map-sync-dot application-map-sync-dot--${feature.syncStatus}`}
                    />
                    <Handle
                      id={`feature:${feature.id}`}
                      className="application-map-node__handle application-map-node__feature-handle"
                      type="source"
                      position={Position.Right}
                      isConnectable
                    />
                  </button>
                ) : (
                  <span
                    className="application-map-node__feature-overflow"
                    key={`overflow:${index}`}
                  >
                    还有 {node.features.length - 4} 项
                  </span>
                ),
              )
            )}
          </div>
        </>
      ) : (
        <div className="application-map-node__summary" title={summary}>
          {summary}
        </div>
      )}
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
        {node.kind === 'surface' ? (
          typedData.apiCount > 0 ? (
            <span>
              <Braces size={12} /> {typedData.apiCount} 个实现接口
            </span>
          ) : (
            <span>{node.features.length} 个功能点</span>
          )
        ) : null}
      </footer>
      {node.kind !== 'surface' ? (
        <Handle className="application-map-node__handle" type="source" position={Position.Right} />
      ) : null}
    </article>
  );
}

export const ApplicationMapNode = React.memo(ApplicationMapNodeComponent);
