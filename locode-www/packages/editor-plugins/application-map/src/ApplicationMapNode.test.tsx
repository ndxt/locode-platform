import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApplicationMapNode as ApplicationMapNodeContract } from '@shenbi/application-map';
import { ApplicationMapNode, type ApplicationMapFlowNodeData } from './ApplicationMapNode';
import { getApplicationMapFeatureAnchorY, getApplicationMapMenuItemAnchorY } from './edge-geometry';

vi.mock('@xyflow/react', () => ({
  Handle: (props: { id?: string; type: string; position: string; style?: React.CSSProperties }) => (
    <i
      data-testid="map-handle"
      data-handle-id={props.id}
      data-handle-type={props.type}
      data-handle-position={props.position}
      style={props.style}
    />
  ),
  Position: { Left: 'left', Right: 'right' },
}));

afterEach(cleanup);

const NodeComponent = ApplicationMapNode as unknown as React.ComponentType<{
  data: ApplicationMapFlowNodeData;
  selected: boolean;
}>;

function renderNode(node: ApplicationMapNodeContract) {
  return render(
    <NodeComponent
      selected={false}
      data={{ mapNode: node, apiCount: 0, onSelectFeature: vi.fn(), onSelectMenuItem: vi.fn() }}
    />,
  );
}

describe('ApplicationMapNode ports', () => {
  it('功能点只渲染一个可见源端口，端口中心使用统一几何', () => {
    const node: Extract<ApplicationMapNodeContract, { kind: 'surface' }> = {
      id: 'page',
      kind: 'surface',
      surfaceKind: 'page',
      title: '会议详情',
      descriptionMarkdown: '',
      position: { x: 0, y: 0 },
      features: [
        {
          id: 'load',
          title: '加载详情',
          descriptionMarkdown: '',
          origin: 'scan',
          syncStatus: 'drift',
        },
        {
          id: 'save',
          title: '保存会议',
          descriptionMarkdown: '',
          origin: 'scan',
          syncStatus: 'in-sync',
        },
      ],
      syncStatus: 'in-sync',
    };
    const rendered = renderNode(node);
    const sourceHandles = rendered
      .getAllByTestId('map-handle')
      .filter((handle) => handle.dataset.handleType === 'source');

    expect(sourceHandles).toHaveLength(2);
    expect(sourceHandles.map((handle) => handle.dataset.handleId)).toEqual([
      'feature:load',
      'feature:save',
    ]);
    expect(sourceHandles[0]).toHaveStyle({
      top: `${getApplicationMapFeatureAnchorY(node, 'load')}px`,
    });
    expect(rendered.container.querySelector('.application-map-sync-dot')).toBeNull();
  });

  it('菜单项只渲染一个可见源端口，层级不增加额外圆点', () => {
    const node: Extract<ApplicationMapNodeContract, { kind: 'menu' }> = {
      id: 'menu',
      kind: 'menu',
      title: 'Web 菜单',
      descriptionMarkdown: '',
      position: { x: 0, y: 0 },
      items: [
        {
          id: 'root',
          title: '会议管理',
          descriptionMarkdown: '',
          origin: 'scan',
          syncStatus: 'in-sync',
        },
        {
          id: 'list',
          parentItemId: 'root',
          title: '会议列表',
          descriptionMarkdown: '',
          origin: 'scan',
          syncStatus: 'unreviewed',
        },
      ],
      syncStatus: 'in-sync',
    };
    const rendered = renderNode(node);
    const sourceHandles = rendered
      .getAllByTestId('map-handle')
      .filter((handle) => handle.dataset.handleType === 'source');

    expect(sourceHandles).toHaveLength(2);
    expect(sourceHandles.map((handle) => handle.dataset.handleId)).toEqual([
      'menu-item:root',
      'menu-item:list',
    ]);
    expect(sourceHandles[1]).toHaveStyle({
      top: `${getApplicationMapMenuItemAnchorY(node, 'list')}px`,
    });
    expect(rendered.container.querySelector('.application-map-sync-dot')).toBeNull();
  });
});
