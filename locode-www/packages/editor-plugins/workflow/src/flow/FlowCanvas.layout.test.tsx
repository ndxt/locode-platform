import React, { useEffect, useMemo, useState } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutWorkflow, routeWorkflow, type WorkflowLayoutResult } from '@shenbi/workflow-layout';
import { FlowCanvas } from './FlowCanvas';
import { flowDocumentToGraph, flowGraphToDocument, normalizeFlowDocument } from '../flow-document';
import { mergeFlowNodePort, applyFlowNodePortToEdges } from '../flow-node-ports';
import { updateFlowEdgeAnchors } from '../flow-edge-layout';
import { useFlowHistory } from '../hooks/useFlowHistory';
import { requestFlowLayout } from '../flow-layout-client';
import type { FlowCanvasNode, FlowDocumentSchema, FlowSelection } from '../types';
import type { NodeChange } from '@xyflow/react';

let canvasProps: {
  nodes: FlowCanvasNode[];
  onNodesChange: (changes: NodeChange<FlowCanvasNode>[]) => void;
  onMoveEnd: () => void;
};

vi.mock('../flow-layout-client', () => ({ requestFlowLayout: vi.fn() }));
vi.mock('@shenbi/editor-ui', () => ({
  CanvasToolRail: ({ actions }: { actions: { id: string; title: string; onClick(): void }[] }) => (
    <nav>
      {actions.map((action) => (
        <button key={action.id} onClick={action.onClick}>
          {action.title}
        </button>
      ))}
    </nav>
  ),
  CanvasZoomHud: () => null,
}));
vi.mock('@xyflow/react', async (load) => {
  const actual = await load<typeof import('@xyflow/react')>();
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ReactFlow: (props: typeof canvasProps) => {
      canvasProps = props;
      return (
        <div data-testid="visible-layout">
          {props.nodes.map((node) => `${node.id}:${node.position.x}`).join(',')}
        </div>
      );
    },
  };
});

const document: FlowDocumentSchema = {
  id: 'preview',
  name: 'Preview',
  type: 'workflow-flow',
  attrs: { layoutDirection: 'vertical' },
  nodes: [
    { id: 'a', type: 'commonly', x: 100, y: 100, properties: { nodeName: 'A', nodeType: 'C' } },
  ],
  edges: [],
};
function candidate(
  input: FlowDocumentSchema,
  status: WorkflowLayoutResult['status'] = 'candidate',
): WorkflowLayoutResult<FlowDocumentSchema> {
  const metrics = {
    area: 100,
    width: 10,
    height: 10,
    crossings: 0,
    bends: 0,
    totalLength: 0,
    localBalance: 0,
    displacement: 0,
    score: 0,
  };
  return {
    document: {
      ...input,
      nodes: input.nodes.map((node) => ({ ...node, x: status === 'candidate' ? 500 : node.x })),
    },
    status,
    version: 'test',
    quality: { issues: [] } as unknown as WorkflowLayoutResult['quality'],
    changes: {
      nodeIds: status === 'candidate' ? ['a'] : [],
      edgeIds: [],
      groupIds: [],
      stageIds: [],
    },
    protection: [],
    metrics: { before: metrics, after: metrics },
  };
}
function Harness({
  snapshot = document,
  directionRequest,
  selection = { kind: 'node', id: 'a' },
}: {
  snapshot?: FlowDocumentSchema;
  directionRequest?: { direction: 'vertical' | 'horizontal'; token: number };
  selection?: FlowSelection;
}) {
  const history = useFlowHistory(snapshot);
  useEffect(() => history.reset(snapshot), [snapshot]);
  const graph = useMemo(() => flowDocumentToGraph(history.document), [history.document]);
  const [nodes, setNodes] = useState(graph.nodes),
    [edges, setEdges] = useState(graph.edges);
  useEffect(() => {
    setNodes(graph.nodes);
    setEdges(graph.edges);
  }, [graph]);
  return (
    <>
      <output data-testid="dirty">{String(history.isDirty)}</output>
      <output data-testid="saved-x">{history.document.nodes[0]!.x}</output>
      <output data-testid="canonical-document">{JSON.stringify(history.document)}</output>
      <button onClick={history.undo}>撤销布局</button>
      <button onClick={history.redo}>重做布局</button>
      <FlowCanvas
        documentSnapshot={history.document}
        layoutDirectionRequest={directionRequest}
        nodes={nodes}
        edges={edges}
        stages={[]}
        stageLayoutDirection="vertical"
        selectedElement={selection}
        onSelectElement={() => {}}
        onNodesChange={setNodes}
        onEdgesChange={setEdges}
        onStagesChange={() => {}}
        onGraphChange={(nextNodes, nextEdges, stages, layout, canonicalDocument) =>
          history.pushState(
            canonicalDocument ??
              flowGraphToDocument({
                sourceDocument: history.document,
                id: snapshot.id,
                name: snapshot.name,
                attrs: snapshot.attrs,
                nodes: nextNodes,
                edges: nextEdges,
                stages,
                layout,
              }),
          )
        }
      />
    </>
  );
}
async function requestPreview() {
  fireEvent.click(screen.getByRole('button', { name: '整理选中部分' }));
  fireEvent.click(screen.getAllByRole('button', { name: '整理布局' }).at(-1)!);
  await screen.findByRole('button', { name: '应用布局' });
}
afterEach(() => vi.clearAllMocks());

