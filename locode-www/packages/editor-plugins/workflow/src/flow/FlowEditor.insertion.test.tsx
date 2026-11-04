import React, { useEffect } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactFlowInstance, ReactFlowProps } from '@xyflow/react';
import { FlowEditor } from './FlowEditor';
import { useFlowCanvasCallbacks } from './FlowCanvasContext';
import { buildFlowPaletteAssets } from '../palette';
import { getFlowInspectorState } from '../flow-store';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowNodeSelectorPanelProps,
} from '../types';

// Keep the real editor, canvas handlers, macro constructor, history and save provider.
// Only the browser graph surface and node selector are replaced with deterministic gestures.
vi.mock('@xyflow/react', async (load) => {
  const actual = await load<typeof import('@xyflow/react')>();
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ReactFlow: (props: ReactFlowProps<FlowCanvasNode, FlowCanvasEdge>) => {
      const callbacks = useFlowCanvasCallbacks();
      useEffect(() => {
        props.onInit?.({
          screenToFlowPosition: ({ x, y }: { x: number; y: number }) => ({
            x: x ?? 100,
            y: y ?? 80,
          }),
          setViewport: async () => true,
        } as unknown as ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge>);
      }, []);
      return (
        <div data-testid="graph-surface" onDrop={props.onDrop}>
          {props.edges?.map((edge) => (
            <button
              key={edge.id}
              onClick={() =>
                callbacks.onAddNodeFromEdge?.({
                  edgeId: edge.id,
                  position: { x: 100, y: 200 },
                })
              }
            >
              Insert into {edge.id}
            </button>
          ))}
        </div>
      );
    },
  };
});

vi.mock('./FlowNodeSelectorPanel', () => ({
  FlowNodeSelectorPanel: ({ onSelectNode }: FlowNodeSelectorPanelProps) => (
    <button onClick={() => onSelectNode('auto')}>Insert automatic task</button>
  ),
}));

afterEach(cleanup);

function sourceDocument(withStage: boolean): FlowDocumentSchema {
  return {
    id: 'insertion-regression',
    name: 'Insertion regression',
    type: 'workflow-flow',
    attrs: {},
    stages: withStage
      ? [{ stageCode: 'review', stageName: 'Review', laneY: 0, laneHeight: 260, stageOrder: 1 }]
      : [],
    nodes: [
      {
        id: 'start',
        type: 'start',
        x: 100,
        y: 50,
        properties: { stageCode: withStage ? 'review' : undefined },
      },
      {
        id: 'end',
        type: 'end',
        x: 100,
        y: 180,
        properties: { stageCode: withStage ? 'review' : undefined },
      },
    ],
    edges: [
      {
        id: 'existing-route',
        startNodeId: 'start',
        endNodeId: 'end',
        properties: { transName: 'Existing route', transCondition: 'businessFlag' },
      },
    ],
  };
}

function mountEditor(initial: FlowDocumentSchema) {
  const provider = new RendererDocumentProvider({
    fileId: initial.id,
    docType: 'flow',
    initialContent: initial,
  });
  const view = render(
    <FlowEditor fileId={initial.id} documentSchema={initial} documentContext={provider} />,
  );
  const read = () => provider.getWorkingDocument() as FlowDocumentSchema;
  return { provider, read, ...view };
}

