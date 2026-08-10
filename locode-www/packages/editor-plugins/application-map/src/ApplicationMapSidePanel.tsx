import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Boxes,
  ChevronsRight,
  FileText,
  LayoutPanelTop,
  Menu,
  MessageSquareWarning,
  PanelRightOpen,
  PlugZap,
  RefreshCw,
  Search,
  Sparkles,
  Unlink,
} from 'lucide-react';
import type { ApplicationMapNode, ApplicationMapNodeKind } from '@shenbi/application-map';
import { APPLICATION_MAP_DRAG_MIME, APPLICATION_MAP_PALETTE } from './constants';
import { useApplicationMapEditorSnapshot } from './store';

function NodeIcon({ node, size = 14 }: { node: ApplicationMapNode; size?: number }) {
  if (node.kind === 'application') return <AppWindow size={size} />;
  if (node.kind === 'entry') return <ChevronsRight size={size} />;
  if (node.kind === 'menu') return <Menu size={size} />;
  if (node.kind === 'page') return <FileText size={size} />;
  if (node.kind === 'module') return <LayoutPanelTop size={size} />;
  if (node.kind === 'api') return <PlugZap size={size} />;
  if (node.interactionKind === 'drawer') return <PanelRightOpen size={size} />;
  if (node.interactionKind === 'confirm') return <MessageSquareWarning size={size} />;
  return <Boxes size={size} />;
}

function labelForKind(kind: ApplicationMapNodeKind, interactionKind?: string): string {
  if (kind === 'application') return '应用';
  if (kind === 'entry') return '入口';
  if (kind === 'menu') return '菜单';
  if (kind === 'page') return '页面';
  if (kind === 'module') return '模块';
  if (kind === 'api') return '接口';
  if (interactionKind === 'drawer') return '抽屉';
  if (interactionKind === 'confirm') return '确认框';
  return '弹窗';
}

function groupNodes(nodes: readonly ApplicationMapNode[]) {
  const groups = new Map<string, ApplicationMapNode[]>();
  for (const node of nodes) {
    const label = labelForKind(node.kind, node.interactionKind);
    const values = groups.get(label) ?? [];
    values.push(node);
    groups.set(label, values);
  }
  return [...groups.entries()];
}

