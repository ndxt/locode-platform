import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Braces,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCode2,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  cloneApplicationMapValue,
  diffApplicationMapGraphs,
  type ApplicationMapFeaturePoint,
  type ApplicationMapImplementationResource,
  type ApplicationMapMenuItem,
  type ApplicationMapNode,
} from '@shenbi/application-map';
import { useApplicationMapEditorSelector, type ApplicationMapEditorSnapshot } from './store';
import {
  APPLICATION_MAP_PAGE_TYPES,
  getApplicationMapPageType,
  getApplicationMapPageTypeLabel,
} from './page-types';

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="application-map-inspector__section-title">{children}</h3>;
}

function selectSnapshot(snapshot: ApplicationMapEditorSnapshot) {
  return {
    runtime: snapshot.runtime,
    graph: snapshot.runtime ? undefined : snapshot.graph,
    baselineGraph: snapshot.runtime ? undefined : snapshot.state?.baseline?.graph,
    baselineDiff: snapshot.baselineDiff,
    selectedNodeId: snapshot.selectedNodeId,
    selectedFeatureId: snapshot.selectedFeatureId,
    selectedMenuItemId: snapshot.selectedMenuItemId,
    implementationExpanded: snapshot.implementationExpanded,
    controller: snapshot.controller,
  };
}

function equalSnapshot(
  left: ReturnType<typeof selectSnapshot>,
  right: ReturnType<typeof selectSnapshot>,
): boolean {
  return (
    left.runtime === right.runtime &&
    left.graph === right.graph &&
    left.baselineGraph === right.baselineGraph &&
    left.baselineDiff === right.baselineDiff &&
    left.selectedNodeId === right.selectedNodeId &&
    left.selectedFeatureId === right.selectedFeatureId &&
    left.selectedMenuItemId === right.selectedMenuItemId &&
    left.implementationExpanded === right.implementationExpanded &&
    left.controller === right.controller
  );
}

function MenuItemInspector({
  node,
  item,
  onUpdate,
  onMove,
  onAddSibling,
  onAddChild,
  onDelete,
}: {
  node: Extract<ApplicationMapNode, { kind: 'menu' }>;
  item: ApplicationMapMenuItem;
  onUpdate: (updater: (item: ApplicationMapMenuItem) => ApplicationMapMenuItem) => void;
  onMove: (targetIndex: number, parentItemId?: string) => void;
  onAddSibling: () => void;
  onAddChild: () => void;
  onDelete: () => void;
}) {
  const index = node.items.findIndex((candidate) => candidate.id === item.id);
  const previous = index > 0 ? node.items[index - 1] : undefined;
  return (
    <>
      <div className="application-map-inspector__eyebrow">
        <span>菜单项</span>
        <span>{node.title}</span>
      </div>
      <input
        className="application-map-inspector__title-input"
        key={`${item.id}:title:${item.title}`}
        defaultValue={item.title}
        aria-label="菜单项标题"
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title && title !== item.title) onUpdate((current) => ({ ...current, title }));
        }}
      />
      <SectionHeading>菜单项说明（Markdown）</SectionHeading>
      <textarea
        className="application-map-inspector__textarea application-map-inspector__textarea--feature"
        key={`${item.id}:description:${item.descriptionMarkdown}`}
        defaultValue={item.descriptionMarkdown}
        aria-label="菜单项说明"
        placeholder="说明这个菜单入口面向的用户、业务目的和目标页面。"
        onBlur={(event) => {
          if (event.target.value !== item.descriptionMarkdown) {
            onUpdate((current) => ({ ...current, descriptionMarkdown: event.target.value }));
          }
        }}
      />
      <div className="application-map-inspector__feature-actions">
        <button
          type="button"
          disabled={index <= 0}
          onClick={() => onMove(index - 1, item.parentItemId)}
        >
          <ChevronUp size={14} /> 上移
        </button>
        <button
          type="button"
          disabled={index < 0 || index >= node.items.length - 1}
          onClick={() => onMove(index + 1, item.parentItemId)}
        >
          <ChevronDown size={14} /> 下移
        </button>
        <button type="button" onClick={onAddChild}>
          <Plus size={14} /> 子项
        </button>
        <button type="button" onClick={onAddSibling}>
          <Plus size={14} /> 同级
        </button>
        <button
          type="button"
          disabled={!item.parentItemId}
          onClick={() => onMove(index, undefined)}
        >
          降为根项
        </button>
        <button type="button" disabled={!previous} onClick={() => onMove(index, previous?.id)}>
          升为子项
        </button>
        <button type="button" className="is-danger" onClick={onDelete}>
          <Trash2 size={14} /> 删除
        </button>
      </div>
      <details className="application-map-inspector__evidence">
        <summary>扫描来源与同步状态</summary>
        <dl>
          <div>
            <dt>状态</dt>
            <dd>{item.syncStatus}</dd>
          </div>
          <div>
            <dt>来源</dt>
            <dd>{item.binding?.sourceKey ?? '人工规划'}</dd>
          </div>
          <div>
            <dt>父项</dt>
            <dd>{item.parentItemId ?? '根菜单项'}</dd>
          </div>
          <div>
            <dt>扫描时间</dt>
            <dd>{item.observed?.scannedAt ?? '—'}</dd>
          </div>
        </dl>
      </details>
    </>
  );
}

