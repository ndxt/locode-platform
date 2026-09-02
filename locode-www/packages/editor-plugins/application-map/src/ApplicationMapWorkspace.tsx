import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRightLeft,
  Bot,
  Braces,
  CheckCircle2,
  Copy,
  Download,
  Focus,
  GitCompareArrows,
  LayoutDashboard,
  LoaderCircle,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  ScanSearch,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  cloneApplicationMapValue,
  createEmptyApplicationMapNodeSpec,
  fingerprintApplicationMapValue,
  mergeObservedApplicationMap,
  type ApplicationMapGraph,
  type ApplicationMapInteractionKind,
  type ApplicationMapNode as ApplicationMapNodeContract,
  type ApplicationMapNodeKind,
  type ApplicationMapRelation,
  type ApplicationMapState,
} from '@shenbi/application-map';
import {
  getPluginBackendAccess,
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type CanvasRendererHostRuntime,
  type PluginContext,
  type WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';
import {
  CanvasToolRail,
  CanvasZoomHud,
  exportElementAsPng,
  type CanvasToolMode,
} from '@shenbi/editor-ui';
import {
  ApplicationMapNode as ApplicationMapFlowNodeComponent,
  type ApplicationMapFlowNodeData,
} from './ApplicationMapNode';
import {
  confirmApplicationMapBaseline,
  isApplicationMapRevisionConflict,
  loadApplicationMap,
  saveApplicationMapDraft,
} from './backend';
import {
  APPLICATION_MAP_DRAG_MIME,
  APPLICATION_MAP_INSPECTOR_ID,
  APPLICATION_MAP_PALETTE,
  type ApplicationMapPaletteItem,
} from './constants';
import { layoutApplicationMapGraph } from './layout';
import { scanApplicationMap } from './scanner';
import {
  clearApplicationMapEditorSnapshot,
  setApplicationMapEditorSnapshot,
  type ApplicationMapEditorController,
} from './store';

type MapFlowNode = Node<ApplicationMapFlowNodeData, 'applicationMap'>;
type MapFlowEdge = Edge<Record<string, unknown>>;

const nodeTypes = { applicationMap: ApplicationMapFlowNodeComponent };
const MAX_HISTORY = 100;

const RELATION_LABELS: Record<ApplicationMapRelation, string> = {
  contains: '包含',
  routes: '路由',
  opens: '打开',
  embeds: '嵌入',
  navigates: '跳转',
  calls: '调用',
  custom: '关联',
};

const NODE_TITLES: Record<ApplicationMapNodeKind, string> = {
  application: '新应用',
  entry: '新入口',
  menu: '新菜单',
  page: '新页面',
  module: '新页面模块',
  interaction: '新弹窗',
  api: '新接口',
};

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function relationFor(
  source: ApplicationMapNodeContract | undefined,
  target: ApplicationMapNodeContract,
): ApplicationMapRelation {
  if (target.kind === 'api') return 'calls';
  if (target.kind === 'interaction') return 'opens';
  if (source?.kind === 'menu' && target.kind === 'page') return 'routes';
  if (source?.kind === 'page' && target.kind === 'page') return 'navigates';
  if (target.kind === 'page' && source?.kind === 'module') return 'embeds';
  return 'contains';
}

function titleFor(
  kind: ApplicationMapNodeKind,
  interactionKind?: ApplicationMapInteractionKind,
): string {
  if (kind !== 'interaction') return NODE_TITLES[kind];
  if (interactionKind === 'drawer') return '新抽屉';
  if (interactionKind === 'confirm') return '新确认框';
  return '新弹窗';
}

function downloadJson(value: unknown, fileName: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

function isTextInput(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

function apiCounts(graph: ApplicationMapGraph): Map<string, number> {
  const apiIds = new Set(graph.nodes.filter((node) => node.kind === 'api').map((node) => node.id));
  const counts = new Map<string, number>();
  for (const edge of graph.edges) {
    if (edge.relation === 'calls' && apiIds.has(edge.target)) {
      counts.set(edge.source, (counts.get(edge.source) ?? 0) + 1);
    }
  }
  return counts;
}

function toFlowNodes(graph: ApplicationMapGraph, selectedNodeId?: string): MapFlowNode[] {
  const counts = apiCounts(graph);
  return graph.nodes
    .filter((node) => graph.showApiNodes || node.kind !== 'api')
    .map((node) => ({
      id: node.id,
      type: 'applicationMap',
      position: node.position,
      selected: node.id === selectedNodeId,
      data: {
        mapNode: node,
        apiCount: counts.get(node.id) ?? 0,
        selected: node.id === selectedNodeId,
      },
    }));
}

function toFlowEdges(graph: ApplicationMapGraph): MapFlowEdge[] {
  const visibleIds = new Set(
    graph.nodes.filter((node) => graph.showApiNodes || node.kind !== 'api').map((node) => node.id),
  );
  return graph.edges
    .filter((edge) => visibleIds.has(edge.source) && visibleIds.has(edge.target))
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.label || RELATION_LABELS[edge.relation],
      type: 'smoothstep',
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 },
      className: `application-map-edge application-map-edge--${edge.relation} application-map-edge--status-${
        edge.syncStatus ?? 'in-sync'
      }`,
      labelStyle: { fontSize: 11, fill: '#64748b', fontWeight: 500 },
      labelBgStyle: { fill: '#f8fafc', fillOpacity: 0.92 },
      labelBgPadding: [5, 3] as [number, number],
    }));
}

