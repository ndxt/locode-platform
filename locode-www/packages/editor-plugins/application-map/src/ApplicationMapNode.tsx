import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  AppWindow,
  Boxes,
  Braces,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  ChevronsRight,
  CircleAlert,
  FileText,
  FolderTree,
  LoaderCircle,
  Menu,
  PanelRightOpen,
} from 'lucide-react';
import type {
  ApplicationMapImplementationResource,
  ApplicationMapNode as ApplicationMapNodeContract,
  ApplicationMapPlanNodeProgress,
} from '@shenbi/application-map';
import { getApplicationMapNodeSize } from './edge-geometry';
import { getApplicationMapPageType, getApplicationMapPageTypeLabel } from './page-types';

export interface ApplicationMapFlowNodeData extends Record<string, unknown> {
  mapNode: ApplicationMapNodeContract;
  apiCount: number;
  boundApiCount?: number | undefined;
  implementationResource?: ApplicationMapImplementationResource | undefined;
  selectedFeatureId?: string | undefined;
  onSelectFeature?: ((surfaceId: string, featureId: string) => void) | undefined;
  onToggleCollapsed?: ((surfaceId: string) => void) | undefined;
  planProgress?: ApplicationMapPlanNodeProgress | undefined;
  onRetryPlanNode?: ((surfaceId: string) => void) | undefined;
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
          title={resource.contract?.path ?? resource.binding?.path ?? resource.descriptionMarkdown}
        >
          {[resource.contract?.method, resource.contract?.path ?? resource.binding?.path]
            .filter(Boolean)
            .join(' ') ||
            resource.binding?.refId ||
            resource.descriptionMarkdown ||
            '待生成接口'}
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
  const featureRows = node.kind === 'surface' && node.collapsed !== true ? node.features : [];
  const pageType = node.kind === 'surface' ? getApplicationMapPageType(node) : undefined;
  const nodeSize = getApplicationMapNodeSize(node);
  const planProgress = typedData.planProgress;
  const planRevealDelay =
    [...node.id].reduce((total, character) => total + character.charCodeAt(0), 0) % 8;

  return (
    <article
      className={`application-map-node application-map-node--${getNodeTone(node)}${
        node.kind === 'surface' ? ' application-map-node--surface' : ''
      }${selected ? ' application-map-node--selected' : ''} application-map-node--status-${node.syncStatus}${
        planProgress ? ` application-map-node--plan-${planProgress.status}` : ''
      }`}
      style={
        {
          height: nodeSize.height,
          ...(planProgress?.status === 'waiting'
            ? { '--application-map-plan-reveal-delay': `${planRevealDelay * 55}ms` }
            : {}),
        } as React.CSSProperties
      }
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
        {pageType ? (
          <span className="application-map-node__page-type">
            {getApplicationMapPageTypeLabel(pageType)}
          </span>
        ) : null}
        {node.kind === 'surface' ? (
          <button
            type="button"
            className="application-map-node__collapse nodrag nopan"
            aria-label={node.collapsed === true ? '展开全部功能点' : '收起功能点'}
            title={node.collapsed === true ? '展开全部功能点' : '收起功能点'}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              typedData.onToggleCollapsed?.(node.id);
            }}
          >
            {node.collapsed === true ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          </button>
        ) : null}
        {planProgress ? (
          <span className={`application-map-node__plan-status is-${planProgress.status}`}>
            {planProgress.status === 'generating' ? (
              <LoaderCircle size={11} className="is-spinning" />
            ) : planProgress.status === 'completed' ? (
              <CheckCircle2 size={11} />
            ) : null}
            {planProgress.status === 'waiting'
              ? '等待'
              : planProgress.status === 'generating'
                ? '生成中'
                : planProgress.status === 'completed'
                  ? '已完成'
                  : '失败'}
          </span>
        ) : (
          <span
            className={`application-map-node__status application-map-node__status--${node.syncStatus}`}
          >
            {STATUS_LABELS[node.syncStatus]}
          </span>
        )}
      </header>
      <div className="application-map-node__title" title={node.title}>
        {node.title}
      </div>
      {node.kind === 'surface' ? (
        <>
          <div className="application-map-node__composition" title={components.join('、')}>
            {components.length > 0 ? `包含：${components.join(' · ')}` : '尚未识别页面组件'}
          </div>
          <div
            className={`application-map-node__features${node.collapsed === true ? ' is-collapsed' : ''}`}
            aria-label={`${node.title}功能点`}
          >
            {planProgress?.status === 'failed' ? (
              <button
                type="button"
                className="application-map-node__plan-error"
                title={planProgress.error ?? '生成失败'}
                onClick={(event) => {
                  event.stopPropagation();
                  typedData.onRetryPlanNode?.(node.id);
                }}
              >
                <span>{planProgress.error ?? '生成失败，点击重试'}</span>
              </button>
            ) : planProgress?.status === 'generating' && featureRows.length === 0 ? (
              <span className="application-map-node__feature-skeleton" />
            ) : node.collapsed === true ? (
              <span className="application-map-node__feature-empty">
                {node.features.length} 个功能点
              </span>
            ) : featureRows.length === 0 ? (
              <span className="application-map-node__feature-empty">暂无功能点</span>
            ) : (
              featureRows.map((feature) => (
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
              ))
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
              <Braces size={12} /> {typedData.apiCount - (typedData.boundApiCount ?? 0)} 待实现 /{' '}
              {typedData.boundApiCount ?? 0} 已绑定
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