function typeLabel(node: ApplicationMapNode): string {
  if (node.kind === 'application') return 'APPLICATION';
  if (node.kind === 'entry') return 'ENTRY';
  if (node.kind === 'menu') return 'MENU';
  return (node as Extract<ApplicationMapNode, { kind: 'surface' }>).surfaceKind.toUpperCase();
}

function FeatureInspector({
  node,
  feature,
  resources,
  expanded,
  onExpanded,
  onUpdate,
  onMove,
  onDelete,
  onRealize,
}: {
  node: Extract<ApplicationMapNode, { kind: 'surface' }>;
  feature: ApplicationMapFeaturePoint;
  resources: readonly ApplicationMapImplementationResource[];
  expanded: boolean;
  onExpanded: (value: boolean) => void;
  onUpdate: (updater: (feature: ApplicationMapFeaturePoint) => ApplicationMapFeaturePoint) => void;
  onMove: (targetIndex: number) => void;
  onDelete: () => void;
  onRealize: (scope: 'page' | 'api' | 'all') => void;
}) {
  const referencedResourceIds = new Set([
    ...(feature.implementationResourceIds ?? []),
    ...(feature.observed?.evidence ?? [])
      .filter((item) => item.role === 'api' && item.refId)
      .map((item) => item.refId!),
  ]);
  const referencedResources = resources.filter((resource) =>
    referencedResourceIds.has(resource.id),
  );
  const featureIndex = node.features.findIndex((item) => item.id === feature.id);
  return (
    <>
      <div className="application-map-inspector__eyebrow">
        <span>功能点</span>
        <span>{node.title}</span>
      </div>
      <input
        className="application-map-inspector__title-input"
        key={`${feature.id}:title:${feature.title}`}
        defaultValue={feature.title}
        aria-label="功能点标题"
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title && title !== feature.title) onUpdate((current) => ({ ...current, title }));
        }}
      />
      <SectionHeading>功能说明（Markdown）</SectionHeading>
      <textarea
        className="application-map-inspector__textarea application-map-inspector__textarea--feature"
        key={`${feature.id}:description:${feature.descriptionMarkdown}`}
        defaultValue={feature.descriptionMarkdown}
        aria-label="功能点说明"
        placeholder="用自然语言描述：如何触发、是否调用接口、处理哪些数据、页面如何反馈。"
        onBlur={(event) => {
          const descriptionMarkdown = event.target.value;
          if (descriptionMarkdown !== feature.descriptionMarkdown) {
            onUpdate((current) => ({ ...current, descriptionMarkdown }));
          }
        }}
      />
      <div className="application-map-inspector__feature-actions">
        <button
          type="button"
          title="上移"
          disabled={featureIndex <= 0}
          onClick={() => onMove(featureIndex - 1)}
        >
          <ChevronUp size={14} /> 上移
        </button>
        <button
          type="button"
          title="下移"
          disabled={featureIndex < 0 || featureIndex >= node.features.length - 1}
          onClick={() => onMove(featureIndex + 1)}
        >
          <ChevronDown size={14} /> 下移
        </button>
        <button type="button" className="is-danger" onClick={onDelete}>
          <Trash2 size={14} /> 删除
        </button>
      </div>
      <details className="application-map-inspector__evidence">
        <summary>扫描来源与同步状态</summary>
        <dl>
          <div>
            <dt>状态</dt>
            <dd>{feature.syncStatus}</dd>
          </div>
          <div>
            <dt>来源</dt>
            <dd>{feature.binding?.sourceKey ?? '人工规划'}</dd>
          </div>
          <div>
            <dt>扫描时间</dt>
            <dd>{feature.observed?.scannedAt ?? '—'}</dd>
          </div>
          <div>
            <dt>证据数量</dt>
            <dd>{feature.observed?.evidence?.length ?? 0}</dd>
          </div>
        </dl>
      </details>
      <SectionHeading>实现依赖</SectionHeading>
      <button
        type="button"
        className="application-map-inspector__implementation-toggle"
        onClick={() => onExpanded(!expanded)}
      >
        <Braces size={14} />{' '}
        {expanded
          ? '收起实现依赖'
          : `展开实现依赖${referencedResources.length > 0 ? `（${referencedResources.length}）` : ''}`}
      </button>
      {expanded ? (
        <div className="application-map-inspector__resource-list">
          {referencedResources.length > 0 ? (
            referencedResources.map((resource) => (
              <div key={resource.id}>
                <strong>{resource.title}</strong>
                <span>
                  {resource.contract?.method ?? 'API'} {resource.contract?.path ?? ''}{' '}
                  {resource.binding ? '· 已绑定' : '· 待实现'}
                </span>
              </div>
            ))
          ) : (
            <p>这个功能点没有扫描到接口调用。</p>
          )}
        </div>
      ) : null}
      <div className="application-map-inspector__realize-actions">
        <button type="button" onClick={() => onRealize('page')}>
          生成页面
        </button>
        <button type="button" onClick={() => onRealize('api')}>
          生成接口
        </button>
        <button type="button" className="is-primary" onClick={() => onRealize('all')}>
          一键实现节点
        </button>
      </div>
    </>
  );
}