export function ApplicationMapSidePanel() {
  const snapshot = useApplicationMapEditorSnapshot();
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'outline' | 'library'>('outline');
  const graph = snapshot.graph;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleNodes = useMemo(
    () =>
      (graph?.nodes ?? []).filter(
        (node) =>
          !normalizedQuery ||
          node.title.toLocaleLowerCase().includes(normalizedQuery) ||
          node.spec.summaryMarkdown.toLocaleLowerCase().includes(normalizedQuery),
      ),
    [graph?.nodes, normalizedQuery],
  );
  const groupedNodes = useMemo(() => groupNodes(visibleNodes), [visibleNodes]);
  const visibleUnlinkedResources = useMemo(
    () =>
      (graph?.unlinkedResources ?? []).filter(
        (resource) =>
          !normalizedQuery ||
          resource.name.toLocaleLowerCase().includes(normalizedQuery) ||
          resource.path?.toLocaleLowerCase().includes(normalizedQuery) ||
          resource.type.toLocaleLowerCase().includes(normalizedQuery),
      ),
    [graph?.unlinkedResources, normalizedQuery],
  );

  if (!snapshot.applicationId) {
    return <div className="application-map-empty-panel">请先打开一个应用。</div>;
  }

  return (
    <section className="application-map-side-panel">
      <div className="application-map-side-panel__heading">
        <div>
          <strong>应用网站地图</strong>
          <span>{snapshot.statusText}</span>
        </div>
        <button
          type="button"
          title="扫描现有应用"
          disabled={snapshot.scanning || !snapshot.controller}
          onClick={() => void snapshot.controller?.scan()}
        >
          <RefreshCw size={15} className={snapshot.scanning ? 'is-spinning' : undefined} />
        </button>
      </div>

      <div className="application-map-side-panel__tabs" role="tablist">
        <button
          type="button"
          className={activeTab === 'outline' ? 'is-active' : undefined}
          onClick={() => setActiveTab('outline')}
        >
          节点大纲
          <span>{graph?.nodes.length ?? 0}</span>
        </button>
        <button
          type="button"
          className={activeTab === 'library' ? 'is-active' : undefined}
          onClick={() => setActiveTab('library')}
        >
          节点库
        </button>
      </div>

      {activeTab === 'outline' ? (
        <>
          <label className="application-map-side-panel__search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索节点与说明"
            />
          </label>
          <div className="application-map-outline">
            {groupedNodes.map(([label, nodes]) => (
              <section key={label} className="application-map-outline__group">
                <div className="application-map-outline__group-title">
                  <span>{label}</span>
                  <span>{nodes.length}</span>
                </div>
                {nodes.map((node) => (
                  <button
                    type="button"
                    key={node.id}
                    className={node.id === snapshot.selectedNodeId ? 'is-active' : undefined}
                    onClick={() => {
                      snapshot.controller?.selectNode(node.id);
                      snapshot.controller?.focusNode(node.id);
                    }}
                  >
                    <span
                      className={`application-map-outline__icon application-map-tone--${
                        node.kind === 'interaction' ? node.interactionKind : node.kind
                      }`}
                    >
                      <NodeIcon node={node} />
                    </span>
                    <span className="application-map-outline__label">
                      <span>{node.title}</span>
                      <small>{node.binding?.path ?? node.binding?.refId ?? '规划节点'}</small>
                    </span>
                    <i
                      className={`application-map-sync-dot application-map-sync-dot--${node.syncStatus}`}
                    />
                  </button>
                ))}
              </section>
            ))}
            {visibleUnlinkedResources.length > 0 ? (
              <section className="application-map-outline__group application-map-outline__unlinked">
                <div className="application-map-outline__group-title">
                  <span>未挂接资源</span>
                  <span>{visibleUnlinkedResources.length}</span>
                </div>
                {visibleUnlinkedResources.map((resource) => (
                  <div key={resource.id} className="application-map-outline__resource">
                    <span className="application-map-outline__icon">
                      <Unlink size={14} />
                    </span>
                    <span className="application-map-outline__label">
                      <span>{resource.name}</span>
                      <small>{resource.path ?? resource.type}</small>
                    </span>
                    <small>{resource.type}</small>
                  </div>
                ))}
              </section>
            ) : null}
            {visibleNodes.length === 0 && visibleUnlinkedResources.length === 0 ? (
              <div className="application-map-side-panel__empty">没有匹配的节点</div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="application-map-library">
          <p>拖到画布，或点击添加到当前选中节点之后。</p>
          {APPLICATION_MAP_PALETTE.map((item) => {
            const tone = item.kind === 'interaction' ? item.interactionKind : item.kind;
            return (
              <button
                type="button"
                key={`${item.kind}:${item.interactionKind ?? ''}`}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'copy';
                  event.dataTransfer.setData(APPLICATION_MAP_DRAG_MIME, JSON.stringify(item));
                }}
                onClick={() =>
                  snapshot.controller?.addNode(
                    item.kind,
                    undefined,
                    snapshot.selectedNodeId,
                    item.interactionKind,
                  )
                }
              >
                <span className={`application-map-library__icon application-map-tone--${tone}`}>
                  {item.kind === 'entry' ? <ChevronsRight size={16} /> : null}
                  {item.kind === 'menu' ? <Menu size={16} /> : null}
                  {item.kind === 'page' ? <FileText size={16} /> : null}
                  {item.kind === 'module' ? <LayoutPanelTop size={16} /> : null}
                  {item.kind === 'api' ? <PlugZap size={16} /> : null}
                  {item.kind === 'interaction' && item.interactionKind === 'modal' ? (
                    <Boxes size={16} />
                  ) : null}
                  {item.interactionKind === 'drawer' ? <PanelRightOpen size={16} /> : null}
                  {item.interactionKind === 'confirm' ? <MessageSquareWarning size={16} /> : null}
                </span>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <footer className="application-map-side-panel__footer">
        {(graph?.diagnostics.length ?? 0) > 0 ? (
          <span title="扫描和地图诊断">
            <AlertTriangle size={13} /> {graph?.diagnostics.length} 条诊断
          </span>
        ) : (
          <span>地图结构正常</span>
        )}
        <button type="button" onClick={() => void snapshot.controller?.askAi('application')}>
          <Sparkles size={13} /> AI 规划
        </button>
      </footer>
    </section>
  );
}