function cloneGraph(graph: ApplicationMapGraph): ApplicationMapGraph {
  return cloneApplicationMapValue(graph);
}

interface ApplicationMapWorkspaceProps {
  pluginContext: PluginContext;
  tab: WorkbenchViewRenderContext;
  applicationName?: string | undefined;
}

function ApplicationMapWorkspaceInner({
  pluginContext,
  tab,
  applicationName,
}: ApplicationMapWorkspaceProps) {
  const backend = useMemo(() => getPluginBackendAccess(pluginContext), [pluginContext]);
  const feedback = useMemo(() => getPluginFeedbackAccess(pluginContext), [pluginContext]);
  const commandAccess = useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const applicationId = backend.applicationId;
  const [serverState, setServerState] = useState<ApplicationMapState>();
  const [graph, setGraph] = useState<ApplicationMapGraph>();
  const [selectedNodeId, setSelectedNodeId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [remoteUpdateAvailable, setRemoteUpdateAvailable] = useState(false);
  const [error, setError] = useState<string>();
  const [activeTool, setActiveTool] = useState<CanvasToolMode>('select');
  const [zoom, setZoom] = useState(1);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; nodeId: string }>();
  const graphRef = useRef<ApplicationMapGraph | undefined>(undefined);
  const serverStateRef = useRef<ApplicationMapState | undefined>(undefined);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const mountedRef = useRef(true);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoomMenuRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<ReactFlowInstance<MapFlowNode, MapFlowEdge> | undefined>(undefined);
  const dragStartGraphRef = useRef<ApplicationMapGraph | undefined>(undefined);
  const pastRef = useRef<ApplicationMapGraph[]>([]);
  const futureRef = useRef<ApplicationMapGraph[]>([]);
  const onCanvasRuntimeReady = tab.onCanvasRuntimeReady;
  const requestInspectorTab = tab.requestInspectorTab;

  const replaceGraph = useCallback((next: ApplicationMapGraph) => {
    graphRef.current = next;
    setGraph(next);
  }, []);

  const markDirty = useCallback((next: boolean) => {
    dirtyRef.current = next;
    setDirty(next);
  }, []);

  const bumpHistory = useCallback(() => setHistoryVersion((value) => value + 1), []);

  const pushHistory = useCallback(
    (previous: ApplicationMapGraph) => {
      pastRef.current.push(cloneGraph(previous));
      if (pastRef.current.length > MAX_HISTORY) pastRef.current.shift();
      futureRef.current = [];
      bumpHistory();
    },
    [bumpHistory],
  );

  const commitGraph = useCallback(
    (next: ApplicationMapGraph, options?: { record?: boolean; dirty?: boolean }) => {
      const current = graphRef.current;
      if (
        current &&
        fingerprintApplicationMapValue(current) === fingerprintApplicationMapValue(next)
      ) {
        return;
      }
      if (current && options?.record !== false) pushHistory(current);
      replaceGraph(next);
      if (options?.dirty !== false) markDirty(true);
    },
    [markDirty, pushHistory, replaceGraph],
  );

  const loadServer = useCallback(
    async (reason: 'initial' | 'manual' | 'remote' = 'manual') => {
      if (!applicationId) {
        setLoading(false);
        setError('当前 Shell 没有 applicationId，无法打开应用地图。');
        return;
      }
      setLoading(true);
      setError(undefined);
      try {
        const nextState = await loadApplicationMap(pluginContext, applicationId);
        if (!mountedRef.current) return;
        serverStateRef.current = nextState;
        setServerState(nextState);
        replaceGraph(cloneGraph(nextState.draft));
        pastRef.current = [];
        futureRef.current = [];
        bumpHistory();
        markDirty(false);
        setConflict(false);
        setRemoteUpdateAvailable(false);
        if (reason !== 'initial') feedback.notifications?.success?.('已加载服务器上的最新应用地图');
      } catch (nextError) {
        if (!mountedRef.current) return;
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      } finally {
        if (mountedRef.current) setLoading(false);
      }
    },
    [applicationId, bumpHistory, feedback.notifications, markDirty, pluginContext, replaceGraph],
  );

  useEffect(() => {
    mountedRef.current = true;
    void loadServer('initial');
    return () => {
      mountedRef.current = false;
      clearApplicationMapEditorSnapshot(applicationId);
    };
  }, [applicationId, loadServer]);

  const save = useCallback(async (): Promise<ApplicationMapState | undefined> => {
    const currentGraph = graphRef.current;
    const currentState = serverStateRef.current;
    if (!applicationId || !currentGraph || !currentState || savingRef.current || conflict)
      return undefined;
    const savingGraph = cloneGraph(currentGraph);
    const savingFingerprint = fingerprintApplicationMapValue(savingGraph);
    savingRef.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const nextState = await saveApplicationMapDraft(
        pluginContext,
        applicationId,
        currentState.revision,
        savingGraph,
      );
      if (!mountedRef.current) return nextState;
      serverStateRef.current = nextState;
      setServerState(nextState);
      const latest = graphRef.current;
      if (latest && fingerprintApplicationMapValue(latest) === savingFingerprint) {
        replaceGraph(cloneGraph(nextState.draft));
        markDirty(false);
      }
      setConflict(false);
      return nextState;
    } catch (nextError) {
      if (!mountedRef.current) return undefined;
      if (isApplicationMapRevisionConflict(nextError)) {
        setConflict(true);
        setError('服务器地图已更新，自动保存已暂停。本地草稿不会被覆盖。');
      } else {
        setError(nextError instanceof Error ? nextError.message : String(nextError));
      }
      return undefined;
    } finally {
      savingRef.current = false;
      if (mountedRef.current) setSaving(false);
    }
  }, [applicationId, conflict, markDirty, pluginContext, replaceGraph]);

  useEffect(() => {
    if (!dirty || conflict || saving || loading) return undefined;
    const timer = window.setTimeout(() => void save(), 1000);
    return () => window.clearTimeout(timer);
  }, [conflict, dirty, graph, loading, save, saving]);

  const scan = useCallback(async () => {
    if (!applicationId || !graphRef.current || scanning) return;
    setScanning(true);
    setError(undefined);
    try {
      const scanned = await scanApplicationMap(pluginContext, {
        applicationId,
        applicationName: applicationName ?? graphRef.current.name.replace(/\s*·\s*应用地图$/, ''),
      });
      const current = graphRef.current;
      const next =
        current.nodes.length === 0 ? scanned : mergeObservedApplicationMap(current, scanned);
      commitGraph(next);
      feedback.notifications?.success?.(
        `扫描完成：${next.nodes.length} 个节点，${next.diagnostics.length} 条诊断`,
      );
      requestAnimationFrame(
        () => void flowRef.current?.fitView({ padding: 0.18, duration: 260, maxZoom: 1 }),
      );
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    } finally {
      setScanning(false);
    }
  }, [
    applicationId,
    applicationName,
    commitGraph,
    feedback.notifications,
    pluginContext,
    scanning,
  ]);

  const addNode = useCallback(
    (
      kind: ApplicationMapNodeKind,
      position?: { x: number; y: number },
      parentId?: string,
      interactionKind?: ApplicationMapInteractionKind,
    ) => {
      const current = graphRef.current;
      if (!current) return;
      const parent = current.nodes.find((node) => node.id === parentId);
      const id = createId(kind);
      const newNode: ApplicationMapNodeContract = {
        id,
        kind,
        ...(kind === 'interaction' ? { interactionKind: interactionKind ?? 'modal' } : {}),
        title: titleFor(kind, interactionKind),
        position:
          position ??
          (parent
            ? { x: parent.position.x + 330, y: parent.position.y + 60 }
            : {
                x: 120 + (current.nodes.length % 4) * 50,
                y: 120 + (current.nodes.length % 6) * 80,
              }),
        spec: createEmptyApplicationMapNodeSpec(),
        syncStatus: 'planned',
      };
      const next = cloneGraph(current);
      next.nodes.push(newNode);
      if (parent) {
        const relation = relationFor(parent, newNode);
        next.edges.push({
          id: createId('edge'),
          source: parent.id,
          target: id,
          relation,
          origin: 'manual',
        });
      }
      commitGraph(next);
      setSelectedNodeId(id);
      requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
      setContextMenu(undefined);
    },
    [commitGraph, requestInspectorTab],
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      const current = graphRef.current;
      const node = current?.nodes.find((item) => item.id === nodeId);
      if (!current || !node || node.kind === 'application') return;
      const next = cloneGraph(current);
      if (node.observed && node.binding?.sourceKey) {
        next.ignoredSourceKeys = Array.from(
          new Set([...next.ignoredSourceKeys, node.binding.sourceKey]),
        );
      }
      next.nodes = next.nodes.filter((item) => item.id !== nodeId);
      next.edges = next.edges.filter((edge) => edge.source !== nodeId && edge.target !== nodeId);
      next.diagnostics = next.diagnostics.filter((item) => item.nodeId !== nodeId);
      commitGraph(next);
      if (selectedNodeId === nodeId) setSelectedNodeId(undefined);
    },
    [commitGraph, selectedNodeId],
  );

  const acceptObservedNode = useCallback(
    (nodeId: string) => {
      const current = graphRef.current;
      const node = current?.nodes.find((item) => item.id === nodeId);
      if (!current || !node?.observed || !['unreviewed', 'drift'].includes(node.syncStatus)) {
        return;
      }
      const next = cloneGraph(current);
      next.nodes = next.nodes.map((item) =>
        item.id === nodeId ? { ...item, syncStatus: 'in-sync' as const } : item,
      );
      next.edges = next.edges.map((edge) =>
        edge.origin === 'scan' &&
        (edge.source === nodeId || edge.target === nodeId) &&
        ['unreviewed', 'drift'].includes(edge.syncStatus ?? '')
          ? { ...edge, syncStatus: 'in-sync' as const }
          : edge,
      );
      commitGraph(next);
    },
    [commitGraph],
  );

  const duplicateNode = useCallback(
    (nodeId: string) => {
      const current = graphRef.current;
      const source = current?.nodes.find((item) => item.id === nodeId);
      if (!current || !source) return;
      const id = createId(source.kind);
      const copy = cloneApplicationMapValue(source);
      copy.id = id;
      copy.title = `${copy.title} 副本`;
      copy.position = { x: copy.position.x + 36, y: copy.position.y + 132 };
      delete copy.binding;
      delete copy.observed;
      copy.syncStatus = 'planned';
      const next = cloneGraph(current);
      next.nodes.push(copy);
      commitGraph(next);
      setSelectedNodeId(id);
    },
    [commitGraph],
  );

  const updateNode = useCallback(
    (nodeId: string, updater: (node: ApplicationMapNodeContract) => ApplicationMapNodeContract) => {
      const current = graphRef.current;
      if (!current) return;
      const next = cloneGraph(current);
      let changed = false;
      next.nodes = next.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        changed = true;
        return updater(node);
      });
      if (changed) commitGraph(next);
    },
    [commitGraph],
  );

  const selectNode = useCallback(
    (nodeId?: string) => {
      setSelectedNodeId(nodeId);
      if (nodeId) requestInspectorTab?.(APPLICATION_MAP_INSPECTOR_ID);
    },
    [requestInspectorTab],
  );

  const focusNode = useCallback((nodeId: string) => {
    const node = graphRef.current?.nodes.find((item) => item.id === nodeId);
    if (!node) return;
    void flowRef.current?.fitView({
      nodes: [{ id: nodeId }],
      padding: 0.8,
      duration: 260,
      maxZoom: 1.2,
    });
  }, []);

  const undo = useCallback(() => {
    const current = graphRef.current;
    const previous = pastRef.current.pop();
    if (!current || !previous) return;
    futureRef.current.push(cloneGraph(current));
    replaceGraph(previous);
    markDirty(true);
    bumpHistory();
  }, [bumpHistory, markDirty, replaceGraph]);

  const redo = useCallback(() => {
    const current = graphRef.current;
    const next = futureRef.current.pop();
    if (!current || !next) return;
    pastRef.current.push(cloneGraph(current));
    replaceGraph(next);
    markDirty(true);
    bumpHistory();
  }, [bumpHistory, markDirty, replaceGraph]);

  const autoLayout = useCallback(
    (direction?: 'horizontal' | 'vertical') => {
      const current = graphRef.current;
      if (!current) return;
      const next = layoutApplicationMapGraph(current, direction ?? current.layoutDirection);
      commitGraph(next);
      requestAnimationFrame(
        () => void flowRef.current?.fitView({ padding: 0.18, duration: 260, maxZoom: 1 }),
      );
    },
    [commitGraph],
  );

  const setShowApiNodes = useCallback(
    (show: boolean) => {
      const current = graphRef.current;
      if (!current || current.showApiNodes === show) return;
      const next = cloneGraph(current);
      next.showApiNodes = show;
      commitGraph(next);
    },
    [commitGraph],
  );

  const exportDraft = useCallback(() => {
    if (!graphRef.current || !applicationId) return;
    downloadJson(graphRef.current, `${applicationId}-application-map.local.json`);
  }, [applicationId]);

  const confirmBaseline = useCallback(async () => {
    if (!applicationId || conflict) return;
    const accepted = await feedback.dialogs?.confirm?.(
      '确认当前草稿为新的应用地图基线？生成页面、菜单和接口时会以它作为软约束。',
    );
    if (accepted === false) return;
    const savedState = dirtyRef.current ? await save() : serverStateRef.current;
    if (!savedState) return;
    setSaving(true);
    try {
      const nextState = await confirmApplicationMapBaseline(
        pluginContext,
        applicationId,
        savedState.revision,
      );
      serverStateRef.current = nextState;
      setServerState(nextState);
      replaceGraph(cloneGraph(nextState.draft));
      markDirty(false);
      feedback.notifications?.success?.(`已确认基线 v${nextState.baseline?.version ?? 1}`);
    } catch (nextError) {
      if (isApplicationMapRevisionConflict(nextError)) setConflict(true);
      setError(nextError instanceof Error ? nextError.message : String(nextError));
    } finally {
      setSaving(false);
    }
  }, [
    applicationId,
    conflict,
    feedback.dialogs,
    feedback.notifications,
    markDirty,
    pluginContext,
    replaceGraph,
    save,
  ]);

  const restoreBaseline = useCallback(() => {
    const baseline = serverStateRef.current?.baseline;
    if (!baseline) return;
    commitGraph(cloneGraph(baseline.graph));
    feedback.notifications?.info?.(`已将基线 v${baseline.version} 恢复到本地草稿，保存后生效`);
  }, [commitGraph, feedback.notifications]);

  const askAi = useCallback(
    async (scope: 'application' | 'selection') => {
      const current = graphRef.current;
      if (!applicationId || !current) return;
      const selected = current.nodes.find((node) => node.id === selectedNodeId);
      const prompt = [
        `请使用 Locode application_map_get 工具规划并完善应用 ${applicationId} 的网站地图。`,
        `当前地图 revision=${serverStateRef.current?.revision ?? 0}，基线版本=${serverStateRef.current?.baseline?.version ?? '无'}。`,
        scope === 'selection' && selected
          ? `仅聚焦节点 ${selected.id}（${selected.title}），补全功能说明、实现说明、字段、接口和验收要点。`
          : '从应用入口、菜单、页面、语义模块、交互与接口的完整递归关系进行规划。',
        '先 stage 返回结构化差异，不要直接 commit；等待我确认后再提交。',
      ].join('\n');
      try {
        await commandAccess.execute('workbench.openAuxiliaryPanel', {
          panelId: 'locode-ai-agents',
        });
        const result = await commandAccess.execute('locode.aiAgents.compose', {
          prompt,
          applicationId,
          applicationMapRevision: serverStateRef.current?.revision ?? 0,
          selectedNodeIds: selected ? [selected.id] : [],
        });
        if (result === undefined) throw new Error('AI Agents 命令不可用');
      } catch {
        await navigator.clipboard?.writeText(prompt);
        feedback.notifications?.warning?.('AI Agents 当前不可用，规划提示词已复制到剪贴板');
      }
    },
    [applicationId, commandAccess, feedback.notifications, selectedNodeId],
  );

  const controller = useMemo<ApplicationMapEditorController>(
    () => ({
      addNode,
      deleteNode,
      duplicateNode,
      updateNode,
      acceptObservedNode,
      selectNode,
      focusNode,
      scan,
      save,
      confirmBaseline,
      restoreBaseline,
      autoLayout,
      setShowApiNodes,
      undo,
      redo,
      exportDraft,
      askAi,
    }),
    [
      addNode,
      acceptObservedNode,
      askAi,
      autoLayout,
      confirmBaseline,
      deleteNode,
      duplicateNode,
      exportDraft,
      focusNode,
      redo,
      restoreBaseline,
      save,
      scan,
      selectNode,
      setShowApiNodes,
      undo,
      updateNode,
    ],
  );

  const statusText = loading
    ? '加载中'
    : conflict
      ? '保存冲突'
      : saving
        ? '保存中'
        : dirty
          ? '有未保存修改'
          : serverState
            ? `已保存 · r${serverState.revision}`
            : '未加载';

  useEffect(() => {
    setApplicationMapEditorSnapshot({
      applicationId,
      state: serverState,
      graph,
      selectedNodeId,
      loading,
      scanning,
      saving,
      dirty,
      conflict,
      remoteUpdateAvailable,
      canUndo: pastRef.current.length > 0,
      canRedo: futureRef.current.length > 0,
      statusText,
      controller,
    });
  }, [
    applicationId,
    conflict,
    controller,
    dirty,
    graph,
    historyVersion,
    loading,
    remoteUpdateAvailable,
    saving,
    scanning,
    selectedNodeId,
    serverState,
    statusText,
  ]);

  useEffect(() => {
    const handleRemoteUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ applicationId?: string }>).detail;
      if (detail?.applicationId && detail.applicationId !== applicationId) return;
      if (dirtyRef.current) {
        setRemoteUpdateAvailable(true);
      } else {
        void loadServer('remote');
      }
    };
    window.addEventListener('application-map-updated', handleRemoteUpdate);
    return () => window.removeEventListener('application-map-updated', handleRemoteUpdate);
  }, [applicationId, loadServer]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
        return;
      }
      if (isTextInput(event.target)) return;
      if (mod && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      } else if (mod && event.key.toLowerCase() === 'd' && selectedNodeId) {
        event.preventDefault();
        duplicateNode(selectedNodeId);
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedNodeId) {
        event.preventDefault();
        deleteNode(selectedNodeId);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteNode, duplicateNode, redo, save, selectedNodeId, undo]);

  useEffect(() => {
    const runtime: CanvasRendererHostRuntime = {
      zoomIn: () => void flowRef.current?.zoomIn({ duration: 140 }),
      zoomOut: () => void flowRef.current?.zoomOut({ duration: 140 }),
      resetZoom: () => void flowRef.current?.zoomTo(1, { duration: 140 }),
      fitCanvas: () => void flowRef.current?.fitView({ padding: 0.18, duration: 220, maxZoom: 1 }),
      centerCanvas: () => void flowRef.current?.setCenter(0, 0, { zoom: 1, duration: 220 }),
      ...(selectedNodeId ? { focusSelection: () => focusNode(selectedNodeId) } : {}),
      getScale: () => zoom,
      exportImage: async (fileName) => exportElementAsPng(stageRef.current, fileName),
    };
    onCanvasRuntimeReady?.(runtime);
    return () => onCanvasRuntimeReady?.(null);
  }, [focusNode, onCanvasRuntimeReady, selectedNodeId, zoom]);

  const flowNodes = useMemo(
    () => (graph ? toFlowNodes(graph, selectedNodeId) : []),
    [graph, selectedNodeId],
  );
  const flowEdges = useMemo(() => (graph ? toFlowEdges(graph) : []), [graph]);

  const handleNodesChange = useCallback(
    (changes: NodeChange<MapFlowNode>[]) => {
      const current = graphRef.current;
      if (!current) return;
      const removedIds = new Set(
        changes.filter((change) => change.type === 'remove').map((change) => change.id),
      );
      if (removedIds.size > 0) {
        const next = cloneGraph(current);
        next.nodes = next.nodes.filter(
          (node) => !removedIds.has(node.id) || node.kind === 'application',
        );
        const valid = new Set(next.nodes.map((node) => node.id));
        next.edges = next.edges.filter((edge) => valid.has(edge.source) && valid.has(edge.target));
        commitGraph(next);
        return;
      }
      const positions = new Map<string, { x: number; y: number }>();
      for (const change of changes) {
        if (change.type === 'position' && change.position)
          positions.set(change.id, change.position);
      }
      if (positions.size === 0) return;
      const next = cloneGraph(current);
      next.nodes = next.nodes.map((node) => {
        const position = positions.get(node.id);
        return position ? { ...node, position } : node;
      });
      commitGraph(next, { record: false });
    },
    [commitGraph],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const current = graphRef.current;
      if (!current || !connection.source || !connection.target) return;
      const source = current.nodes.find((node) => node.id === connection.source);
      const target = current.nodes.find((node) => node.id === connection.target);
      if (!source || !target) return;
      const next = cloneGraph(current);
      next.edges.push({
        id: createId('edge'),
        source: source.id,
        target: target.id,
        relation: relationFor(source, target),
        origin: 'manual',
      });
      commitGraph(next);
    },
    [commitGraph],
  );

  const handleEdgesDelete = useCallback(
    (edges: MapFlowEdge[]) => {
      const current = graphRef.current;
      if (!current || edges.length === 0) return;
      const ids = new Set(edges.map((edge) => edge.id));
      const next = cloneGraph(current);
      next.edges = next.edges.filter((edge) => !ids.has(edge.id));
      commitGraph(next);
    },
    [commitGraph],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const raw = event.dataTransfer.getData(APPLICATION_MAP_DRAG_MIME);
      if (!raw) return;
      try {
        const item = JSON.parse(raw) as ApplicationMapPaletteItem;
        const position = flowRef.current?.screenToFlowPosition({
          x: event.clientX,
          y: event.clientY,
        });
        addNode(item.kind, position, undefined, item.interactionKind);
      } catch {
        // Ignore invalid external drag payloads.
      }
    },
    [addNode],
  );

  if (!applicationId) {
    return (
      <div className="application-map-workspace__blocking">
        网站地图仅在有 applicationId 的 PC Shell 中启用。
      </div>
    );
  }

  if (loading && !graph) {
    return (
      <div className="application-map-workspace__blocking">
        <LoaderCircle className="is-spinning" /> 正在加载应用地图…
      </div>
    );
  }

  return (
    <section className="application-map-workspace">
      <header className="application-map-toolbar">
        <div className="application-map-toolbar__identity">
          <LayoutDashboard size={16} />
          <div>
            <strong>{graph?.name ?? '应用网站地图'}</strong>
            <span>{statusText}</span>
          </div>
        </div>
        <div className="application-map-toolbar__actions">
          <button
            type="button"
            disabled={scanning}
            onClick={() => void scan()}
            title="扫描现有应用"
          >
            <ScanSearch size={14} /> 扫描
          </button>
          <button type="button" onClick={() => void askAi('application')} title="使用 AI 规划应用">
            <Bot size={14} /> AI 规划
          </button>
          <i />
          <button type="button" disabled={pastRef.current.length === 0} onClick={undo} title="撤销">
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            disabled={futureRef.current.length === 0}
            onClick={redo}
            title="重做"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            className={graph?.showApiNodes ? 'is-active' : undefined}
            onClick={() => setShowApiNodes(!graph?.showApiNodes)}
            title="展开或折叠接口节点"
          >
            <Braces size={14} /> API
          </button>
          <button type="button" onClick={() => autoLayout()} title="自动布局">
            <GitCompareArrows size={14} /> 布局
          </button>
          <button
            type="button"
            title="切换布局方向"
            onClick={() =>
              autoLayout(graph?.layoutDirection === 'horizontal' ? 'vertical' : 'horizontal')
            }
          >
            {graph?.layoutDirection === 'horizontal' ? (
              <ArrowRightLeft size={14} />
            ) : (
              <ArrowDownToLine size={14} />
            )}
          </button>
          <i />
          <button
            type="button"
            disabled={!dirty || saving || conflict}
            onClick={() => void save()}
            title="保存 Ctrl+S"
          >
            {saving ? <LoaderCircle size={14} className="is-spinning" /> : <Save size={14} />} 保存
          </button>
          <button
            type="button"
            disabled={saving || conflict}
            onClick={() => void confirmBaseline()}
            title="确认基线"
          >
            <CheckCircle2 size={14} /> 确认基线
          </button>
          <button
            type="button"
            disabled={!serverState?.baseline}
            onClick={restoreBaseline}
            title="恢复最近基线"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            title="导出 PNG"
            onClick={() =>
              void exportElementAsPng(stageRef.current, `${applicationId}-application-map.png`)
            }
          >
            <Download size={14} />
          </button>
        </div>
      </header>

      {error || conflict || remoteUpdateAvailable ? (
        <div
          className={`application-map-banner${conflict ? ' application-map-banner--danger' : ''}`}
        >
          <AlertTriangle size={15} />
          <span>
            {error ?? (remoteUpdateAvailable ? '服务器地图已更新，本地修改尚未保存。' : '')}
          </span>
          {conflict || remoteUpdateAvailable ? (
            <>
              <button type="button" onClick={exportDraft}>
                <Download size={13} /> 导出本地副本
              </button>
              <button type="button" onClick={() => void loadServer('manual')}>
                <RefreshCw size={13} /> 加载服务器版本
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      <div ref={stageRef} className="application-map-stage">
        <ReactFlow<MapFlowNode, MapFlowEdge>
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onInit={(instance) => {
            flowRef.current = instance;
            setZoom(instance.getZoom());
          }}
          onNodesChange={handleNodesChange}
          onEdgesDelete={handleEdgesDelete}
          onConnect={handleConnect}
          onNodeClick={(_, node) => selectNode(node.id)}
          onPaneClick={() => {
            selectNode(undefined);
            setContextMenu(undefined);
          }}
          onNodeContextMenu={(event, node) => {
            event.preventDefault();
            selectNode(node.id);
            setContextMenu({ x: event.clientX, y: event.clientY, nodeId: node.id });
          }}
          onNodeDragStart={() => {
            if (graphRef.current) dragStartGraphRef.current = cloneGraph(graphRef.current);
          }}
          onNodeDragStop={() => {
            const start = dragStartGraphRef.current;
            const current = graphRef.current;
            dragStartGraphRef.current = undefined;
            if (
              start &&
              current &&
              fingerprintApplicationMapValue(start) !== fingerprintApplicationMapValue(current)
            ) {
              pushHistory(start);
            }
          }}
          onMove={(_, viewport) => setZoom(viewport.zoom)}
          onMoveEnd={(_, viewport) => {
            const current = graphRef.current;
            if (!current) return;
            const next = cloneGraph(current);
            next.viewport = viewport;
            commitGraph(next, { record: false });
          }}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes(APPLICATION_MAP_DRAG_MIME)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={handleDrop}
          defaultViewport={(graph?.viewport ?? { x: 0, y: 0, zoom: 1 }) as Viewport}
          fitView={graph?.nodes.length === 0}
          minZoom={0.15}
          maxZoom={2}
          snapToGrid
          snapGrid={[16, 16]}
          panOnDrag={activeTool === 'pan' ? true : [1, 2]}
          selectionOnDrag={activeTool === 'select'}
          nodesDraggable={activeTool === 'select'}
          deleteKeyCode={null}
          multiSelectionKeyCode={['Control', 'Meta', 'Shift']}
          defaultEdgeOptions={{ type: 'smoothstep' }}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Lines} gap={24} size={1} color="#d8e2ef" />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>

        <CanvasToolRail
          activeTool={activeTool}
          spacePanActive={false}
          focusSelectionDisabled={!selectedNodeId}
          onSelectTool={() => setActiveTool('select')}
          onPanTool={() => setActiveTool('pan')}
          onFit={() => void flowRef.current?.fitView({ padding: 0.18, duration: 220, maxZoom: 1 })}
          onCenter={() => void flowRef.current?.setCenter(0, 0, { zoom: 1, duration: 220 })}
          onFocusSelection={() => selectedNodeId && focusNode(selectedNodeId)}
          actions={[
            {
              id: 'fit',
              title: '适应画布',
              icon: <Focus size={14} />,
              onClick: () =>
                void flowRef.current?.fitView({ padding: 0.18, duration: 220, maxZoom: 1 }),
            },
            {
              id: 'add',
              title: '添加页面模块',
              icon: <Plus size={14} />,
              onClick: () => addNode('module', undefined, selectedNodeId),
            },
          ]}
        />
        <CanvasZoomHud
          scale={zoom}
          menuOpen={zoomMenuOpen}
          menuRef={zoomMenuRef}
          showMinimap={false}
          onZoomOut={() => void flowRef.current?.zoomOut({ duration: 140 })}
          onZoomIn={() => void flowRef.current?.zoomIn({ duration: 140 })}
          onToggleMenu={() => setZoomMenuOpen((value) => !value)}
          onSelectScale={(scale) => {
            setZoomMenuOpen(false);
            void flowRef.current?.zoomTo(scale, { duration: 160 });
          }}
          onFit={() => void flowRef.current?.fitView({ padding: 0.18, duration: 220, maxZoom: 1 })}
        />
      </div>

      {contextMenu ? (
        <div
          className="application-map-context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <strong>新增子节点</strong>
          {APPLICATION_MAP_PALETTE.filter((item) => item.kind !== 'entry').map((item) => (
            <button
              key={`${item.kind}:${item.interactionKind ?? ''}`}
              type="button"
              onClick={() =>
                addNode(item.kind, undefined, contextMenu.nodeId, item.interactionKind)
              }
            >
              <Plus size={13} /> {item.label}
            </button>
          ))}
          <i />
          <button type="button" onClick={() => duplicateNode(contextMenu.nodeId)}>
            <Copy size={13} /> 复制节点
          </button>
          <button type="button" onClick={() => deleteNode(contextMenu.nodeId)}>
            <Trash2 size={13} /> 删除节点
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function ApplicationMapWorkspace(props: ApplicationMapWorkspaceProps) {
  return (
    <ReactFlowProvider>
      <ApplicationMapWorkspaceInner {...props} />
    </ReactFlowProvider>
  );
}
