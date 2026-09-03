import React from 'react';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyApplicationMapPlanPatch,
  beginApplicationMapPlan,
  cloneApplicationMapValue,
  createEmptyApplicationMapFeaturePoint,
  createEmptyApplicationMapGraph,
  markApplicationMapPlanStaged,
  type ApplicationMapState,
  type ApplicationMapStateV1,
} from '@shenbi/application-map';
import type {
  CanvasRendererHostRuntime,
  PluginContext,
  WorkbenchViewRenderContext,
} from '@shenbi/editor-plugin-api';

const flowInstance = vi.hoisted(() => ({
  getZoom: vi.fn(() => 1),
  getViewport: vi.fn(() => ({ x: 0, y: 0, zoom: 1 })),
  fitBounds: vi.fn(async () => true),
  fitView: vi.fn(async () => true),
  zoomIn: vi.fn(async () => true),
  zoomOut: vi.fn(async () => true),
  zoomTo: vi.fn(async () => true),
  setCenter: vi.fn(async () => true),
  setViewport: vi.fn(async () => true),
  screenToFlowPosition: vi.fn(({ x, y }: { x: number; y: number }) => ({ x, y })),
}));
const reactFlowStore = vi.hoisted(() => {
  const state = {
    nodes: [] as Array<
      Record<string, unknown> & { id: string; position: { x: number; y: number } }
    >,
    nodeLookup: new Map<string, Record<string, unknown> & { internals: Record<string, unknown> }>(),
    elevateNodesOnSelect: true,
  };
  return {
    state,
    api: {
      getState: () => state,
      setState: (
        partial: Record<string, unknown> | ((current: typeof state) => Record<string, unknown>),
      ) => {
        Object.assign(state, typeof partial === 'function' ? partial(state) : partial);
      },
    },
  };
});
const reactFlowProps = vi.hoisted(() => ({
  current: undefined as Record<string, unknown> | undefined,
}));
const canvasEdgeProps = vi.hoisted(() => ({
  current: undefined as Record<string, unknown> | undefined,
}));
const applicationMapComputeControl = vi.hoisted(() => ({
  calculateTopology: undefined as
    | ((
        topology: unknown,
        direction: 'horizontal' | 'vertical',
        signal?: AbortSignal,
      ) => Promise<{
        direction: 'horizontal' | 'vertical';
        positions: Array<{ id: string; x: number; y: number }>;
      }>)
    | undefined,
}));

vi.mock('./application-map-compute', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./application-map-compute')>();
  return {
    ...actual,
    calculateApplicationMapTopologyAsync: (
      topology: Parameters<typeof actual.calculateApplicationMapTopologyAsync>[0],
      direction: 'horizontal' | 'vertical',
      signal?: AbortSignal,
    ) =>
      applicationMapComputeControl.calculateTopology?.(topology, direction, signal) ??
      actual.calculateApplicationMapTopologyAsync(topology, direction, signal),
  };
});

vi.mock('@xyflow/react', async () => {
  const ReactModule = await import('react');
  const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react');
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children?: React.ReactNode }) =>
      ReactModule.createElement(ReactModule.Fragment, null, children),
    ReactFlow: (props: { children?: React.ReactNode; onInit?: (value: unknown) => void }) => {
      const { children, onInit } = props;
      const nodes =
        (props as typeof props & { nodes?: typeof reactFlowStore.state.nodes }).nodes ?? [];
      const activeIds = new Set(nodes.map((node) => node.id));
      for (const nodeId of reactFlowStore.state.nodeLookup.keys()) {
        if (!activeIds.has(nodeId)) reactFlowStore.state.nodeLookup.delete(nodeId);
      }
      for (const node of nodes) {
        const current = reactFlowStore.state.nodeLookup.get(node.id);
        if (current?.internals.userNode === node) continue;
        reactFlowStore.state.nodeLookup.set(node.id, {
          ...node,
          measured: current?.measured ?? { width: 248, height: 120 },
          internals: {
            ...(current?.internals ?? {}),
            positionAbsolute: node.position,
            userNode: node,
            z: 0,
          },
        });
      }
      reactFlowStore.state.nodes = nodes;
      reactFlowProps.current = props as Record<string, unknown>;
      ReactModule.useEffect(() => {
        onInit?.(flowInstance);
      }, [onInit]);
      return ReactModule.createElement('div', { 'data-testid': 'application-map-flow' }, children);
    },
    Background: () => null,
    Controls: () => null,
    Handle: () => null,
    useStoreApi: () => reactFlowStore.api,
  };
});

vi.mock('@shenbi/editor-ui', async () => {
  const ReactModule = await import('react');
  return {
    CanvasToolRail: () => ReactModule.createElement('div', { 'data-testid': 'tool-rail' }),
    CanvasZoomHud: () => ReactModule.createElement('div', { 'data-testid': 'zoom-hud' }),
    exportElementAsPng: vi.fn(async () => undefined),
  };
});

vi.mock('./ApplicationMapCanvasEdges', async () => {
  const ReactModule = await import('react');
  const ApplicationMapCanvasEdges = ReactModule.forwardRef(
    (props: Record<string, unknown>, ref: React.ForwardedRef<unknown>) => {
      canvasEdgeProps.current = props;
      ReactModule.useImperativeHandle(
        ref,
        () => ({
          redraw: vi.fn(),
          setViewport: vi.fn(),
          setTransientNodePositions: vi.fn(),
          hitTestClientPoint: vi.fn(() => undefined),
        }),
        [],
      );
      return ReactModule.createElement('canvas', {
        'data-testid': 'application-map-static-edges',
      });
    },
  );
  ApplicationMapCanvasEdges.displayName = 'ApplicationMapCanvasEdgesTestDouble';
  return { ApplicationMapCanvasEdges };
});

import { ApplicationMapWorkspace } from './ApplicationMapWorkspace';
import {
  clearPublishedApplicationMapPlanSession,
  clearApplicationMapEditorSnapshot,
  getApplicationMapEditorSnapshot,
  publishApplicationMapPlanSession,
  useApplicationMapEditorSnapshot,
} from './store';

function createState(): ApplicationMapState {
  const draft = createEmptyApplicationMapGraph('app-1', '示例应用 · 应用地图');
  draft.nodes.push({
    id: 'application',
    kind: 'application',
    title: '示例应用',
    position: { x: 0, y: 0 },
    descriptionMarkdown: '',
    observed: {
      fingerprint: 'observed-application',
      scannedAt: '2026-08-10T00:00:00.000Z',
    },
    syncStatus: 'in-sync',
  });
  return {
    schemaVersion: 2,
    revision: 2,
    draft,
    baseline: {
      version: 1,
      confirmedAt: '2026-08-10T00:00:00.000Z',
      confirmedBy: 'tester',
      graph: cloneApplicationMapValue(draft),
    },
  };
}

