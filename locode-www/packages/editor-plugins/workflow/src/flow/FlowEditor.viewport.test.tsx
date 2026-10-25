import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RendererDocumentProvider } from '@shenbi/editor-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flowDocumentToGraph } from '../flow-document';
import { getFlowInspectorState } from '../flow-store';
import { getFlowVisualBounds } from '../flow-visual-bounds';
import type { FlowDocumentSchema } from '../types';
import { FlowEditor } from './FlowEditor';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FlowEditor initial viewport', () => {
  it('fits a saved large design once without dirtying it, then preserves user zoom through property edits and resize', async () => {
    let width = 0;
    let height = 0;
    const resizeCallbacks = new Set<() => void>();
    // Exercise the real editor, history and React Flow. Only browser sizing is
    // supplied for jsdom, including the initially hidden tab becoming visible.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(136);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(58);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height);
    vi.stubGlobal(
      'ResizeObserver',
      class implements ResizeObserver {
        private observed = new Set<Element>();
        constructor(private callback: ResizeObserverCallback) {}
        private notify = () => {
          if (this.observed.size) {
            const entries: ResizeObserverEntry[] = [...this.observed].map((target) => {
              const size = { inlineSize: target.clientWidth, blockSize: target.clientHeight };
              return {
                target,
                contentRect: new DOMRectReadOnly(0, 0, target.clientWidth, target.clientHeight),
                borderBoxSize: [size],
                contentBoxSize: [size],
                devicePixelContentBoxSize: [size],
              };
            });
            this.callback(entries, this);
          }
        };
        observe(target: Element) {
          this.observed.add(target);
          resizeCallbacks.add(this.notify);
          queueMicrotask(this.notify);
        }
        unobserve(target: Element) {
          this.observed.delete(target);
        }
        disconnect() {
          this.observed.clear();
          resizeCallbacks.delete(this.notify);
        }
      },
    );
    const source: FlowDocumentSchema = {
      id: 'design-viewport-regression',
      name: '宽流程设计',
      type: 'workflow-flow',
      attrs: { flowDesc: '原说明' },
      layout: { version: 1, direction: 'vertical', engineVersion: 'saved-design' },
      viewport: { x: 9000, y: 9000, zoom: 2 },
      nodes: [
        {
          id: 'business',
          type: 'commonly',
          x: 100,
          y: 100,
          properties: { nodeName: '申请审核', nodeType: 'C' },
          layout: { version: 1, mode: 'manual' },
        },
        {
          id: 'end',
          type: 'end',
          x: 5000,
          y: 240,
          properties: { nodeName: '结束', nodeType: 'F' },
          layout: { version: 1, mode: 'manual' },
        },
      ],
      edges: [
        {
          id: 'saved-route',
          startNodeId: 'business',
          endNodeId: 'end',
          properties: { transName: '外侧连线' },
          layout: {
            version: 1,
            mode: 'manual',
            sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
            targetPort: { side: 'top', offset: 0.5, mode: 'manual' },
            points: [
              { x: 168, y: 158 },
              { x: 168, y: 800 },
              { x: 6000, y: 800 },
              { x: 6000, y: 200 },
              { x: 5016, y: 200 },
              { x: 5016, y: 240 },
            ],
            labelPoint: { x: 6000, y: 500 },
          },
        },
      ],
    };
    const sourceBefore = JSON.stringify(source);
    const graph = flowDocumentToGraph(source);
    const bounds = getFlowVisualBounds(graph.nodes, graph.edges);
    const provider = new RendererDocumentProvider({ fileId: source.id, fileType: 'flow' });
    const { container } = render(
      <FlowEditor fileId={source.id} documentSchema={source} documentContext={provider} />,
    );
    const readViewport = () => {
      const transform =
        container.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform;
      const values = transform.match(
        /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/,
      );
      expect(values).not.toBeNull();
      return { x: Number(values![1]), y: Number(values![2]), zoom: Number(values![3]) };
    };
    const workingDocument = () => provider.getWorkingDocument() as FlowDocumentSchema;
    const designLayout = (document: FlowDocumentSchema) => ({
      layout: document.layout,
      viewport: document.viewport,
      nodes: document.nodes.map(({ id, x, y, layout }) => ({ id, x, y, layout })),
      edges: document.edges.map(({ id, startNodeId, endNodeId, layout }) => ({
        id,
        startNodeId,
        endNodeId,
        layout,
      })),
    });
    await waitFor(() => expect(workingDocument()).toMatchObject({ id: source.id }));
    const initialDocument = structuredClone(workingDocument());
    const initialLayout = designLayout(initialDocument);
    expect(initialLayout).toEqual(designLayout(source));
    expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false });

    await act(async () => {
      width = 800;
      height = 440;
      resizeCallbacks.forEach((notify) => notify());
    });
    await waitFor(() => {
      const { x, y, zoom } = readViewport();
      expect(zoom).toBeGreaterThan(0);
      expect(zoom).toBeLessThan(0.2);
      expect(x + bounds.x * zoom).toBeGreaterThanOrEqual(0);
      expect(y + bounds.y * zoom).toBeGreaterThanOrEqual(0);
      expect(x + (bounds.x + bounds.width) * zoom).toBeLessThanOrEqual(width);
      expect(y + (bounds.y + bounds.height) * zoom).toBeLessThanOrEqual(height);
    });
    await waitFor(() => expect(container.querySelectorAll('.react-flow__edge')).toHaveLength(1));
    expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false });
    expect(workingDocument()).toEqual(initialDocument);

    fireEvent.click(container.querySelector('.canvas-zoom-hud__scale')!);
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    await waitFor(() => expect(readViewport().zoom).toBe(0.5));
    const userViewport = readViewport();
    const canvas = container.querySelector('.flow-canvas');
    expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false });
    expect(workingDocument()).toEqual(initialDocument);

    // Use the real inspector's edit callback: only the description is authored.
    expect(getFlowInspectorState().onAttrsChange).toBeTypeOf('function');
    await act(async () => getFlowInspectorState().onAttrsChange!({ flowDesc: '更新说明' }));
    await waitFor(() => expect(workingDocument().attrs.flowDesc).toBe('更新说明'));
    expect(provider.getState()).toMatchObject({ isDirty: true, canUndo: true });
    expect(designLayout(workingDocument())).toEqual(initialLayout);
    await act(async () => {
      width = 1100;
      height = 600;
      resizeCallbacks.forEach((notify) => notify());
    });
    await act(async () => {
      // A wrongly repeated fit animates for 180ms; observe its final state.
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    expect(container.querySelector('.flow-canvas')).toBe(canvas);
    expect(readViewport()).toEqual(userViewport);
    expect(designLayout(workingDocument())).toEqual(initialLayout);

    // One undo removes the single property edit: viewport changes must not add
    // history entries or dirty the originally saved design.
    await act(async () => provider.undo());
    await waitFor(() =>
      expect(provider.getState()).toMatchObject({ isDirty: false, canUndo: false }),
    );
    expect(workingDocument()).toEqual(initialDocument);
    expect(readViewport()).toEqual(userViewport);
    expect(JSON.stringify(source)).toBe(sourceBefore);
  });
});
