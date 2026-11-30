import React from 'react';
import { i18n } from '@shenbi/i18n';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { Position } from '@xyflow/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  GatewayCanvas,
  buildGatewayDisplayEdges,
  buildGatewayFlowNodes,
  createGatewayNodeId,
  shouldDeferNodeDocumentEmit,
  shouldEmitNodeDocumentImmediately,
} from './GatewayCanvas';
import { buildGatewayAutoLayout } from './gateway-auto-layout';
import {
  clearGatewayInspectorState,
  setGatewayInspectorState,
  useGatewayInspectorState,
} from './gateway-inspector-state';
import {
  clearGatewaySidebarState,
  setGatewaySidebarState,
  useGatewaySidebarState,
} from './gateway-sidebar-state';
import { buildGatewayNodeHandles, type GatewayEdge, type GatewayNode } from '../types';
import { createDefaultGatewayDocument, gatewayDocumentToGraph } from '../gateway-document';
import { GatewayDefinitionView } from './GatewayDefinitionView';
import { GatewayOutlinePanel } from './GatewayOutlinePanel';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
  clearGatewayInspectorState();
  clearGatewaySidebarState();
});

class ResizeObserverMock {
  observe() { }
  disconnect() { }
  unobserve() { }
}

class DOMMatrixReadOnlyMock {
  m22 = 1;

  constructor(_transform?: string) { }
}

function createDataTransferMock(initial: Record<string, string> = {}): DataTransfer {
  const store = new Map<string, string>(Object.entries(initial));

  return {
    dropEffect: 'none',
    effectAllowed: 'all',
    files: [] as unknown as FileList,
    items: [] as unknown as DataTransferItemList,
    types: Array.from(store.keys()),
    clearData(format?: string) {
      if (format) {
        store.delete(format);
      } else {
        store.clear();
      }
      this.types = Array.from(store.keys());
    },
    getData(format: string) {
      return store.get(format) ?? '';
    },
    setData(format: string, data: string) {
      store.set(format, data);
      this.types = Array.from(store.keys());
    },
    setDragImage() { },
  } as unknown as DataTransfer;
}

function GatewayInspectorStateProbe() {
  const state = useGatewayInspectorState();
  return (
    <div>
      <span data-testid="gateway-inspector-selected-node">{state.selectedNode?.id ?? ''}</span>
      <span data-testid="gateway-inspector-has-update">
        {state.onUpdateNodeConfig ? 'yes' : 'no'}
      </span>
      <span data-testid="gateway-inspector-variable-options">
        {(state.variableOptions ?? []).map((option) => option.rawValue).join(',')}
      </span>
    </div>
  );
}

function GatewayReadonlyStateProbe() {
  const inspector = useGatewayInspectorState();
  const sidebar = useGatewaySidebarState();
  return (
    <output data-testid="readonly-host-state">{`${inspector.fileId}:${inspector.selectedNode?.id}:${sidebar.fileId}:${sidebar.documentName}`}</output>
  );
}