function createLegacyState(): ApplicationMapStateV1 {
  return {
    schemaVersion: 1,
    revision: 7,
    draft: {
      id: 'app-1_application_map',
      applicationId: 'app-1',
      name: '旧版应用地图',
      layoutDirection: 'horizontal',
      viewport: { x: 0, y: 0, zoom: 1 },
      showApiNodes: true,
      nodes: [],
      edges: [],
      ignoredSourceKeys: [],
      diagnostics: [],
      unlinkedResources: [],
    },
  };
}

function createHarness(
  options: {
    conflictOnSave?: boolean;
    initialState?: ApplicationMapState;
    reloadGate?: Promise<void>;
    saveGate?: Promise<void>;
  } = {},
) {
  let state = cloneApplicationMapValue(options.initialState ?? createState());
  let loadRequestCount = 0;
  const request = vi.fn(
    async (path: string, requestOptions?: { method?: string; body?: unknown }) => {
      const method = requestOptions?.method ?? 'GET';
      if (path === '/app/module/applicationMap/app-1' && method === 'GET') {
        loadRequestCount += 1;
        if (loadRequestCount > 1) await options.reloadGate;
        return cloneApplicationMapValue(state);
      }
      if (path === '/app/module/applicationMap/app-1' && method === 'PUT') {
        await options.saveGate;
        if (options.conflictOnSave) {
          throw Object.assign(new Error('APPLICATION_MAP_REVISION_CONFLICT'), { status: 409 });
        }
        const body = requestOptions?.body as {
          expectedRevision: number;
          schemaVersion: number;
          draft: ApplicationMapState['draft'];
        };
        expect(body.expectedRevision).toBe(state.revision);
        expect(body.schemaVersion).toBe(2);
        state = {
          ...state,
          revision: state.revision + 1,
          draft: cloneApplicationMapValue(body.draft),
        };
        return cloneApplicationMapValue(state);
      }
      if (path === '/app/module/applicationMap/app-1/baseline' && method === 'POST') {
        state = {
          ...state,
          revision: state.revision + 1,
          baseline: {
            version: (state.baseline?.version ?? 0) + 1,
            confirmedAt: '2026-08-10T01:00:00.000Z',
            confirmedBy: 'tester',
            graph: cloneApplicationMapValue(state.draft),
          },
        };
        return cloneApplicationMapValue(state);
      }
      throw new Error(`Unexpected request: ${method} ${path}`);
    },
  );
  const execute = vi.fn(async () => ({ accepted: true }));
  const confirm = vi.fn(async () => true);
  const context: PluginContext = {
    backend: { applicationId: 'app-1', request: request as never },
    commands: { execute },
    dialogs: { confirm },
    notifications: {
      info: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      error: vi.fn(),
    },
  };
  const tab: WorkbenchViewRenderContext = {
    fileId: 'workbench:application-map.workspace:app-1',
    fileName: '网站地图',
    viewId: 'application-map.workspace',
    instanceId: 'app-1',
    requestInspectorTab: vi.fn(),
  };
  return { confirm, context, execute, request, tab };
}

afterEach(() => {
  cleanup();
  clearPublishedApplicationMapPlanSession('app-1');
  clearApplicationMapEditorSnapshot();
  reactFlowStore.state.nodes = [];
  reactFlowStore.state.nodeLookup.clear();
  reactFlowProps.current = undefined;
  canvasEdgeProps.current = undefined;
  applicationMapComputeControl.calculateTopology = undefined;
  vi.clearAllMocks();
});

