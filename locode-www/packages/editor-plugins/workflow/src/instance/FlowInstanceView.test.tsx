import React from 'react';
import { ConfigProvider, theme } from 'antd';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flowDocumentToBackendFormat } from '../flow-backend-format';
import { getFlowInspectorState, getPublishedFlowDocument } from '../flow-store';
import type { FlowDocumentSchema, FlowInstanceGraphResult, InstanceGraphViewProps } from '../types';
import { FlowInstanceView } from './FlowInstanceView';
import { InstanceGraphView } from './InstanceGraphView';
import { buildInstanceGraphView } from './instance-runtime';
import { getFlowVisualBounds } from '../flow-visual-bounds';
import { FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';

const flow: FlowDocumentSchema = {
  id: 'approval',
  name: '审批流程',
  type: 'workflow-flow',
  attrs: {},
  nodes: [
    {
      id: 'review',
      type: 'commonly',
      x: 160,
      y: 120,
      properties: { nodeName: '窗口受理', nodeType: 'C' },
    },
    { id: 'end', type: 'end', x: 420, y: 280, properties: { nodeName: '结束', nodeType: 'F' } },
  ],
  edges: [
    {
      id: 'review-end',
      startNodeId: 'review',
      endNodeId: 'end',
      properties: { transName: '办结' },
      sourceHandle: 'review-out',
      targetHandle: 'end-in',
      layout: {
        version: 1,
        mode: 'manual',
        sourcePort: { side: 'bottom', offset: 0.5, mode: 'manual' },
        targetPort: { side: 'top', offset: 0.5, mode: 'manual' },
        points: [
          { x: 228, y: 178 },
          { x: 228, y: 220 },
          { x: 436, y: 220 },
          { x: 436, y: 280 },
        ],
        labelPoint: { x: 310, y: 220 },
      },
    },
  ],
};

function snapshot(id = 'case-a', userName = '甲办理人'): FlowInstanceGraphResult {
  return {
    flowInstId: id,
    flowCode: flow.id,
    flow,
    viewFlowInst: {
      nodes: [{ id: 'review', inststate: 'N' }],
      steps: [{ id: 'review-end', inststate: '1' }],
    },
    nodeRecords: [
      {
        flowInstId: id,
        nodeId: 'review',
        nodeInstId: id + '-review',
        nodeState: 'N',
        userName,
        createTime: '2026-10-09 08:00:00',
        lastUpdateTime: '2026-10-09 09:00:00',
      },
    ],
  };
}

function wideSnapshot(id = 'case-a', offset = 0) {
  const document: FlowDocumentSchema = {
    ...flow,
    viewport: { x: 9000, y: 9000, zoom: 2 },
    nodes: Array.from({ length: 17 }, (_, index) => ({
      id: `step-${index}`,
      type: 'commonly',
      x: offset + index * 300,
      y: (index % 3) * 150,
      properties: { nodeType: 'C', nodeName: `步骤 ${index + 1}` },
    })),
    edges: Array.from({ length: 21 }, (_, index) => ({
      id: `edge-${index}`,
      startNodeId: `step-${index % 16}`,
      endNodeId: `step-${(index % 16) + (index < 16 ? 1 : 2)}`,
      properties: {},
    })),
  };
  return { ...snapshot(id), flow: document };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function workbenchProps(execute: ReturnType<typeof vi.fn>, id = 'case-a') {
  return {
    pluginContext: { commands: { execute } },
    tab: { fileId: 'real-instance-canvas-test', params: { flowInstId: id, flowCode: flow.id } },
  } as unknown as InstanceGraphViewProps;
}

function readViewport(container: HTMLElement) {
  const transform = container.querySelector<HTMLElement>('.react-flow__viewport')!.style.transform;
  const values = transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/);
  expect(values).not.toBeNull();
  return { x: Number(values![1]), y: Number(values![2]), zoom: Number(values![3]) };
}

function expectAllNodesInViewport(container: HTMLElement, data: ReturnType<typeof wideSnapshot>) {
  const graph = buildInstanceGraphView(data, data.flow);
  const bounds = getFlowVisualBounds(graph.nodes, graph.edges);
  const { x, y, zoom } = readViewport(container);
  expect(zoom).toBeGreaterThan(0);
  expect(zoom).toBeLessThan(0.2);
  expect(x + bounds.x * zoom).toBeGreaterThanOrEqual(0);
  expect(y + bounds.y * zoom).toBeGreaterThanOrEqual(0);
  expect(x + (bounds.x + bounds.width) * zoom).toBeLessThanOrEqual(800);
  expect(y + (bounds.y + bounds.height) * zoom).toBeLessThanOrEqual(440);
}

beforeEach(() => {
  // React Flow waits for browser node measurement before mounting its edges.
  // Supply that browser boundary in jsdom while keeping all renderers real.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(136);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(58);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(440);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private observed = new Set<Element>();
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        this.observed.add(target);
        queueMicrotask(() => {
          if (this.observed.has(target))
            this.callback([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver);
        });
      }
      unobserve(target: Element) {
        this.observed.delete(target);
      }
      disconnect() {
        this.observed.clear();
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FlowInstanceView isolated designer rendering', () => {
  it('fits all 17 nodes and 21 edges on first display, including diagrams below 20% zoom', async () => {
    const data = wideSnapshot();
    const { container } = render(<FlowInstanceView data={data} />);
    await waitFor(() => expectAllNodesInViewport(container, data));
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(17);
    await waitFor(() => expect(container.querySelectorAll('.react-flow__edge')).toHaveLength(21));
  });

  it('isolates canvas colors with the host Ant Design light/dark tokens and allows caller style overrides', () => {
    const { container, rerender } = render(<FlowInstanceView data={snapshot()} />);
    const view = () => container.querySelector<HTMLElement>('.flow-instance-view')!;
    const light = theme.getDesignToken();
    expect(view().style.getPropertyValue('--bg-canvas')).toBe(light.colorBgLayout);
    expect(view().style.getPropertyValue('--color-node-bg')).toBe(light.colorBgContainer);
    expect(view().style.getPropertyValue('--color-text-primary')).toBe(light.colorText);
    rerender(
      <ConfigProvider theme={{ algorithm: theme.darkAlgorithm }}>
        <FlowInstanceView data={snapshot()} />
      </ConfigProvider>,
    );
    const dark = theme.getDesignToken({ algorithm: theme.darkAlgorithm });
    expect(view().style.getPropertyValue('--bg-canvas')).toBe(dark.colorBgLayout);
    expect(view().style.getPropertyValue('--color-node-bg')).toBe(dark.colorBgContainer);
    expect(view().style.getPropertyValue('--color-text-primary')).toBe(dark.colorText);
    rerender(
      <FlowInstanceView
        data={snapshot()}
        style={{ '--bg-canvas': '#abcdef' } as React.CSSProperties}
      />,
    );
    expect(view().style.getPropertyValue('--bg-canvas')).toBe('#abcdef');
  });

  it.each(['canonical', 'published'] as const)(
    'uses real designer nodes and saved routes from %s flow and shows progress without network or store writes',
    async (source) => {
      const data = snapshot();
      if (source === 'published') data.flow = flowDocumentToBackendFormat(flow);
      const before = JSON.stringify(data);
      const inspectorBefore = getFlowInspectorState();
      const documentBefore = getPublishedFlowDocument(flow.id);
      const fetch = vi.fn();
      vi.stubGlobal('fetch', fetch);
      const { container } = render(<FlowInstanceView data={data} showMinimap />);
      const node = await screen.findByTestId('rf__node-review');
      expect(node.className).not.toContain('draggable');
      expect(node.style.transform).toContain('160px');
      expect(node.querySelector('.flow-node--commonly')).not.toBeNull();
      const edge = await waitFor(() => {
        const path = container.querySelector('#review-end');
        expect(path).not.toBeNull();
        return path!;
      });
      expect(edge.getAttribute('d')).toContain('228');
      expect(edge.getAttribute('d')).toContain('436');
      expect(
        container.querySelector('.flow-edge__label-container')?.getAttribute('style'),
      ).toContain('310px');
      expect(container.querySelector('.canvas-minimap')).not.toBeNull();
      fireEvent.click(node);
      const progress = screen.getByRole('complementary', { name: '进度' });
      expect(within(progress).getByText('甲办理人')).toBeTruthy();
      expect(within(progress).queryByText('case-a-review')).toBeNull();
      expect(within(progress).queryByRole('heading', { name: '第 1 次办理' })).toBeNull();
      expect(within(progress).getByText('2026-10-09 08:00:00')).toBeTruthy();
      expect(fetch).not.toHaveBeenCalled();
      expect(getFlowInspectorState()).toBe(inspectorBefore);
      expect(getPublishedFlowDocument(flow.id)).toBe(documentBefore);
      expect(JSON.stringify(data)).toBe(before);
    },
  );

  it('discards selected progress when switching snapshots and never leaves stale records in empty/error states', async () => {
    const { rerender } = render(<FlowInstanceView data={snapshot()} />);
    fireEvent.click(await screen.findByTestId('rf__node-review'));
    expect(screen.getByText('甲办理人')).toBeTruthy();
    rerender(<FlowInstanceView data={snapshot('case-b', '乙办理人')} />);
    expect(screen.queryByRole('complementary')).toBeNull();
    expect(screen.queryByText('甲办理人')).toBeNull();
    fireEvent.click(await screen.findByTestId('rf__node-review'));
    expect(screen.getByText('乙办理人')).toBeTruthy();
    rerender(
      <FlowInstanceView
        data={{ flowInstId: 'case-b', nodeRecords: snapshot().nodeRecords }}
        emptyText="没有流程定义"
      />,
    );
    expect(screen.getByText('没有流程定义')).toBeTruthy();
    expect(screen.queryByTestId('rf__node-review')).toBeNull();
    expect(screen.queryByText('乙办理人')).toBeNull();
    rerender(
      <FlowInstanceView
        data={{ ...snapshot(), flow: { ...flow, nodes: [], edges: [] } }}
        emptyText="空流程"
      />,
    );
    expect(screen.getByText('空流程')).toBeTruthy();
    expect(screen.queryByTestId('rf__node-start')).toBeNull();
    rerender(
      <FlowInstanceView
        data={{ ...snapshot(), flow: { nodeList: [], transList: [] } }}
        emptyText="空流程"
      />,
    );
    expect(screen.getByText('空流程')).toBeTruthy();
    expect(screen.queryByTestId('rf__node-start')).toBeNull();
    rerender(<FlowInstanceView data={{ ...snapshot(), flow: { invalid: true } }} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByTestId('rf__node-review')).toBeNull();
    rerender(<FlowInstanceView data={snapshot()} error="无法读取实例" />);
    expect(screen.getByRole('alert').textContent).toContain('无法读取实例');
    expect(screen.queryByTestId('rf__node-review')).toBeNull();
  });

  it('keeps keyboard pan local to one canvas and contains edit/save keys', async () => {
    const outerKey = vi.fn();
    window.addEventListener('keydown', outerKey);
    try {
      const { container } = render(
        <>
          <FlowInstanceView data={snapshot()} />
          <FlowInstanceView data={snapshot('case-b')} />
        </>,
      );
      const canvases = container.querySelectorAll<HTMLElement>('.flow-canvas');
      expect(canvases).toHaveLength(2);
      expect(canvases[0]!.className).toContain('flow-canvas--pan');
      expect(canvases[1]!.className).toContain('flow-canvas--pan');
      fireEvent.keyDown(window, { key: 'v', code: 'KeyV' });
      expect(canvases[0]!.className).toContain('flow-canvas--pan');
      expect(canvases[1]!.className).toContain('flow-canvas--pan');
      fireEvent.keyDown(canvases[0]!, { key: 'v', code: 'KeyV' });
      fireEvent.keyDown(canvases[1]!, { key: 'v', code: 'KeyV' });
      fireEvent.keyDown(window, { key: 'h', code: 'KeyH' });
      expect(canvases[0]!.className).not.toContain('flow-canvas--pan');
      expect(canvases[1]!.className).not.toContain('flow-canvas--pan');
      outerKey.mockClear();
      canvases[0]!.focus();
      fireEvent.keyDown(canvases[0]!, { key: 'h', code: 'KeyH' });
      expect(canvases[0]!.className).toContain('flow-canvas--pan');
      expect(canvases[1]!.className).not.toContain('flow-canvas--pan');
      fireEvent.keyDown(canvases[0]!, { key: 'v', code: 'KeyV' });
      expect(canvases[0]!.className).not.toContain('flow-canvas--pan');
      const save = new KeyboardEvent('keydown', {
        key: 's',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(canvases[0]!, save);
      expect(save.defaultPrevented).toBe(true);
      fireEvent.keyDown(canvases[0]!, { key: 'Delete', code: 'Delete' });
      expect(container.querySelectorAll('[data-testid="rf__node-review"]')).toHaveLength(2);
      expect(outerKey).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', outerKey);
    }
  });

  it('shows loading without a graph and supports a clean empty state and hidden legend/minimap', async () => {
    const { rerender, container } = render(<FlowInstanceView loading data={snapshot()} />);
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByTestId('rf__node-review')).toBeNull();
    rerender(<FlowInstanceView data={null} emptyText="没有实例图" />);
    expect(screen.getByText('没有实例图')).toBeTruthy();
    rerender(<FlowInstanceView data={snapshot()} showLegend={false} showMinimap={false} />);
    await screen.findByTestId('rf__node-review');
    expect(container.querySelector('.flow-instance-view__legend')).toBeNull();
    expect(container.querySelector('.canvas-minimap')).toBeNull();
  });
});

describe('InstanceGraphView real canvas lifecycle', () => {
  it('fits the entire graph when an async snapshot arrives after canvas initialization', async () => {
    const pending = deferred<FlowInstanceGraphResult>();
    const execute = vi.fn(() => pending.promise);
    const { container } = render(<InstanceGraphView {...workbenchProps(execute)} />);
    await act(async () => {});
    expect(container.querySelector('.react-flow__viewport')).not.toBeNull();
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(0);
    expect(container.querySelector('.flow-canvas')!.className).toContain('flow-canvas--pan');

    const data = wideSnapshot();
    await act(async () => pending.resolve(data));
    await waitFor(() => expectAllNodesInViewport(container, data));
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(17);
    await waitFor(() => expect(container.querySelectorAll('.react-flow__edge')).toHaveLength(21));
    expect(execute).toHaveBeenCalledExactlyOnceWith(FLOW_HOST_COMMAND_IDS.getInstanceGraph, {
      flowInstId: 'case-a',
      flowCode: flow.id,
    });
  });

  it('preserves user pan, zoom and selected tool through a runtime-only refresh', async () => {
    const data = wideSnapshot();
    const refreshed: FlowInstanceGraphResult = {
      flowInstId: 'case-a',
      viewFlowInst: { nodes: data.flow.nodes.map((node) => ({ id: node.id, inststate: 'C' })) },
    };
    const execute = vi.fn((_command, payload) =>
      Promise.resolve(payload.runtimeOnly ? refreshed : data),
    );
    const { container } = render(<InstanceGraphView {...workbenchProps(execute)} />);
    await waitFor(() => expectAllNodesInViewport(container, data));
    const canvas = container.querySelector<HTMLElement>('.flow-canvas')!;
    const pane = container.querySelector<HTMLElement>('.react-flow__pane')!;
    const frameWindow = pane.ownerDocument.defaultView!;
    const mouse = (type: string, target: Element | Window, init: MouseEventInit) => {
      const event = new MouseEvent(type, { bubbles: true, cancelable: true, ...init });
      // Vitest's Window proxy fails jsdom's UIEventInit brand check. D3 still
      // needs event.view to attach its real drag listeners to this document.
      Object.defineProperty(event, 'view', { value: frameWindow });
      fireEvent(target, event);
    };
    const beforePan = readViewport(container);
    mouse('mousedown', pane, { button: 0, clientX: 200, clientY: 150 });
    mouse('mousemove', frameWindow, { buttons: 1, clientX: 270, clientY: 190 });
    mouse('mouseup', frameWindow, { button: 0, clientX: 270, clientY: 190 });
    await waitFor(() => {
      expect(readViewport(container).x).toBeCloseTo(beforePan.x + 70);
      expect(readViewport(container).y).toBeCloseTo(beforePan.y + 40);
    });
    fireEvent.click(container.querySelector('.canvas-zoom-hud__scale')!);
    fireEvent.click(screen.getByRole('button', { name: '50%' }));
    await waitFor(() => expect(readViewport(container).zoom).toBeCloseTo(0.5, 5));
    fireEvent.keyDown(window, { key: 'v', code: 'KeyV' });
    expect(canvas.className).not.toContain('flow-canvas--pan');
    const userViewport = readViewport(container);

    await act(async () => {
      await getFlowInspectorState().onInstanceRefresh?.();
    });
    expect(execute).toHaveBeenLastCalledWith(FLOW_HOST_COMMAND_IDS.getInstanceGraph, {
      flowInstId: 'case-a',
      flowCode: flow.id,
      runtimeOnly: true,
    });
    expect(getFlowInspectorState().runtimeNodes?.[0]?.data.instance?.state).toBe('complete');
    expect(container.querySelector('.flow-canvas')).toBe(canvas);
    expect(canvas.className).not.toContain('flow-canvas--pan');
    expect(readViewport(container)).toEqual(userViewport);
  });

  it('waits for the new instance instead of fitting the previous graph during a switch', async () => {
    const first = wideSnapshot();
    const second = wideSnapshot('case-b', -9000);
    const pending = deferred<FlowInstanceGraphResult>();
    const execute = vi.fn((_command, payload) =>
      payload.flowInstId === 'case-b' ? pending.promise : Promise.resolve(first),
    );
    const { container, rerender } = render(<InstanceGraphView {...workbenchProps(execute)} />);
    await waitFor(() => expectAllNodesInViewport(container, first));
    const oldCanvas = container.querySelector('.flow-canvas');
    fireEvent.keyDown(window, { key: 'v', code: 'KeyV' });

    rerender(<InstanceGraphView {...workbenchProps(execute, 'case-b')} />);
    await act(async () => {});
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(0);
    expect(container.querySelector('.flow-canvas')).not.toBe(oldCanvas);
    expect(container.querySelector('.flow-canvas')!.className).toContain('flow-canvas--pan');
    await act(async () => pending.resolve(second));
    await waitFor(() => expectAllNodesInViewport(container, second));
    expect(container.querySelectorAll('.react-flow__node')).toHaveLength(17);
  });
});