describe('workflow graph insertion transactions', () => {
  it.each([
    ['S', 'L'],
    ['L', 'S'],
  ] as const)(
    'switches object-shaped approval settings from %s to %s with topology, undo and save together',
    async (previousMode, nextMode) => {
      const initial = sourceDocument(false);
      const binding = {
        mode: 'form',
        extension: { keep: true },
        approve: { mode: previousMode, reject: 'end' },
      };
      initial.nodes.push({
        id: 'approval',
        type: 'commonly',
        x: 100,
        y: 280,
        properties: { nodeType: 'C', nodeName: 'Review', nodeCode: 'REVIEW', optParam: binding },
      });
      if (previousMode === 'S') {
        initial.nodes.push({
          id: 'parallel-expansion',
          type: 'instance',
          x: 100,
          y: 170,
          properties: { nodeType: 'G', multiInstType: 'U' },
        });
      }
      initial.edges = [
        {
          id: 'into-approval',
          startNodeId: 'start',
          endNodeId: previousMode === 'S' ? 'parallel-expansion' : 'approval',
          properties: { transName: 'Review entry', transCondition: 'businessFlag' },
        },
        ...(previousMode === 'S'
          ? [
              {
                id: 'expand-approval',
                startNodeId: 'parallel-expansion',
                endNodeId: 'approval',
                properties: {},
              },
            ]
          : []),
        {
          id: 'after-approval',
          startNodeId: 'approval',
          endNodeId: 'end',
          properties: { transName: 'Continue' },
        },
      ];
      const editor = mountEditor(initial);
      await waitFor(() => expect(editor.read()?.nodes).toHaveLength(initial.nodes.length));
      const before = structuredClone(editor.read());
      const nextBinding = { ...binding, approve: { ...binding.approve, mode: nextMode } };

      act(() =>
        getFlowInspectorState().onNodePropertiesChange!('approval', { optParam: nextBinding }),
      );

      await waitFor(() =>
        expect(editor.read().nodes.filter((node) => node.type === 'instance')).toHaveLength(
          nextMode === 'S' ? 1 : 0,
        ),
      );
      const changed = structuredClone(editor.read());
      expect(changed.nodes.find((node) => node.id === 'approval')?.properties.optParam).toEqual(
        nextBinding,
      );
      const expansion = changed.nodes.find((node) => node.type === 'instance');
      expect(changed.edges.find((edge) => edge.id === 'into-approval')).toMatchObject({
        endNodeId: expansion?.id ?? 'approval',
        properties: { transName: 'Review entry', transCondition: 'businessFlag' },
      });
      if (expansion) {
        expect(changed.edges).toContainEqual(
          expect.objectContaining({ startNodeId: expansion.id, endNodeId: 'approval' }),
        );
      }
      expect(changed.edges.find((edge) => edge.id === 'after-approval')).toEqual(
        before.edges.find((edge) => edge.id === 'after-approval'),
      );
      act(() => editor.provider.undo());
      await waitFor(() => expect(editor.read()).toEqual(before));
      act(() => editor.provider.redo());
      await waitFor(() => expect(editor.read()).toEqual(changed));
      await act(async () => editor.provider.save());
      const saved = structuredClone(editor.provider.getDocument()) as FlowDocumentSchema;
      editor.unmount();
      const reopened = mountEditor(saved);
      await waitFor(() => expect(reopened.read().nodes).toEqual(changed.nodes));
      expect(reopened.read().edges).toEqual(changed.edges);
    },
  );

  it.each([
    ['approveParallelMacro', 'S', 3, 2, false],
    ['approveSequentialMacro', 'L', 2, 1, false],
    ['approveDynamicMacro', 'F', 2, 1, false],
    ['approveParallelMacro', 'S', 3, 2, true],
    ['approveSequentialMacro', 'L', 2, 1, true],
    ['approveDynamicMacro', 'F', 2, 1, true],
  ] as const)(
    'persists %s (%s) with %s nodes and %s edges, stages=%s',
    async (type, mode, nodeCount, edgeCount, withStage) => {
      const initial = sourceDocument(withStage);
      const editor = mountEditor(initial);
      await waitFor(() => expect(editor.read()?.edges).toHaveLength(1));
      const before = structuredClone(editor.read());
      const asset = buildFlowPaletteAssets()
        .flatMap((group) => group.assets)
        .find((a) => a.type === type)!;
      fireEvent.drop(screen.getByTestId('graph-surface'), {
        clientX: 100,
        clientY: 80,
        dataTransfer: {
          getData: (mime: string) =>
            mime === 'application/x-shenbi-palette-item' ? JSON.stringify(asset.dragPayload) : '',
        },
      });
      await waitFor(() => expect(editor.read().edges).toHaveLength(1 + edgeCount));
      const inserted = structuredClone(editor.read());
      expect(inserted.nodes).toHaveLength(2 + nodeCount);
      const approval = inserted.nodes.find((node) => node.properties.nodeCode === 'APPROVE')!;
      expect(JSON.parse(String(approval.properties.optParam)).approve.mode).toBe(mode);
      expect(inserted.edges.some((edge) => edge.startNodeId === approval.id)).toBe(true);
      expect(inserted.edges.find((edge) => edge.id === 'existing-route')?.properties).toMatchObject(
        initial.edges[0]!.properties,
      );
      if (withStage) {
        expect(inserted.stages?.[0]?.laneHeight).toBeGreaterThan(260);
      }
      act(() => editor.provider.undo());
      await waitFor(() => expect(editor.read()).toEqual(before));
      act(() => editor.provider.redo());
      await waitFor(() => expect(editor.read()).toEqual(inserted));
      await act(async () => editor.provider.save());
      const saved = structuredClone(editor.provider.getDocument()) as FlowDocumentSchema;
      editor.unmount();
      const reopened = mountEditor(saved);
      await waitFor(() => expect(reopened.read().edges).toHaveLength(1 + edgeCount));
      expect(reopened.read().nodes).toHaveLength(2 + nodeCount);
      expect(reopened.read().stages).toEqual(inserted.stages);
    },
  );

  it('splits an edge and expands its stage in the same undoable saved document', async () => {
    const editor = mountEditor(sourceDocument(true));
    await waitFor(() => expect(editor.read()?.edges).toHaveLength(1));
    const before = structuredClone(editor.read());
    fireEvent.click(screen.getByRole('button', { name: 'Insert into existing-route' }));
    fireEvent.click(screen.getByRole('button', { name: 'Insert automatic task' }));
    await waitFor(() => expect(editor.read().edges).toHaveLength(2));
    const inserted = structuredClone(editor.read());
    const task = inserted.nodes.find((node) => node.type === 'auto')!;
    expect(task).toBeTruthy();
    expect(inserted.edges).toEqual([
      expect.objectContaining({
        startNodeId: 'start',
        endNodeId: task.id,
        properties: expect.objectContaining({
          transName: 'Existing route',
          transCondition: 'businessFlag',
        }),
      }),
      expect.objectContaining({ startNodeId: task.id, endNodeId: 'end' }),
    ]);
    expect(inserted.stages?.[0]?.laneHeight).toBeGreaterThan(260);
    act(() => editor.provider.undo());
    await waitFor(() => expect(editor.read()).toEqual(before));
    act(() => editor.provider.redo());
    await waitFor(() => expect(editor.read()).toEqual(inserted));
    await act(async () => editor.provider.save());
    expect((editor.provider.getDocument() as FlowDocumentSchema).edges).toEqual(inserted.edges);
  });
});