export function ApplicationMapInspector() {
  const snapshot = useApplicationMapEditorSelector(selectSnapshot, equalSnapshot);
  const [draggedFeatureId, setDraggedFeatureId] = useState<string>();
  const [featureDropTargetId, setFeatureDropTargetId] = useState<string>();
  const [draggedMenuItemId, setDraggedMenuItemId] = useState<string>();
  const [menuDropTargetId, setMenuDropTargetId] = useState<string>();
  const runtime = snapshot.runtime;
  const graph = snapshot.graph;
  const controller = snapshot.controller;
  const node = snapshot.selectedNodeId
    ? (runtime?.nodesById.get(snapshot.selectedNodeId) ??
      graph?.nodes.find((item) => item.id === snapshot.selectedNodeId))
    : undefined;
  const feature =
    node?.kind === 'surface' && snapshot.selectedFeatureId
      ? node.features.find((item) => item.id === snapshot.selectedFeatureId)
      : undefined;
  const menuItem =
    node?.kind === 'menu' && snapshot.selectedMenuItemId
      ? node.items.find((item) => item.id === snapshot.selectedMenuItemId)
      : undefined;
  const diagnostics = useMemo(() => {
    if (!snapshot.selectedNodeId) return [];
    const values =
      runtime?.diagnosticsByNodeId.get(snapshot.selectedNodeId) ??
      graph?.diagnostics.filter((item) => item.nodeId === snapshot.selectedNodeId) ??
      [];
    return feature
      ? values.filter((item) => !item.featureId || item.featureId === feature.id)
      : menuItem
        ? values.filter((item) => !item.menuItemId || item.menuItemId === menuItem.id)
        : values;
  }, [
    feature,
    graph?.diagnostics,
    menuItem,
    runtime?.diagnosticsByNodeId,
    snapshot.selectedNodeId,
  ]);
  const resources =
    runtime?.graphMeta.implementationResources ?? graph?.implementationResources ?? [];
  const fallbackDiff = useMemo(
    () =>
      !runtime && graph && snapshot.baselineGraph
        ? diffApplicationMapGraphs(snapshot.baselineGraph, graph)
        : undefined,
    [graph, runtime, snapshot.baselineGraph],
  );

  if (!node || !controller) {
    return (
      <div className="application-map-inspector__empty">
        <FileCode2 size={28} />
        <strong>选择一个界面、菜单项或功能点</strong>
        <span>菜单项描述业务入口，功能点描述完整的用户动作。</span>
      </div>
    );
  }

  const updateNode = (updater: (current: ApplicationMapNode) => ApplicationMapNode) => {
    controller.updateNode(node.id, (current) => updater(cloneApplicationMapValue(current)));
  };
  if (node.kind === 'surface' && feature) {
    return (
      <section className="application-map-inspector">
        <FeatureInspector
          node={node}
          feature={feature}
          resources={resources}
          expanded={snapshot.implementationExpanded}
          onExpanded={(value) => controller.setImplementationExpanded(value)}
          onUpdate={(updater) => controller.updateFeature(node.id, feature.id, updater)}
          onMove={(targetIndex) => controller.moveFeature(node.id, feature.id, targetIndex)}
          onDelete={() => controller.deleteFeature(node.id, feature.id)}
          onRealize={(scope) => void controller.realize(scope)}
        />
      </section>
    );
  }
  if (node.kind === 'menu' && menuItem) {
    return (
      <section className="application-map-inspector">
        <MenuItemInspector
          node={node}
          item={menuItem}
          onUpdate={(updater) => controller.updateMenuItem(node.id, menuItem.id, updater)}
          onMove={(targetIndex, parentItemId) =>
            controller.moveMenuItem(node.id, menuItem.id, targetIndex, parentItemId)
          }
          onAddSibling={() => controller.addMenuItem(node.id, menuItem.parentItemId)}
          onAddChild={() => controller.addMenuItem(node.id, menuItem.id)}
          onDelete={() => controller.deleteMenuItem(node.id, menuItem.id)}
        />
      </section>
    );
  }

  const components =
    node.kind === 'surface'
      ? [...new Map((node.observed?.components ?? []).map((item) => [item.kind, item])).values()]
      : [];
  const changedCount = snapshot.baselineDiff
    ? snapshot.baselineDiff.totalChangedItemCount
    : fallbackDiff
      ? fallbackDiff.addedNodeIds.length +
        fallbackDiff.removedNodeIds.length +
        fallbackDiff.changedNodeIds.length +
        fallbackDiff.addedEdgeIds.length +
        fallbackDiff.removedEdgeIds.length +
        fallbackDiff.changedEdgeIds.length +
        fallbackDiff.addedFeatureIds.length +
        fallbackDiff.removedFeatureIds.length +
        fallbackDiff.changedFeatureIds.length +
        fallbackDiff.addedMenuItemIds.length +
        fallbackDiff.removedMenuItemIds.length +
        fallbackDiff.changedMenuItemIds.length +
        fallbackDiff.addedResourceIds.length +
        fallbackDiff.removedResourceIds.length +
        fallbackDiff.changedResourceIds.length
      : 0;
  return (
    <section className="application-map-inspector">
      <div className="application-map-inspector__eyebrow">
        <span>{typeLabel(node)}</span>
        <span>{node.syncStatus}</span>
      </div>
      <input
        className="application-map-inspector__title-input"
        key={`${node.id}:title:${node.title}`}
        defaultValue={node.title}
        aria-label="节点标题"
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title && title !== node.title) updateNode((current) => ({ ...current, title }));
        }}
      />
      <SectionHeading>
        {node.kind === 'menu' ? '菜单树说明（Markdown）' : '界面说明（Markdown）'}
      </SectionHeading>
      <textarea
        className="application-map-inspector__textarea"
        key={`${node.id}:description:${node.descriptionMarkdown}`}
        defaultValue={node.descriptionMarkdown}
        aria-label="节点说明"
        placeholder="补充这个界面或导航节点承担的业务职责。"
        onBlur={(event) => {
          const descriptionMarkdown = event.target.value;
          if (descriptionMarkdown !== node.descriptionMarkdown)
            updateNode((current) => ({ ...current, descriptionMarkdown }));
        }}
      />
      {node.kind === 'surface' ? (
        <>
          <SectionHeading>页面主类型</SectionHeading>
          <input
            className="application-map-inspector__title-input"
            list="application-map-page-types"
            key={`${node.id}:pageType:${node.pageType ?? ''}`}
            defaultValue={node.pageType ?? getApplicationMapPageType(node) ?? ''}
            aria-label="页面主类型"
            placeholder="列表、表单、详情或自定义类型"
            onBlur={(event) => {
              const pageType = event.target.value.trim();
              if (pageType !== (node.pageType ?? '')) {
                updateNode((current) => {
                  if (current.kind !== 'surface') return current;
                  if (!pageType) {
                    const next = { ...current };
                    delete next.pageType;
                    return next;
                  }
                  return { ...current, pageType };
                });
              }
            }}
          />
          <datalist id="application-map-page-types">
            {APPLICATION_MAP_PAGE_TYPES.map((pageType) => (
              <option key={pageType.value} value={pageType.value}>
                {getApplicationMapPageTypeLabel(pageType.value)}
              </option>
            ))}
          </datalist>
          <SectionHeading>界面构成</SectionHeading>
          <div className="application-map-inspector__component-chips">
            {components.length > 0 ? (
              components.map((component) => <span key={component.id}>{component.label}</span>)
            ) : (
              <p>尚未扫描到 Form、Table 等主要组件。</p>
            )}
          </div>
          <div className="application-map-inspector__feature-heading">
            <SectionHeading>功能点</SectionHeading>
            <button type="button" onClick={() => controller.addFeature(node.id)}>
              <Plus size={14} /> 新增
            </button>
          </div>
          <div className="application-map-inspector__feature-list">
            {node.features.map((item) => (
              <button
                type="button"
                key={item.id}
                draggable
                className={`${draggedFeatureId === item.id ? 'is-dragging' : ''}${featureDropTargetId === item.id ? ' is-drop-target' : ''}`}
                onClick={() => controller.selectFeature(node.id, item.id)}
                onDragStart={(event) => {
                  setDraggedFeatureId(item.id);
                  if (event.dataTransfer) {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', item.id);
                  }
                }}
                onDragOver={(event) => {
                  if (!draggedFeatureId || draggedFeatureId === item.id) return;
                  event.preventDefault();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                  setFeatureDropTargetId(item.id);
                }}
                onDragLeave={() => {
                  if (featureDropTargetId === item.id) setFeatureDropTargetId(undefined);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  if (draggedFeatureId && draggedFeatureId !== item.id) {
                    controller.moveFeature(
                      node.id,
                      draggedFeatureId,
                      node.features.findIndex((featureItem) => featureItem.id === item.id),
                    );
                  }
                  setDraggedFeatureId(undefined);
                  setFeatureDropTargetId(undefined);
                }}
                onDragEnd={() => {
                  setDraggedFeatureId(undefined);
                  setFeatureDropTargetId(undefined);
                }}
              >
                <span>{item.title}</span>
                <i
                  className={`application-map-sync-dot application-map-sync-dot--${item.syncStatus}`}
                />
              </button>
            ))}
            {node.features.length === 0 ? <p>点击“新增”规划这个界面的第一个功能点。</p> : null}
          </div>
        </>
      ) : null}
      {node.kind === 'menu' ? (
        <>
          <div className="application-map-inspector__feature-heading">
            <SectionHeading>菜单项</SectionHeading>
            <button type="button" onClick={() => controller.addMenuItem(node.id)}>
              <Plus size={14} /> 新增根项
            </button>
          </div>
          <div className="application-map-inspector__feature-list">
            {node.items.map((item) => (
              <button
                type="button"
                key={item.id}
                draggable
                className={`${draggedMenuItemId === item.id ? 'is-dragging' : ''}${menuDropTargetId === item.id ? ' is-drop-target' : ''}`}
                style={{ paddingLeft: item.parentItemId ? 22 : 10 }}
                onClick={() => controller.selectMenuItem(node.id, item.id)}
                onDragStart={(event) => {
                  setDraggedMenuItemId(item.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', item.id);
                }}
                onDragOver={(event) => {
                  if (!draggedMenuItemId || draggedMenuItemId === item.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setMenuDropTargetId(item.id);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const dragged = node.items.find(
                    (candidate) => candidate.id === draggedMenuItemId,
                  );
                  if (dragged && dragged.id !== item.id) {
                    controller.moveMenuItem(
                      node.id,
                      dragged.id,
                      node.items.findIndex((candidate) => candidate.id === item.id),
                      item.parentItemId,
                    );
                  }
                  setDraggedMenuItemId(undefined);
                  setMenuDropTargetId(undefined);
                }}
                onDragEnd={() => {
                  setDraggedMenuItemId(undefined);
                  setMenuDropTargetId(undefined);
                }}
              >
                <span>
                  {item.parentItemId ? '└ ' : ''}
                  {item.title}
                </span>
                <i
                  className={`application-map-sync-dot application-map-sync-dot--${item.syncStatus}`}
                />
              </button>
            ))}
            {node.items.length === 0 ? <p>点击“新增根项”规划第一个菜单入口。</p> : null}
          </div>
        </>
      ) : null}
      {node.observed ? (
        <button
          type="button"
          className="application-map-inspector__accept"
          onClick={() => controller.acceptObservedNode(node.id)}
        >
          <CheckCircle2 size={14} /> 接受本次扫描事实
        </button>
      ) : null}
      {diagnostics.length > 0 ? (
        <>
          <SectionHeading>诊断</SectionHeading>
          <div className="application-map-inspector__diagnostics">
            {diagnostics.map((item) => (
              <div key={item.id}>
                <AlertTriangle size={14} />
                <span>{item.message}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}
      <div className="application-map-inspector__baseline">
        <strong>基线差异</strong>
        <span>{changedCount > 0 ? `${changedCount} 项变化` : '当前无差异'}</span>
      </div>
      <button
        type="button"
        className="application-map-inspector__ai"
        onClick={() => void controller.askAi('selection')}
      >
        <Bot size={14} /> 让 AI 完善当前内容
      </button>
      {node.kind === 'surface' ? (
        <div className="application-map-inspector__realize-actions">
          <button type="button" onClick={() => void controller.realize('page')}>
            生成页面
          </button>
          <button type="button" onClick={() => void controller.realize('api')}>
            生成接口
          </button>
          <button
            type="button"
            className="is-primary"
            onClick={() => void controller.realize('all')}
          >
            一键实现节点
          </button>
        </div>
      ) : null}
    </section>
  );
}
