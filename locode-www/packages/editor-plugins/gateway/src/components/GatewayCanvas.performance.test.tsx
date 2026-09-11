import React, { useState } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { GatewayCanvas } from './GatewayCanvas';
import { GatewayEditor } from './GatewayEditor';
const capture = vi.hoisted(() => ({ flow: null as any }));
vi.mock('@xyflow/react', async (original) => ({
  ...(await original<any>()),
  ReactFlow: (props: any) => {
    capture.flow = props;
    return null;
  },
}));
afterEach(cleanup);
function makeNodes(n = 10) {
  return Array.from({ length: n }, (_, i) => ({
    id: `query-${i}`,
    type: 'query',
    position: { x: i * 250, y: 0 },
    data: { kind: 'query', label: `Q${i}`, config: { tableId: 't1', queryType: 'list' } },
  }));
}
it('counts repeated metadata lookups on drag-only frames', async () => {
  const execute = vi.fn(async () => ({ kind: 'object', properties: { id: { kind: 'string' } } }));
  const pc = { commands: { execute } };
  function Harness() {
    const [nodes, setNodes] = useState(makeNodes());
    return (
      <GatewayCanvas
        documentId="probe-drag"
        nodes={nodes as any}
        edges={[]}
        onNodesChange={setNodes as any}
        onEdgesChange={() => {}}
        pluginContext={pc as any}
      />
    );
  }
  await act(async () => {
    render(<Harness />);
  });
  const initial = execute.mock.calls.length;
  for (let i = 0; i < 20; i++)
    await act(async () => {
      capture.flow.onNodesChange([
        { id: 'query-0', type: 'position', position: { x: i + 1, y: 1 }, dragging: true },
      ]);
    });
  expect(initial).toBe(1);
  expect(execute.mock.calls.length - initial).toBe(0);
});
it('edge selection does not submit document or mark dirty', async () => {
  const replaceDocument = vi.fn();
  const markDirty = vi.fn();
  const doc = {
    id: 'probe-edge',
    name: 'probe',
    type: 'api-gateway',
    nodes: [
      { id: 'start', kind: 'start', label: 'start', position: { x: 0, y: 0 }, config: {} },
      { id: 'end', kind: 'end', label: 'end', position: { x: 250, y: 0 }, config: {} },
    ],
    edges: [
      { id: 'e1', source: 'start', sourceHandle: 'request', target: 'end', targetHandle: 'result' },
    ],
  };
  const ctx = {
    replaceDocument,
    markDirty,
    reportUndoRedoState: vi.fn(),
    onSaveRequest: () => () => {},
    onUndoRequest: () => () => {},
    onRedoRequest: () => () => {},
  };
  await act(async () => {
    render(<GatewayEditor documentSchema={doc as any} documentContext={ctx as any} />);
  });
  replaceDocument.mockClear();
  markDirty.mockClear();
  await act(async () => {
    capture.flow.onEdgesChange([{ id: 'e1', type: 'select', selected: true }]);
  });
  expect(replaceDocument).not.toHaveBeenCalled();
  expect(markDirty).not.toHaveBeenCalledWith(true);
});
