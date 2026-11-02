import { cleanup, render, screen } from '@testing-library/react';
import { ReactFlowProvider, type NodeProps } from '@xyflow/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FlowNodeView } from './FlowNode';
import { InstanceNodeView } from '../instance/InstanceNode';
import { createFlowCanvasNode } from '../flow-document';
import type { FlowCanvasNode, FlowNodeType } from '../types';
import { buildFlowMinimapModel } from './flow-minimap';
import { useDiagnosticStore } from '@shenbi/editor-ui';
import { FlowCanvasProvider } from './FlowCanvasContext';

afterEach(() => {
  cleanup();
  useDiagnosticStore.getState().clearAllDiagnostics();
});

function nodeProps(type: FlowNodeType): NodeProps<FlowCanvasNode> {
  const node = createFlowCanvasNode({ id: 'node', type, position: { x: 0, y: 0 } });
  return {
    id: node.id,
    type: 'flowNode',
    data: node.data,
    selected: true,
    dragging: false,
    draggable: true,
    deletable: true,
    selectable: true,
    isConnectable: true,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    zIndex: 0,
  };
}

describe('flow node route rendering', () => {
  it.each([FlowNodeView, InstanceNodeView])(
    'renders long route labels outside the shared-size body',
    (View) => {
      const props = nodeProps('branch');
      props.data.properties.nodeName = '这是用于检查圆外显示的长分支名称';
      props.data.properties.nodeCode = 'ROUTE-01';
      props.data.sourceHandleIds = ['a', 'b', 'c', 'd', 'e'];
      const { container, rerender } = render(
        <ReactFlowProvider>
          <View {...props} />
        </ReactFlowProvider>,
      );
      const body = container.querySelector<HTMLElement>('.flow-node')!;
      expect(body.style.getPropertyValue('--flow-node-width')).toBe('32px');
      expect(body.style.getPropertyValue('--flow-node-height')).toBe('32px');
      expect(container.querySelector('.flow-node__route-text')).toHaveTextContent('ROUTE-01');
      expect(container.querySelector('.flow-node__text')).toBeNull();
      const handles = [
        ...container.querySelectorAll<HTMLElement>('.flow-node__handle--branch-source'),
      ];
      expect(handles).toHaveLength(5);
      expect(new Set(handles.map((handle) => handle.style.left)).size).toBe(5);

      rerender(
        <ReactFlowProvider>
          <View {...nodeProps('commonly')} />
        </ReactFlowProvider>,
      );
      expect(body.style.getPropertyValue('--flow-node-width')).toBe('136px');
      expect(body.style.getPropertyValue('--flow-node-height')).toBe('58px');
      expect(container.querySelector('.flow-node__route-text')).toBeNull();
      expect(container.querySelector('.flow-node__text')).not.toBeNull();
    },
  );

  it('keeps validation badges on route nodes', () => {
    const props = nodeProps('converge');
    useDiagnosticStore.getState().replaceFileDiagnostics('route-file', {
      document: [
        {
          code: 'FLOW_REQUIRED_PROPERTY',
          level: 'error',
          messageKey: 'validation.workflow.required',
          params: { field: 'convergeType' },
          target: {
            path: '/nodes/0/properties/convergeType',
            nodeId: 'node',
            fieldKey: 'convergeType',
          },
        },
      ],
    });
    const { container } = render(
      <ReactFlowProvider>
        <FlowCanvasProvider value={{ fileId: 'route-file' }}>
          <FlowNodeView {...props} />
        </FlowCanvasProvider>
      </ReactFlowProvider>,
    );
    expect(container.querySelector('.flow-node--route.flow-node--error')).not.toBeNull();
    expect(screen.getByLabelText(/校验问题数量/)).toBeVisible();
  });

  it('keeps waiting state, progress access and instance counts on route nodes', () => {
    const props = nodeProps('branch');
    props.data.instance = {
      flowInstId: 'test',
      state: 'waiting',
      count: 3,
      records: [],
      progressEnabled: true,
    };
    const { container } = render(
      <ReactFlowProvider>
        <InstanceNodeView {...props} />
      </ReactFlowProvider>,
    );
    expect(container.querySelector('.flow-node--route.flow-node--instance-waiting')).not.toBeNull();
    expect(screen.getByTitle('点击查看节点办理进度')).toBeVisible();
    expect(screen.getByLabelText('节点实例数量：3')).toHaveTextContent('3');
  });

  it('uses route dimensions before measurement and measured dimensions in the minimap', () => {
    const route = createFlowCanvasNode({ id: 'route', type: 'branch', position: { x: 10, y: 20 } });
    const card = createFlowCanvasNode({
      id: 'card',
      type: 'commonly',
      position: { x: 100, y: 200 },
    });
    const options = {
      nodes: [route, card],
      viewport: { x: 0, y: 0, zoom: 1 },
      viewportWidth: 800,
      viewportHeight: 600,
    };
    expect(buildFlowMinimapModel(options).items).toEqual([
      expect.objectContaining({ id: 'route', width: 32, height: 32 }),
      expect.objectContaining({ id: 'card', width: 136, height: 58 }),
    ]);
    route.measured = { width: 45, height: 46 };
    expect(buildFlowMinimapModel(options).items[0]).toMatchObject({ width: 45, height: 46 });
  });
});

it.each(['start', 'end'] as const)('renders %s as a compact terminal in both views', (type) => {
  for (const View of [FlowNodeView, InstanceNodeView]) {
    const { container, unmount } = render(
      <ReactFlowProvider>
        <View {...nodeProps(type)} />
      </ReactFlowProvider>,
    );
    expect(
      container
        .querySelector<HTMLElement>('.flow-node')!
        .style.getPropertyValue('--flow-node-width'),
    ).toBe('32px');
    expect(container.querySelector('.flow-node__route-text')).not.toBeNull();
    expect(container.querySelector('svg')?.getAttribute('width')).toBe('14');
    expect(
      container.querySelectorAll(`.react-flow__handle-${type === 'start' ? 'top' : 'bottom'}`),
    ).toHaveLength(0);
    unmount();
  }
});
