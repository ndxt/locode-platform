import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkflowLayoutResult } from '@shenbi/workflow-layout';
import { flowDocumentToGraph } from '../flow-document';
import { requestFlowLayout } from '../flow-layout-client';
import { getFlowVisualBounds } from '../flow-visual-bounds';
import type { FlowDocumentSchema } from '../types';
import { FlowDefinitionView } from './FlowDefinitionView';

vi.mock('../flow-layout-client', () => ({ requestFlowLayout: vi.fn() }));

const document: FlowDocumentSchema = {
  id: 'historical-flow',
  name: '历史流程',
  type: 'workflow-flow',
  attrs: {},
  nodes: [
    {
      id: 'business',
      type: 'commonly',
      x: 100,
      y: 100,
      properties: { nodeName: '历史业务', nodeType: 'C' },
    },
    { id: 'end', type: 'end', x: 100, y: 240, properties: { nodeName: '结束' } },
  ],
  edges: [{ id: 'legacy-edge', startNodeId: 'business', endNodeId: 'end', properties: {} }],
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FlowDefinitionView isolated browsing', () => {
  it('fits the visible preview with the hand tool once, then preserves user zoom and tool on resize', async () => {
    let width = 0;
    let height = 0;
    const resizeCallbacks = new Set<() => void>();
    // Keep the real canvas and browser interactions; only supply browser sizing.
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(136);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(58);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => height);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private observed = new Set<Element>();
        constructor(private callback: ResizeObserverCallback) {}
        private notify = () => {
          if (this.observed.size)
            this.callback(
              [...this.observed].map((target) => ({ target }) as ResizeObserverEntry),
              this as unknown as ResizeObserver,
            );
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
    const snapshot: FlowDocumentSchema = {
      ...document,
      viewport: { x: 9000, y: 9000, zoom: 2 },
      nodes: [
        { ...document.nodes[0]!, layout: { version: 1, mode: 'manual' } },
        { ...document.nodes[1]!, x: 5000, layout: { version: 1, mode: 'manual' } },
      ],
      edges: [
        {
          id: 'saved-return',
          startNodeId: 'business',
          endNodeId: 'end',
          properties: { transName: '外侧返回线' },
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
    const before = JSON.stringify(snapshot);
    const graph = flowDocumentToGraph(snapshot);
    const bounds = getFlowVisualBounds(graph.nodes, graph.edges);
    const { container, rerender } = render(<FlowDefinitionView document={snapshot} />);
    const readViewport = () => {
      const transform =
        container.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform;
      const values = transform.match(
        /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/,
      );
      expect(values).not.toBeNull();
      return { x: Number(values![1]), y: Number(values![2]), zoom: Number(values![3]) };
    };
    await act(async () => {});
    const canvas = container.querySelector('.flow-canvas')!;
    expect(canvas).toHaveClass('flow-canvas--pan');
    expect(readViewport()).toEqual({ x: 0, y: 0, zoom: 1 });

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
    expect(requestFlowLayout).not.toHaveBeenCalled();

    fireEvent.click(container.querySelector('.canvas-zoom-hud__scale')!);
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    await waitFor(() => expect(readViewport().zoom).toBeCloseTo(0.5, 5));
    fireEvent.click(container.querySelector('.canvas-tool-rail button')!);
    expect(canvas).not.toHaveClass('flow-canvas--pan');
    const userViewport = readViewport();
    await act(async () => {
      width = 1100;
      height = 600;
      resizeCallbacks.forEach((notify) => notify());
    });
    rerender(<FlowDefinitionView document={snapshot} />);
    // A resize-triggered fit animates; wait for it to finish before asserting
    // that the user's viewport survived, rather than observing its first frame.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 220));
    });
    expect(container.querySelector('.flow-canvas')).toBe(canvas);
    expect(canvas).not.toHaveClass('flow-canvas--pan');
    expect(readViewport()).toEqual(userViewport);
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it('disposes a previous snapshot before a late local display routing result arrives', async () => {
    const pending: Array<{
      signal: AbortSignal;
      resolve: (result: WorkflowLayoutResult<FlowDocumentSchema>) => void;
    }> = [];
    vi.mocked(requestFlowLayout).mockImplementation(
      (_document, options) =>
        new Promise((resolve) => {
          pending.push({ signal: options.signal!, resolve });
        }),
    );
    const before = JSON.stringify(document);
    const { rerender } = render(<FlowDefinitionView document={document} />);
    await waitFor(() => expect(pending).toHaveLength(1));
    const second = {
      ...document,
      nodes: document.nodes.map((node) => ({ ...node, x: node.x + 200 })),
    };
    rerender(<FlowDefinitionView document={second} />);
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0]!.signal.aborted).toBe(true);
    const node = await screen.findByTestId('rf__node-business');
    expect(node.style.transform).toContain('300px');
    await act(async () =>
      pending[0]!.resolve({
        document: { ...document, nodes: document.nodes.map((item) => ({ ...item, x: 900 })) },
      } as WorkflowLayoutResult<FlowDocumentSchema>),
    );
    expect(node.style.transform).toContain('300px');
    expect(JSON.stringify(document)).toBe(before);
  });

  it('keeps editing keys inside the viewer and never loads business context or changes the source', async () => {
    vi.mocked(requestFlowLayout).mockImplementation(() => new Promise(() => {}));
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const outerKeyHandler = vi.fn();
    window.addEventListener('keydown', outerKeyHandler);
    const before = JSON.stringify(document);
    try {
      const { container } = render(<FlowDefinitionView document={document} />);
      const view = screen.getByLabelText('流程定义只读浏览');
      const node = await screen.findByTestId('rf__node-business');
      fireEvent.click(node);
      fireEvent.keyDown(view, { key: 'Delete', code: 'Delete' });
      const saveKey = new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(view, saveKey);
      expect(saveKey.defaultPrevented).toBe(true);
      expect(outerKeyHandler).not.toHaveBeenCalled();
      expect(node).not.toHaveClass('draggable');
      expect(container.querySelector('.flow-node')).toBeInTheDocument();
      expect(container.querySelector('.flow-node__port-dragger')).not.toBeInTheDocument();
      expect(screen.getByLabelText('流程只读属性')).toHaveTextContent('历史业务');
      expect(fetch).not.toHaveBeenCalled();
      expect(JSON.stringify(document)).toBe(before);
    } finally {
      window.removeEventListener('keydown', outerKeyHandler);
    }
  });
});
