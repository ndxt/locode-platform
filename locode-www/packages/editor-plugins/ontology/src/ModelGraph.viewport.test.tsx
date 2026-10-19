import React, { useEffect } from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ModelGraph } from './ModelGraph';
import { OntologySessionStore } from './session-store';

const flow = vi.hoisted(() => ({
  fitView: vi.fn().mockResolvedValue(undefined),
  setCenter: vi.fn(),
  getZoom: () => 0.75,
  getNodes: () => [
    { id: 'objects:0', position: { x: 10, y: 20 } },
    { id: 'objects:1', position: { x: 5000, y: 6000 } },
  ],
}));
vi.mock('@xyflow/react', async (original) => ({
  ...(await original<typeof import('@xyflow/react')>()),
  ReactFlow: ({ onInit }: { onInit: (instance: typeof flow) => void }) => {
    useEffect(() => onInit(flow), [onInit]);
    return null;
  },
}));
vi.mock('@shenbi/editor-ui', () => ({ CanvasToolRail: () => null, CanvasZoomHud: () => null }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('keeps fit and selected-node shortcuts while Shift+2 has no canvas action', () => {
  const session = new OntologySessionStore().acquire('model');
  session.update({ selected: ['objects:0'] });
  const { container } = render(
    <ModelGraph
      model={{ objects: [{ id: 'first' }, { id: 'second' }] }}
      state={session.get()}
      session={session}
      readOnly={false}
      layout={{
        loaded: false,
        changed: vi.fn(),
        touch: vi.fn(),
        save: vi.fn(),
        error: '',
        status: '',
      }}
      onReveal={vi.fn()}
      onCreate={vi.fn()}
      onDialog={vi.fn()}
      onInspector={vi.fn()}
      onJSON={vi.fn()}
    />,
  );
  const canvas = container.querySelector('.ontology-model')!;

  fireEvent.keyDown(canvas, { key: '@', code: 'Digit2', shiftKey: true });
  expect(flow.fitView).not.toHaveBeenCalled();
  expect(flow.setCenter).not.toHaveBeenCalled();

  fireEvent.keyDown(canvas, { key: '!', code: 'Digit1', shiftKey: true });
  expect(flow.fitView).toHaveBeenCalledWith({ padding: 0.18, maxZoom: 1, duration: 160 });

  fireEvent.keyDown(canvas, { key: '#', code: 'Digit3', shiftKey: true });
  expect(flow.setCenter).toHaveBeenCalledWith(150, 80, { zoom: 0.75, duration: 160 });
});