describe('workflow layout preview transaction', () => {
  it('discards an unfinished drag when the host replaces the document', async () => {
    const app = render(<Harness />);
    act(() =>
      canvasProps.onNodesChange([
        { id: 'a', type: 'position', position: { x: 250, y: 100 }, dragging: true },
      ]),
    );
    expect(screen.getByTestId('visible-layout')).toHaveTextContent('a:250');
    const server = {
      ...document,
      nodes: document.nodes.map((node) => ({
        ...node,
        x: 700,
        properties: { ...node.properties, nodeName: 'Server node' },
      })),
    };
    app.rerender(<Harness snapshot={server} />);
    expect(screen.getByTestId('visible-layout')).toHaveTextContent('a:700');
    act(() => canvasProps.onMoveEnd());
    expect(screen.getByTestId('canonical-document')).toHaveTextContent('Server node');
    expect(screen.getByTestId('saved-x')).toHaveTextContent('700');
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });

  it('applies a real scoped candidate without rewriting protected nodes or display caches, and preserves port edits on save', async () => {
    const base = normalizeFlowDocument({
      id: 'real',
      name: '真实布局',
      type: 'workflow-flow',
      attrs: { flowName: '真实布局', layoutDirection: 'vertical' },
      nodes: [0, 1, 2, 3].map((index) => ({
        id: `n${index}`,
        type: 'commonly',
        x: 0,
        y: index * 160,
        properties: { nodeName: `n${index}`, nodeType: 'C', label: '交互操作' },
        layout: { version: 1, mode: 'auto' },
      })),
      edges: [0, 1, 2].map((index) => ({
        id: `e${index}`,
        startNodeId: `n${index}`,
        endNodeId: `n${index + 1}`,
        properties: {},
      })),
    });
    const ready = (await routeWorkflow(base)).document;
    for (const node of ready.nodes) delete node.ports;
    ready.nodes[0]!.layout!.fixed = true;
    ready.nodes[1]!.y = 200;
    ready.nodes[2]!.y = 200;
    vi.mocked(requestFlowLayout).mockImplementation((input, options) =>
      layoutWorkflow(input, options?.layoutOptions),
    );
    render(<Harness snapshot={ready} selection={{ kind: 'nodes', ids: ['n1', 'n2'] }} />);
    fireEvent.click(screen.getByRole('button', { name: '整理选中部分' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: '布局工具' })).getByRole('button', {
        name: '整理选中部分',
      }),
    );
    // Wait for the real layout computation before asserting its ready controls.
    await act(async () => {
      await vi.mocked(requestFlowLayout).mock.results.at(-1)!.value;
    });
    const apply = await screen.findByRole('button', { name: '应用布局' });
    expect(apply).toBeEnabled();
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
    fireEvent.click(apply);
    const readDocument = () =>
      JSON.parse(screen.getByTestId('canonical-document').textContent!) as FlowDocumentSchema;
    const applied = readDocument();
    expect(applied.nodes[0]).toEqual(ready.nodes[0]);
    expect(applied.nodes[3]).toEqual(ready.nodes[3]);
    expect(applied.nodes.map((node) => node.properties)).toEqual(
      ready.nodes.map((node) => node.properties),
    );
    expect(applied.nodes.slice(1, 3).map((node) => node.y)).not.toEqual([200, 200]);
    const graph = flowDocumentToGraph(applied);
    const saved = flowGraphToDocument({ ...applied, ...graph, sourceDocument: applied });
    expect(saved).toEqual(applied);
    fireEvent.click(screen.getByRole('button', { name: '撤销布局' }));
    expect(readDocument()).toEqual(ready);
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
    fireEvent.click(screen.getByRole('button', { name: '重做布局' }));
    expect(readDocument()).toEqual(applied);

    // A deliberate port gesture is persisted on its edge, even though its
    // original node had no ports field and display hydration created one.
    const sourceEdge = graph.edges[0]!;
    const sourceNode = graph.nodes.find((node) => node.id === sourceEdge.source)!;
    const port = {
      ...sourceNode.data.ports!.find((item) => item.id === sourceEdge.sourceHandle)!,
      side: 'right' as const,
      offset: 0.25,
      mode: 'manual' as const,
    };
    const movedNodes = mergeFlowNodePort(graph.nodes, sourceNode.id, port);
    const movedEdges = updateFlowEdgeAnchors(
      applyFlowNodePortToEdges(graph.edges, sourceNode.id, port),
      movedNodes,
      'vertical',
    );
    const manualSaved = flowGraphToDocument({
      ...applied,
      nodes: movedNodes,
      edges: movedEdges,
      sourceDocument: applied,
    });
    expect(manualSaved.nodes[0]!.ports).toBeUndefined();
    expect(manualSaved.edges[0]!.layout!.sourcePort).toMatchObject({
      side: 'right',
      offset: 0.25,
      mode: 'manual',
    });
    const reopened = flowDocumentToGraph(manualSaved);
    expect(reopened.nodes.find((node) => node.id === 'n0')!.data.ports).toContainEqual(
      expect.objectContaining({ side: 'right', offset: 0.25, mode: 'manual' }),
    );
  });

  it('previews without dirtying, toggles original, and applies as one undoable operation', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input));
    render(<Harness />);
    await requestPreview();
    expect(screen.getByTestId('visible-layout')).toHaveTextContent('a:500');
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
    expect(screen.getByTestId('saved-x')).toHaveTextContent('100');
    fireEvent.click(screen.getByRole('button', { name: '原图' }));
    expect(screen.getByTestId('visible-layout')).toHaveTextContent('a:100');
    fireEvent.click(screen.getByRole('button', { name: '应用布局' }));
    expect(screen.getByTestId('dirty')).toHaveTextContent('true');
    expect(screen.getByTestId('saved-x')).toHaveTextContent('500');
    fireEvent.click(screen.getByRole('button', { name: '撤销布局' }));
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
    expect(screen.getByTestId('saved-x')).toHaveTextContent('100');
    fireEvent.click(screen.getByRole('button', { name: '重做布局' }));
    expect(screen.getByTestId('saved-x')).toHaveTextContent('500');
  });
  it('cancels a preview without changing content and leaves no-op results unapplied', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input));
    render(<Harness />);
    await requestPreview();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.getByTestId('visible-layout')).toHaveTextContent('a:100');
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input, 'unchanged'));
    await requestPreview();
    expect(screen.getByRole('button', { name: '应用布局' })).toBeDisabled();
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });
  it('discards a delayed candidate after an external same-file snapshot replaces its base', async () => {
    let finish!: (result: WorkflowLayoutResult<FlowDocumentSchema>) => void;
    vi.mocked(requestFlowLayout).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const app = render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '整理选中部分' }));
    fireEvent.click(screen.getAllByRole('button', { name: '整理布局' }).at(-1)!);
    app.rerender(<Harness snapshot={{ ...document, name: 'remote' }} />);
    await act(async () => finish(candidate(document)));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '应用布局' })).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('saved-x')).toHaveTextContent('100');
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });
  it('requests an explicit all-graph rearrangement preview for direction changes', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input));
    render(<Harness directionRequest={{ direction: 'horizontal', token: 1 }} />);
    await screen.findByRole('button', { name: '应用布局' });
    expect(requestFlowLayout).toHaveBeenCalledWith(
      expect.objectContaining({ attrs: { layoutDirection: 'vertical' } }),
      expect.objectContaining({
        layoutOptions: {
          operation: 'rearrange',
          direction: 'horizontal',
          scope: { type: 'all' },
          manualRoutes: 'preserve',
        },
      }),
    );
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });

  it('uses only the selected scope and requires an explicit request to recalculate manual routes', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '整理选中部分' }));
    expect(screen.getByRole('checkbox', { name: '重新计算手工连线' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: '重新计算手工连线' }));
    fireEvent.click(
      within(screen.getByRole('region', { name: '布局工具' })).getByRole('button', {
        name: '整理选中部分',
      }),
    );
    await screen.findByRole('button', { name: '应用布局' });
    expect(requestFlowLayout).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        layoutOptions: {
          operation: 'rearrange',
          direction: 'vertical',
          scope: { type: 'selection', nodeIds: ['a'], groupIds: [], stageIds: [] },
          manualRoutes: 'reset',
        },
      }),
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: '应用布局' })).not.toBeInTheDocument();
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });

  it('keeps blocked candidates unapplied and invalidates ready previews on document replacement', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input, 'blocked'));
    const app = render(<Harness />);
    await requestPreview();
    expect(screen.getByRole('button', { name: '应用布局' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    vi.mocked(requestFlowLayout).mockImplementation(async (input) => candidate(input));
    await requestPreview();
    app.rerender(<Harness snapshot={{ ...document, id: 'different-file' }} />);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: '应用布局' })).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('dirty')).toHaveTextContent('false');
  });
});
