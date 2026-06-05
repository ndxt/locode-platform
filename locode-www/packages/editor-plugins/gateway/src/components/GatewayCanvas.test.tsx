import React from 'react';
import '@testing-library/jest-dom/vitest';
import { Position } from '@xyflow/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  GatewayCanvas,
  buildGatewayDisplayEdges,
  buildGatewayFlowNodes,
  createGatewayNodeId,
  shouldDeferNodeDocumentEmit,
  shouldEmitNodeDocumentImmediately,
} from './GatewayCanvas';
import { buildGatewayAutoLayout } from './gateway-auto-layout';
import { clearGatewayInspectorState, useGatewayInspectorState } from './gateway-inspector-state';
import { buildGatewayNodeHandles, type GatewayEdge, type GatewayNode } from '../types';
import { createDefaultGatewayDocument, gatewayDocumentToGraph } from '../gateway-document';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
  clearGatewayInspectorState();
});

class ResizeObserverMock {
  observe() {}
  disconnect() {}
  unobserve() {}
}

class DOMMatrixReadOnlyMock {
  m22 = 1;

  constructor(_transform?: string) {}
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
    setDragImage() {},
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

describe('GatewayCanvas', () => {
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

    expect(screen.getByTitle('Selection Tool (V)')).toBeInTheDocument();
    expect(screen.getByTitle('Hand Tool (H)')).toBeInTheDocument();
    expect(screen.getByTitle('自动布局')).toBeInTheDocument();
    expect(screen.queryByTitle('布局方向')).not.toBeInTheDocument();
    expect(screen.getByTitle('Fit Graph (Shift+1)')).toBeInTheDocument();
    expect(screen.getByTitle('Focus Selected Nodes (Shift+3)')).toBeInTheDocument();
  });

  it('opens the auto-layout direction menu after pressing the layout button for one second', () => {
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
    fireEvent.pointerDown(autoLayoutButton, { button: 0 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.pointerUp(autoLayoutButton);
    fireEvent.click(autoLayoutButton);

    expect(screen.getByRole('menu', { name: '自动布局方向' })).toBeInTheDocument();
    expect(onNodesChange).not.toHaveBeenCalled();
    expect(screen.getByRole('menuitem', { name: '横向布局' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '纵向布局' })).toBeInTheDocument();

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
    fireEvent.pointerDown(autoLayoutButton, { button: 0 });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    fireEvent.pointerUp(autoLayoutButton);
    fireEvent.click(autoLayoutButton);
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

    fireEvent.pointerDown(screen.getByTitle('自动布局'), { button: 0 });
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
