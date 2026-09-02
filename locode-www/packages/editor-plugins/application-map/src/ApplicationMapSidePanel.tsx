import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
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
import type {
  ApplicationMapNode,
  ApplicationMapNodeKind,
  ApplicationMapUnlinkedResource,
} from '@shenbi/application-map';
import { APPLICATION_MAP_DRAG_MIME, APPLICATION_MAP_PALETTE } from './constants';
import { useApplicationMapEditorSelector, type ApplicationMapEditorSnapshot } from './store';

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

type OutlineRow =
  | { type: 'group'; key: string; label: string; count: number; unlinked?: boolean }
  | { type: 'node'; key: string; node: ApplicationMapNode }
  | { type: 'resource'; key: string; resource: ApplicationMapUnlinkedResource };

const EMPTY_UNLINKED_RESOURCES: readonly ApplicationMapUnlinkedResource[] = [];
const nodeSearchTextCache = new WeakMap<ApplicationMapNode, string>();

function getNodeSearchText(node: ApplicationMapNode): string {
  const cached = nodeSearchTextCache.get(node);
  if (cached) return cached;
  const text = `${node.title}\n${node.spec.summaryMarkdown}`.toLocaleLowerCase();
  nodeSearchTextCache.set(node, text);
  return text;
}

interface OutlineVirtualRowProps {
  index: number;
  measureElement: (element: Element | null) => void;
  onActivateNode: (nodeId: string) => void;
  row: OutlineRow;
  selected: boolean;
  start: number;
}

const OutlineVirtualRow = React.memo(function OutlineVirtualRow({
  index,
  measureElement,
  onActivateNode,
  row,
  selected,
  start,
}: OutlineVirtualRowProps) {
  return (
    <div
      ref={measureElement}
      data-index={index}
      className={`application-map-outline__row application-map-outline__row--${row.type}`}
      style={{ transform: `translateY(${start}px)` }}
    >
      {row.type === 'group' ? (
        <div
          className={`application-map-outline__group-title${
            row.unlinked ? ' application-map-outline__unlinked' : ''
          }`}
        >
          <span>{row.label}</span>
          <span>{row.count}</span>
        </div>
      ) : row.type === 'node' ? (
        <button
          type="button"
          className={selected ? 'is-active' : undefined}
          onClick={() => onActivateNode(row.node.id)}
        >
          <span
            className={`application-map-outline__icon application-map-tone--${
              row.node.kind === 'interaction' ? row.node.interactionKind : row.node.kind
            }`}
          >
            <NodeIcon node={row.node} />
          </span>
          <span className="application-map-outline__label">
            <span>{row.node.title}</span>
            <small>{row.node.binding?.path ?? row.node.binding?.refId ?? '规划节点'}</small>
          </span>
          <i
            className={`application-map-sync-dot application-map-sync-dot--${row.node.syncStatus}`}
          />
        </button>
      ) : (
        <div className="application-map-outline__resource application-map-outline__unlinked">
          <span className="application-map-outline__icon">
            <Unlink size={14} />
          </span>
          <span className="application-map-outline__label">
            <span>{row.resource.name}</span>
            <small>{row.resource.path ?? row.resource.type}</small>
          </span>
          <small>{row.resource.type}</small>
        </div>
      )}
    </div>
  );
});

function selectSidePanelSnapshot(snapshot: ApplicationMapEditorSnapshot) {
  return {
    applicationId: snapshot.applicationId,
    runtime: snapshot.outlineRuntime ?? snapshot.runtime,
    graph: snapshot.runtime ? undefined : snapshot.graph,
    selectedNodeId: snapshot.selectedNodeId,
    scanning: snapshot.scanning,
    statusText: snapshot.statusText,
    controller: snapshot.controller,
  };
}

function equalSidePanelSnapshot(
  left: ReturnType<typeof selectSidePanelSnapshot>,
  right: ReturnType<typeof selectSidePanelSnapshot>,
): boolean {
  return (
    left.applicationId === right.applicationId &&
    left.runtime === right.runtime &&
    left.graph === right.graph &&
    left.selectedNodeId === right.selectedNodeId &&
    left.scanning === right.scanning &&
    left.statusText === right.statusText &&
    left.controller === right.controller
  );
}