describe('ApplicationMapWorkspace', () => {
  it('guards a v1 map behind explicit rebuild confirmation and allows cancellation', async () => {
    const harness = createHarness({
      initialState: createLegacyState() as unknown as ApplicationMapState,
    });
    harness.confirm.mockResolvedValue(false);
    const rendered = render(
      <ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />,
    );

    expect(await rendered.findByText('检测到旧版应用地图')).toBeTruthy();
    expect(rendered.getByText('导出旧版 JSON')).toBeTruthy();
    expect(rendered.queryByTestId('application-map-flow')).toBeNull();

    fireEvent.click(rendered.getByRole('button', { name: /重新扫描并重建 v2/ }));
    await waitFor(() => expect(harness.confirm).toHaveBeenCalledTimes(1));
    expect(
      harness.request.mock.calls.filter(
        ([path, options]) =>
          path === '/app/module/applicationMap/app-1' && options?.method === 'PUT',
      ),
    ).toHaveLength(0);
    expect(rendered.getByText('检测到旧版应用地图')).toBeTruthy();
  });

  it('recovers a staged plan published before mount and offers an explicit commit action', async () => {
    const initialState = createState();
    const proposal = cloneApplicationMapValue(initialState.draft);
    proposal.nodes.push({
      id: 'planned-page',
      kind: 'surface',
      surfaceKind: 'page',
      title: '规划页面',
      position: { x: 320, y: 80 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    proposal.edges.push({
      id: 'application-planned-page',
      source: 'application',
      target: 'planned-page',
      relation: 'contains',
      origin: 'ai',
      syncStatus: 'planned',
    });
    let session = beginApplicationMapPlan({
      planId: 'plan-before-mount',
      state: initialState,
      mode: 'document',
      initialProposal: proposal,
    });
    session = applyApplicationMapPlanPatch(session, {
      patchId: 'planned-page-completed',
      expectedProposalRevision: 0,
      node: {
        id: 'planned-page',
        pageType: 'list',
        features: [
          {
            id: 'planned-feature',
            title: '查看规划结果',
            descriptionMarkdown: '进入页面后查看规划内容。',
          },
        ],
      },
      nodeStatus: 'completed',
    });
    publishApplicationMapPlanSession(markApplicationMapPlanStaged(session, 'stage-before-mount'));

    const harness = createHarness({ initialState });
    const rendered = render(
      <ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />,
    );

    await waitFor(() => {
      expect(getApplicationMapEditorSnapshot().planSession?.status).toBe('staged');
      expect(getApplicationMapEditorSnapshot().state?.revision).toBe(2);
      expect(
        getApplicationMapEditorSnapshot().graph?.nodes.some((node) => node.id === 'planned-page'),
      ).toBe(true);
    });
    expect(rendered.getByText('AI 规划已完成，正在预览临时方案')).toBeTruthy();
    expect(reactFlowStore.state.nodes.some((node) => node.id === 'planned-page')).toBe(true);

    fireEvent.click(rendered.getByRole('button', { name: '确认写入地图' }));
    await waitFor(() => expect(harness.confirm).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(harness.execute).toHaveBeenCalledWith('locode.applicationMapPlan.commit', {
        stageId: 'stage-before-mount',
      }),
    );
  });

  it('projects the first generating page before the remaining plan is complete and advances serially', async () => {
    const initialState = createState();
    const skeleton = cloneApplicationMapValue(initialState.draft);
    for (const [index, id] of ['planned-a', 'planned-b'].entries()) {
      skeleton.nodes.push({
        id,
        kind: 'surface',
        surfaceKind: 'page',
        title: `规划页面 ${index + 1}`,
        position: { x: 320 + index * 280, y: 80 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      });
      skeleton.edges.push({
        id: `application-${id}`,
        source: 'application',
        target: id,
        relation: 'contains',
        origin: 'ai',
        syncStatus: 'planned',
      });
    }
    let session = beginApplicationMapPlan({
      planId: 'serial-before-mount',
      state: initialState,
      mode: 'document',
      initialProposal: skeleton,
    });
    publishApplicationMapPlanSession(session);
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);

    await waitFor(() => {
      const first = reactFlowStore.state.nodes.find((item) => item.id === 'planned-a');
      const second = reactFlowStore.state.nodes.find((item) => item.id === 'planned-b');
      expect(first?.data.planProgress).toMatchObject({ status: 'generating' });
      expect(first?.data.planRevealIndex).toBe(0);
      expect(second?.data.planProgress).toMatchObject({ status: 'waiting' });
      expect(second?.data.planRevealIndex).toBe(1);
    });

    session = applyApplicationMapPlanPatch(session, {
      patchId: 'planned-a-complete',
      expectedProposalRevision: 0,
      node: {
        id: 'planned-a',
        pageType: 'list',
        features: [
          {
            id: 'feature-a',
            title: '查看第一批结果',
            descriptionMarkdown: '第一节点完成后立即展示。',
          },
        ],
      },
    });
    publishApplicationMapPlanSession(session);
    await waitFor(() => {
      const first = reactFlowStore.state.nodes.find((item) => item.id === 'planned-a');
      const second = reactFlowStore.state.nodes.find((item) => item.id === 'planned-b');
      expect(first?.data.planProgress).toMatchObject({ status: 'completed' });
      expect(first?.data.mapNode).toMatchObject({ pageType: 'list' });
      expect(second?.data.planProgress).toMatchObject({ status: 'generating' });
    });
  });

  it('自动布局只发布一次 runtime 和一条历史，并可一次撤销', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push({
      id: 'page-1',
      kind: 'surface',
      surfaceKind: 'page',
      title: '页面',
      position: { x: 0, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    initialState.draft.edges.push({
      id: 'application-page',
      source: 'application',
      target: 'page-1',
      relation: 'contains',
      origin: 'manual',
    });
    const originalGraph = cloneApplicationMapValue(initialState.draft);
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => getApplicationMapEditorSnapshot().controller?.autoLayout('vertical'));
    await waitFor(() => expect(getApplicationMapEditorSnapshot().runtime?.mutationVersion).toBe(1));

    expect(getApplicationMapEditorSnapshot()).toMatchObject({ canUndo: true, canRedo: false });
    expect(getApplicationMapEditorSnapshot().runtime?.graphMeta.layoutDirection).toBe('vertical');
    expect(getApplicationMapEditorSnapshot().graph?.nodes[0]?.position).not.toEqual(
      originalGraph.nodes[0]?.position,
    );

    act(() => getApplicationMapEditorSnapshot().controller?.undo());
    expect(getApplicationMapEditorSnapshot().graph).toEqual(originalGraph);
    expect(getApplicationMapEditorSnapshot()).toMatchObject({ canUndo: false, canRedo: true });
  });

  it('保存回包发生在布局准备期间时合并 savedVersion 且不丢失布局', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push({
      id: 'page-1',
      kind: 'surface',
      surfaceKind: 'page',
      title: '页面',
      position: { x: 320, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    let resolveLayout!: (result: {
      direction: 'horizontal' | 'vertical';
      positions: Array<{ id: string; x: number; y: number }>;
    }) => void;
    const pendingLayout = new Promise<{
      direction: 'horizontal' | 'vertical';
      positions: Array<{ id: string; x: number; y: number }>;
    }>((resolve) => {
      resolveLayout = resolve;
    });
    applicationMapComputeControl.calculateTopology = () => pendingLayout;
    const harness = createHarness({ initialState, saveGate });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() =>
      getApplicationMapEditorSnapshot().controller?.updateNode('page-1', (node) => ({
        ...node,
        title: '已编辑页面',
      })),
    );
    let savePromise: Promise<unknown> | undefined;
    act(() => {
      savePromise = getApplicationMapEditorSnapshot().controller?.save();
    });
    await waitFor(() =>
      expect(
        harness.request.mock.calls.filter(([, options]) => options?.method === 'PUT'),
      ).toHaveLength(1),
    );
    act(() => getApplicationMapEditorSnapshot().controller?.autoLayout('vertical'));

    await act(async () => {
      releaseSave();
      await savePromise;
    });
    expect(getApplicationMapEditorSnapshot().runtime).toMatchObject({
      mutationVersion: 1,
      savedVersion: 1,
      dirty: false,
    });

    await act(async () => {
      resolveLayout({
        direction: 'vertical',
        positions: [
          { id: 'application', x: 48, y: 96 },
          { id: 'page-1', x: 48, y: 320 },
        ],
      });
      await pendingLayout;
    });
    await waitFor(() =>
      expect(getApplicationMapEditorSnapshot().runtime).toMatchObject({
        mutationVersion: 2,
        savedVersion: 1,
        dirty: true,
      }),
    );
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.position).toEqual({
      x: 48,
      y: 320,
    });
  });

  it('大规模自动布局的撤销和重做在分块准备完成前不触碰在线 runtime', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push(
      ...Array.from({ length: 1_000 }, (_, index) => ({
        id: `page-${index}`,
        kind: 'surface' as const,
        surfaceKind: 'page' as const,
        title: `页面 ${index}`,
        position: { x: (index + 1) * 320, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned' as const,
      })),
    );
    const originalGraph = cloneApplicationMapValue(initialState.draft);
    applicationMapComputeControl.calculateTopology = async (_topology, direction) => ({
      direction,
      positions: initialState.draft.nodes.map((node, index) => ({
        id: node.id,
        x: 48 + index * 16,
        y: 96 + index * 8,
      })),
    });
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => getApplicationMapEditorSnapshot().controller?.autoLayout('vertical'));
    await waitFor(
      () => expect(getApplicationMapEditorSnapshot().runtime?.mutationVersion).toBe(1),
      { timeout: 5_000 },
    );
    const laidOutRuntime = getApplicationMapEditorSnapshot().runtime;
    expect(laidOutRuntime?.graphMeta.layoutDirection).toBe('vertical');

    act(() => getApplicationMapEditorSnapshot().controller?.undo());
    expect(getApplicationMapEditorSnapshot().runtime).toBe(laidOutRuntime);
    expect(getApplicationMapEditorSnapshot()).toMatchObject({
      statusText: '正在应用历史',
      canUndo: false,
      canRedo: false,
    });
    await waitFor(
      () =>
        expect(getApplicationMapEditorSnapshot()).toMatchObject({ canUndo: false, canRedo: true }),
      { timeout: 5_000 },
    );
    expect(getApplicationMapEditorSnapshot().graph).toEqual(originalGraph);

    const undoneRuntime = getApplicationMapEditorSnapshot().runtime;
    act(() => getApplicationMapEditorSnapshot().controller?.redo());
    expect(getApplicationMapEditorSnapshot().runtime).toBe(undoneRuntime);
    expect(getApplicationMapEditorSnapshot().statusText).toBe('正在应用历史');
    await waitFor(
      () =>
        expect(getApplicationMapEditorSnapshot()).toMatchObject({ canUndo: true, canRedo: false }),
      { timeout: 5_000 },
    );
    expect(getApplicationMapEditorSnapshot().runtime?.graphMeta.layoutDirection).toBe('vertical');
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-999')?.position).toEqual({
      x: 48 + 1_000 * 16,
      y: 96 + 1_000 * 8,
    });
  }, 15_000);

  it('高扇出节点松手只提交位置 patch，连线索引在后台分块采用', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    const edgeCount = 513;
    initialState.draft.nodes.push(
      ...Array.from({ length: edgeCount }, (_, index) => ({
        id: `leaf-${index}`,
        kind: 'surface' as const,
        surfaceKind: 'page' as const,
        title: `页面 ${index}`,
        position: { x: 640 + index, y: index % 8 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned' as const,
      })),
    );
    initialState.draft.edges.push(
      ...Array.from({ length: edgeCount }, (_, index) => ({
        id: `hub-edge-${index}`,
        source: 'application',
        target: `leaf-${index}`,
        relation: 'contains' as const,
        origin: 'manual' as const,
      })),
    );
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    const liveEdgeIndex = canvasEdgeProps.current?.index as {
      getNode: (nodeId: string) => { position: { x: number; y: number } } | undefined;
      upsertNodes: (nodes: unknown) => void;
    };
    const synchronousReindex = vi.spyOn(liveEdgeIndex, 'upsertNodes');
    const flowProps = reactFlowProps.current as {
      onNodeDragStart: (event: unknown, node: { id: string }) => void;
      onNodesChange: (changes: unknown[]) => void;
      onNodeDragStop: () => void;
    };

    act(() => {
      flowProps.onNodeDragStart(undefined, { id: 'application' });
      flowProps.onNodesChange([
        {
          id: 'application',
          type: 'position',
          position: { x: 320, y: 160 },
          dragging: true,
        },
      ]);
      flowProps.onNodeDragStop();
    });

    expect(getApplicationMapEditorSnapshot().runtime).toMatchObject({ mutationVersion: 1 });
    expect(
      getApplicationMapEditorSnapshot().runtime?.nodesById.get('application')?.position,
    ).toEqual({ x: 320, y: 160 });
    expect(synchronousReindex).not.toHaveBeenCalled();
    expect(liveEdgeIndex.getNode('application')?.position).toEqual({ x: 0, y: 0 });
    await waitFor(
      () => expect(liveEdgeIndex.getNode('application')?.position).toEqual({ x: 320, y: 160 }),
      { timeout: 5_000 },
    );
  }, 10_000);

  it('服务器重载会取消待处理布局，旧 Worker 结果不能写入新 runtime', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push({
      id: 'page-1',
      kind: 'surface',
      surfaceKind: 'page',
      title: '页面',
      position: { x: 320, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    const harness = createHarness({ initialState });
    let resolveLayout!: (result: {
      direction: 'horizontal' | 'vertical';
      positions: Array<{ id: string; x: number; y: number }>;
    }) => void;
    const pendingLayout = new Promise<{
      direction: 'horizontal' | 'vertical';
      positions: Array<{ id: string; x: number; y: number }>;
    }>((resolve) => {
      resolveLayout = resolve;
    });
    let layoutSignal: AbortSignal | undefined;
    let layoutStarted = false;
    applicationMapComputeControl.calculateTopology = (_topology, _direction, signal) => {
      layoutSignal = signal;
      layoutStarted = true;
      return pendingLayout;
    };

    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => getApplicationMapEditorSnapshot().controller?.autoLayout('vertical'));
    await waitFor(() => expect(layoutStarted).toBe(true));

    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => expect(layoutSignal?.aborted).toBe(true));
    await waitFor(() => {
      const getCount = harness.request.mock.calls.filter(
        ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
      ).length;
      expect(getCount).toBe(2);
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    await act(async () => {
      resolveLayout({
        direction: 'vertical',
        positions: [
          { id: 'application', x: 900, y: 900 },
          { id: 'page-1', x: 900, y: 1_200 },
        ],
      });
      await pendingLayout;
      await Promise.resolve();
    });

    expect(getApplicationMapEditorSnapshot().runtime).toMatchObject({
      mutationVersion: 0,
      graphMeta: { layoutDirection: 'horizontal' },
    });
    expect(getApplicationMapEditorSnapshot()).toMatchObject({ canUndo: false });
    expect(
      getApplicationMapEditorSnapshot().runtime?.nodesById.get('application')?.position,
    ).toEqual({ x: 0, y: 0 });
  });

  it('远程 GET 等待期间发生本地 transaction 时保留本地草稿并丢弃旧响应', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push({
      id: 'page-1',
      kind: 'surface',
      surfaceKind: 'page',
      title: '服务器页面',
      position: { x: 320, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    let releaseReload!: () => void;
    const reloadGate = new Promise<void>((resolve) => {
      releaseReload = resolve;
    });
    const harness = createHarness({ initialState, reloadGate });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(true));

    await act(async () => {
      expect(await getApplicationMapEditorSnapshot().controller?.save()).toBeUndefined();
      await getApplicationMapEditorSnapshot().controller?.confirmBaseline();
    });
    expect(
      harness.request.mock.calls.filter(([, options]) => options?.method === 'PUT'),
    ).toHaveLength(0);
    expect(
      harness.request.mock.calls.filter(([, options]) => options?.method === 'POST'),
    ).toHaveLength(0);
    expect(harness.context.dialogs?.confirm).not.toHaveBeenCalled();

    act(() =>
      getApplicationMapEditorSnapshot().controller?.updateNode('page-1', (node) => ({
        ...node,
        title: '本地编辑优先',
      })),
    );

    expect(getApplicationMapEditorSnapshot()).toMatchObject({
      loading: false,
      dirty: true,
      remoteUpdateAvailable: true,
    });
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.title).toBe(
      '本地编辑优先',
    );

    await act(async () => {
      releaseReload();
      await reloadGate;
      await Promise.resolve();
    });
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.title).toBe(
      '本地编辑优先',
    );
    expect(getApplicationMapEditorSnapshot()).toMatchObject({ dirty: true });
  });

  it('PUT 等待期间加载服务器版本后忽略旧保存回包', async () => {
    const initialState = createState();
    initialState.baseline = undefined;
    initialState.draft.nodes.push({
      id: 'page-1',
      kind: 'surface',
      surfaceKind: 'page',
      title: '服务器页面',
      position: { x: 320, y: 0 },
      descriptionMarkdown: '',
      features: [],
      syncStatus: 'planned',
    });
    let releaseSave!: () => void;
    const saveGate = new Promise<void>((resolve) => {
      releaseSave = resolve;
    });
    const harness = createHarness({ initialState, saveGate });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    act(() =>
      getApplicationMapEditorSnapshot().controller?.updateNode('page-1', (node) => ({
        ...node,
        title: '等待保存的本地页面',
      })),
    );
    let savePromise: Promise<unknown> | undefined;
    act(() => {
      savePromise = getApplicationMapEditorSnapshot().controller?.save();
    });
    await waitFor(() =>
      expect(
        harness.request.mock.calls.filter(([, options]) => options?.method === 'PUT'),
      ).toHaveLength(1),
    );
    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().remoteUpdateAvailable).toBe(true));
    const loadServerButton = Array.from(document.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('加载服务器版本'),
    );
    expect(loadServerButton).toBeDefined();
    act(() => loadServerButton?.click());
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(getApplicationMapEditorSnapshot().state?.revision).toBe(2);
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.title).toBe(
      '服务器页面',
    );

    await act(async () => {
      releaseSave();
      await savePromise;
    });
    expect(getApplicationMapEditorSnapshot().state?.revision).toBe(2);
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.title).toBe(
      '服务器页面',
    );
    expect(getApplicationMapEditorSnapshot()).toMatchObject({
      conflict: false,
      dirty: false,
      saving: false,
    });
  });

  it('does not re-register the canvas runtime when the host recreates the tab context', async () => {
    const harness = createHarness();
    const onRuntimeReady = vi.fn();

    function RuntimeHost() {
      const [, setRuntime] = React.useState<CanvasRendererHostRuntime | null>(null);
      const handleRuntimeReady = React.useCallback((runtime: CanvasRendererHostRuntime | null) => {
        onRuntimeReady(runtime);
        setRuntime(runtime);
      }, []);
      const tab = { ...harness.tab, onCanvasRuntimeReady: handleRuntimeReady };

      return <ApplicationMapWorkspace pluginContext={harness.context} tab={tab} />;
    }

    render(<RuntimeHost />);

    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(onRuntimeReady).toHaveBeenCalledTimes(1);
    expect(onRuntimeReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ getScale: expect.any(Function) }),
    );
  });

  it('does not republish the editor snapshot when a subscribed host recreates the tab context', async () => {
    const harness = createHarness();

    function SnapshotHost() {
      const snapshot = useApplicationMapEditorSnapshot();
      const tab = { ...harness.tab };

      return (
        <>
          <span data-testid="application-map-host-status">{snapshot.statusText}</span>
          <ApplicationMapWorkspace pluginContext={harness.context} tab={tab} />
        </>
      );
    }

    render(<SnapshotHost />);

    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r2');
  });

  it('keeps node dragging local until drag stop and preserves unaffected node identities on selection', async () => {
    const initialState = createState();
    initialState.draft.nodes.push(
      {
        id: 'page-1',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面一',
        position: { x: 320, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
      {
        id: 'page-2',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面二',
        position: { x: 640, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
    );
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    type FlowProps = {
      nodes: Array<{ id: string; position: { x: number; y: number }; selected?: boolean }>;
      onlyRenderVisibleElements?: boolean;
      elementsSelectable?: boolean;
      selectionOnDrag?: boolean;
      selectNodesOnDrag?: boolean;
      connectionRadius?: number;
      reconnectRadius?: number;
      onNodeClick: (event: React.MouseEvent, node: { id: string }) => void;
      onNodeDragStart: (event: unknown, node: { id: string }) => void;
      onNodesChange: (changes: unknown[]) => void;
      onNodeDragStop: () => void;
      onMove: (
        event: MouseEvent | TouchEvent | null,
        viewport: { x: number; y: number; zoom: number },
      ) => void;
      onMoveEnd: (
        event: MouseEvent | TouchEvent | null,
        viewport: { x: number; y: number; zoom: number },
      ) => void;
    };
    const beforeSelection = reactFlowProps.current as unknown as FlowProps;
    expect(beforeSelection.onlyRenderVisibleElements).toBe(true);
    expect(beforeSelection.elementsSelectable).toBe(false);
    expect(beforeSelection.selectionOnDrag).toBe(false);
    expect(beforeSelection.selectNodesOnDrag).toBe(false);
    expect(beforeSelection.connectionRadius).toBe(32);
    expect(beforeSelection.reconnectRadius).toBe(24);
    const flowNodeArrayBeforeSelection = beforeSelection.nodes;
    const pageTwoBefore = beforeSelection.nodes.find((node) => node.id === 'page-2');
    act(() => beforeSelection.onNodeClick({} as React.MouseEvent, { id: 'page-1' }));
    await waitFor(() => {
      const selectedNodes = (reactFlowProps.current as unknown as FlowProps).nodes;
      expect(selectedNodes.find((node) => node.id === 'page-1')?.selected).toBe(true);
    });
    const afterSelection = reactFlowProps.current as unknown as FlowProps;
    expect(afterSelection.nodes).toBe(flowNodeArrayBeforeSelection);
    expect(afterSelection.nodes.find((node) => node.id === 'page-2')).toBe(pageTwoBefore);

    const autosaveTimerSpy = vi.spyOn(window, 'setTimeout');
    const graphBeforeDrag = getApplicationMapEditorSnapshot().graph;
    const runtimeBeforeDrag = getApplicationMapEditorSnapshot().runtime;
    act(() => afterSelection.onNodeDragStart(undefined, { id: 'page-1' }));
    act(() =>
      (reactFlowProps.current as unknown as FlowProps).onNodesChange([
        {
          id: 'page-1',
          type: 'position',
          position: { x: 480, y: 160 },
          dragging: true,
        },
      ]),
    );
    act(() =>
      (reactFlowProps.current as unknown as FlowProps).onNodesChange([
        {
          id: 'page-1',
          type: 'position',
          position: { x: 496, y: 176 },
          dragging: true,
        },
      ]),
    );

    expect(getApplicationMapEditorSnapshot().graph).toBe(graphBeforeDrag);
    expect(getApplicationMapEditorSnapshot().runtime).toBe(runtimeBeforeDrag);
    expect((reactFlowProps.current as unknown as FlowProps).nodes).toBe(
      flowNodeArrayBeforeSelection,
    );
    expect(autosaveTimerSpy.mock.calls.filter(([, delay]) => delay === 1_000)).toHaveLength(0);
    expect(
      (reactFlowProps.current as unknown as FlowProps).nodes.find((node) => node.id === 'page-1')
        ?.position,
    ).toEqual({ x: 496, y: 176 });

    const draggedViewport = { x: -80, y: 24, zoom: 0.9 };
    act(() => {
      (reactFlowProps.current as unknown as FlowProps).onMove(null, draggedViewport);
      (reactFlowProps.current as unknown as FlowProps).onMoveEnd(null, draggedViewport);
    });
    act(() => (reactFlowProps.current as unknown as FlowProps).onNodeDragStop());
    expect(
      getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === 'page-1')?.position,
    ).toEqual({ x: 496, y: 176 });
    expect(getApplicationMapEditorSnapshot().runtime?.mutationVersion).toBe(
      (runtimeBeforeDrag?.mutationVersion ?? 0) + 1,
    );
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(true);
    expect(getApplicationMapEditorSnapshot().runtime?.graphMeta.viewport).toEqual(
      runtimeBeforeDrag?.graphMeta.viewport,
    );
    expect(autosaveTimerSpy.mock.calls.filter(([, delay]) => delay === 1_000)).toHaveLength(1);

    act(() => getApplicationMapEditorSnapshot().controller?.undo());
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(false);
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')?.position).toEqual({
      x: 320,
      y: 0,
    });
    expect(getApplicationMapEditorSnapshot().runtime?.graphMeta.viewport).toEqual(
      runtimeBeforeDrag?.graphMeta.viewport,
    );
  });

  it('projects only the selected feature implementation resources without mutating the graph', async () => {
    const initialState = createState();
    const feature = {
      ...createEmptyApplicationMapFeaturePoint('query-feature'),
      title: '查询数据',
      observed: {
        fingerprint: 'query-feature-v1',
        scannedAt: '2026-09-02T00:00:00.000Z',
        evidence: [
          {
            id: 'query-api-evidence',
            role: 'api' as const,
            sourceKey: 'api:query',
            refId: 'query-api',
          },
        ],
      },
    };
    initialState.draft.nodes.push({
      id: 'list-page',
      kind: 'surface',
      surfaceKind: 'page',
      title: '考勤申请列表',
      position: { x: 320, y: 0 },
      descriptionMarkdown: '',
      features: [feature],
      syncStatus: 'in-sync',
    });
    initialState.draft.implementationResources.push({
      id: 'query-api',
      kind: 'api',
      title: '考勤申请查询接口',
      binding: { type: 'file', refId: 'query.api.json', sourceKey: 'file:query.api.json' },
      contract: { method: 'GET', path: '/attendance/applications' },
      syncStatus: 'in-sync',
    });
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));
    const graphBefore = getApplicationMapEditorSnapshot().graph;

    act(() => {
      const controller = getApplicationMapEditorSnapshot().controller!;
      controller.selectFeature('list-page', feature.id);
      controller.setImplementationExpanded(true);
    });

    await waitFor(() => {
      const props = reactFlowProps.current as {
        nodes: Array<{ id: string; data: Record<string, unknown> }>;
        edges: Array<{ id: string; source: string; target: string }>;
      };
      expect(
        props.nodes.some((node) => node.id === '__application-map-implementation:query-api'),
      ).toBe(true);
      expect(
        props.edges.some(
          (edge) => edge.id === `__application-map-implementation-edge:${feature.id}:query-api`,
        ),
      ).toBe(true);
    });
    expect(getApplicationMapEditorSnapshot()).toMatchObject({
      selectedFeatureId: feature.id,
      implementationExpanded: true,
      canUndo: false,
    });
    expect(getApplicationMapEditorSnapshot().graph).toEqual(graphBefore);
    expect(getApplicationMapEditorSnapshot().runtime?.mutationVersion).toBe(0);

    act(() => getApplicationMapEditorSnapshot().controller?.setImplementationExpanded(false));
    await waitFor(() => {
      const props = reactFlowProps.current as { nodes: Array<{ id: string }> };
      expect(
        props.nodes.some((node) => node.id.startsWith('__application-map-implementation:')),
      ).toBe(false);
    });
  });

  it('keeps pan and zoom local until the next content save', async () => {
    const harness = createHarness();
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    type ViewportProps = {
      onMoveStart: () => void;
      onMove: (
        event: MouseEvent | TouchEvent | null,
        viewport: { x: number; y: number; zoom: number },
      ) => void;
      onMoveEnd: (
        event: MouseEvent | TouchEvent | null,
        viewport: { x: number; y: number; zoom: number },
      ) => void;
    };
    const initialRuntime = getApplicationMapEditorSnapshot().runtime;
    const autosaveTimerSpy = vi.spyOn(window, 'setTimeout');
    autosaveTimerSpy.mockClear();
    const viewport = { x: -240, y: 96, zoom: 0.72 };
    const props = reactFlowProps.current as unknown as ViewportProps;

    act(() => {
      props.onMoveStart();
      props.onMove(null, viewport);
      props.onMoveEnd(null, viewport);
    });

    expect(getApplicationMapEditorSnapshot().runtime).toBe(initialRuntime);
    expect(getApplicationMapEditorSnapshot().dirty).toBe(false);
    expect(autosaveTimerSpy.mock.calls.filter(([, delay]) => delay === 1_000)).toHaveLength(0);

    act(() => {
      getApplicationMapEditorSnapshot().controller?.updateNode('application', (node) => ({
        ...node,
        title: '触发下一次草稿保存',
      }));
    });
    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.save();
    });

    const putCall = harness.request.mock.calls.find(
      ([path, options]) => path === '/app/module/applicationMap/app-1' && options?.method === 'PUT',
    );
    expect(putCall?.[1]?.body).toMatchObject({ draft: { viewport } });
  });

  it('validates connections and commits a new cable as one reversible transaction', async () => {
    const initialState = createState();
    initialState.draft.nodes.push(
      {
        id: 'page-1',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面一',
        position: { x: 320, y: 0 },
        descriptionMarkdown: '',
        features: [createEmptyApplicationMapFeaturePoint('feature-route')],
        syncStatus: 'planned',
      },
      {
        id: 'page-2',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面二',
        position: { x: 640, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
    );
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    type ConnectionProps = {
      isValidConnection: (connection: {
        source: string | null;
        target: string | null;
        sourceHandle: string | null;
        targetHandle: string | null;
      }) => boolean;
      onConnect: (connection: {
        source: string | null;
        target: string | null;
        sourceHandle: string | null;
        targetHandle: string | null;
      }) => void;
    };
    const props = reactFlowProps.current as unknown as ConnectionProps;
    expect(getApplicationMapEditorSnapshot().runtime?.nodesById.get('page-1')).toMatchObject({
      kind: 'surface',
      features: [expect.objectContaining({ id: 'feature-route' })],
    });
    const connection = {
      source: 'page-1',
      target: 'page-2',
      sourceHandle: 'feature:feature-route',
      targetHandle: null,
    };
    expect(props.isValidConnection(connection)).toBe(true);
    expect(props.isValidConnection({ ...connection, target: 'page-1' })).toBe(false);
    expect(props.isValidConnection({ ...connection, target: 'missing-page' })).toBe(false);
    expect(props.isValidConnection({ ...connection, source: null })).toBe(false);

    const versionBefore = getApplicationMapEditorSnapshot().runtime?.mutationVersion ?? 0;
    act(() => props.onConnect(connection));

    const snapshot = getApplicationMapEditorSnapshot();
    expect(snapshot.runtime?.mutationVersion).toBe(versionBefore + 1);
    expect(snapshot.runtime?.edgeOrder).toHaveLength(1);
    const createdEdge = snapshot.runtime?.edgesById.get(snapshot.runtime.edgeOrder[0]!);
    expect(createdEdge).toMatchObject({
      source: 'page-1',
      target: 'page-2',
      relation: 'navigates',
      sourceFeatureId: 'feature-route',
      origin: 'manual',
    });
    expect(snapshot.canUndo).toBe(true);

    act(() => getApplicationMapEditorSnapshot().controller?.undo());
    expect(getApplicationMapEditorSnapshot().runtime?.edgeOrder).toHaveLength(0);
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(false);
  });

  it('reconnects an existing cable as one reversible transaction', async () => {
    const initialState = createState();
    initialState.draft.nodes.push(
      {
        id: 'page-1',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面一',
        position: { x: 320, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
      {
        id: 'page-2',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面二',
        position: { x: 640, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
    );
    initialState.draft.edges.push({
      id: 'page-route',
      source: 'application',
      target: 'page-1',
      relation: 'contains',
      origin: 'manual',
    });
    const harness = createHarness({ initialState });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    type ReconnectProps = {
      onReconnect: (
        edge: { id: string; source: string; target: string },
        connection: {
          source: string | null;
          target: string | null;
          sourceHandle: string | null;
          targetHandle: string | null;
        },
      ) => void;
    };
    const props = reactFlowProps.current as unknown as ReconnectProps;
    const versionBefore = getApplicationMapEditorSnapshot().runtime?.mutationVersion ?? 0;
    act(() =>
      props.onReconnect(
        { id: 'page-route', source: 'application', target: 'page-1' },
        {
          source: 'page-1',
          target: 'page-2',
          sourceHandle: null,
          targetHandle: null,
        },
      ),
    );

    const snapshot = getApplicationMapEditorSnapshot();
    expect(snapshot.runtime?.mutationVersion).toBe(versionBefore + 1);
    expect(snapshot.runtime?.edgeOrder).toEqual(['page-route']);
    expect(snapshot.runtime?.edgesById.get('page-route')).toMatchObject({
      source: 'page-1',
      target: 'page-2',
      relation: 'navigates',
    });

    act(() => getApplicationMapEditorSnapshot().controller?.undo());
    expect(getApplicationMapEditorSnapshot().runtime?.edgesById.get('page-route')).toMatchObject({
      source: 'application',
      target: 'page-1',
      relation: 'contains',
    });
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(false);
  });

  it('uses relation-colored arrow markers and applies the exact zoom LOD thresholds', async () => {
    const initialState = createState();
    initialState.draft.nodes.push(
      {
        id: 'menu-1',
        kind: 'menu',
        title: '菜单',
        position: { x: 320, y: 0 },
        descriptionMarkdown: '',
        items: [
          {
            id: 'menu-item-1',
            title: '页面入口',
            descriptionMarkdown: '',
            origin: 'manual',
            syncStatus: 'planned',
          },
        ],
        syncStatus: 'planned',
      },
      {
        id: 'page-1',
        kind: 'surface',
        surfaceKind: 'page',
        title: '页面',
        position: { x: 640, y: 0 },
        descriptionMarkdown: '',
        features: [],
        syncStatus: 'planned',
      },
    );
    initialState.draft.edges.push({
      id: 'route-edge',
      source: 'menu-1',
      target: 'page-1',
      relation: 'routes',
      sourceMenuItemId: 'menu-item-1',
      origin: 'manual',
    });
    const harness = createHarness({ initialState });
    const rendered = render(
      <ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />,
    );
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    type PresentationProps = {
      edges: Array<{
        id: string;
        className?: string;
        data?: { relation?: string };
        markerEnd?: unknown;
      }>;
      onEdgeClick: (event: React.MouseEvent, edge: { id: string }) => void;
      onMove: (event: null, viewport: { x: number; y: number; zoom: number }) => void;
    };
    act(() =>
      (reactFlowProps.current as unknown as PresentationProps).onEdgeClick({} as React.MouseEvent, {
        id: 'route-edge',
      }),
    );
    await waitFor(() =>
      expect((reactFlowProps.current as unknown as PresentationProps).edges).toHaveLength(1),
    );
    const interactiveEdge = (reactFlowProps.current as unknown as PresentationProps).edges[0];
    expect(interactiveEdge).toMatchObject({
      id: 'route-edge',
      className: expect.stringContaining('application-map-edge--routes'),
      data: { relation: 'routes' },
    });
    expect(interactiveEdge.markerEnd).toBeUndefined();
    expect(canvasEdgeProps.current?.selectedEdgeId).toBe('route-edge');
    expect(canvasEdgeProps.current?.hiddenEdgeIds).toBeUndefined();

    const stage = rendered.container.querySelector('.application-map-stage');
    expect(stage).not.toBeNull();
    expect(canvasEdgeProps.current?.labelsVisible).toBe(true);

    act(() =>
      (reactFlowProps.current as unknown as PresentationProps).onMove(null, {
        x: 0,
        y: 0,
        zoom: 0.34,
      }),
    );
    await waitFor(() => expect(stage).toHaveClass('application-map-stage--lod-low'));
    expect(canvasEdgeProps.current?.labelsVisible).toBe(false);

    act(() =>
      (reactFlowProps.current as unknown as PresentationProps).onMove(null, {
        x: 0,
        y: 0,
        zoom: 0.35,
      }),
    );
    await waitFor(() => expect(stage).toHaveClass('application-map-stage--lod-medium'));
    expect(canvasEdgeProps.current?.labelsVisible).toBe(false);

    act(() =>
      (reactFlowProps.current as unknown as PresentationProps).onMove(null, {
        x: 0,
        y: 0,
        zoom: 0.75,
      }),
    );
    await waitFor(() => expect(stage).toHaveClass('application-map-stage--lod-full'));
    expect(canvasEdgeProps.current?.labelsVisible).toBe(true);
  });

  it('does not turn an in-sync scanned node into drift when only its specification changes', async () => {
    const harness = createHarness();
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() => {
      getApplicationMapEditorSnapshot().controller?.updateNode('application', (node) => ({
        ...node,
        descriptionMarkdown: '人工维护的业务说明',
      }));
    });

    expect(
      getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === 'application')
        ?.syncStatus,
    ).toBe('in-sync');
  });

  it('supports CRUD, undo/redo, save, baseline, AI prefill and safe remote refresh', async () => {
    const harness = createHarness();
    render(
      <ApplicationMapWorkspace
        pluginContext={harness.context}
        tab={harness.tab}
        applicationName="示例应用"
      />,
    );

    await waitFor(() => expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r2'));
    const initialGetCount = harness.request.mock.calls.filter(
      ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
    ).length;

    act(() => {
      getApplicationMapEditorSnapshot().controller?.addNode(
        'surface',
        { x: 320, y: 0 },
        'application',
        'page',
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().graph?.nodes).toHaveLength(2));
    const pageId = getApplicationMapEditorSnapshot().selectedNodeId!;
    expect(getApplicationMapEditorSnapshot().graph?.edges[0]).toMatchObject({
      source: 'application',
      target: pageId,
      relation: 'contains',
    });
    expect(getApplicationMapEditorSnapshot().canUndo).toBe(true);

    act(() => {
      getApplicationMapEditorSnapshot().controller?.updateNode(pageId, (node) => ({
        ...node,
        title: '会议列表',
      }));
      getApplicationMapEditorSnapshot().controller?.undo();
    });
    await waitFor(() => {
      expect(
        getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === pageId)?.title,
      ).toBe('新页面');
    });
    act(() => getApplicationMapEditorSnapshot().controller?.redo());
    await waitFor(() => {
      expect(
        getApplicationMapEditorSnapshot().graph?.nodes.find((node) => node.id === pageId)?.title,
      ).toBe('会议列表');
    });

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.save();
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().statusText).toBe('已保存 · r3'));

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.confirmBaseline();
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().state?.baseline?.version).toBe(2));

    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.askAi('selection');
    });
    expect(harness.execute).toHaveBeenNthCalledWith(1, 'workbench.openAuxiliaryPanel', {
      panelId: 'locode-ai-agents',
    });
    expect(harness.execute).toHaveBeenNthCalledWith(
      2,
      'locode.aiAgents.compose',
      expect.objectContaining({
        applicationId: 'app-1',
        applicationMapRevision: 4,
        selectedNodeIds: [pageId],
      }),
    );

    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => {
      const getCount = harness.request.mock.calls.filter(
        ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
      ).length;
      expect(getCount).toBe(initialGetCount + 1);
    });

    act(() =>
      getApplicationMapEditorSnapshot().controller?.addNode(
        'surface',
        undefined,
        undefined,
        'page',
      ),
    );
    const getCountBeforeDirtyEvent = harness.request.mock.calls.filter(
      ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
    ).length;
    act(() => {
      window.dispatchEvent(
        new CustomEvent('application-map-updated', { detail: { applicationId: 'app-1' } }),
      );
    });
    await waitFor(() => expect(getApplicationMapEditorSnapshot().remoteUpdateAvailable).toBe(true));
    expect(
      harness.request.mock.calls.filter(
        ([path, options]) => path === '/app/module/applicationMap/app-1' && !options?.method,
      ),
    ).toHaveLength(getCountBeforeDirtyEvent);
  });

  it('keeps the local draft and pauses saving after a 409 conflict', async () => {
    const harness = createHarness({ conflictOnSave: true });
    render(<ApplicationMapWorkspace pluginContext={harness.context} tab={harness.tab} />);
    await waitFor(() => expect(getApplicationMapEditorSnapshot().loading).toBe(false));

    act(() =>
      getApplicationMapEditorSnapshot().controller?.addNode(
        'surface',
        undefined,
        undefined,
        'page',
      ),
    );
    const localNodeCount = getApplicationMapEditorSnapshot().graph?.nodes.length;
    await act(async () => {
      await getApplicationMapEditorSnapshot().controller?.save();
    });

    await waitFor(() => expect(getApplicationMapEditorSnapshot().conflict).toBe(true));
    expect(getApplicationMapEditorSnapshot().dirty).toBe(true);
    expect(getApplicationMapEditorSnapshot().graph?.nodes).toHaveLength(localNodeCount ?? 0);
  });
});
