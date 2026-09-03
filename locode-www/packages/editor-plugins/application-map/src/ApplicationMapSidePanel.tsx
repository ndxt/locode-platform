import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  AlertTriangle,
  AppWindow,
  Boxes,
  ChevronsRight,
  FileText,
  Menu,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Unlink,
} from 'lucide-react';
import type {
  ApplicationMapFeaturePoint,
  ApplicationMapMenuItem,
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
  if (node.kind === 'surface' && node.surfaceKind === 'drawer')
    return <PanelRightOpen size={size} />;
  if (node.kind === 'surface' && node.surfaceKind === 'modal') return <Boxes size={size} />;
  return <FileText size={size} />;
}

function labelForKind(kind: ApplicationMapNodeKind, surfaceKind?: string): string {
  if (kind === 'application') return '应用';
  if (kind === 'entry') return '入口';
  if (kind === 'menu') return '菜单';
  if (surfaceKind === 'drawer') return '抽屉';
  if (surfaceKind === 'modal') return '弹窗';
  return '页面';
}

function groupNodes(nodes: readonly ApplicationMapNode[]) {
  const groups = new Map<string, ApplicationMapNode[]>();
  for (const node of nodes) {
    const label = labelForKind(node.kind, node.kind === 'surface' ? node.surfaceKind : undefined);
    const values = groups.get(label) ?? [];
    values.push(node);
    groups.set(label, values);
  }
  return [...groups.entries()];
}

type OutlineRow =
  | { type: 'group'; key: string; label: string; count: number; unlinked?: boolean }
  | { type: 'node'; key: string; node: ApplicationMapNode }
  | { type: 'feature'; key: string; surfaceId: string; feature: ApplicationMapFeaturePoint }
  | { type: 'menu-item'; key: string; menuId: string; item: ApplicationMapMenuItem; depth: number }
  | { type: 'resource'; key: string; resource: ApplicationMapUnlinkedResource };

const EMPTY_RESOURCES: readonly ApplicationMapUnlinkedResource[] = [];
const searchTextCache = new WeakMap<ApplicationMapNode, string>();

function getNodeSearchText(node: ApplicationMapNode): string {
  const cached = searchTextCache.get(node);
  if (cached) return cached;
  const result = `${node.title}\n${node.descriptionMarkdown}\n${
    node.kind === 'surface'
      ? node.features
          .map((feature) => `${feature.title}\n${feature.descriptionMarkdown}`)
          .join('\n')
      : node.kind === 'menu'
        ? node.items.map((item) => `${item.title}\n${item.descriptionMarkdown}`).join('\n')
        : ''
  }`.toLocaleLowerCase();
  searchTextCache.set(node, result);
  return result;
}

interface OutlineVirtualRowProps {
  index: number;
  measureElement: (element: Element | null) => void;
  onActivateNode: (nodeId: string) => void;
  onActivateFeature: (surfaceId: string, featureId: string) => void;
  onActivateMenuItem: (menuId: string, menuItemId: string) => void;
  row: OutlineRow;
  selectedNodeId?: string | undefined;
  selectedFeatureId?: string | undefined;
  selectedMenuItemId?: string | undefined;
  start: number;
}

