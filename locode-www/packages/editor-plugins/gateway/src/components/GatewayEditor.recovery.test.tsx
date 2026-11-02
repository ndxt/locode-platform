import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { NodeChange } from '@xyflow/react';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { GatewayEditor } from './GatewayEditor';
import type { GatewayDocumentSchema, GatewayNode } from '../types';

let canvasProps: {
  nodes: GatewayNode[];
  onNodesChange: (changes: NodeChange<GatewayNode>[]) => void;
  onMoveEnd: () => void;
};
vi.mock('@xyflow/react', async (load) => {
  const actual = await load<typeof import('@xyflow/react')>();
  return {
    ...actual,
    ReactFlowProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    ReactFlow: (props: typeof canvasProps) => {
      canvasProps = props;
      return <div />;
    },
  };
});
afterEach(cleanup);

it('does not report an external saved body as a new local edit while adopting it', async () => {
  const initial: GatewayDocumentSchema = {
    id: 'api-external-saved-body',
    name: 'API',
    type: 'api-gateway',
    edges: [],
    nodes: [],
  };
  const provider = new RendererDocumentProvider({
    fileId: initial.id,
    docType: 'api',
    initialContent: initial,
  });
  const markDirty = vi.spyOn(provider, 'markDirty');
  function Host({ content }: { content: GatewayDocumentSchema }) {
    React.useEffect(() => {
      provider.notifySaved(content);
    }, [content]);
    return <GatewayEditor documentSchema={content} documentContext={provider} />;
  }
  const app = render(<Host content={initial} />);
  await waitFor(() => expect(provider.getWorkingDocument()).toMatchObject({ nodes: [] }));
  markDirty.mockClear();
  const server: GatewayDocumentSchema = { ...initial, params: { server: true } };
  act(() => {
    provider.replaceDocument(server);
    app.rerender(<Host content={server} />);
  });
  expect(provider.getWorkingDocument()).toMatchObject({ params: { server: true } });
  expect(provider.getState().isDirty).toBe(false);
  expect(markDirty.mock.calls.some(([dirty]) => dirty)).toBe(false);
});

it('does not replay a pending API node drag after choosing a replacement document', async () => {
  const initial: GatewayDocumentSchema = {
    id: 'api-pending-drag',
    name: 'API',
    type: 'api-gateway',
    edges: [],
    nodes: [
      {
        id: 'script',
        kind: 'script',
        label: 'Local node',
        position: { x: 10, y: 20 },
        config: { script: 'return 1;' },
      },
    ],
  };
  const provider = new RendererDocumentProvider({ fileId: initial.id, docType: 'api' });
  const app = render(<GatewayEditor documentSchema={initial} documentContext={provider} />);
  await waitFor(() => expect(canvasProps.nodes).toHaveLength(1));
  act(() =>
    canvasProps.onNodesChange([
      { id: 'script', type: 'position', position: { x: 250, y: 20 }, dragging: true },
    ]),
  );
  const server = {
    ...initial,
    nodes: initial.nodes.map((node) => ({
      ...node,
      label: 'Server node',
      position: { x: 700, y: 20 },
    })),
  };
  provider.replaceDocument(server);
  app.rerender(<GatewayEditor documentSchema={server} documentContext={provider} />);
  await waitFor(() =>
    expect(provider.getWorkingDocument()).toMatchObject({ nodes: [{ label: 'Server node' }] }),
  );
  act(() => canvasProps.onMoveEnd());
  expect(provider.getWorkingDocument()).toMatchObject({
    nodes: [{ label: 'Server node', position: { x: 700, y: 20 } }],
  });
  expect(provider.getState().isDirty).toBe(false);
});
