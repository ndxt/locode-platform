import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasRendererHostRuntime } from '@shenbi/editor-plugin-api';
import { FlowCanvas } from './FlowCanvas';
import { flowDocumentToGraph } from '../flow-document';
import type { FlowDocumentSchema } from '../types';

vi.mock('@shenbi/editor-ui', () => ({ CanvasToolRail: () => null, CanvasZoomHud: () => null }));
vi.mock('@xyflow/react', async (load) => {
  const actual = await load<typeof import('@xyflow/react')>();
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ReactFlow: () => null,
  };
});

afterEach(cleanup);

describe('workflow diagnostic reveal', () => {
  it('selects node, edge and document properties without changing the graph', async () => {
    const document: FlowDocumentSchema = {
      id: 'file',
      name: 'Draft',
      type: 'workflow-flow',
      attrs: {},
      nodes: [
        { id: 'start', type: 'start', x: 0, y: 0, properties: {} },
        { id: 'end', type: 'end', x: 0, y: 200, properties: {} },
      ],
      edges: [{ id: 'edge', startNodeId: 'start', endNodeId: 'end', properties: {} }],
    };
    const graph = flowDocumentToGraph(document);
    const change = vi.fn();
    const select = vi.fn();
    let runtime: CanvasRendererHostRuntime | null = null;
    render(
      <FlowCanvas
        documentSnapshot={document}
        nodes={graph.nodes}
        edges={graph.edges}
        stages={[]}
        selectedElement={{ kind: 'document' }}
        onNodesChange={change}
        onEdgesChange={change}
        onStagesChange={change}
        onGraphChange={change}
        onSelectElement={select}
        onCanvasRuntimeReady={(value) => {
          runtime = value;
        }}
      />,
    );
    await waitFor(() => expect(runtime?.revealDiagnostic).toBeTypeOf('function'));
    const reveal = (target: { path: string; nodeId?: string; edgeId?: string }) =>
      runtime!.revealDiagnostic!({ code: 'TEST', level: 'error', messageKey: 'test', target });
    await act(async () => {
      expect(await reveal({ path: '/nodes/0/properties/optCode', nodeId: 'start' })).toBe(
        'revealed',
      );
    });
    expect(select).toHaveBeenLastCalledWith({ kind: 'node', id: 'start' }, true);
    await act(async () => {
      expect(await reveal({ path: '/edges/0/properties/timeLimit', edgeId: 'edge' })).toBe(
        'revealed',
      );
    });
    expect(select).toHaveBeenLastCalledWith({ kind: 'edge', id: 'edge' }, true);
    await act(async () => {
      expect(await reveal({ path: '/attrs/warningParam' })).toBe('revealed');
    });
    expect(select).toHaveBeenLastCalledWith({ kind: 'document' }, true);
    expect(await reveal({ path: '/nodes/0', nodeId: 'deleted' })).toBe('unsupported');
    expect(change).not.toHaveBeenCalled();
  });
});