const OutlineVirtualRow = React.memo(function OutlineVirtualRow({
  index,
  measureElement,
  onActivateNode,
  onActivateFeature,
  onActivateMenuItem,
  row,
  selectedNodeId,
  selectedFeatureId,
  selectedMenuItemId,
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
          className={`application-map-outline__group-title${row.unlinked ? ' application-map-outline__unlinked' : ''}`}
        >
          <span>{row.label}</span>
          <span>{row.count}</span>
        </div>
      ) : row.type === 'node' ? (
        <button
          type="button"
          className={row.node.id === selectedNodeId ? 'is-active' : undefined}
          onClick={() => onActivateNode(row.node.id)}
        >
          <span
            className={`application-map-outline__icon application-map-tone--${row.node.kind === 'surface' ? row.node.surfaceKind : row.node.kind}`}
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
      ) : row.type === 'feature' ? (
        <button
          type="button"
          className={`application-map-outline__feature${row.feature.id === selectedFeatureId ? ' is-active' : ''}`}
          onClick={() => onActivateFeature(row.surfaceId, row.feature.id)}
        >
          <span className="application-map-outline__feature-mark">•</span>
          <span className="application-map-outline__label">
            <span>{row.feature.title}</span>
            <small>功能点</small>
          </span>
          <i
            className={`application-map-sync-dot application-map-sync-dot--${row.feature.syncStatus}`}
          />
        </button>
      ) : row.type === 'menu-item' ? (
        <button
          type="button"
          className={`application-map-outline__feature${row.item.id === selectedMenuItemId ? ' is-active' : ''}`}
          style={{ paddingLeft: 20 + row.depth * 12 }}
          onClick={() => onActivateMenuItem(row.menuId, row.item.id)}
        >
          <span className="application-map-outline__feature-mark">{row.depth > 0 ? '└' : '•'}</span>
          <span className="application-map-outline__label">
            <span>{row.item.title}</span>
            <small>菜单项</small>
          </span>
          <i
            className={`application-map-sync-dot application-map-sync-dot--${row.item.syncStatus}`}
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

function selectSnapshot(snapshot: ApplicationMapEditorSnapshot) {
  return {
    applicationId: snapshot.applicationId,
    runtime: snapshot.outlineRuntime ?? snapshot.runtime,
    graph: snapshot.runtime ? undefined : snapshot.graph,
    selectedNodeId: snapshot.selectedNodeId,
    selectedFeatureId: snapshot.selectedFeatureId,
    selectedMenuItemId: snapshot.selectedMenuItemId,
    scanning: snapshot.scanning,
    statusText: snapshot.statusText,
    controller: snapshot.controller,
  };
}

function equalSnapshot(
  left: ReturnType<typeof selectSnapshot>,
  right: ReturnType<typeof selectSnapshot>,
): boolean {
  return (
    left.applicationId === right.applicationId &&
    left.runtime === right.runtime &&
    left.graph === right.graph &&
    left.selectedNodeId === right.selectedNodeId &&
    left.selectedFeatureId === right.selectedFeatureId &&
    left.selectedMenuItemId === right.selectedMenuItemId &&
    left.scanning === right.scanning &&
    left.statusText === right.statusText &&
    left.controller === right.controller
  );
}

export function ApplicationMapSidePanel() {
  const snapshot = useApplicationMapEditorSelector(selectSnapshot, equalSnapshot);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'outline' | 'library'>('outline');
  const outlineRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef(snapshot.controller);
  controllerRef.current = snapshot.controller;
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 150);
    return () => window.clearTimeout(timer);
  }, [query]);

  const runtime = snapshot.runtime;
  const graph = snapshot.graph;
  const nodes = useMemo(
    () =>
      runtime
        ? runtime.nodeOrder.flatMap((id) => runtime.nodesById.get(id) ?? [])
        : (graph?.nodes ?? []),
    [graph?.nodes, runtime?.nodeOrder, runtime?.nodesById],
  );
  const resources =
    runtime?.graphMeta.unlinkedResources ?? graph?.unlinkedResources ?? EMPTY_RESOURCES;
  const diagnosticCount = runtime?.graphMeta.diagnostics.length ?? graph?.diagnostics.length ?? 0;
  const normalizedQuery = debouncedQuery.trim().toLocaleLowerCase();
  const visibleNodes = useMemo(
    () =>
      nodes.filter((node) => !normalizedQuery || getNodeSearchText(node).includes(normalizedQuery)),
    [nodes, normalizedQuery],
  );
  const visibleResources = useMemo(
    () =>
      resources.filter(
        (resource) =>
          !normalizedQuery ||
          `${resource.name}\n${resource.path ?? ''}\n${resource.type}`
            .toLocaleLowerCase()
            .includes(normalizedQuery),
      ),
    [normalizedQuery, resources],
  );
  const groupedNodes = useMemo(() => groupNodes(visibleNodes), [visibleNodes]);
  const rows = useMemo<OutlineRow[]>(() => {
    const result: OutlineRow[] = [];
    for (const [label, values] of groupedNodes) {
      result.push({ type: 'group', key: `group:${label}`, label, count: values.length });
      for (const node of values) {
        result.push({ type: 'node', key: `node:${node.id}`, node });
        if (node.kind === 'surface') {
          for (const feature of node.features)
            result.push({
              type: 'feature',
              key: `feature:${feature.id}`,
              surfaceId: node.id,
              feature,
            });
        } else if (node.kind === 'menu') {
          const byId = new Map(node.items.map((item) => [item.id, item]));
          for (const item of node.items) {
            let depth = 0;
            let parentId = item.parentItemId;
            const visited = new Set([item.id]);
            while (parentId && !visited.has(parentId) && depth < 8) {
              visited.add(parentId);
              depth += 1;
              parentId = byId.get(parentId)?.parentItemId;
            }
            result.push({
              type: 'menu-item',
              key: `menu-item:${item.id}`,
              menuId: node.id,
              item,
              depth,
            });
          }
        }
      }
    }
    if (visibleResources.length > 0) {
      result.push({
        type: 'group',
        key: 'group:unlinked',
        label: '未挂接资源',
        count: visibleResources.length,
        unlinked: true,
      });
      for (const resource of visibleResources)
        result.push({ type: 'resource', key: `resource:${resource.id}`, resource });
    }
    return result;
  }, [groupedNodes, visibleResources]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => outlineRef.current,
    estimateSize: (index) =>
      rows[index]?.type === 'group'
        ? 29
        : rows[index]?.type === 'feature' || rows[index]?.type === 'menu-item'
          ? 36
          : 46,
    getItemKey: (index) => rows[index]?.key ?? index,
    initialRect: { width: 280, height: 600 },
    overscan: 12,
  });
  const measured = virtualizer.getVirtualItems();
  const fallback = useMemo(() => {
    if (rows.length > 100)
      return { items: [] as Array<{ index: number; key: string; start: number }>, total: 0 };
    let start = 0;
    const items = rows.map((row, index) => {
      const value = { index, key: row.key, start };
      start +=
        row.type === 'group' ? 29 : row.type === 'feature' || row.type === 'menu-item' ? 36 : 46;
      return value;
    });
    return { items, total: start };
  }, [rows]);
  const rendered = measured.length > 0 ? measured : fallback.items;
  const selectedSurface = nodes.find(
    (node) => node.id === snapshot.selectedNodeId && node.kind === 'surface',
  );
  const selectedMenu = nodes.find(
    (node) => node.id === snapshot.selectedNodeId && node.kind === 'menu',
  );
  const totalCount =
    nodes.length +
    nodes.reduce(
      (count, node) =>
        count +
        (node.kind === 'surface'
          ? node.features.length
          : node.kind === 'menu'
            ? node.items.length
            : 0),
      0,
    );

  if (!snapshot.applicationId)
    return <div className="application-map-empty-panel">请先打开一个应用。</div>;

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
          节点大纲<span>{totalCount}</span>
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
              placeholder="搜索界面、菜单项、功能点与说明"
            />
          </label>
          <div ref={outlineRef} className="application-map-outline">
            <div
              className="application-map-outline__virtual-space"
              style={{ height: virtualizer.getTotalSize() || fallback.total }}
            >
              {rendered.map((virtualRow) => {
                const row = rows[virtualRow.index];
                if (!row) return null;
                return (
                  <OutlineVirtualRow
                    key={row.key}
                    index={virtualRow.index}
                    measureElement={virtualizer.measureElement}
                    onActivateNode={(id) => {
                      controllerRef.current?.selectNode(id);
                      controllerRef.current?.focusNode(id);
                    }}
                    onActivateFeature={(surfaceId, featureId) => {
                      controllerRef.current?.selectFeature(surfaceId, featureId);
                      controllerRef.current?.focusNode(surfaceId);
                    }}
                    onActivateMenuItem={(menuId, menuItemId) => {
                      controllerRef.current?.selectMenuItem(menuId, menuItemId);
                      controllerRef.current?.focusNode(menuId);
                    }}
                    row={row}
                    selectedNodeId={snapshot.selectedNodeId}
                    selectedFeatureId={snapshot.selectedFeatureId}
                    selectedMenuItemId={snapshot.selectedMenuItemId}
                    start={virtualRow.start}
                  />
                );
              })}
            </div>
            {visibleNodes.length === 0 && visibleResources.length === 0 ? (
              <div className="application-map-side-panel__empty">
                没有匹配的节点、菜单项或功能点
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="application-map-library">
          <p>拖到画布，或点击添加到当前选中节点之后。</p>
          {APPLICATION_MAP_PALETTE.map((item) => {
            const tone = item.kind === 'surface' ? item.surfaceKind : item.kind;
            return (
              <button
                type="button"
                key={`${item.kind}:${item.surfaceKind ?? ''}:${item.pageType ?? ''}`}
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
                    item.surfaceKind,
                    item.pageType,
                  )
                }
              >
                <span className={`application-map-library__icon application-map-tone--${tone}`}>
                  {item.kind === 'entry' ? <ChevronsRight size={16} /> : null}
                  {item.kind === 'menu' ? <Menu size={16} /> : null}
                  {item.kind === 'surface' && item.surfaceKind === 'page' ? (
                    <FileText size={16} />
                  ) : null}
                </span>
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </button>
            );
          })}
          {selectedSurface ? (
            <button
              type="button"
              onClick={() => snapshot.controller?.addFeature(selectedSurface.id)}
            >
              <span className="application-map-library__icon application-map-tone--surface">
                <Plus size={16} />
              </span>
              <span>
                <strong>功能点</strong>
                <small>给当前界面添加一个业务动作</small>
              </span>
            </button>
          ) : null}
          {selectedMenu ? (
            <button type="button" onClick={() => snapshot.controller?.addMenuItem(selectedMenu.id)}>
              <span className="application-map-library__icon application-map-tone--menu">
                <Plus size={16} />
              </span>
              <span>
                <strong>菜单项</strong>
                <small>给当前菜单树添加一个根菜单项</small>
              </span>
            </button>
          ) : null}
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
