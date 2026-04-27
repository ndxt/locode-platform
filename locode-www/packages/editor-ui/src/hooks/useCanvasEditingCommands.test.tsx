import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { insertSchemaNodeAt, removeSchemaNode } from '@shenbi/editor-core';
import type { PageSchema, SchemaNode } from '@shenbi/schema';
import { useCanvasEditingCommands } from './useCanvasEditingCommands';

function useCanvasEditingHarness(initialSchema: PageSchema) {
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
    },
    shellCommands: {
      execute: async () => undefined,
    },
    notifyCommandLocked: () => false,
    scenarioSelectedNodeId: selectedNodeId,
    setScenarioSelectedNodeId: setSelectedNodeId,
    setShellSelectedNodeId: () => undefined,
    updateScenarioSchema: (updater) => setSchema((current) => updater(current)),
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
});