export function ApplicationMapSidePanel() {
  const snapshot = useApplicationMapEditorSelector(selectSidePanelSnapshot, equalSidePanelSnapshot);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'outline' | 'library'>('outline');
  const outlineRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef(snapshot.controller);
  controllerRef.current = snapshot.controller;
  const activateOutlineNode = React.useCallback((nodeId: string) => {
    controllerRef.current?.selectNode(nodeId);
    controllerRef.current?.focusNode(nodeId);
  }, []);
  const runtime = snapshot.runtime;
  const graph = snapshot.graph;
  const nodes = useMemo(
    () =>
      runtime
        ? runtime.nodeOrder.flatMap((nodeId) => {
            const node = runtime.nodesById.get(nodeId);
            return node ? [node] : [];
          })
        : (graph?.nodes ?? []),
    [graph?.nodes, runtime?.nodeOrder, runtime?.nodesById],
  );
  const unlinkedResources =
    runtime?.graphMeta.unlinkedResources ?? graph?.unlinkedResources ?? EMPTY_UNLINKED_RESOURCES;
  const diagnosticCount = runtime?.graphMeta.diagnostics.length ?? graph?.diagnostics.length ?? 0;
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 150);
    return () => window.clearTimeout(timer);
  }, [query]);
  const normalizedQuery = debouncedQuery.trim().toLocaleLowerCase();
  const visibleNodes = useMemo(
    () =>
      nodes.filter((node) => !normalizedQuery || getNodeSearchText(node).includes(normalizedQuery)),
    [nodes, normalizedQuery],
  );
  const groupedNodes = useMemo(() => groupNodes(visibleNodes), [visibleNodes]);
  const visibleUnlinkedResources = useMemo(
    () =>
      unlinkedResources.filter(
        (resource) =>
          !normalizedQuery ||
          resource.name.toLocaleLowerCase().includes(normalizedQuery) ||
          resource.path?.toLocaleLowerCase().includes(normalizedQuery) ||
          resource.type.toLocaleLowerCase().includes(normalizedQuery),
      ),
    [normalizedQuery, unlinkedResources],
  );
  const outlineRows = useMemo<OutlineRow[]>(() => {
    const rows: OutlineRow[] = [];
    for (const [label, nodes] of groupedNodes) {
      rows.push({ type: 'group', key: `group:${label}`, label, count: nodes.length });
      for (const node of nodes) rows.push({ type: 'node', key: `node:${node.id}`, node });
    }
    if (visibleUnlinkedResources.length > 0) {
      rows.push({
        type: 'group',
        key: 'group:unlinked',
        label: '未挂接资源',
        count: visibleUnlinkedResources.length,
        unlinked: true,
      });
      for (const resource of visibleUnlinkedResources) {
        rows.push({ type: 'resource', key: `resource:${resource.id}`, resource });
      }
    }
    return rows;
  }, [groupedNodes, visibleUnlinkedResources]);
  const outlineVirtualizer = useVirtualizer({
    count: outlineRows.length,
    getScrollElement: () => outlineRef.current,
    estimateSize: (index) => (outlineRows[index]?.type === 'group' ? 29 : 46),
    getItemKey: (index) => outlineRows[index]?.key ?? index,
    initialRect: { width: 280, height: 600 },
    overscan: 12,
  });
  const fallbackVirtualRows = useMemo(() => {
    if (outlineRows.length > 100) return { items: [], totalSize: 0 };
    let start = 0;
    const items = outlineRows.map((row, index) => {
      const size = row.type === 'group' ? 29 : 46;
      const virtualRow = { index, key: row.key, start, size };
      start += size;
      return virtualRow;
    });
    return { items, totalSize: start };
  }, [outlineRows]);
  const measuredVirtualRows = outlineVirtualizer.getVirtualItems();
  const renderedVirtualRows =
    measuredVirtualRows.length > 0 ? measuredVirtualRows : fallbackVirtualRows.items;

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
          <span>{runtime?.nodeOrder.length ?? graph?.nodes.length ?? 0}</span>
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
          <div ref={outlineRef} className="application-map-outline">
            <div
              className="application-map-outline__virtual-space"
              style={{ height: outlineVirtualizer.getTotalSize() || fallbackVirtualRows.totalSize }}
            >
              {renderedVirtualRows.map((virtualRow) => {
                const row = outlineRows[virtualRow.index];
                if (!row) return null;
                return (
                  <OutlineVirtualRow
                    key={row.key}
                    index={virtualRow.index}
                    measureElement={outlineVirtualizer.measureElement}
                    onActivateNode={activateOutlineNode}
                    row={row}
                    selected={row.type === 'node' && row.node.id === snapshot.selectedNodeId}
                    start={virtualRow.start}
                  />
                );
              })}
            </div>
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
        {diagnosticCount > 0 ? (
          <span title="扫描和地图诊断">
            <AlertTriangle size={13} /> {diagnosticCount} 条诊断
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