describe('GatewayCanvas', () => {
  it('refreshes real canvas chrome without replacing nodes, changing selection or emitting a document', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);
    await i18n.changeLanguage('zh-CN');
    const document = createDefaultGatewayDocument('locale-canvas', '用户接口');
    const original = JSON.stringify(document);
    const graph = gatewayDocumentToGraph(document);
    graph.nodes[0]!.selected = true;
    const onDocumentChange = vi.fn();
    const onDirty = vi.fn();
    render(
      <GatewayCanvas
        nodes={graph.nodes}
        edges={graph.edges}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onDocumentChange={onDocumentChange}
        onDirty={onDirty}
      />,
    );
    const nodeElement = screen.getByTestId(`rf__node-${graph.nodes[0]!.id}`);
    const writes = onDocumentChange.mock.calls.length;
    const dirtyEvents = onDirty.mock.calls.length;
    await act(async () => {
      await i18n.changeLanguage('en-US');
    });
    expect(screen.getByTitle('Auto layout')).toBeInTheDocument();
    expect(screen.getByTestId(`rf__node-${graph.nodes[0]!.id}`)).toBe(nodeElement);
    expect(graph.nodes[0]!.selected).toBe(true);
    expect(onDocumentChange).toHaveBeenCalledTimes(writes);
    expect(onDirty).toHaveBeenCalledTimes(dirtyEvents);
    expect(JSON.stringify(document)).toBe(original);
    await act(async () => {
      await i18n.changeLanguage('zh-CN');
    });
    expect(screen.getByTitle('自动布局')).toBeInTheDocument();
    expect(screen.getByTestId(`rf__node-${graph.nodes[0]!.id}`)).toBe(nodeElement);
    expect(onDocumentChange).toHaveBeenCalledTimes(writes);
  });
  it('does not route a definition viewer capture shortcut to the working Gateway tool', async () => {
    const onActiveCanvasToolChange = vi.fn();
    const workingGraph = gatewayDocumentToGraph(
      createDefaultGatewayDocument('working', '工作接口'),
    );
    const historical = {
      id: 'snapshot',
      name: '历史接口',
      type: 'api-gateway' as const,
      nodes: [
        {
          id: 'historical-query',
          kind: 'query' as const,
          label: '历史查询',
          position: { x: 80, y: 80 },
          config: {},
        },
      ],
      edges: [],
    };
    render(
      <>
        <GatewayCanvas
          documentId="working"
          nodes={workingGraph.nodes}
          edges={workingGraph.edges}
          onNodesChange={vi.fn()}
          onEdgesChange={vi.fn()}
          onActiveCanvasToolChange={onActiveCanvasToolChange}
        />
        <GatewayDefinitionView document={historical} />
      </>,
    );
    const view = screen.getByLabelText('接口定义只读浏览');
    fireEvent.keyDown(view, { key: 'h', code: 'KeyH' });
    fireEvent.keyDown(view, { code: 'Space' });
    fireEvent.keyUp(view, { code: 'Space' });
    expect(onActiveCanvasToolChange).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId(`rf__node-${workingGraph.nodes[0]!.id}`), {
      key: 'h',
      code: 'KeyH',
    });
    expect(onActiveCanvasToolChange).toHaveBeenCalledWith('pan');
  });
  it('browses the real canvas without edits, business commands or global editor state changes', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);
    const graph = gatewayDocumentToGraph({
      id: 'api-read-only',
      name: '历史接口',
      type: 'api-gateway',
      nodes: [
        {
          id: 'query-history',
          kind: 'query',
          label: '历史查询',
          position: { x: 180, y: 160 },
          config: { tableId: 'foreign-table' },
        },
      ],
      edges: [],
    });
    const execute = vi.fn();
    const changed = vi.fn();
    const dirty = vi.fn();
    const onNodesChange = vi.fn();
    setGatewayInspectorState({
      fileId: 'api-read-only',
      selectedNode: { ...graph.nodes[0]!, id: 'working-selection' },
    });
    setGatewaySidebarState({ fileId: 'api-read-only', documentName: '当前工作正文' });
    const { container, rerender } = render(
      <>
        <GatewayCanvas
          readOnly
          documentId="api-read-only"
          nodes={graph.nodes}
          edges={graph.edges}
          pluginContext={{ commands: { execute } } as unknown as PluginContext}
          onNodesChange={onNodesChange}
          onEdgesChange={vi.fn()}
          onDocumentChange={changed}
          onDirty={dirty}
        />
        <GatewayReadonlyStateProbe />
        <button>外部按钮</button>
      </>,
    );
    const node = await screen.findByTestId('rf__node-query-history');
    await waitFor(() => expect(node).toHaveStyle({ visibility: 'visible' }));
    expect(node).not.toHaveClass('draggable');
    expect(node.querySelector('.gateway-node__icon-wrapper svg')).toBeInTheDocument();
    expect(screen.queryByTitle('运行此步骤')).not.toBeInTheDocument();
    expect(screen.queryByTitle('更多操作')).not.toBeInTheDocument();
    expect(screen.getByTitle('自动布局')).toBeDisabled();
    expect(container.querySelector('.react-flow__handle.connectable')).not.toBeInTheDocument();
    fireEvent.click(node);
    fireEvent.contextMenu(node);
    fireEvent.keyDown(node, { key: 'Delete', code: 'Delete' });
    fireEvent.drop(container.querySelector('.react-flow__pane')!, {
      dataTransfer: createDataTransferMock({
        'application/x-shenbi-palette-item': JSON.stringify({
          kind: 'gateway-node',
          type: 'script',
        }),
      }),
    });
    expect(container.querySelector('.gateway-node-context-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('readonly-host-state')).toHaveTextContent(
      'api-read-only:working-selection:api-read-only:当前工作正文',
    );
    expect(execute).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(dirty).not.toHaveBeenCalled();
    const outsideSpace = new KeyboardEvent('keydown', {
      code: 'Space',
      bubbles: true,
      cancelable: true,
    });
    fireEvent(screen.getByText('外部按钮'), outsideSpace);
    expect(outsideSpace.defaultPrevented).toBe(false);
    expect(
      onNodesChange.mock.calls
        .flatMap(([nodes]) => nodes)
        .every((item: GatewayNode) => item.position.x === 180 && item.position.y === 160),
    ).toBe(true);
    // Unmounting a historical view with the same native ID must not clear the working panels.
    rerender(<GatewayReadonlyStateProbe />);
    expect(screen.getByTestId('readonly-host-state')).toHaveTextContent(
      'api-read-only:working-selection:api-read-only:当前工作正文',
    );
  });
  it('defers document persistence for pure node position changes', () => {
    expect(shouldDeferNodeDocumentEmit([{ type: 'position' }, { type: 'select' }])).toBe(true);
    expect(shouldEmitNodeDocumentImmediately([{ type: 'position' }, { type: 'select' }])).toBe(
      false,
    );
  });

  it('persists structural node changes immediately', () => {
    expect(shouldDeferNodeDocumentEmit([{ type: 'remove' }])).toBe(false);
    expect(shouldEmitNodeDocumentImmediately([{ type: 'remove' }])).toBe(true);
    expect(shouldEmitNodeDocumentImmediately([{ type: 'add' }])).toBe(true);
  });

  it('creates short random node ids scoped to the current graph', () => {
    vi.spyOn(Math, 'random')
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.25);

    expect(createGatewayNodeId()).toBe('n00000');
    expect(createGatewayNodeId([{ id: 'n00000' }, { id: 'start-1' }])).toBe('gi0000');
  });

  it('keeps horizontal runtime handles on the left and right sides', () => {
    const handles = buildGatewayNodeHandles(
      'branch',
      {
        conditions: [
          { id: 'stock-ok', name: '库存足够', expression: '${stock > 0}', order: 1 },
          { id: 'stock-empty', name: '需要补货', expression: '${stock == 0}', order: 2 },
        ],
        elseBranch: true,
      },
      200,
      60,
      'horizontal',
    );

    expect(handles.filter((handle) => handle.type === 'target')).toEqual(
      expect.arrayContaining([expect.objectContaining({ position: Position.Left, x: 0 })]),
    );
    expect(handles.filter((handle) => handle.type === 'source')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'stock-ok',
          position: Position.Right,
          x: 184,
        }),
      ]),
    );
  });

  it('places vertical runtime handles on the top and bottom with distributed x offsets', () => {
    const handles = buildGatewayNodeHandles(
      'branch',
      {
        conditions: [
          { id: 'stock-ok', name: '库存足够', expression: '${stock > 0}', order: 1 },
          { id: 'stock-empty', name: '需要补货', expression: '${stock == 0}', order: 2 },
        ],
        elseBranch: true,
      },
      200,
      60,
      'vertical',
    );

    const targetHandles = handles.filter((handle) => handle.type === 'target');
    const sourceHandles = handles.filter((handle) => handle.type === 'source');

    expect(targetHandles).toEqual(
      expect.arrayContaining([expect.objectContaining({ position: Position.Top, x: 92, y: 0 })]),
    );
    expect(sourceHandles.map((handle) => handle.position)).toEqual([
      Position.Bottom,
      Position.Bottom,
      Position.Bottom,
    ]);
    expect(sourceHandles.map((handle) => handle.x)).toEqual([42, 92, 142]);
    expect(sourceHandles.map((handle) => handle.y)).toEqual([44, 44, 44]);
  });

  it('builds vertical React Flow runtime nodes with top and bottom handles', () => {
    const [node] = buildGatewayFlowNodes(
      [
        {
          id: 'branch-1',
          type: 'branch',
          position: { x: 120, y: 100 },
          width: 200,
          height: 60,
          data: {
            kind: 'branch',
            label: '条件分支',
            config: {
              conditions: [
                { id: 'condition-1', name: '库存足够', expression: '${stock > 0}', order: 1 },
                { id: 'condition-2', name: '需要补货', expression: '${stock == 0}', order: 2 },
              ],
              elseBranch: true,
            },
          },
        } as GatewayNode,
      ],
      'vertical',
    );

    expect(node?.handles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'target', position: Position.Top }),
        expect.objectContaining({ type: 'source', position: Position.Bottom }),
      ]),
    );
  });

  it('marks incoming and outgoing edges of the selected node as animated', () => {
    const edges: GatewayEdge[] = [
      {
        id: 'edge-start-branch',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'branch-1',
        targetHandle: 'input',
      },
      {
        id: 'edge-branch-end',
        source: 'branch-1',
        sourceHandle: 'else',
        target: 'end-1',
        targetHandle: 'result',
      },
      {
        id: 'edge-other-end',
        source: 'other-1',
        sourceHandle: 'output',
        target: 'end-1',
        targetHandle: 'result',
      },
    ];

    const displayEdges = buildGatewayDisplayEdges({
      edges,
      selectedNodeIds: new Set(['branch-1']),
    });

    expect(displayEdges[0]?.className).toContain('gateway-edge--node-selected');
    expect(displayEdges[0]?.data?.displayClassName).toContain('gateway-edge--node-selected');
    expect(displayEdges[0]?.animated).toBe(true);
    expect(displayEdges[1]?.className).toContain('gateway-edge--node-selected');
    expect(displayEdges[1]?.data?.displayClassName).toContain('gateway-edge--node-selected');
    expect(displayEdges[1]?.animated).toBe(true);
    expect(displayEdges[2]).toBe(edges[2]);
  });

  it('marks traversed execution edges as flow active', () => {
    const edges: GatewayEdge[] = [
      {
        id: 'edge-start-branch',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'branch-1',
        targetHandle: 'input',
      },
      {
        id: 'edge-branch-end',
        source: 'branch-1',
        sourceHandle: 'else',
        target: 'end-1',
        targetHandle: 'result',
      },
    ];

    const displayEdges = buildGatewayDisplayEdges({
      edges,
      selectedNodeIds: new Set(),
      logs: [{ nodeId: 'start-1' }, { nodeId: 'branch-1' }],
    });

    expect(displayEdges[0]?.className).toContain('gateway-edge--flow-active');
    expect(displayEdges[0]?.data?.displayClassName).toContain('gateway-edge--flow-active');
    expect(displayEdges[0]?.animated).toBe(true);
    expect(displayEdges[1]).toBe(edges[1]);
  });

  it('renders the shared tool rail with gateway-specific actions', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const nodes: GatewayNode[] = [
      {
        id: 'node-1',
        type: 'sql-query',
        position: { x: 100, y: 120 },
        selected: true,
        data: {
          kind: 'sql-query',
          label: 'SQL 查询',
          config: {},
        },
      } as GatewayNode,
    ];

    render(
      <GatewayCanvas nodes={nodes} edges={[]} onNodesChange={vi.fn()} onEdgesChange={vi.fn()} />,
    );

    expect(screen.getByTitle('选择工具（V）')).toBeInTheDocument();
    expect(screen.getByTitle('抓手工具（H）')).toBeInTheDocument();
    expect(screen.getByTitle('自动布局')).toBeInTheDocument();
    expect(screen.queryByTitle('布局方向')).not.toBeInTheDocument();
    expect(screen.getByTitle('适应画布 (Shift+1)')).toBeInTheDocument();
    expect(screen.getByTitle('聚焦选中节点 (Shift+3)')).toBeInTheDocument();
  });

  it('opens the layout menu on hover and keeps it open while moving onto its options', () => {
    vi.useFakeTimers();
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const nodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 0, y: 0 },
        width: 200,
        height: 60,
        data: {
          kind: 'start',
          label: '开始',
          config: {},
        },
      } as GatewayNode,
    ];
    const onNodesChange = vi.fn();

    render(
      <GatewayCanvas
        nodes={nodes}
        edges={[]}
        onNodesChange={onNodesChange}
        onEdgesChange={vi.fn()}
      />,
    );

    const autoLayoutButton = screen.getByTitle('自动布局');
    fireEvent.pointerEnter(autoLayoutButton);

    const menu = screen.getByRole('menu', { name: '自动布局方向' });
    expect(menu).toBeInTheDocument();
    expect(onNodesChange).not.toHaveBeenCalled();
    expect(screen.getByRole('menuitem', { name: '横向布局' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '纵向布局' })).toBeInTheDocument();

    fireEvent.pointerLeave(autoLayoutButton);
    act(() => {
      vi.advanceTimersByTime(75);
    });
    fireEvent.pointerEnter(menu);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByRole('menu', { name: '自动布局方向' })).toBeInTheDocument();

    fireEvent.pointerLeave(menu);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByRole('menu', { name: '自动布局方向' })).not.toBeInTheDocument();
    fireEvent.contextMenu(autoLayoutButton);
    expect(screen.queryByRole('menu', { name: '自动布局方向' })).not.toBeInTheDocument();

    fireEvent.pointerEnter(autoLayoutButton);
    fireEvent.click(screen.getByRole('menuitem', { name: '横向布局' }));
    expect(screen.queryByRole('menu', { name: '自动布局方向' })).not.toBeInTheDocument();
  });

  it('renders gateway nodes as visible elements when dimensions are provided', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const nodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 100, y: 200 },
        width: 200,
        height: 60,
        data: {
          kind: 'start',
          label: '开始',
          config: {},
        },
      } as GatewayNode,
      {
        id: 'end-1',
        type: 'end',
        position: { x: 600, y: 200 },
        width: 200,
        height: 60,
        data: {
          kind: 'end',
          label: '返回结果',
          config: {},
        },
      } as GatewayNode,
    ];

    render(
      <GatewayCanvas nodes={nodes} edges={[]} onNodesChange={vi.fn()} onEdgesChange={vi.fn()} />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('rf__node-start-1')).toHaveStyle({ visibility: 'visible' });
      expect(screen.getByTestId('rf__node-end-1')).toHaveStyle({ visibility: 'visible' });
    });
  });

  it('renders contract icons for nodes that are not in the legacy static icon map', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(
      <GatewayCanvas
        nodes={[
          {
            id: 'query-1',
            type: 'query',
            position: { x: 180, y: 160 },
            width: 200,
            height: 60,
            data: {
              kind: 'query',
              label: '元数据查询',
              config: {},
            },
          } as GatewayNode,
        ]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    const node = await screen.findByTestId('rf__node-query-1');
    await waitFor(() => {
      expect(node).toHaveStyle({ visibility: 'visible' });
    });
    expect(node.querySelector('.gateway-node__icon-wrapper svg')).toBeInTheDocument();
  });

  it('renders business node name, original type name, and full description on the card', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(
      <GatewayCanvas
        nodes={[
          {
            id: 'update-1',
            type: 'update',
            position: { x: 180, y: 160 },
            width: 200,
            height: 60,
            data: {
              kind: 'update',
              label: '获取在运行的所有项目',
              config: {
                description: '查询数据库中所有运行中的项目记录',
              },
            },
          } as GatewayNode,
        ]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    const node = await screen.findByTestId('rf__node-update-1');
    await waitFor(() => {
      expect(node).toHaveStyle({ visibility: 'visible' });
    });

    expect(screen.getByText('获取在运行的所有项目')).toBeInTheDocument();
    expect(screen.getByText('元数据更新')).toBeInTheDocument();
    expect(screen.getByText('查询数据库中所有运行中的项目记录')).toBeInTheDocument();
  });

  it('does not repeat the original type name when the business name is unchanged', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(
      <GatewayCanvas
        nodes={[
          {
            id: 'query-unchanged-1',
            type: 'query',
            position: { x: 180, y: 160 },
            width: 200,
            height: 60,
            data: {
              kind: 'query',
              label: '元数据查询',
              config: {},
            },
          } as GatewayNode,
        ]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    const node = await screen.findByTestId('rf__node-query-unchanged-1');
    await waitFor(() => {
      expect(node).toHaveStyle({ visibility: 'visible' });
    });

    expect(screen.getAllByText('元数据查询')).toHaveLength(1);
  });

  it('renders default gateway edges when nodes include runtime handles', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const graph = gatewayDocumentToGraph(createDefaultGatewayDocument('api-3', 'Edge API'));

    render(
      <GatewayCanvas
        nodes={graph.nodes}
        edges={graph.edges}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.react-flow__edge')).toBeInTheDocument();
    });
  });

  it('keeps parameter dependencies when inserting a node on an existing edge', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);
    const graph = gatewayDocumentToGraph(createDefaultGatewayDocument('split', '测试接口'));
    const onEdgesChange = vi.fn();
    render(
      <GatewayCanvas
        nodes={graph.nodes}
        edges={graph.edges.map((edge) => ({ ...edge, edgeType: 'P' }))}
        onNodesChange={vi.fn()}
        onEdgesChange={onEdgesChange}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: '在线路中插入节点' }));
    fireEvent.click(await screen.findByText('SQL 查询'));
    const [edges] = onEdgesChange.mock.lastCall as [GatewayEdge[]];
    expect(edges.map((edge) => edge.edgeType)).toEqual(['P', 'P']);
    expect(edges[0]?.target).toBe(edges[1]?.source);
  });

  it('does not emit a document change when the canvas only initializes its viewport', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const graph = gatewayDocumentToGraph(createDefaultGatewayDocument('api-4', 'Viewport API'));
    const onDocumentChange = vi.fn();

    render(
      <GatewayCanvas
        documentId="api-4"
        documentName="Viewport API"
        nodes={graph.nodes}
        edges={graph.edges}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        onDocumentChange={onDocumentChange}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.react-flow__viewport')).toBeInTheDocument();
    });

    expect(onDocumentChange).not.toHaveBeenCalled();
  });

  it('updates inspector state after an explicit node click without rendering floating config', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const { container } = render(
      <>
        <GatewayCanvas
          nodes={[
            {
              id: 'script-1',
              type: 'script',
              position: { x: 240, y: 180 },
              selected: true,
              data: {
                kind: 'script',
                label: '脚本',
                config: {
                  scriptType: 'js',
                  scriptText: 'return 1;',
                },
              },
            } as GatewayNode,
          ]}
          edges={[]}
          onNodesChange={vi.fn()}
          onEdgesChange={vi.fn()}
        />
        <GatewayInspectorStateProbe />
      </>,
    );

    expect(container.querySelector('.gateway-config-panel--floating')).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTestId('rf__node-script-1'));

    expect(container.querySelector('.gateway-config-panel--floating')).not.toBeInTheDocument();
    expect(await screen.findByTestId('gateway-inspector-selected-node')).toHaveTextContent(
      'script-1',
    );
    expect(screen.getByTestId('gateway-inspector-has-update')).toHaveTextContent('yes');
  });

  it('keeps outline node properties through automatic centering and zooming, then clears them on a pane click', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
    const initialNodes: GatewayNode[] = [
      {
        id: 'outline-script',
        type: 'script',
        position: { x: 640, y: 480 },
        data: {
          kind: 'script',
          label: '大纲脚本',
          config: { scriptType: 'js', scriptText: 'return 1;' },
        },
      } as GatewayNode,
    ];
    const onDocumentChange = vi.fn();
    const onDirty = vi.fn();
    function ControlledCanvas() {
      const [nodes, setNodes] = React.useState(initialNodes);
      return (
        <GatewayCanvas
          documentId="outline-api"
          nodes={nodes}
          edges={[]}
          onNodesChange={setNodes}
          onEdgesChange={vi.fn()}
          onDocumentChange={onDocumentChange}
          onDirty={onDirty}
        />
      );
    }
    const { container } = render(
      <>
        <ControlledCanvas />
        <GatewayOutlinePanel />
        <GatewayInspectorStateProbe />
      </>,
    );
    const viewport = container.querySelector<HTMLElement>('.react-flow__viewport')!;
    const beforeCenter = viewport.style.transform;

    fireEvent.click(await screen.findByRole('button', { name: '节点统计（1）' }));
    const summary = await screen.findByRole('dialog', { name: '节点统计' });
    fireEvent.click(within(summary).getByRole('button', { name: /JS 脚本/ }));
    fireEvent.click(within(summary).getByRole('button', { name: '大纲脚本' }));

    await waitFor(() => expect(viewport.style.transform).not.toBe(beforeCenter));
    expect(viewport.style.transform).not.toContain('NaN');
    expect(screen.getByTestId('gateway-inspector-selected-node')).toHaveTextContent(
      'outline-script',
    );

    const beforeZoom = viewport.style.transform;
    fireEvent.click(screen.getByTitle('放大'));
    await waitFor(() => expect(viewport.style.transform).not.toBe(beforeZoom));
    expect(screen.getByTestId('gateway-inspector-selected-node')).toHaveTextContent(
      'outline-script',
    );
    expect(onDocumentChange).not.toHaveBeenCalled();
    expect(onDirty).not.toHaveBeenCalled();

    const pane = container.querySelector('.react-flow__pane')!;
    const pointerDown = new MouseEvent('pointerdown', {
      bubbles: true,
      button: 0,
      clientX: 20,
      clientY: 20,
    });
    Object.defineProperty(pointerDown, 'isPrimary', { value: true });
    fireEvent(pane, pointerDown);
    fireEvent(
      pane,
      new MouseEvent('pointerup', { bubbles: true, button: 0, clientX: 20, clientY: 20 }),
    );
    expect(screen.getByTestId('gateway-inspector-selected-node')).toBeEmptyDOMElement();
  });

  it('uses document meta when building variable options for selected node config', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(
      <>
        <GatewayCanvas
          documentId="api-post"
          documentName="Post API"
          documentMeta={{
            taskType: 'P',
            routeUrl: '/users/save',
            requestBodyType: 'obj',
            logLevel: 3,
            exitWhenError: false,
          }}
          nodes={[
            {
              id: 'node_start',
              type: 'start',
              position: { x: 100, y: 120 },
              width: 200,
              height: 60,
              data: {
                kind: 'start',
                label: '开始',
                config: {},
              },
            } as GatewayNode,
            {
              id: 'node_update',
              type: 'update',
              position: { x: 360, y: 120 },
              width: 200,
              height: 60,
              data: {
                kind: 'update',
                label: '元数据保存',
                config: {
                  updateType: 'merge',
                  data: {
                    __type__: 'variable',
                    value: '__request_body',
                  },
                },
              },
            } as GatewayNode,
          ]}
          edges={[
            {
              id: 'edge-start-update',
              source: 'node_start',
              sourceHandle: 'request',
              target: 'node_update',
              targetHandle: 'data',
            },
          ]}
          onNodesChange={vi.fn()}
          onEdgesChange={vi.fn()}
        />
        <GatewayInspectorStateProbe />
      </>,
    );

    fireEvent.click(await screen.findByTestId('rf__node-node_update'));

    await waitFor(() => {
      expect(screen.getByTestId('gateway-inspector-variable-options')).toHaveTextContent(
        '__request_body',
      );
    });

    expect(screen.getByTestId('gateway-inspector-variable-options')).not.toHaveTextContent(
      '__request_params',
    );
  });

  it('does not render node floating config when no configurable node is selected', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const { container } = render(
      <GatewayCanvas
        nodes={[
          {
            id: 'start-1',
            type: 'start',
            position: { x: 100, y: 120 },
            selected: false,
            data: {
              kind: 'start',
              label: '开始',
              config: {},
            },
          } as GatewayNode,
        ]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    expect(container.querySelector('.gateway-config-panel--floating')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'httpMethod' })).not.toBeInTheDocument();
  });

  it('auto-layouts the full gateway graph and persists only node positions', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const nodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 500, y: 300 },
        width: 200,
        height: 60,
        data: {
          kind: 'start',
          label: '开始',
          config: {
            httpMethod: 'GET',
          },
        },
      } as GatewayNode,
      {
        id: 'end-1',
        type: 'end',
        position: { x: 50, y: 20 },
        width: 200,
        height: 60,
        data: {
          kind: 'end',
          label: '返回结果',
          config: {
            resultType: 'model',
          },
        },
      } as GatewayNode,
    ];
    const edges = [
      {
        id: 'edge-start-end',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ];
    const onNodesChange = vi.fn();
    const onDocumentChange = vi.fn();

    render(
      <GatewayCanvas
        documentId="api-auto-layout"
        documentName="Auto Layout API"
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={vi.fn()}
        onDocumentChange={onDocumentChange}
      />,
    );

    fireEvent.click(screen.getByTitle('自动布局'));

    expect(onNodesChange).toHaveBeenCalledTimes(1);
    const nextNodes = onNodesChange.mock.calls[0]?.[0] as GatewayNode[];
    expect(nextNodes).toHaveLength(2);
    expect(nextNodes.find((node) => node.id === 'end-1')!.position.x).toBeGreaterThan(
      nextNodes.find((node) => node.id === 'start-1')!.position.x,
    );
    expect(nextNodes.map((node) => node.data.config)).toEqual([
      { httpMethod: 'GET' },
      { resultType: 'model' },
    ]);

    expect(onDocumentChange).toHaveBeenCalledTimes(1);
    expect(onDocumentChange.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        id: 'api-auto-layout',
        name: 'Auto Layout API',
        edges,
      }),
    );
  });

  it('auto-layouts the full gateway graph vertically from top to bottom', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const nodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 500, y: 300 },
        width: 200,
        height: 60,
        data: {
          kind: 'start',
          label: '开始',
          config: {},
        },
      } as GatewayNode,
      {
        id: 'end-1',
        type: 'end',
        position: { x: 50, y: 20 },
        width: 200,
        height: 60,
        data: {
          kind: 'end',
          label: '返回结果',
          config: {},
        },
      } as GatewayNode,
    ];
    const edges = [
      {
        id: 'edge-start-end',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ];
    const onNodesChange = vi.fn();

    render(
      <GatewayCanvas
        documentId="api-auto-layout-vertical"
        documentName="Auto Layout Vertical API"
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={vi.fn()}
        onDocumentChange={vi.fn()}
      />,
    );

    vi.useFakeTimers();
    const autoLayoutButton = screen.getByTitle('自动布局');
    fireEvent.pointerEnter(autoLayoutButton);
    fireEvent.click(screen.getByRole('menuitem', { name: '纵向布局' }));

    expect(onNodesChange).toHaveBeenCalledTimes(1);
    const nextNodes = onNodesChange.mock.calls[0]?.[0] as GatewayNode[];
    expect(nextNodes.find((node) => node.id === 'end-1')!.position.y).toBeGreaterThan(
      nextNodes.find((node) => node.id === 'start-1')!.position.y,
    );

    fireEvent.click(screen.getByTitle('自动布局'));

    expect(onNodesChange).toHaveBeenCalledTimes(2);
    const repeatedNodes = onNodesChange.mock.calls[1]?.[0] as GatewayNode[];
    expect(repeatedNodes.find((node) => node.id === 'end-1')!.position.y).toBeGreaterThan(
      repeatedNodes.find((node) => node.id === 'start-1')!.position.y,
    );
  });

  it('does not dirty the document when auto-layout keeps every node position unchanged', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const sourceNodes: GatewayNode[] = [
      {
        id: 'start-1',
        type: 'start',
        position: { x: 0, y: 0 },
        width: 200,
        height: 60,
        data: {
          kind: 'start',
          label: '开始',
          config: {},
        },
      } as GatewayNode,
      {
        id: 'end-1',
        type: 'end',
        position: { x: 0, y: 0 },
        width: 200,
        height: 60,
        data: {
          kind: 'end',
          label: '返回结果',
          config: {},
        },
      } as GatewayNode,
    ];
    const edges = [
      {
        id: 'edge-start-end',
        source: 'start-1',
        sourceHandle: 'request',
        target: 'end-1',
        targetHandle: 'result',
      },
    ];
    const layout = buildGatewayAutoLayout(sourceNodes, edges);
    const nodes = sourceNodes.map((node) => ({
      ...node,
      position: layout.positions.get(node.id) ?? node.position,
    }));
    const onNodesChange = vi.fn();
    const onDocumentChange = vi.fn();
    const onDirty = vi.fn();

    render(
      <GatewayCanvas
        documentId="api-auto-layout-noop"
        documentName="Auto Layout Noop API"
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={vi.fn()}
        onDocumentChange={onDocumentChange}
        onDirty={onDirty}
      />,
    );

    fireEvent.click(screen.getByTitle('自动布局'));

    expect(onNodesChange).not.toHaveBeenCalled();
    expect(onDocumentChange).not.toHaveBeenCalled();
    expect(onDirty).not.toHaveBeenCalled();
  });

  it('disables auto-layout controls when the graph has no nodes', () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(<GatewayCanvas nodes={[]} edges={[]} onNodesChange={vi.fn()} onEdgesChange={vi.fn()} />);

    expect(screen.getByTitle('自动布局')).toBeDisabled();
    expect(screen.queryByTitle('布局方向')).not.toBeInTheDocument();

    fireEvent.pointerEnter(screen.getByTitle('自动布局'));
    expect(screen.queryByRole('menu', { name: '自动布局方向' })).not.toBeInTheDocument();
  });

  it('adds dropped nodes with runtime dimensions and contract-derived handles', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const onNodesChange = vi.fn();

    const { container } = render(
      <GatewayCanvas nodes={[]} edges={[]} onNodesChange={onNodesChange} onEdgesChange={vi.fn()} />,
    );

    const canvas = container.querySelector('.react-flow');
    expect(canvas).not.toBeNull();

    const dataTransfer = createDataTransferMock({
      'application/x-shenbi-palette-item': JSON.stringify({
        kind: 'gateway-node',
        type: 'sql-query',
        label: 'SQL 查询',
        description: '执行 SQL 查询语句',
        icon: 'Database',
        meta: {
          color: '#f59e0b',
        },
      }),
    });

    canvas!.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      width: 1200,
      height: 800,
      top: 0,
      left: 0,
      right: 1200,
      bottom: 800,
      toJSON: () => ({}),
    });

    await waitFor(() => {
      expect(document.querySelector('.react-flow__viewport')).toBeInTheDocument();
    });

    fireEvent.dragOver(canvas!, {
      dataTransfer,
      clientX: 320,
      clientY: 180,
    });

    fireEvent.drop(canvas!, {
      dataTransfer,
      clientX: 320,
      clientY: 180,
    });

    await waitFor(() => {
      expect(onNodesChange).toHaveBeenCalledTimes(1);
    });

    const nextNodes = onNodesChange.mock.calls[0]?.[0] as GatewayNode[];
    expect(nextNodes).toHaveLength(1);
    expect(nextNodes[0]).toEqual(
      expect.objectContaining({
        id: expect.stringMatching(/^[0-9a-z]{6}$/),
        type: 'sql-query',
        width: 200,
        initialHeight: 60,
        data: expect.objectContaining({
          kind: 'sql-query',
          label: 'SQL 查询',
        }),
      }),
    );
    expect(nextNodes[0]?.height).toBeUndefined();
    expect(nextNodes[0]?.handles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'params',
          type: 'target',
        }),
        expect.objectContaining({
          id: 'rows',
          type: 'source',
        }),
      ]),
    );
  });

  it('does not render the document-level config panel inside the canvas layer', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    render(
      <GatewayCanvas
        documentId="api-meta"
        documentName="Meta API"
        nodes={[]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
        documentMeta={{
          taskType: 'G',
          routeUrl: '/meta',
          requestBodyType: 'obj',
          logLevel: 3,
          exitWhenError: false,
        }}
        onDocumentMetaChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(document.querySelector('.react-flow__viewport')).toBeInTheDocument();
    });

    expect(screen.queryByText('接口配置')).not.toBeInTheDocument();
  });

  it('renders dynamic branch outputs from branch conditions', async () => {
    vi.stubGlobal('ResizeObserver', ResizeObserverMock);
    vi.stubGlobal('DOMMatrixReadOnly', DOMMatrixReadOnlyMock);

    const branchNode: GatewayNode = {
      id: 'branch-1',
      type: 'branch',
      position: { x: 120, y: 100 },
      width: 200,
      height: 60,
      data: {
        kind: 'branch',
        label: '条件分支',
        config: {
          conditions: [
            { id: 'condition-1', name: '库存足够', expression: '${stock > 0}', order: 1 },
            { id: 'condition-2', name: '需要补货', expression: '${stock == 0}', order: 2 },
          ],
          elseBranch: true,
        },
      },
    } as GatewayNode;

    render(
      <GatewayCanvas
        nodes={[branchNode]}
        edges={[]}
        onNodesChange={vi.fn()}
        onEdgesChange={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('库存足够')).toBeInTheDocument();
      expect(screen.getByText('需要补货')).toBeInTheDocument();
      expect(screen.getByText('否则')).toBeInTheDocument();
    });
  });
});
