import { describe, expect, it } from 'vitest';
import { canUseRootDropTarget, isCanvasRootLevelElement } from './useCanvasDragDrop';

describe('useCanvasDragDrop', () => {
  it('根层级已选节点拖到页面 root 区域时不使用 root 落点', () => {
    expect(canUseRootDropTarget('selected-node', 'body.0')).toBe(false);
    expect(canUseRootDropTarget('selected-node', 'body.12')).toBe(false);
  });

  it('已选节点 treeId 缺失时不会临时开放 root 落点', () => {
    expect(canUseRootDropTarget('selected-node', undefined)).toBe(false);
  });

  it('非根层级已选节点仍可拖到页面 root 区域', () => {
    expect(canUseRootDropTarget('selected-node', 'body.0.children.0')).toBe(true);
  });

  it('DOM 上位于页面根下的已选节点也按根层级处理', () => {
    const root = document.createElement('div');
    const rootButton = document.createElement('button');
    rootButton.dataset.shenbiNodeId = 'button-1';
    root.appendChild(rootButton);

    const container = document.createElement('div');
    container.dataset.shenbiNodeId = 'container-1';
    const nestedButton = document.createElement('button');
    nestedButton.dataset.shenbiNodeId = 'button-2';
    container.appendChild(nestedButton);
    root.appendChild(container);

    expect(isCanvasRootLevelElement(rootButton, root)).toBe(true);
    expect(isCanvasRootLevelElement(nestedButton, root)).toBe(false);
    expect(canUseRootDropTarget('selected-node', 'body.0.children.0', true)).toBe(false);
  });

  it('只经过 Space/Flex 透明布局包裹的已选节点也按根层级处理', () => {
    const root = document.createElement('div');
    const rootContainer = document.createElement('div');
    rootContainer.dataset.shenbiNodeId = 'root-container';
    rootContainer.dataset.shenbiComponentType = 'Container';
    const toolbar = document.createElement('div');
    toolbar.dataset.shenbiNodeId = 'toolbar';
    toolbar.dataset.shenbiComponentType = 'Space';
    const button = document.createElement('button');
    button.dataset.shenbiNodeId = 'button-1';
    toolbar.appendChild(button);
    rootContainer.appendChild(toolbar);
    root.appendChild(rootContainer);

    const container = document.createElement('div');
    container.dataset.shenbiNodeId = 'container-1';
    container.dataset.shenbiComponentType = 'Container';
    const nestedSpace = document.createElement('div');
    nestedSpace.dataset.shenbiNodeId = 'nested-space';
    nestedSpace.dataset.shenbiComponentType = 'Space';
    const nestedButton = document.createElement('button');
    nestedButton.dataset.shenbiNodeId = 'button-2';
    nestedSpace.appendChild(nestedButton);
    container.appendChild(nestedSpace);
    rootContainer.appendChild(container);

    expect(isCanvasRootLevelElement(button, root)).toBe(true);
    expect(canUseRootDropTarget('selected-node', 'body.0.children.2.children.2', true)).toBe(
      false,
    );
    expect(isCanvasRootLevelElement(nestedButton, root)).toBe(false);
  });

  it('从组件面板新增组件时仍可使用页面 root 落点', () => {
    expect(canUseRootDropTarget('component', 'body.0')).toBe(true);
    expect(canUseRootDropTarget(undefined, 'body.0')).toBe(true);
  });
});
