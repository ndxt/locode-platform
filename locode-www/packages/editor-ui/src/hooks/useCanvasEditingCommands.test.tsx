import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { insertSchemaNodeAt, moveSchemaNode, removeSchemaNode } from '@shenbi/editor-core';
import type { ComponentContract, PageSchema, SchemaNode } from '@shenbi/schema';
import { useCanvasEditingCommands } from './useCanvasEditingCommands';

function useCanvasEditingHarness(
  initialSchema: PageSchema,
  options: {
    getComponentContract?: ((componentType: string) => ComponentContract | undefined) | undefined;
  } = {},
) {
  const [schema, setSchema] = React.useState(initialSchema);
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | undefined>();

  const state = useCanvasEditingCommands({
    appMode: 'scenarios',
    activeSchema: schema,
    executeScenarioCommand: (commandId, payload) => {
      if (commandId === 'node.insertAt') {
        setSchema((current) =>
          insertSchemaNodeAt(
            current,
            payload.node as SchemaNode,
            payload.index as number,
            payload.parentTreeId as string | undefined,
          ),
        );
      }
      if (commandId === 'node.remove') {
        setSchema((current) => removeSchemaNode(current, payload.treeId as string));
      }
      if (commandId === 'node.move') {
        setSchema((current) =>
          moveSchemaNode(
            current,
            payload.sourceTreeId as string,
            payload.targetParentTreeId as string | undefined,
            payload.index as number,
          ),
        );
      }
    },
    shellCommands: {
      execute: async () => undefined,
    },
    notifyCommandLocked: () => false,
    scenarioSelectedNodeId: selectedNodeId,
    setScenarioSelectedNodeId: setSelectedNodeId,
    setShellSelectedNodeId: () => undefined,
    updateScenarioSchema: (updater) => setSchema((current) => updater(current)),
    ...(options.getComponentContract ? { getComponentContract: options.getComponentContract } : {}),
  });

  return { schema, state };
}

describe('useCanvasEditingCommands', () => {
  it('新增组件后选中新增节点，复制和删除会作用在新增节点上', async () => {
    const { result } = renderHook(() =>
      useCanvasEditingHarness({
        body: [
          {
            id: 'container-1',
            component: 'Container',
            children: [],
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0');
    });

    let insertedTreeId: string | undefined;
    act(() => {
      insertedTreeId = result.current.state.handleInsertComponent('Button');
    });
    expect(insertedTreeId).toBe('body.0.children.0');

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0.children.0');
    });

    expect(
      ((result.current.schema.body as SchemaNode[])[0]?.children as SchemaNode[])[0],
    ).toMatchObject({
      component: 'Button',
    });

    act(() => {
      result.current.state.handleDuplicateSelectedNode();
    });

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0.children.1');
    });
    expect((result.current.schema.body as SchemaNode[])[0]?.children).toHaveLength(2);

    act(() => {
      result.current.state.handleDeleteSelectedNode();
    });

    await waitFor(() => {
      expect((result.current.schema.body as SchemaNode[])[0]?.children).toHaveLength(1);
    });
  });

  it('空契约 resolver 下不会借用 PC 契约插入组件或解析选中契约', async () => {
    const { result } = renderHook(() =>
      useCanvasEditingHarness(
        {
          body: [
            {
              id: 'container-1',
              component: 'Container',
              children: [],
            },
          ],
        },
        {
          getComponentContract: () => undefined,
        },
      ),
    );

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0');
    });

    expect(result.current.state.selectedContract).toBeUndefined();

    let insertedTreeId: string | undefined;
    act(() => {
      insertedTreeId = result.current.state.handleInsertComponent('Button');
    });

    expect(insertedTreeId).toBeUndefined();
    expect((result.current.schema.body as SchemaNode[])[0]?.children).toEqual([]);
  });

  it('画布拖拽移动会按 drop target 执行 node.move', async () => {
    const { result } = renderHook(() =>
      useCanvasEditingHarness({
        body: [
          {
            id: 'container-1',
            component: 'Container',
            children: [
              { id: 'first', component: 'Input' },
              { id: 'second', component: 'Button' },
            ],
          },
          {
            id: 'container-2',
            component: 'Container',
            children: [],
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0');
    });

    act(() => {
      result.current.state.selectTreeNode('body.0.children.0');
    });

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0.children.0');
    });

    act(() => {
      result.current.state.handleCanvasMoveSelectedNode({
        placement: 'inside',
        targetNodeSchemaId: 'container-2',
      });
    });

    await waitFor(() => {
      expect(
        ((result.current.schema.body as SchemaNode[])[0]?.children as SchemaNode[]).map(
          (node) => node.id,
        ),
      ).toEqual(['second']);
      expect(
        ((result.current.schema.body as SchemaNode[])[1]?.children as SchemaNode[]).map(
          (node) => node.id,
        ),
      ).toEqual(['first']);
    });

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.1.children.0');
    });
  });

  it('根层级节点拖到 root 落点时不会执行移动', async () => {
    const { result } = renderHook(() =>
      useCanvasEditingHarness({
        body: [
          {
            id: 'container-1',
            component: 'Container',
            children: [],
          },
          {
            id: 'root-button',
            component: 'Button',
            children: '批量通过',
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0');
    });

    act(() => {
      result.current.state.selectTreeNode('body.1');
    });

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.1');
    });

    act(() => {
      result.current.state.handleCanvasMoveSelectedNode({
        placement: 'root',
      });
    });

    await waitFor(() => {
      expect((result.current.schema.body as SchemaNode[]).map((node) => node.id)).toEqual([
        'container-1',
        'root-button',
      ]);
      expect(result.current.state.selectedNodeId).toBe('body.1');
    });
  });

  it('唯一根 Container 下的根层级节点拖到 root 落点时不会执行移动', async () => {
    const { result } = renderHook(() =>
      useCanvasEditingHarness({
        body: [
          {
            id: 'root-container',
            component: 'Container',
            children: [
              {
                id: 'toolbar',
                component: 'Space',
                children: [
                  {
                    id: 'root-button',
                    component: 'Button',
                    children: '批量通过',
                  },
                ],
              },
              {
                id: 'card-1',
                component: 'Card',
                children: [
                  {
                    id: 'nested-button',
                    component: 'Button',
                    children: '详情',
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0');
    });

    act(() => {
      result.current.state.selectTreeNode('body.0.children.0.children.0');
    });

    await waitFor(() => {
      expect(result.current.state.selectedNodeId).toBe('body.0.children.0.children.0');
    });

    act(() => {
      result.current.state.handleCanvasMoveSelectedNode({
        placement: 'root',
      });
    });

    await waitFor(() => {
      const rootChildren = ((result.current.schema.body as SchemaNode[])[0]?.children ??
        []) as SchemaNode[];
      expect(rootChildren.map((node) => node.id)).toEqual(['toolbar', 'card-1']);
      expect(((rootChildren[0]?.children as SchemaNode[]) ?? []).map((node) => node.id)).toEqual([
        'root-button',
      ]);
      expect(result.current.state.selectedNodeId).toBe('body.0.children.0.children.0');
    });

    act(() => {
      result.current.state.selectTreeNode('body.0.children.1.children.0');
    });

    act(() => {
      result.current.state.handleCanvasMoveSelectedNode({
        placement: 'root',
      });
    });

    await waitFor(() => {
      const rootChildren = ((result.current.schema.body as SchemaNode[])[0]?.children ??
        []) as SchemaNode[];
      expect(rootChildren.map((node) => node.id)).toEqual(['toolbar', 'card-1', 'nested-button']);
    });
  });
});
